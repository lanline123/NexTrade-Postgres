//! 管理员与会员双因素认证 TOTP（原版有 · v6.0.1）。
//!
//! 对照 v6 `service/security/twofactor/*` 同口径移植：
//! - 双主体 ADMIN(1) / USER(2)，双开关 `adminTwoFactorEnabled` /
//!   `userTwoFactorEnabled`（config 表，默认关）；无强制绑定——开关开启
//!   且账号已绑定时登录才要求第二步，用户自愿绑定。
//! - RFC 6238：30 秒步长、6 位、HmacSHA1，前后各允许一个时间步；
//!   成功使用的时间步落库（`last_used_step`）防重放。
//! - 备用码 10 个、`XXXXX-XXXXX`（易读字母表），只存 HMAC-SHA256
//!   摘要、一次性消费，明文仅生成时返回；重新生成需动态码且整批替换。
//! - 登录 ticket（5 分钟、256 位随机）、setup 待确认（30 分钟，重复
//!   进入复用同一密钥）、step-up 凭证（5 分钟、单次消费、请求头
//!   `X-Two-Factor-Token`）与失败限流（5 次 / 15 分钟锁定，成功不清零）
//!   均走仓内 `CacheService`（Redis / 内存降级），键名与 v6 一致。
//! - 验证器密钥 AES-256-GCM 加密存储，复用仓内既有加密口径
//!   `ai::vault`（主密钥 `NEXTTRADE_AI_MASTER_KEY`，Base64 32 字节）；
//!   备用码摘要子密钥按 v6 派生口径由同一主密钥 HMAC 派生。主密钥
//!   未配置时所有双因素入口拒绝（不阻止启动、不回落明文）。
//!
//! 与 v6 的已知差异（仓内无对应设施，见 REPORT）：无 Redis 会话注册表
//! 与 authVersion——绑定/解绑/重置后以缓存版本号使既有 ticket /
//! step-up / setup 凭证失效，已签发 JWT 在 TTL 内仍有效（与仓内一切
//! JWT 方案的残留窗口一致）。

use std::sync::Arc;

use hmac::{Hmac, Mac};
use rand::{Rng, RngCore};
use serde::{Deserialize, Serialize};
use sha1::Sha1;

use nextrade_common::utils::now_seconds;
use nextrade_core::{Error, Result};
use nextrade_infrastructure::cache::{get_cache, CacheService};
use nextrade_infrastructure::db::Repositories;
use nextrade_security::verify_password;

use crate::ai::vault;

/// step-up 凭证请求头（与 v6 前端契约一致）。
pub const STEP_UP_HEADER: &str = "x-two-factor-token";
/// 敏感操作需要二次验证的业务码（v6 `HttpStatus.TWO_FACTOR_REQUIRED`）。
pub const TWO_FACTOR_REQUIRED_CODE: i32 = 5010;

const SETUP_TTL_SECS: u64 = 30 * 60;
const LOGIN_TICKET_TTL_SECS: u64 = 5 * 60;
const STEP_UP_TTL_SECS: u64 = 5 * 60;
const IDENTITY_CODE_TTL_SECS: u64 = 5 * 60;
const FAILURE_WINDOW_SECS: u64 = 15 * 60;
const MAX_FAILURES: i64 = 5;
const BACKUP_CODE_COUNT: usize = 10;
const BACKUP_ALPHABET: &[u8] = b"ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/// 双因素账号类型（落库编码与 v6 一致：1-管理员 2-会员）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum OwnerType {
    Admin,
    User,
}

impl OwnerType {
    #[must_use]
    pub fn code(self) -> i16 {
        match self {
            Self::Admin => 1,
            Self::User => 2,
        }
    }

    fn key_name(self) -> &'static str {
        match self {
            Self::Admin => "ADMIN",
            Self::User => "USER",
        }
    }

    fn switch_code(self) -> &'static str {
        match self {
            Self::Admin => "adminTwoFactorEnabled",
            Self::User => "userTwoFactorEnabled",
        }
    }
}

/// 验证码类型（契约只接受 `totp` / `backup`；缺省按动态码）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CodeType {
    Totp,
    Backup,
}

impl CodeType {
    pub fn parse(value: Option<&str>) -> Result<Self> {
        match value.map(str::trim) {
            None | Some("" | "totp") => Ok(Self::Totp),
            Some("backup") => Ok(Self::Backup),
            Some(_) => Err(biz("验证码类型错误")),
        }
    }
}

fn biz(msg: &str) -> Error {
    Error::biz(400, msg.to_string())
}

fn now() -> i64 {
    nextrade_core::time::now_seconds()
}

// ————————————————————— 纯函数：Base32 / TOTP / 备用码 —————————————————————

const BASE32_ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/// RFC 4648 Base32 编码（无填充；20 字节密钥恰为 32 字符）。
#[must_use]
pub fn base32_encode(data: &[u8]) -> String {
    let mut out = String::with_capacity(data.len().div_ceil(5) * 8);
    for chunk in data.chunks(5) {
        let mut buf = [0u8; 5];
        buf[..chunk.len()].copy_from_slice(chunk);
        let n = u64::from_be_bytes([0, 0, 0, buf[0], buf[1], buf[2], buf[3], buf[4]]);
        let chars = match chunk.len() {
            1 => 2,
            2 => 4,
            3 => 5,
            4 => 7,
            _ => 8,
        };
        for i in 0..chars {
            let shift = 35 - 5 * i;
            out.push(BASE32_ALPHABET[((n >> shift) & 31) as usize] as char);
        }
    }
    out
}

/// RFC 4648 Base32 解码（容忍小写、空格与 `=` 填充；非法字符返回 None）。
#[must_use]
pub fn base32_decode(text: &str) -> Option<Vec<u8>> {
    let mut acc: u64 = 0;
    let mut bits: u32 = 0;
    let mut out = Vec::new();
    for ch in text.chars() {
        if ch == '=' || ch.is_whitespace() {
            continue;
        }
        let value = match ch.to_ascii_uppercase() {
            c @ 'A'..='Z' => u64::from(c as u8 - b'A'),
            c @ '2'..='7' => u64::from(c as u8 - b'2' + 26),
            _ => return None,
        };
        acc = (acc << 5) | value;
        bits += 5;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
        }
    }
    Some(out)
}

/// 生成验证器密钥：20 字节随机 → Base32（与 v6 一致）。
#[must_use]
pub fn generate_secret() -> String {
    let mut bytes = [0u8; 20];
    rand::thread_rng().fill_bytes(&mut bytes);
    base32_encode(&bytes)
}

/// 时间步（30 秒）。
#[must_use]
pub fn totp_step(epoch_second: i64) -> i64 {
    epoch_second.div_euclid(30)
}

/// RFC 6238 动态码（6 位、HmacSHA1）。密钥非法时返回 None。
#[must_use]
pub fn totp_code(secret_base32: &str, epoch_second: i64) -> Option<String> {
    let key = base32_decode(secret_base32)?;
    if key.is_empty() {
        return None;
    }
    let mut mac = Hmac::<Sha1>::new_from_slice(&key).ok()?;
    mac.update(&totp_step(epoch_second).to_be_bytes());
    let hash = mac.finalize().into_bytes();
    let offset = usize::from(hash[hash.len() - 1] & 0x0f);
    let value = u32::from_be_bytes([
        hash[offset] & 0x7f,
        hash[offset + 1],
        hash[offset + 2],
        hash[offset + 3],
    ]);
    Some(format!("{:06}", value % 1_000_000))
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// 校验动态码并返回命中的时间步（当前步优先，前后各允许一步）。
#[must_use]
pub fn match_totp_step(secret_base32: &str, code: &str, epoch_second: i64) -> Option<i64> {
    if code.len() != 6 || !code.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let current = totp_step(epoch_second);
    for offset in [0i64, -1, 1] {
        let step = current + offset;
        if step < 0 {
            continue;
        }
        if let Some(expected) = totp_code(secret_base32, step * 30) {
            if constant_time_eq(code.as_bytes(), expected.as_bytes()) {
                return Some(step);
            }
        }
    }
    None
}

/// otpauth URI（验证器扫码绑定；参数与 v6 一致）。
#[must_use]
pub fn otpauth_uri(issuer: &str, account: &str, secret: &str) -> String {
    format!(
        "otpauth://totp/{}:{}?secret={}&issuer={}&algorithm=SHA1&digits=6&period=30",
        percent_encode(issuer),
        percent_encode(account),
        percent_encode(secret),
        percent_encode(issuer),
    )
}

fn percent_encode(value: &str) -> String {
    let mut out = String::new();
    for byte in value.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'*' => {
                out.push(byte as char);
            }
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

/// 生成 10 个一次性备用码（`XXXXX-XXXXX`，字母表去易混字符，与 v6 一致）。
#[must_use]
pub fn generate_backup_codes() -> Vec<String> {
    let mut codes: Vec<String> = Vec::with_capacity(BACKUP_CODE_COUNT);
    let mut rng = rand::thread_rng();
    while codes.len() < BACKUP_CODE_COUNT {
        let mut code = String::with_capacity(11);
        for i in 0..10 {
            if i == 5 {
                code.push('-');
            }
            // 拒绝采样避免取模偏差（字母表长 31）。
            let idx = loop {
                let mut byte = [0u8; 1];
                rng.fill_bytes(&mut byte);
                if byte[0] < 248 {
                    break usize::from(byte[0]) % BACKUP_ALPHABET.len();
                }
            };
            code.push(BACKUP_ALPHABET[idx] as char);
        }
        if !codes.contains(&code) {
            codes.push(code);
        }
    }
    codes
}

/// 备用码规范化：大写、去空白与连字符；格式非法返回 None。
#[must_use]
pub fn normalize_backup_code(code: &str) -> Option<String> {
    let normalized: String = code
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .map(|c| c.to_ascii_uppercase())
        .collect();
    if normalized.len() == 10
        && normalized
            .bytes()
            .all(|b| BACKUP_ALPHABET.contains(&b))
    {
        Some(normalized)
    } else {
        None
    }
}

/// 备用码摘要（HMAC-SHA256，子密钥由 vault 主密钥按 `backup-code` 派生）。
pub fn hash_backup_code(code: &str) -> Result<String> {
    let normalized = normalize_backup_code(code).ok_or_else(|| biz("备用码格式错误"))?;
    vault::hmac_sha256_hex("backup-code", &normalized)
        .map_err(|_| biz("双因素验证密钥未配置或无效，请联系管理员"))
}

fn random_token() -> String {
    use base64::Engine as _;
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes)
}

fn mask_mobile(mobile: &str) -> String {
    let chars: Vec<char> = mobile.chars().collect();
    if chars.len() < 7 {
        return "****".to_string();
    }
    let head: String = chars[..3].iter().collect();
    let tail: String = chars[chars.len() - 4..].iter().collect();
    format!("{head}****{tail}")
}

// ————————————————————— 对外结构 —————————————————————

/// 绑定状态（字段名与 v6 `TwoFactorStatus` 一致）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TwoFactorStatus {
    pub feature_enabled: bool,
    pub bound: bool,
    pub bind_time: Option<i64>,
    pub backup_code_remaining: i64,
    /// 会员可用身份确认方式（password/mobile/email）；管理员为空。
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub identity_methods: Vec<String>,
}

/// 绑定第一步结果（密钥仅本次返回，关闭页面即应清空；二维码本地生成）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TwoFactorSetup {
    pub setup_token: String,
    pub secret: String,
    pub otpauth_uri: String,
    /// otpauth URI 的二维码 PNG data URL（服务端本地生成，不经第三方）。
    pub qr_code: String,
    pub expires_in: u64,
}

/// 登录第二步票据内容（缓存内，不直接下发）。
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginTicket {
    pub owner_type: OwnerType,
    pub owner_id: i32,
    pub username: String,
    pub login_type: String,
    pub version: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct PendingSetup {
    token: String,
    cipher: String,
    version: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StepUpGrant {
    owner_type: OwnerType,
    owner_id: i32,
    version: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct IdentityCode {
    target: String,
    code: String,
    version: i64,
}

struct Binding {
    id: i64,
    secret_cipher: String,
    backup_batch: i32,
}

/// 双因素服务。构造廉价（仅持有仓储 Arc），handler / 登录链按需构造；
/// 缓存走全局 `CacheService`（与账号安全锁定同一实例口径）。
pub struct TwoFactorService {
    repos: Arc<Repositories>,
    cache: CacheService,
}

impl TwoFactorService {
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self {
            repos,
            cache: get_cache().clone(),
        }
    }

    fn configured() -> Result<()> {
        if vault::is_configured() {
            Ok(())
        } else {
            Err(biz("双因素验证密钥未配置或无效，请联系管理员"))
        }
    }

    // ————————————————— 开关 —————————————————

    /// 某主体开关是否开启（配置缺失/读失败一律按关，与 v6 一致）。
    pub async fn switch_enabled(&self, owner: OwnerType) -> bool {
        match self
            .repos
            .system
            .config_basic
            .find_by_code(owner.switch_code())
            .await
        {
            Ok(value) => value.as_deref() == Some("1"),
            Err(e) => {
                tracing::warn!("读取双因素开关失败，按关闭处理: {e}");
                false
            }
        }
    }

    /// 双开关现状（管理员 / 会员）。
    pub async fn switches(&self) -> (bool, bool) {
        (
            self.switch_enabled(OwnerType::Admin).await,
            self.switch_enabled(OwnerType::User).await,
        )
    }

    /// 保存双开关。关闭任一开关前验证操作人（v6
    /// `TwoFactorSwitchChangeGuard`：操作人已绑定须验动态/备用码，
    /// 未绑定须验登录密码）；未提交的开关保持原值。返回变更日志文案。
    pub async fn save_switches(
        &self,
        operator_admin_id: i32,
        admin_enabled: Option<bool>,
        user_enabled: Option<bool>,
        code: Option<&str>,
        code_type: Option<&str>,
        pwd: Option<&str>,
    ) -> Result<Vec<String>> {
        let (cur_admin, cur_user) = self.switches().await;
        let closing = (cur_admin && admin_enabled == Some(false))
            || (cur_user && user_enabled == Some(false));
        if closing {
            if self.find_binding(OwnerType::Admin, operator_admin_id).await?.is_some() {
                let code = code.filter(|c| !c.trim().is_empty())
                    .ok_or_else(|| biz("请提供两步验证码"))?;
                self.verify(OwnerType::Admin, operator_admin_id, code, CodeType::parse(code_type)?)
                    .await?;
            } else {
                let pwd = pwd.filter(|p| !p.is_empty())
                    .ok_or_else(|| biz("请提供当前登录密码"))?;
                let operator = self
                    .repos
                    .identity
                    .auth
                    .find_by_id(operator_admin_id)
                    .await?
                    .ok_or_else(|| biz("管理员不存在"))?;
                self.check_identity_allowed(OwnerType::Admin, operator_admin_id).await?;
                if !verify_password(pwd, &operator.password)? {
                    self.record_failure(OwnerType::Admin, operator_admin_id).await;
                    return Err(biz("密码错误"));
                }
            }
        }
        let mut logs = Vec::new();
        for (owner, next, current, label) in [
            (OwnerType::Admin, admin_enabled, cur_admin, "管理员"),
            (OwnerType::User, user_enabled, cur_user, "用户"),
        ] {
            if let Some(next) = next {
                if next != current {
                    self.write_switch(owner, next, operator_admin_id).await?;
                    logs.push(format!("{}{}双因素验证", if next { "开启" } else { "关闭" }, label));
                }
            }
        }
        Ok(logs)
    }

    async fn write_switch(&self, owner: OwnerType, enabled: bool, operator_id: i32) -> Result<()> {
        let value = if enabled { "1" } else { "0" };
        let ts = now();
        // 先逻辑删除旧行再插入（config 表既有保存口径），单事务完成。
        let mut tx = self.repos.pool.begin().await.map_err(db_err)?;
        sqlx::query("UPDATE config SET is_del = 1 WHERE biz_code = $1 AND is_del = 0")
            .bind(owner.switch_code())
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
        sqlx::query(
            "INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name, \
             update_time, update_by_id, update_by_name, is_del) \
             VALUES ($1, $2, $3, $4, '', $3, $4, '', 0)",
        )
        .bind(owner.switch_code())
        .bind(value)
        .bind(ts)
        .bind(operator_id)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
        tx.commit().await.map_err(db_err)?;
        Ok(())
    }

    // ————————————————— 状态 / 绑定查询 —————————————————

    async fn find_binding(&self, owner: OwnerType, owner_id: i32) -> Result<Option<Binding>> {
        let row: Option<(i64, String, i32)> = sqlx::query_as(
            "SELECT id, secret_cipher, backup_batch FROM two_factor_auth \
             WHERE owner_type = $1 AND owner_id = $2",
        )
        .bind(owner.code())
        .bind(owner_id)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(db_err)?;
        Ok(row.map(|(id, secret_cipher, backup_batch)| Binding {
            id,
            secret_cipher,
            backup_batch,
        }))
    }

    /// 登录是否要求第二步：开关开启且已绑定（无强制绑定）。
    pub async fn is_required(&self, owner: OwnerType, owner_id: i32) -> bool {
        if !self.switch_enabled(owner).await {
            return false;
        }
        match self.find_binding(owner, owner_id).await {
            Ok(binding) => binding.is_some(),
            Err(e) => {
                // 绑定表不可用（如迁移未执行）时按未绑定处理并告警，
                // 不把全体用户锁在登录门外；开关默认关时根本不会走到这里。
                tracing::warn!("查询双因素绑定失败，按未绑定处理: {e}");
                false
            }
        }
    }

    pub async fn status(&self, owner: OwnerType, owner_id: i32) -> Result<TwoFactorStatus> {
        let feature_enabled = self.switch_enabled(owner).await;
        let row: Option<(i64, i64, i32)> = sqlx::query_as(
            "SELECT id, bind_time, backup_batch FROM two_factor_auth \
             WHERE owner_type = $1 AND owner_id = $2",
        )
        .bind(owner.code())
        .bind(owner_id)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(db_err)?;
        let (bound, bind_time, remaining) = match row {
            Some((auth_id, bind_time, batch)) => {
                let remaining: i64 = sqlx::query_scalar(
                    "SELECT COUNT(*) FROM two_factor_backup_code \
                     WHERE auth_id = $1 AND batch_no = $2 AND used_time = 0",
                )
                .bind(auth_id)
                .bind(batch)
                .fetch_one(&self.repos.pool)
                .await
                .map_err(db_err)?;
                (true, Some(bind_time), remaining)
            }
            None => (false, None, 0),
        };
        Ok(TwoFactorStatus {
            feature_enabled,
            bound,
            bind_time,
            backup_code_remaining: remaining,
            identity_methods: Vec::new(),
        })
    }

    /// 会员状态（含可用身份确认方式，目标只能取账号库中已有信息）。
    pub async fn user_status(&self, user_id: i32) -> Result<TwoFactorStatus> {
        let user = self.load_user(user_id).await?;
        let mut status = self.status(OwnerType::User, user_id).await?;
        let mut methods = vec!["password".to_string()];
        if !user.mobile.trim().is_empty() {
            methods.push("mobile".to_string());
        }
        if user.email_validated == 1 && !user.email.trim().is_empty() {
            methods.push("email".to_string());
        }
        status.identity_methods = methods;
        Ok(status)
    }

    async fn load_user(&self, user_id: i32) -> Result<nextrade_core::entities::User> {
        self.repos
            .member
            .user
            .find_by_id(user_id)
            .await?
            .ok_or_else(|| biz("会员不存在"))
    }

    async fn shop_name(&self) -> String {
        match self.repos.system.config_basic.find_by_code("shopName").await {
            Ok(Some(name)) if !name.trim().is_empty() => name,
            _ => "Tigshop".to_string(),
        }
    }
}

fn db_err(e: sqlx::Error) -> Error {
    Error::Database(e.to_string())
}

impl TwoFactorService {
    // ————————————————— 版本号 / 失败限流 —————————————————

    fn version_key(owner: OwnerType, owner_id: i32) -> String {
        format!("two_factor:version:{}:{}", owner.key_name(), owner_id)
    }

    async fn current_version(&self, owner: OwnerType, owner_id: i32) -> i64 {
        match self.cache.get_str(&Self::version_key(owner, owner_id)).await {
            Ok(Some(raw)) => raw.parse().unwrap_or(0),
            _ => 0,
        }
    }

    /// 绑定变更后升版本：既有 setup / ticket / step-up 凭证随之失效。
    async fn bump_version(&self, owner: OwnerType, owner_id: i32) {
        if let Err(e) = self.cache.incr(&Self::version_key(owner, owner_id), 0).await {
            tracing::warn!("双因素版本号递增失败: {e}");
        }
    }

    fn failure_key(owner: OwnerType, owner_id: i32) -> String {
        format!("two_factor:failure:{}:{}", owner.key_name(), owner_id)
    }

    async fn check_locked(&self, owner: OwnerType, owner_id: i32) -> Result<()> {
        let lock_key = format!("{}:lock", Self::failure_key(owner, owner_id));
        if matches!(self.cache.get_str(&lock_key).await, Ok(Some(_))) {
            return Err(biz("验证失败次数过多，请15分钟后重试"));
        }
        Ok(())
    }

    /// 身份确认（密码/渠道码）与动态码共用同一账号锁。
    pub async fn check_identity_allowed(&self, owner: OwnerType, owner_id: i32) -> Result<()> {
        self.check_locked(owner, owner_id).await
    }

    /// 记录一次失败：窗口内累计达 5 次锁定 15 分钟；成功不清零（防交替试探）。
    pub async fn record_failure(&self, owner: OwnerType, owner_id: i32) {
        let key = Self::failure_key(owner, owner_id);
        match self.cache.incr(&key, FAILURE_WINDOW_SECS).await {
            Ok(count) if count >= MAX_FAILURES => {
                let _ = self
                    .cache
                    .set_str(&format!("{key}:lock"), "1", FAILURE_WINDOW_SECS)
                    .await;
            }
            Ok(_) => {}
            Err(e) => tracing::warn!("双因素失败计数写入失败: {e}"),
        }
    }

    async fn failed<T>(&self, owner: OwnerType, owner_id: i32, msg: &str) -> Result<T> {
        self.record_failure(owner, owner_id).await;
        Err(biz(msg))
    }

    // ————————————————— 密钥加解密（vault 口径） —————————————————

    fn encrypt_secret(secret: &str) -> Result<String> {
        let (cipher, nonce) = vault::encrypt(secret)
            .map_err(|_| biz("双因素验证密钥未配置或无效，请联系管理员"))?;
        Ok(format!("v1:{nonce}:{cipher}"))
    }

    fn decrypt_secret(packed: &str) -> Result<String> {
        let mut parts = packed.splitn(3, ':');
        let (Some("v1"), Some(nonce), Some(cipher)) = (parts.next(), parts.next(), parts.next())
        else {
            return Err(biz("双因素验证密钥解密失败，请联系管理员"));
        };
        vault::decrypt(cipher, nonce)
            .map_err(|_| biz("双因素验证密钥解密失败，请联系管理员"))
    }

    // ————————————————— 绑定：setup / enable —————————————————

    /// 管理员绑定第一步：先验登录密码（与 v6 一致，管理员无渠道码路径）。
    pub async fn setup_admin(&self, admin_id: i32, pwd: Option<&str>) -> Result<TwoFactorSetup> {
        self.check_locked(OwnerType::Admin, admin_id).await?;
        let admin = self
            .repos
            .identity
            .auth
            .find_by_id(admin_id)
            .await?
            .ok_or_else(|| biz("管理员不存在"))?;
        self.confirm_pwd(OwnerType::Admin, admin_id, pwd, &admin.password).await?;
        let issuer = format!("{}后台", self.shop_name().await);
        self.setup(OwnerType::Admin, admin_id, &issuer, &admin.username).await
    }

    /// 会员绑定第一步：密码或已绑定渠道（手机/已验证邮箱）验证码二选一。
    pub async fn setup_user(
        &self,
        user_id: i32,
        pwd: Option<&str>,
        channel: Option<&str>,
        verify_code: Option<&str>,
    ) -> Result<TwoFactorSetup> {
        self.check_locked(OwnerType::User, user_id).await?;
        let user = self.load_user(user_id).await?;
        match channel.filter(|c| !c.trim().is_empty()) {
            Some(channel) => {
                let target = Self::identity_target(&user, channel)?;
                self.verify_identity_code(user_id, channel, &target, verify_code).await?;
            }
            None => self.confirm_pwd(OwnerType::User, user_id, pwd, &user.password).await?,
        }
        let account = if user.mobile.trim().is_empty() {
            user.username.clone()
        } else {
            mask_mobile(user.mobile.trim())
        };
        let issuer = self.shop_name().await;
        self.setup(OwnerType::User, user_id, &issuer, &account).await
    }

    async fn confirm_pwd(
        &self,
        owner: OwnerType,
        owner_id: i32,
        pwd: Option<&str>,
        stored_hash: &str,
    ) -> Result<()> {
        let ok = match pwd.filter(|p| !p.is_empty()) {
            Some(pwd) => verify_password(pwd, stored_hash)?,
            None => false,
        };
        if ok {
            Ok(())
        } else {
            self.failed(owner, owner_id, "密码错误").await
        }
    }

    fn identity_target(user: &nextrade_core::entities::User, channel: &str) -> Result<String> {
        match channel {
            "mobile" if !user.mobile.trim().is_empty() => Ok(user.mobile.trim().to_string()),
            "email" if user.email_validated == 1 && user.email.contains('@') => {
                Ok(user.email.trim().to_string())
            }
            _ => Err(biz("该身份确认方式不可用")),
        }
    }

    /// 发送会员身份确认码（只能发给账号库中已有渠道；1 分钟限发一次）。
    pub async fn send_user_code(&self, user_id: i32, channel: &str) -> Result<()> {
        let user = self.load_user(user_id).await?;
        let target = Self::identity_target(&user, channel)?;
        if !self.switch_enabled(OwnerType::User).await {
            return Err(biz("两步验证未开启"));
        }
        let reserve_key = format!("two_factor:identity_send:USER:{user_id}");
        if !self.cache.set_if_absent(&reserve_key, "1", 60).await? {
            return Err(biz("发送过于频繁，请稍后重试"));
        }
        let code = format!("{:06}", rand::thread_rng().gen_range(0..1_000_000u32));
        let send_result = if channel == "mobile" {
            crate::system::notify::send_sms_code(&self.repos, &target, &code).await
        } else {
            crate::system::notify::send_email_code(&self.repos, &target, "验证码", &code).await
        };
        if let Err(e) = send_result {
            let _ = self.cache.del(&reserve_key).await;
            return Err(e);
        }
        let payload = IdentityCode {
            target,
            code,
            version: self.current_version(OwnerType::User, user_id).await,
        };
        self.cache
            .set_json(
                &format!("two_factor:identity:USER:{user_id}:{channel}"),
                &payload,
                IDENTITY_CODE_TTL_SECS,
            )
            .await?;
        Ok(())
    }

    async fn verify_identity_code(
        &self,
        user_id: i32,
        channel: &str,
        target: &str,
        code: Option<&str>,
    ) -> Result<()> {
        self.check_locked(OwnerType::User, user_id).await?;
        let key = format!("two_factor:identity:USER:{user_id}:{channel}");
        let raw = self.cache.get_str(&key).await?;
        let Some(raw) = raw else {
            return self.failed(OwnerType::User, user_id, "验证码错误或已过期").await;
        };
        let parsed: std::result::Result<IdentityCode, _> = serde_json::from_str(&raw);
        let ok = match (&parsed, code) {
            (Ok(identity), Some(code)) => {
                identity.target == target
                    && constant_time_eq(identity.code.as_bytes(), code.trim().as_bytes())
                    && identity.version == self.current_version(OwnerType::User, user_id).await
            }
            _ => false,
        };
        if !ok {
            return self.failed(OwnerType::User, user_id, "验证码错误或已过期").await;
        }
        // 一次性消费：值相等才删除，并发同码只允许一个成功。
        if !self.cache.del_if_eq(&key, &raw).await? {
            return Err(biz("凭证已失效或已使用"));
        }
        Ok(())
    }

    /// 生成（或复用）待确认密钥。重复进入绑定页沿用同一份，避免验证器
    /// 中扫出多个同名但只有最后一个可用的条目（与 v6 一致）。
    async fn setup(
        &self,
        owner: OwnerType,
        owner_id: i32,
        issuer: &str,
        account: &str,
    ) -> Result<TwoFactorSetup> {
        Self::configured()?;
        if !self.switch_enabled(owner).await {
            return Err(biz("两步验证未开启"));
        }
        if self.find_binding(owner, owner_id).await?.is_some() {
            return Err(biz("已绑定两步验证"));
        }
        let key = format!("two_factor:setup:{}:{}", owner.key_name(), owner_id);
        let version = self.current_version(owner, owner_id).await;
        for _ in 0..2 {
            let raw = self.cache.get_str(&key).await?;
            if let Some(raw) = &raw {
                if let Ok(pending) = serde_json::from_str::<PendingSetup>(raw) {
                    if pending.version == version {
                        if let Ok(secret) = Self::decrypt_secret(&pending.cipher) {
                            // 记录仍是刚读到的那份时续期并复用。
                            if self.cache.get_str(&key).await?.as_deref() == Some(raw.as_str()) {
                                self.cache.set_str(&key, raw, SETUP_TTL_SECS).await?;
                                return Ok(Self::setup_vo(&pending.token, &secret, issuer, account));
                            }
                            continue;
                        }
                    }
                }
                // 版本已变或内容不可用的旧记录作废（只删刚读到的那份）。
                let _ = self.cache.del_if_eq(&key, raw).await;
            }
            let token = random_token();
            let secret = generate_secret();
            let pending = PendingSetup {
                token: token.clone(),
                cipher: Self::encrypt_secret(&secret)?,
                version,
            };
            let payload = serde_json::to_string(&pending)
                .map_err(|e| Error::Internal(e.to_string()))?;
            if self.cache.set_if_absent(&key, &payload, SETUP_TTL_SECS).await? {
                return Ok(Self::setup_vo(&token, &secret, issuer, account));
            }
        }
        Err(biz("操作冲突，请重试"))
    }

    fn setup_vo(token: &str, secret: &str, issuer: &str, account: &str) -> TwoFactorSetup {
        let uri = otpauth_uri(issuer, account, secret);
        let qr_code = crate::system::util::generate_qr_code_base64(&uri).unwrap_or_default();
        TwoFactorSetup {
            setup_token: token.to_string(),
            secret: secret.to_string(),
            otpauth_uri: uri,
            qr_code,
            expires_in: SETUP_TTL_SECS,
        }
    }

    /// 确认绑定：校验 setup 凭证 + 动态码，落库并返回 10 个备用码明文。
    pub async fn enable(
        &self,
        owner: OwnerType,
        owner_id: i32,
        setup_token: &str,
        code: &str,
    ) -> Result<Vec<String>> {
        Self::configured()?;
        self.check_locked(owner, owner_id).await?;
        if !self.switch_enabled(owner).await {
            return Err(biz("两步验证未开启"));
        }
        let key = format!("two_factor:setup:{}:{}", owner.key_name(), owner_id);
        let raw = self.cache.get_str(&key).await?;
        // 二维码过期不计失败次数（setupToken 为 256 位随机值无法猜测）。
        let Some(raw) = raw else {
            return Err(biz("二维码已过期，请刷新页面重新扫码"));
        };
        let pending: PendingSetup = serde_json::from_str(&raw)
            .map_err(|_| biz("二维码已失效，请刷新页面重新扫码"))?;
        if pending.token != setup_token
            || pending.version != self.current_version(owner, owner_id).await
        {
            return Err(biz("二维码已失效，请刷新页面重新扫码"));
        }
        let secret = Self::decrypt_secret(&pending.cipher)?;
        let Some(step) = match_totp_step(&secret, code.trim(), now()) else {
            return self.failed(owner, owner_id, "验证码错误").await;
        };
        if !self.cache.del_if_eq(&key, &raw).await? {
            return Err(biz("凭证已失效或已使用"));
        }
        let codes = generate_backup_codes();
        let hashes: Vec<String> = codes.iter().map(|c| hash_backup_code(c)).collect::<Result<_>>()?;
        let ts = now();
        let mut tx = self.repos.pool.begin().await.map_err(db_err)?;
        let inserted: Option<(i64,)> = sqlx::query_as(
            "INSERT INTO two_factor_auth \
             (owner_type, owner_id, secret_cipher, last_used_step, backup_batch, bind_time, update_time) \
             VALUES ($1, $2, $3, $4, 1, $5, $5) \
             ON CONFLICT (owner_type, owner_id) DO NOTHING RETURNING id",
        )
        .bind(owner.code())
        .bind(owner_id)
        .bind(&pending.cipher)
        .bind(step)
        .bind(ts)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db_err)?;
        let Some((auth_id,)) = inserted else {
            return Err(biz("已绑定两步验证"));
        };
        for hash in &hashes {
            sqlx::query(
                "INSERT INTO two_factor_backup_code (auth_id, batch_no, code_hash, used_time, create_time) \
                 VALUES ($1, 1, $2, 0, $3)",
            )
            .bind(auth_id)
            .bind(hash)
            .bind(ts)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
        }
        tx.commit().await.map_err(db_err)?;
        self.bump_version(owner, owner_id).await;
        Ok(codes)
    }
}

impl TwoFactorService {
    // ————————————————— 校验 / 重新生成 / 解绑 / 重置 —————————————————

    /// 校验动态码或备用码（防重放 / 一次性消费；失败计入账号限流）。
    pub async fn verify(
        &self,
        owner: OwnerType,
        owner_id: i32,
        code: &str,
        code_type: CodeType,
    ) -> Result<()> {
        Self::configured()?;
        self.check_locked(owner, owner_id).await?;
        let binding = self
            .find_binding(owner, owner_id)
            .await?
            .ok_or_else(|| biz("尚未绑定两步验证"))?;
        match code_type {
            CodeType::Totp => {
                let secret = Self::decrypt_secret(&binding.secret_cipher)?;
                let Some(step) = match_totp_step(&secret, code.trim(), now()) else {
                    return self.failed(owner, owner_id, "验证码错误").await;
                };
                // 原子推进已用时间步：同一步验证码只能成功一次。
                let advanced = sqlx::query(
                    "UPDATE two_factor_auth SET last_used_step = $1, update_time = $2 \
                     WHERE id = $3 AND last_used_step < $1",
                )
                .bind(step)
                .bind(now())
                .bind(binding.id)
                .execute(&self.repos.pool)
                .await
                .map_err(db_err)?;
                if advanced.rows_affected() == 0 {
                    return self.failed(owner, owner_id, "验证码已使用，请等待下一个").await;
                }
            }
            CodeType::Backup => {
                let hash = match hash_backup_code(code) {
                    Ok(hash) => hash,
                    Err(_) => return self.failed(owner, owner_id, "备用码错误").await,
                };
                let consumed = sqlx::query(
                    "UPDATE two_factor_backup_code SET used_time = $1 \
                     WHERE auth_id = $2 AND batch_no = $3 AND code_hash = $4 AND used_time = 0",
                )
                .bind(now())
                .bind(binding.id)
                .bind(binding.backup_batch)
                .bind(&hash)
                .execute(&self.repos.pool)
                .await
                .map_err(db_err)?;
                if consumed.rows_affected() == 0 {
                    return self.failed(owner, owner_id, "备用码错误或已使用").await;
                }
            }
        }
        Ok(())
    }

    /// 重新生成备用码（仅动态码可验，整批替换，旧码立即失效）。
    pub async fn regenerate(
        &self,
        owner: OwnerType,
        owner_id: i32,
        code: &str,
    ) -> Result<Vec<String>> {
        let binding = self
            .find_binding(owner, owner_id)
            .await?
            .ok_or_else(|| biz("尚未绑定两步验证"))?;
        self.verify(owner, owner_id, code, CodeType::Totp).await?;
        let codes = generate_backup_codes();
        let hashes: Vec<String> = codes.iter().map(|c| hash_backup_code(c)).collect::<Result<_>>()?;
        let ts = now();
        let mut tx = self.repos.pool.begin().await.map_err(db_err)?;
        let next_batch = binding.backup_batch + 1;
        let updated = sqlx::query(
            "UPDATE two_factor_auth SET backup_batch = $1, update_time = $2 \
             WHERE id = $3 AND backup_batch = $4",
        )
        .bind(next_batch)
        .bind(ts)
        .bind(binding.id)
        .bind(binding.backup_batch)
        .execute(&mut *tx)
        .await
        .map_err(db_err)?;
        if updated.rows_affected() == 0 {
            return Err(biz("操作冲突，请重试"));
        }
        sqlx::query("DELETE FROM two_factor_backup_code WHERE auth_id = $1")
            .bind(binding.id)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
        for hash in &hashes {
            sqlx::query(
                "INSERT INTO two_factor_backup_code (auth_id, batch_no, code_hash, used_time, create_time) \
                 VALUES ($1, $2, $3, 0, $4)",
            )
            .bind(binding.id)
            .bind(next_batch)
            .bind(hash)
            .bind(ts)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
        }
        tx.commit().await.map_err(db_err)?;
        self.bump_version(owner, owner_id).await;
        Ok(codes)
    }

    /// 解绑（动态码或备用码均可）。
    pub async fn disable(
        &self,
        owner: OwnerType,
        owner_id: i32,
        code: &str,
        code_type: CodeType,
    ) -> Result<()> {
        let binding = self
            .find_binding(owner, owner_id)
            .await?
            .ok_or_else(|| biz("尚未绑定两步验证"))?;
        self.verify(owner, owner_id, code, code_type).await?;
        self.delete_binding(binding.id).await?;
        self.bump_version(owner, owner_id).await;
        Ok(())
    }

    async fn delete_binding(&self, auth_id: i64) -> Result<()> {
        let mut tx = self.repos.pool.begin().await.map_err(db_err)?;
        sqlx::query("DELETE FROM two_factor_backup_code WHERE auth_id = $1")
            .bind(auth_id)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
        let deleted = sqlx::query("DELETE FROM two_factor_auth WHERE id = $1")
            .bind(auth_id)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
        if deleted.rows_affected() == 0 {
            return Err(biz("操作冲突，请重试"));
        }
        tx.commit().await.map_err(db_err)?;
        Ok(())
    }

    /// 管理员重置他人绑定（权限与 step-up 由调用方守卫；日志由调用方记）。
    pub async fn reset(&self, owner: OwnerType, owner_id: i32) -> Result<()> {
        if let Some(binding) = self.find_binding(owner, owner_id).await? {
            self.delete_binding(binding.id).await?;
        }
        // 清理待确认与失败计数，并升版本使既有 ticket/step-up 失效。
        let _ = self
            .cache
            .del(&format!("two_factor:setup:{}:{}", owner.key_name(), owner_id))
            .await;
        let failure = Self::failure_key(owner, owner_id);
        let _ = self.cache.del(&failure).await;
        let _ = self.cache.del(&format!("{failure}:lock")).await;
        self.bump_version(owner, owner_id).await;
        Ok(())
    }

    // ————————————————— 登录 ticket —————————————————

    /// 第一因素通过后签发登录第二步 ticket（5 分钟）。
    pub async fn create_login_ticket(
        &self,
        owner: OwnerType,
        owner_id: i32,
        username: &str,
        login_type: &str,
    ) -> Result<String> {
        let token = random_token();
        let ticket = LoginTicket {
            owner_type: owner,
            owner_id,
            username: username.to_string(),
            login_type: login_type.to_string(),
            version: self.current_version(owner, owner_id).await,
        };
        self.cache
            .set_json(&format!("two_factor:login:{token}"), &ticket, LOGIN_TICKET_TTL_SECS)
            .await?;
        Ok(token)
    }

    /// 兑换登录 ticket：校验动态/备用码后一次性消费。
    /// ticket 维度失败达 5 次直接作废 ticket（与账号限流并行）。
    pub async fn redeem_login_ticket(
        &self,
        token: &str,
        code: &str,
        code_type: CodeType,
        expect_owner: OwnerType,
    ) -> Result<LoginTicket> {
        let token = token.trim();
        if token.is_empty() {
            return Err(biz("登录凭证已失效，请重新登录"));
        }
        let key = format!("two_factor:login:{token}");
        let raw = self.cache.get_str(&key).await?;
        let Some(raw) = raw else {
            return Err(biz("登录凭证已失效，请重新登录"));
        };
        let ticket: LoginTicket = serde_json::from_str(&raw)
            .map_err(|_| biz("登录凭证已失效，请重新登录"))?;
        if ticket.owner_type != expect_owner {
            return Err(biz("登录凭证类型错误"));
        }
        let result = self.redeem_inner(&key, &raw, &ticket, code, code_type).await;
        if result.is_err() {
            // ticket 失败计数：达阈值作废 ticket 本身。
            let fail_key = format!("{key}:fail");
            if let Ok(count) = self.cache.incr(&fail_key, LOGIN_TICKET_TTL_SECS).await {
                if count >= MAX_FAILURES {
                    let _ = self.cache.del(&key).await;
                    let _ = self.cache.del(&fail_key).await;
                }
            }
        }
        result
    }

    async fn redeem_inner(
        &self,
        key: &str,
        raw: &str,
        ticket: &LoginTicket,
        code: &str,
        code_type: CodeType,
    ) -> Result<LoginTicket> {
        self.check_locked(ticket.owner_type, ticket.owner_id).await?;
        if ticket.version != self.current_version(ticket.owner_type, ticket.owner_id).await {
            let _ = self.cache.del(key).await;
            return Err(biz("账号安全信息已变更，请重新登录"));
        }
        self.verify(ticket.owner_type, ticket.owner_id, code, code_type).await?;
        if !self.cache.del_if_eq(key, raw).await? {
            return Err(biz("凭证已失效或已使用"));
        }
        let _ = self.cache.del(&format!("{key}:fail")).await;
        Ok(ticket.clone())
    }

    // ————————————————— step-up —————————————————

    /// 校验动态/备用码并签发敏感操作凭证（5 分钟、单次消费）。
    pub async fn issue_step_up(
        &self,
        owner: OwnerType,
        owner_id: i32,
        code: &str,
        code_type: CodeType,
    ) -> Result<String> {
        let version = self.current_version(owner, owner_id).await;
        self.verify(owner, owner_id, code, code_type).await?;
        let token = random_token();
        let grant = StepUpGrant {
            owner_type: owner,
            owner_id,
            version,
        };
        self.cache
            .set_json(
                &format!("two_factor:stepup:{}:{}:{}", owner.key_name(), owner_id, token),
                &grant,
                STEP_UP_TTL_SECS,
            )
            .await?;
        Ok(token)
    }

    /// 敏感操作守卫：未开启/未绑定直接放行；已绑定须带有效 step-up
    /// 凭证（请求头 `X-Two-Factor-Token`），缺失/失效回业务码 5010
    /// 供前端弹二次验证框后重试。
    pub async fn require_step_up(
        &self,
        owner: OwnerType,
        owner_id: i32,
        token: Option<&str>,
    ) -> Result<()> {
        if !self.is_required(owner, owner_id).await {
            return Ok(());
        }
        let required = |msg: &str| Error::biz(TWO_FACTOR_REQUIRED_CODE, msg.to_string());
        Self::configured().map_err(|_| required("双因素验证密钥未配置或无效，请联系管理员"))?;
        let token = token.map(str::trim).filter(|t| !t.is_empty())
            .ok_or_else(|| required("请先完成两步验证"))?;
        let key = format!("two_factor:stepup:{}:{}:{}", owner.key_name(), owner_id, token);
        let raw = self.cache.get_str(&key).await?
            .ok_or_else(|| required("请先完成两步验证"))?;
        let grant: StepUpGrant = serde_json::from_str(&raw)
            .map_err(|_| required("二次验证凭证已失效"))?;
        if grant.owner_type != owner
            || grant.owner_id != owner_id
            || grant.version != self.current_version(owner, owner_id).await
        {
            return Err(required("二次验证凭证已失效"));
        }
        if !self.cache.del_if_eq(&key, &raw).await? {
            return Err(required("二次验证凭证已失效"));
        }
        Ok(())
    }
}


#[cfg(test)]
mod tests {
    use super::*;

    /// RFC 4226/6238 测试密钥 ASCII "12345678901234567890" 的 Base32。
    const RFC_SECRET: &str = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

    #[test]
    fn base32_roundtrip_and_vectors() {
        assert_eq!(base32_encode(b"12345678901234567890"), RFC_SECRET);
        assert_eq!(
            base32_decode(RFC_SECRET).unwrap(),
            b"12345678901234567890".to_vec()
        );
        // RFC 4648 向量（含填充容忍与小写）。
        assert_eq!(base32_encode(b"f"), "MY");
        assert_eq!(base32_encode(b"fo"), "MZXQ");
        assert_eq!(base32_encode(b"foo"), "MZXW6");
        assert_eq!(base32_encode(b"foob"), "MZXW6YQ");
        assert_eq!(base32_encode(b"fooba"), "MZXW6YTB");
        assert_eq!(base32_encode(b"foobar"), "MZXW6YTBOI");
        assert_eq!(base32_decode("mzxw6ytb oi======").unwrap(), b"foobar".to_vec());
        assert!(base32_decode("MZXW6YTB!").is_none());
        assert_eq!(generate_secret().len(), 32);
    }

    #[test]
    fn totp_rfc6238_vectors() {
        // RFC 6238 附录 B（SHA1，8 位截取后 6 位）。
        assert_eq!(totp_code(RFC_SECRET, 59).unwrap(), "287082");
        assert_eq!(totp_code(RFC_SECRET, 1_111_111_109).unwrap(), "081804");
        assert_eq!(totp_code(RFC_SECRET, 1_111_111_111).unwrap(), "050471");
        assert_eq!(totp_code(RFC_SECRET, 1_234_567_890).unwrap(), "005924");
        assert_eq!(totp_code(RFC_SECRET, 2_000_000_000).unwrap(), "279037");
        assert!(totp_code("!!!", 59).is_none());
    }

    #[test]
    fn totp_match_window() {
        let at = 1_700_000_000i64;
        let current = totp_code(RFC_SECRET, at).unwrap();
        let prev = totp_code(RFC_SECRET, at - 30).unwrap();
        let next = totp_code(RFC_SECRET, at + 30).unwrap();
        let far = totp_code(RFC_SECRET, at + 60).unwrap();
        assert_eq!(match_totp_step(RFC_SECRET, &current, at), Some(totp_step(at)));
        assert_eq!(match_totp_step(RFC_SECRET, &prev, at), Some(totp_step(at) - 1));
        assert_eq!(match_totp_step(RFC_SECRET, &next, at), Some(totp_step(at) + 1));
        if far != current && far != prev && far != next {
            assert_eq!(match_totp_step(RFC_SECRET, &far, at), None);
        }
        assert_eq!(match_totp_step(RFC_SECRET, "12345", at), None);
        assert_eq!(match_totp_step(RFC_SECRET, "12345a", at), None);
    }

    #[test]
    fn backup_codes_format_and_normalize() {
        let codes = generate_backup_codes();
        assert_eq!(codes.len(), 10);
        let mut unique = codes.clone();
        unique.sort();
        unique.dedup();
        assert_eq!(unique.len(), 10);
        for code in &codes {
            assert_eq!(code.len(), 11);
            assert_eq!(code.as_bytes()[5], b'-');
            let normalized = normalize_backup_code(code).unwrap();
            assert_eq!(normalized.len(), 10);
            // 小写 + 空格分隔同样可规范化。
            let lowered = code.to_lowercase().replace('-', " ");
            assert_eq!(normalize_backup_code(&lowered).unwrap(), normalized);
        }
        assert!(normalize_backup_code("ABCDE-FGHI").is_none());
        assert!(normalize_backup_code("ABCDE-FGHI0").is_none()); // 0 不在字母表
        assert!(normalize_backup_code("ABCDE-FGHIO").is_none()); // O 不在字母表
    }

    #[test]
    fn backup_code_hash_is_keyed_and_stable() {
        // 与 vault 单测同一测试主密钥（仅测试进程）。
        use base64::Engine as _;
        let key = base64::engine::general_purpose::STANDARD.encode([7u8; 32]);
        std::env::set_var("NEXTTRADE_AI_MASTER_KEY", key);
        let hash = hash_backup_code("ABCDE-FGHJK").unwrap();
        assert_eq!(hash.len(), 64);
        assert!(hash.bytes().all(|b| b.is_ascii_hexdigit()));
        // 规范化等价输入同摘要，不同码不同摘要。
        assert_eq!(hash, hash_backup_code("abcde fghjk").unwrap());
        assert_ne!(hash, hash_backup_code("ABCDE-FGHJM").unwrap());
        assert!(hash_backup_code("bad").is_err());
    }

    #[test]
    fn otpauth_uri_shape() {
        let uri = otpauth_uri("示例商城后台", "admin", RFC_SECRET);
        assert!(uri.starts_with("otpauth://totp/"));
        assert!(uri.contains(&format!("secret={RFC_SECRET}")));
        assert!(uri.contains("algorithm=SHA1&digits=6&period=30"));
    }

    #[test]
    fn code_type_parse() {
        assert_eq!(CodeType::parse(None).unwrap(), CodeType::Totp);
        assert_eq!(CodeType::parse(Some("totp")).unwrap(), CodeType::Totp);
        assert_eq!(CodeType::parse(Some("backup")).unwrap(), CodeType::Backup);
        assert!(CodeType::parse(Some("sms")).is_err());
    }
}
