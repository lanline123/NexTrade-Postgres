//! 资金日志幂等键（DB2 结构防线）。
//!
//! `user_balance_log` / `user_points_log` / `user_cash_log` /
//! `vendor_account_log` 的 `event_key` 非空部分唯一（迁移
//! `063_funds_structure_guard.sql`）。确定性业务事件（同一业务单号 +
//! 同一动作只应入账一次）必须带键：重复执行在结构层被唯一约束拒绝，
//! 代码侧以 `ON CONFLICT ... DO NOTHING` + 行数判定识别「已入账」，
//! 不误报失败、也不重复动账。人工调整等可合法重复的事件不带键
//! （`NULL` 不参与唯一）。
//!
//! 键构成口径：`{来源}:{业务单号}:{动作}`，如
//! `recharge:123:credit`、`refund:456:balance_credit`、
//! `withdraw:789:freeze`。来源/动作只用小写字母、数字与下划线；
//! 业务单号为稳定 ID（不得用时间戳/随机数，否则防不住重放）。

/// `event_key` 列宽上限（VARCHAR(191)）。
pub const EVENT_KEY_MAX_LEN: usize = 191;

/// 构造资金事件幂等键。任一段为空或含空白/冒号时返回 `None`
/// （宁可不带键，也不写一个会误撞的键）；超长时截断业务段尾部
/// 并保留来源与动作，保证同事件恒生成同键。
#[must_use]
pub fn funds_event_key(source: &str, biz_id: &str, action: &str) -> Option<String> {
    let valid = |s: &str| {
        !s.is_empty()
            && s.chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '.')
    };
    if !valid(source) || !valid(action) || biz_id.trim().is_empty() {
        return None;
    }
    // 业务段允许中文备注类标识（如赠分 desc），但去掉空白与冒号防串段。
    let biz: String = biz_id
        .chars()
        .filter(|c| !c.is_whitespace() && *c != ':')
        .collect();
    if biz.is_empty() {
        return None;
    }
    let mut key = format!("{source}:{biz}:{action}");
    if key.chars().count() > EVENT_KEY_MAX_LEN {
        let keep_biz = EVENT_KEY_MAX_LEN
            .saturating_sub(source.chars().count() + action.chars().count() + 2);
        let biz: String = biz.chars().take(keep_biz).collect();
        key = format!("{source}:{biz}:{action}");
    }
    Some(key)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_stable_key() {
        assert_eq!(
            funds_event_key("recharge", "123", "credit").as_deref(),
            Some("recharge:123:credit")
        );
        // 同事件恒同键（重放防重的前提）。
        assert_eq!(
            funds_event_key("refund", "456", "balance_credit"),
            funds_event_key("refund", "456", "balance_credit")
        );
    }

    #[test]
    fn rejects_ambiguous_segments() {
        assert_eq!(funds_event_key("", "1", "credit"), None);
        assert_eq!(funds_event_key("recharge", "", "credit"), None);
        assert_eq!(funds_event_key("recharge", "1", ""), None);
        assert_eq!(funds_event_key("re charge", "1", "credit"), None);
        assert_eq!(funds_event_key("recharge", "1", "cre:dit"), None);
        assert_eq!(funds_event_key("recharge", " : ", "credit"), None);
    }

    #[test]
    fn biz_segment_strips_space_and_colon() {
        assert_eq!(
            funds_event_key("points", "order 9:赠分", "grant").as_deref(),
            Some("points:order9赠分:grant")
        );
    }

    #[test]
    fn long_key_truncated_within_column() {
        let biz = "x".repeat(500);
        let key = funds_event_key("settlement", &biz, "commission").unwrap();
        assert!(key.chars().count() <= EVENT_KEY_MAX_LEN);
        assert!(key.starts_with("settlement:"));
        assert!(key.ends_with(":commission"));
    }
}
