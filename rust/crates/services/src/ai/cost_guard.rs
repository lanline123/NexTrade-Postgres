//! AI 成本守卫 + 分钟限流（能力批 AI3 子线2，）。
//!
//! 对照 v6 `service/ai/AiCostGuard.java`（平台月预算 / 店铺日异常量 /
//! 买家每分钟限流，超限降级转人工、统计出错一律放行）与
//! `AiSimilarService.limit`（帮回按店铺+账号每分钟 10 次、超限 429
//! 「操作太频繁，请稍后再试」），在 NexTrade 既有座位上落地：
//!
//! - **配置座位**：复用既有 AI 配置 `config.aiGuideSettings` JSON
//! （导购总开关/三级预算同块，见 `guide::GuideSettings.cost`），不新造
//! 配置表/配置页座位。预算四键默认 `0 = 不限`，保持现行行为；
//! 限流键有 v6 同口径默认值（帮回 10/分钟/账号、买家导购 10/分钟），
//! 填 `0` 表示该维度不限流。
//! - **预算口径（改口径）**：v6 按模型价目表折算金额（`cost_amount`）
//! 判月预算；NexTrade `ai_usage` 台账无金额列、无模型价目表，故按
//! token 聚合判（prompt+completion），与既有导购三级熔断同单位。
//! 翻译（火山）无 token 回报，记账时以原文/译文字符数作代理量
//! （见 `kefu::AiKefuService::translate`），一并纳入聚合。
//! - **覆盖 scene**：`guide`（买家导购）/ `kefu`（AI 帮回）/
//! `translate`（消息翻译，本线补记账）/ `reception`（AI 接待，
//! AI1/AI2 接待线记账后自动纳入）。运营助手 `admin` 不在本守卫
//! 范围（商家自有渠道/自担成本，维持既有口径）。
//! - **店铺维度**：`shop_id > 0` 时判店铺日/月上限（该店全部覆盖
//! scene 合计）；导购 `shop_id = 0` 是平台面，只判平台上限。
//! - **限流实现**：进程内固定分钟窗计数（v6 用 Redis 分钟键；本仓
//! 无 Redis 座位，任务口径为进程内即可）。**多实例局限**：每个
//! 进程独立计数，N 个实例时实际放行量约为上限的 N 倍；预算判定
//! 走 DB 台账聚合，多实例下仍准确。需要严格限流时再迁共享存储。
//! - **失败放行**：台账聚合查询失败按已用 0 处理（`usage::sum_tokens`
//! 同口径），不因守卫本身挡住回答（v6 同口径）。
//! - **不挡非 AI 能力**：转人工 / 退款代办 / 取消代办不调用模型、
//! 不经本守卫，预算耗尽时恒可用（降级落点即转人工）。

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

use serde_json::{json, Value};

use super::usage;

/// 预算聚合覆盖的 scene（`ai_usage.scene`）。
pub const BUDGET_SCENES: [&str; 4] = [
    usage::SCENE_GUIDE,
    usage::SCENE_KEFU,
    usage::SCENE_TRANSLATE,
    usage::SCENE_RECEPTION,
];

/// 成本守卫设置（存 `config.aiGuideSettings` JSON 的成本键；
/// 缺键/非法值走默认，预算默认 0 = 不限、保持现行）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CostSettings {
    /// 平台日 token 上限（覆盖 scene 合计，北京时间自然日）；0 = 不限。
    pub platform_daily_tokens: i64,
    /// 平台月 token 上限（北京时间自然月）；0 = 不限。
    pub platform_monthly_tokens: i64,
    /// 单店日 token 上限（shop_id > 0 时判）；0 = 不限。
    pub shop_daily_tokens: i64,
    /// 单店月 token 上限；0 = 不限。
    pub shop_monthly_tokens: i64,
    /// AI 帮回每分钟上限（按客服账号）；0 = 不限。默认 10（v6 同口径）。
    pub suggest_per_minute: i64,
    /// 消息翻译每分钟上限（按客服账号，消息翻译+回复翻译合计）；
    /// 0 = 不限。默认 20（v6 翻译无限流，本线新增，我方口径）。
    pub translate_per_minute: i64,
    /// AI 接待每分钟上限（按买家账号，AI1/AI2 接待线复用）；
    /// 0 = 不限。默认 10（v6 买家层每分钟 10 条同口径）。
    pub reception_per_minute: i64,
    /// 买家导购每分钟上限（按买家账号）；0 = 不限。
    /// 默认 10（v6 买家层同口径；既有并发上限 2 不变）。
    pub guide_per_minute: i64,
    /// 单店 AI 调用每分钟上限（帮回+翻译+接待合计，按店铺）；
    /// 0 = 不限。默认 60。
    pub shop_per_minute: i64,
}

impl Default for CostSettings {
    fn default() -> Self {
        Self {
            platform_daily_tokens: 0,
            platform_monthly_tokens: 0,
            shop_daily_tokens: 0,
            shop_monthly_tokens: 0,
            suggest_per_minute: 10,
            translate_per_minute: 20,
            reception_per_minute: 10,
            guide_per_minute: 10,
            shop_per_minute: 60,
        }
    }
}

/// 成本键清单（JSON 键 / 中文标签），解析、校验、回写共用同一表。
const COST_KEYS: [(&str, &str); 9] = [
    ("platformDailyTokens", "平台每日 Token 上限"),
    ("platformMonthlyTokens", "平台每月 Token 上限"),
    ("shopDailyTokens", "单店每日 Token 上限"),
    ("shopMonthlyTokens", "单店每月 Token 上限"),
    ("suggestPerMinute", "AI 帮回每分钟上限（每客服）"),
    ("translatePerMinute", "消息翻译每分钟上限（每客服）"),
    ("receptionPerMinute", "AI 接待每分钟上限（每买家）"),
    ("guidePerMinute", "买家导购每分钟上限（每买家）"),
    ("shopAiPerMinute", "单店 AI 调用每分钟上限"),
];

impl CostSettings {
    fn slots(&mut self) -> [&mut i64; 9] {
        [
            &mut self.platform_daily_tokens,
            &mut self.platform_monthly_tokens,
            &mut self.shop_daily_tokens,
            &mut self.shop_monthly_tokens,
            &mut self.suggest_per_minute,
            &mut self.translate_per_minute,
            &mut self.reception_per_minute,
            &mut self.guide_per_minute,
            &mut self.shop_per_minute,
        ]
    }

    /// 按存储 JSON 解析（宽容口径同导购设置：缺键走默认；值须为
    /// 非负整数才覆盖，负数/小数/字符串视为未配置）。
    #[must_use]
    pub fn from_stored_value(v: &Value) -> Self {
        let mut out = Self::default();
        for ((key, _), slot) in COST_KEYS.iter().zip(out.slots()) {
            if let Some(n) = v.get(key).and_then(Value::as_i64) {
                if n >= 0 {
                    *slot = n;
                }
            }
        }
        out
    }

    /// 成本键的存储 JSON 片段（与导购四键同块落行，保存互不覆盖）。
    #[must_use]
    pub fn to_value(&self) -> Value {
        json!({
        "platformDailyTokens": self.platform_daily_tokens,
        "platformMonthlyTokens": self.platform_monthly_tokens,
        "shopDailyTokens": self.shop_daily_tokens,
        "shopMonthlyTokens": self.shop_monthly_tokens,
        "suggestPerMinute": self.suggest_per_minute,
        "translatePerMinute": self.translate_per_minute,
        "receptionPerMinute": self.reception_per_minute,
        "guidePerMinute": self.guide_per_minute,
        "shopAiPerMinute": self.shop_per_minute,
        })
    }

    /// 管理端保存校验（严格）：成本键可缺省（缺省走默认，兼容旧版
    /// 配置页只提交导购四键）；出现时必须为非负整数，`0` 合法
    /// （预算 0 = 不限、限流 0 = 不限流，与导购预算 0 拒绝口径不同，
    /// 因本组键的 0 是有明确语义的生效值、页面显示与生效一致）。
    ///
    /// # Errors
    /// 任一出现的成本键非法 ⇒ 指明字段的中文错误文案。
    pub fn validate_from_payload(payload: &Value) -> Result<Self, String> {
        let mut out = Self::default();
        for ((key, label), slot) in COST_KEYS.iter().zip(out.slots()) {
            let Some(raw) = payload.get(key) else {
                continue;
            };
            let n = raw
                .as_i64()
                .or_else(|| {
                    raw.as_f64()
                        .filter(|f| f.is_finite() && f.fract() == 0.0)
                        .map(|f| f as i64)
                })
                .ok_or_else(|| format!("{key}（{label}）必须为整数"))?;
            if n < 0 {
                return Err(format!("{key}（{label}）不能为负数（0 表示不限）"));
            }
            *slot = n;
        }
        Ok(out)
    }

    /// 某动作的账号级每分钟上限。
    #[must_use]
    pub fn per_minute_limit(&self, action: GuardAction) -> i64 {
        match action {
            GuardAction::Suggest => self.suggest_per_minute,
            GuardAction::Translate => self.translate_per_minute,
            GuardAction::Reception => self.reception_per_minute,
            GuardAction::Guide => self.guide_per_minute,
        }
    }
}

/// 受守卫的 AI 调用面（决定账号级限流键与上限）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GuardAction {
    /// AI 帮回（客服账号维度）。
    Suggest,
    /// 消息翻译 / 回复翻译（客服账号维度，合计计数）。
    Translate,
    /// AI 接待自动回复 / 摘要等（买家账号维度，AI1/AI2 复用）。
    Reception,
    /// 买家导购回合（买家账号维度）。
    Guide,
}

impl GuardAction {
    fn rate_key_prefix(self) -> &'static str {
        match self {
            GuardAction::Suggest => "suggest",
            GuardAction::Translate => "translate",
            GuardAction::Reception => "reception",
            GuardAction::Guide => "guide",
        }
    }
}

/// 守卫拦截原因（status 接口 `platformUnavailableReason` /
/// `translateUnavailableReason` 的取值与前端置灰文案据此映射）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GuardBlock {
    /// 预算已达上限；scope = platformDaily / platformMonthly /
    /// shopDaily / shopMonthly（排查用，前端只认大类）。
    BudgetExceeded { scope: &'static str },
    /// 分钟限流命中；retry_after_secs = 距下一分钟窗的秒数。
    RateLimited { retry_after_secs: i64 },
}

impl GuardBlock {
    /// status 原因码（与 C2-A 既有 disabled / notConfigured 并列）。
    #[must_use]
    pub fn reason_code(&self) -> &'static str {
        match self {
            GuardBlock::BudgetExceeded { .. } => "budgetExceeded",
            GuardBlock::RateLimited { .. } => "rateLimited",
        }
    }

    /// 面向客服/买家的中文提示（不暴露预算数字与配置细节）。
    #[must_use]
    pub fn message_zh(&self) -> &'static str {
        match self {
            GuardBlock::BudgetExceeded { .. } => "AI 服务用量已达上限，暂时不可用",
            GuardBlock::RateLimited { .. } => "操作太频繁，请稍后再试",
        }
    }
}

/// 纯判定：已用是否达到上限（上限 <= 0 = 不限，永不拦截）。
#[must_use]
pub fn budget_exceeded(used: i64, limit: i64) -> bool {
    limit > 0 && used >= limit
}

/// 纯判定：本分钟已计数是否达到上限（上限 <= 0 = 不限流）。
#[must_use]
pub fn rate_exceeded(count_in_minute: i64, limit: i64) -> bool {
    limit > 0 && count_in_minute >= limit
}

/// 北京时间自然日窗口 `[start, end)`（epoch 秒；与导购预算「日」
/// 口径一致）。
#[must_use]
pub fn beijing_day_window(now: i64) -> (i64, i64) {
    const OFFSET: i64 = 8 * 3600;
    let local = now + OFFSET;
    let start_local = local.div_euclid(86_400) * 86_400;
    (start_local - OFFSET, start_local - OFFSET + 86_400)
}

/// 北京时间自然月窗口 `[start, end)`（epoch 秒）。
#[must_use]
pub fn beijing_month_window(now: i64) -> (i64, i64) {
    const OFFSET: i64 = 8 * 3600;
    let local_days = (now + OFFSET).div_euclid(86_400);
    let (year, month, _) = civil_from_days(local_days);
    let (next_year, next_month) = if month == 12 {
        (year + 1, 1)
    } else {
        (year, month + 1)
    };
    let start = days_from_civil(year, month, 1) * 86_400 - OFFSET;
    let end = days_from_civil(next_year, next_month, 1) * 86_400 - OFFSET;
    (start, end)
}

/// 天数（epoch 日）→ 公历 (年, 月, 日)（Howard Hinnant 算法）。
fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if m <= 2 { y + 1 } else { y }, m, d)
}

/// 公历 (年, 月, 日) → 天数（epoch 日）（Howard Hinnant 算法）。
fn days_from_civil(y: i64, m: u32, d: u32) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y.rem_euclid(400);
    let mp = if m > 2 {
        i64::from(m) - 3
    } else {
        i64::from(m) + 9
    };
    let doy = (153 * mp + 2) / 5 + i64::from(d) - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// 覆盖 scene 在窗口内的 token 合计；`shop_id` 为 Some 时只算该店。
/// 查询失败按 0 处理（失败放行，v6 同口径）。
async fn sum_budget_tokens(pool: &sqlx::PgPool, shop_id: Option<i32>, start: i64, end: i64) -> i64 {
    let row: (i64,) = sqlx::query_as(
        "SELECT COALESCE(SUM(prompt_tokens + completion_tokens), 0)::bigint FROM ai_usage
WHERE scene IN ($1, $2, $3, $4) AND ($5::int IS NULL OR shop_id = $5)
AND create_time >= $6 AND create_time < $7",
    )
    .bind(BUDGET_SCENES[0])
    .bind(BUDGET_SCENES[1])
    .bind(BUDGET_SCENES[2])
    .bind(BUDGET_SCENES[3])
    .bind(shop_id)
    .bind(start)
    .bind(end)
    .fetch_one(pool)
    .await
    .unwrap_or((0,));
    row.0
}

/// 预算判定：平台日/月 +（shop_id > 0 时）店铺日/月，任一达到
/// 上限即拦截。四上限全为 0 时不查库、直接放行（保持现行零开销）。
/// 判定顺序：平台日 → 平台月 → 店铺日 → 店铺月。
pub async fn check_budget(
    pool: &sqlx::PgPool,
    settings: &CostSettings,
    shop_id: i32,
) -> Option<GuardBlock> {
    let now = super::now_secs();
    if settings.platform_daily_tokens > 0 {
        let (start, end) = beijing_day_window(now);
        let used = sum_budget_tokens(pool, None, start, end).await;
        if budget_exceeded(used, settings.platform_daily_tokens) {
            return Some(GuardBlock::BudgetExceeded {
                scope: "platformDaily",
            });
        }
    }
    if settings.platform_monthly_tokens > 0 {
        let (start, end) = beijing_month_window(now);
        let used = sum_budget_tokens(pool, None, start, end).await;
        if budget_exceeded(used, settings.platform_monthly_tokens) {
            return Some(GuardBlock::BudgetExceeded {
                scope: "platformMonthly",
            });
        }
    }
    if shop_id > 0 && settings.shop_daily_tokens > 0 {
        let (start, end) = beijing_day_window(now);
        let used = sum_budget_tokens(pool, Some(shop_id), start, end).await;
        if budget_exceeded(used, settings.shop_daily_tokens) {
            return Some(GuardBlock::BudgetExceeded { scope: "shopDaily" });
        }
    }
    if shop_id > 0 && settings.shop_monthly_tokens > 0 {
        let (start, end) = beijing_month_window(now);
        let used = sum_budget_tokens(pool, Some(shop_id), start, end).await;
        if budget_exceeded(used, settings.shop_monthly_tokens) {
            return Some(GuardBlock::BudgetExceeded {
                scope: "shopMonthly",
            });
        }
    }
    None
}

// ————————————————————— 进程内分钟限流 —————————————————————

/// 限流计数表：键 → (分钟窗序号, 本窗计数)。进程内、多实例不共享
/// （局限见模块头注记）。
fn rate_counts() -> &'static Mutex<HashMap<String, (i64, i64)>> {
    static MAP: OnceLock<Mutex<HashMap<String, (i64, i64)>>> = OnceLock::new();
    MAP.get_or_init(|| Mutex::new(HashMap::new()))
}

fn account_rate_key(action: GuardAction, shop_id: i32, actor_id: i32) -> String {
    format!("{}:{}:{}", action.rate_key_prefix(), shop_id, actor_id)
}

fn shop_rate_key(shop_id: i32) -> String {
    format!("shop:{shop_id}")
}

/// 距下一分钟窗的秒数（1..=60）。
fn retry_after_secs(now: i64) -> i64 {
    60 - now.rem_euclid(60)
}

/// 只看不限：当前是否已达限流上限（status 接口用，不消费名额）。
/// 账号维度与店铺维度任一命中即返回拦截。
#[must_use]
pub fn peek_rate(
    settings: &CostSettings,
    action: GuardAction,
    shop_id: i32,
    actor_id: i32,
) -> Option<GuardBlock> {
    let now = super::now_secs();
    let minute = now.div_euclid(60);
    let map = rate_counts().lock().unwrap_or_else(|p| p.into_inner());
    let count_of = |key: &str| -> i64 {
        match map.get(key) {
            Some((m, c)) if *m == minute => *c,
            _ => 0,
        }
    };
    if actor_id > 0
        && rate_exceeded(
            count_of(&account_rate_key(action, shop_id, actor_id)),
            settings.per_minute_limit(action),
        )
    {
        return Some(GuardBlock::RateLimited {
            retry_after_secs: retry_after_secs(now),
        });
    }
    if shop_id > 0 && rate_exceeded(count_of(&shop_rate_key(shop_id)), settings.shop_per_minute) {
        return Some(GuardBlock::RateLimited {
            retry_after_secs: retry_after_secs(now),
        });
    }
    None
}

/// 消费一个限流名额：未达上限时账号+店铺双维度各记一次并放行；
/// 任一维度已达上限则不计数、返回拦截（被拦的请求不占名额，
/// 与 v6 `incrementBelowLimit` 口径一致）。
pub fn try_acquire_rate(
    settings: &CostSettings,
    action: GuardAction,
    shop_id: i32,
    actor_id: i32,
) -> Option<GuardBlock> {
    let now = super::now_secs();
    let minute = now.div_euclid(60);
    let mut map = rate_counts().lock().unwrap_or_else(|p| p.into_inner());
    // 机会式清理过期窗，防键无限增长（账号维度键随活跃账号数增长）。
    if map.len() > 4096 {
        map.retain(|_, (m, _)| *m >= minute);
    }
    let count_of = |map: &HashMap<String, (i64, i64)>, key: &str| -> i64 {
        match map.get(key) {
            Some((m, c)) if *m == minute => *c,
            _ => 0,
        }
    };
    let account_key = account_rate_key(action, shop_id, actor_id);
    let shop_key = shop_rate_key(shop_id);
    if actor_id > 0
        && rate_exceeded(
            count_of(&map, &account_key),
            settings.per_minute_limit(action),
        )
    {
        return Some(GuardBlock::RateLimited {
            retry_after_secs: retry_after_secs(now),
        });
    }
    if shop_id > 0 && rate_exceeded(count_of(&map, &shop_key), settings.shop_per_minute) {
        return Some(GuardBlock::RateLimited {
            retry_after_secs: retry_after_secs(now),
        });
    }
    if actor_id > 0 && settings.per_minute_limit(action) > 0 {
        let entry = map.entry(account_key).or_insert((minute, 0));
        if entry.0 != minute {
            *entry = (minute, 0);
        }
        entry.1 += 1;
    }
    if shop_id > 0 && settings.shop_per_minute > 0 {
        let entry = map.entry(shop_key).or_insert((minute, 0));
        if entry.0 != minute {
            *entry = (minute, 0);
        }
        entry.1 += 1;
    }
    None
}

/// 调用前守卫（预算 + 限流消费）：AI 调用面在真正调模型/翻译服务
/// 前调用。预算先判（被预算拦下不消费限流名额），通过后再消费
/// 限流名额。`actor_id` 为客服账号（帮回/翻译）或买家账号
/// （接待/导购）；传 0 表示无账号维度、只判预算与店铺限流。
///
/// # Errors
/// 预算达到上限或分钟限流命中 ⇒ [`GuardBlock`]，调用方按
/// `reason_code()` / `message_zh()` 降级（置灰/提示转人工），
/// 不得继续调用模型。
pub async fn guard(
    pool: &sqlx::PgPool,
    settings: &CostSettings,
    action: GuardAction,
    shop_id: i32,
    actor_id: i32,
) -> Result<(), GuardBlock> {
    if let Some(block) = check_budget(pool, settings, shop_id).await {
        return Err(block);
    }
    if let Some(block) = try_acquire_rate(settings, action, shop_id, actor_id) {
        return Err(block);
    }
    Ok(())
}

/// status 守卫（预算 + 限流只看）：不消费名额，供 status 接口
/// 反映 budgetExceeded / rateLimited 置灰原因。
pub async fn guard_status(
    pool: &sqlx::PgPool,
    settings: &CostSettings,
    action: GuardAction,
    shop_id: i32,
    actor_id: i32,
) -> Option<GuardBlock> {
    if let Some(block) = check_budget(pool, settings, shop_id).await {
        return Some(block);
    }
    peek_rate(settings, action, shop_id, actor_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn budget_zero_means_unlimited() {
        assert!(!budget_exceeded(0, 0));
        assert!(!budget_exceeded(1_000_000, 0));
        assert!(!budget_exceeded(99, 100));
        assert!(budget_exceeded(100, 100));
        assert!(budget_exceeded(101, 100));
    }

    #[test]
    fn rate_zero_means_unlimited() {
        assert!(!rate_exceeded(1_000, 0));
        assert!(!rate_exceeded(9, 10));
        assert!(rate_exceeded(10, 10));
    }

    #[test]
    fn defaults_keep_current_behavior() {
        let s = CostSettings::default();
        // 预算默认不限（现行无上限）；限流默认对齐 v6。
        assert_eq!(s.platform_daily_tokens, 0);
        assert_eq!(s.platform_monthly_tokens, 0);
        assert_eq!(s.shop_daily_tokens, 0);
        assert_eq!(s.shop_monthly_tokens, 0);
        assert_eq!(s.suggest_per_minute, 10);
        assert_eq!(s.guide_per_minute, 10);
        assert_eq!(s.reception_per_minute, 10);
    }

    #[test]
    fn stored_value_parsing_is_lenient() {
        let s = CostSettings::from_stored_value(&json!({
        "platformDailyTokens": 5000,
        "shopMonthlyTokens": -1,
        "suggestPerMinute": 0,
        "translatePerMinute": "20",
        }));
        assert_eq!(s.platform_daily_tokens, 5000);
        assert_eq!(s.shop_monthly_tokens, 0); // 负数视为未配置
        assert_eq!(s.suggest_per_minute, 0); // 0 = 不限流，合法生效值
        assert_eq!(s.translate_per_minute, 20); // 字符串视为未配置，走默认
        assert_eq!(s.shop_per_minute, 60);
    }

    #[test]
    fn validate_allows_missing_and_zero_rejects_negative() {
        let s = CostSettings::validate_from_payload(&json!({})).unwrap();
        assert_eq!(s, CostSettings::default());
        let s = CostSettings::validate_from_payload(&json!({
        "platformMonthlyTokens": 0,
        "shopAiPerMinute": 30,
        }))
        .unwrap();
        assert_eq!(s.platform_monthly_tokens, 0);
        assert_eq!(s.shop_per_minute, 30);
        assert!(CostSettings::validate_from_payload(&json!({"shopDailyTokens": -5})).is_err());
        assert!(CostSettings::validate_from_payload(&json!({"suggestPerMinute": 1.5})).is_err());
    }

    #[test]
    fn value_roundtrip() {
        let s = CostSettings {
            platform_daily_tokens: 1,
            shop_per_minute: 7,
            ..CostSettings::default()
        };
        assert_eq!(CostSettings::from_stored_value(&s.to_value()), s);
    }

    #[test]
    fn beijing_windows_align() {
        // 1763670600 = 2025-11-21 04:30 CST。
        let (start, end) = beijing_day_window(1_763_670_600);
        assert_eq!((start, end), (1_763_654_400, 1_763_654_400 + 86_400));
        let (m_start, m_end) = beijing_month_window(1_763_670_600);
        // 2025-11-01 00:00 CST = 2025-10-31 16:00 UTC = 1761926400；
        // 2025-12-01 00:00 CST = 1764518400（11 月 30 天）。
        assert_eq!(m_start, 1_761_926_400);
        assert_eq!(m_end, 1_764_518_400);
        assert_eq!(m_end - m_start, 30 * 86_400);
    }

    #[test]
    fn beijing_month_window_crosses_year() {
        // 2025-12-31 23:00 CST = 1767193200；月窗应为 12 月整月。
        let (start, end) = beijing_month_window(1_767_193_200);
        assert_eq!(end - start, 31 * 86_400);
        // 次月窗起点与本月终点相接（2026-01-01 00:00 CST 在 end 处）。
        let (next_start, _) = beijing_month_window(end);
        assert_eq!(next_start, end);
        assert!(start < 1_767_193_200 && 1_767_193_200 < end);
    }

    #[test]
    fn civil_roundtrip() {
        for (y, m, d) in [(1970, 1, 1), (2025, 11, 21), (2024, 2, 29), (2026, 12, 31)] {
            assert_eq!(civil_from_days(days_from_civil(y, m, d)), (y, m, d));
        }
        assert_eq!(days_from_civil(1970, 1, 1), 0);
    }

    #[test]
    fn reason_codes_match_status_contract() {
        assert_eq!(
            GuardBlock::BudgetExceeded { scope: "shopDaily" }.reason_code(),
            "budgetExceeded"
        );
        assert_eq!(
            GuardBlock::RateLimited {
                retry_after_secs: 5
            }
            .reason_code(),
            "rateLimited"
        );
    }

    #[test]
    fn rate_limiter_blocks_after_limit_and_peek_does_not_consume() {
        // 用独立 shop/actor 避免与其它单测共享计数键。
        let settings = CostSettings {
            suggest_per_minute: 2,
            shop_per_minute: 0,
            ..CostSettings::default()
        };
        let (shop, actor) = (987_654, 876_543);
        assert!(peek_rate(&settings, GuardAction::Suggest, shop, actor).is_none());
        assert!(peek_rate(&settings, GuardAction::Suggest, shop, actor).is_none());
        assert!(try_acquire_rate(&settings, GuardAction::Suggest, shop, actor).is_none());
        assert!(try_acquire_rate(&settings, GuardAction::Suggest, shop, actor).is_none());
        // 第 3 次命中账号限流；peek 同步反映（status 置灰依据）。
        assert!(matches!(
            try_acquire_rate(&settings, GuardAction::Suggest, shop, actor),
            Some(GuardBlock::RateLimited { .. })
        ));
        assert!(peek_rate(&settings, GuardAction::Suggest, shop, actor).is_some());
        // 其它账号不受影响；翻译动作独立计数。
        assert!(try_acquire_rate(&settings, GuardAction::Suggest, shop, actor + 1).is_none());
        assert!(try_acquire_rate(&settings, GuardAction::Translate, shop, actor).is_none());
    }

    #[test]
    fn shop_rate_limit_covers_all_actions() {
        let settings = CostSettings {
            suggest_per_minute: 0,
            translate_per_minute: 0,
            shop_per_minute: 2,
            ..CostSettings::default()
        };
        let shop = 987_655;
        assert!(try_acquire_rate(&settings, GuardAction::Suggest, shop, 1).is_none());
        assert!(try_acquire_rate(&settings, GuardAction::Translate, shop, 2).is_none());
        assert!(try_acquire_rate(&settings, GuardAction::Suggest, shop, 3).is_some());
        // 平台面（shop_id=0）不判店铺限流。
        assert!(try_acquire_rate(&settings, GuardAction::Suggest, 0, 4).is_none());
    }
}
