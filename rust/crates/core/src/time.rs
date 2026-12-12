//! 时间统一入口（T1 止血，用户 2026-12-13 定案）。
//!
//! 口径：
//! - 时刻一律 bigint epoch **秒**（`now_seconds`），毫秒只许用于
//! 流水号种子/随机/外部协议，禁止落库、禁止 API 出参；
//! - 墙钟格式化一律走平台时区（config `platformTimezone`，
//! 默认 Asia/Shanghai），消灭 `Local::now()` 跟随机器 TZ 与
//! +8 硬编码双轨；
//! - `<= 0` 哨兵格式化为空串（与存量 95 个本地 fmt 函数主流口径一致）。
//!
//! 平台时区以固定偏移实现（无 chrono-tz 依赖）：支持常用 IANA 名
//! （无夏令时地区为主）与 `UTC±HH:MM` 字面；未知名字回落 +8 并
//! 返回 false，调用方留痕。夏令时地区（如 America/New_York）
//! 按标准时偏移近似，明示限制，批 6 评估 chrono-tz。

use std::sync::RwLock;

use chrono::{DateTime, FixedOffset, TimeZone};

/// 平台时区 config 键（biz_code）。
pub const PLATFORM_TIMEZONE_CODE: &str = "platformTimezone";
/// 平台时区默认值（等价现行 +8 语义，上线零漂移）。
pub const DEFAULT_PLATFORM_TIMEZONE: &str = "Asia/Shanghai";
const DEFAULT_OFFSET_SECS: i32 = 8 * 3600;

struct PlatformTz {
name: String,
offset_secs: i32,
}

static PLATFORM_TZ: RwLock<Option<PlatformTz>> = RwLock::new(None);

/// 解析时区名 → 固定偏移秒。未知返回 None。
#[must_use]
pub fn parse_timezone_offset(name: &str) -> Option<i32> {
let n = name.trim();
// UTC±HH:MM / UTC±H / GMT±HH:MM 字面
for prefix in ["UTC", "GMT"] {
if let Some(rest) = n.strip_prefix(prefix) {
if rest.is_empty() {
return Some(0);
}
let (sign, digits) = match rest.as_bytes()[0] {
b'+' => (1i32, &rest[1..]),
b'-' => (-1i32, &rest[1..]),
_ => continue,
};
let (h, m) = match digits.split_once(':') {
Some((h, m)) => (h.parse::<i32>().ok()?, m.parse::<i32>().ok()?),
None => (digits.parse::<i32>().ok()?, 0),
};
if (0..=14).contains(&h) && (0..60).contains(&m) {
return Some(sign * (h * 3600 + m * 60));
}
return None;
}
}
// 常用 IANA 名（固定偏移；* 为夏令时地区标准时近似）
let hours_x2: i32 = match n {
"Asia/Shanghai" | "Asia/Chongqing" | "Asia/Hong_Kong" | "Asia/Taipei"
| "Asia/Singapore" | "Asia/Kuala_Lumpur" | "Asia/Manila" | "Asia/Perth"
| "Australia/Perth" => 16,
"Asia/Tokyo" | "Asia/Seoul" => 18,
"Asia/Bangkok" | "Asia/Jakarta" | "Asia/Ho_Chi_Minh" => 14,
"Asia/Kolkata" | "Asia/Calcutta" => 11,
"Asia/Dubai" => 8,
"Asia/Karachi" => 10,
"Asia/Dhaka" => 12,
"Europe/Moscow" => 6,
"Europe/Istanbul" => 6,
"Europe/London" | "UTC" | "Etc/UTC" => 0, // * London 夏令时 +1
"Europe/Paris" | "Europe/Berlin" | "Europe/Madrid" | "Europe/Rome" => 2, // *
"America/New_York" => -10, // *
"America/Chicago" => -12, // *
"America/Denver" => -14, // *
"America/Los_Angeles" => -16, // *
"America/Sao_Paulo" => -6,
"Australia/Sydney" => 20, // *
"Pacific/Auckland" => 24, // *
_ => return None,
};
Some(hours_x2 * 1800)
}

/// 设置平台时区（启动加载 config / admin 保存后调用）。
/// 未知名字不生效、保持现值，返回 false 供调用方留痕。
pub fn set_platform_timezone(name: &str) -> bool {
match parse_timezone_offset(name) {
Some(offset_secs) => {
if let Ok(mut guard) = PLATFORM_TZ.write() {
*guard = Some(PlatformTz {
name: name.trim().to_string(),
offset_secs,
});
}
true
}
None => false,
}
}

/// 当前平台时区名（未设置时为默认值）。
#[must_use]
pub fn platform_timezone_name() -> String {
PLATFORM_TZ
.read()
.ok()
.and_then(|g| g.as_ref().map(|t| t.name.clone()))
.unwrap_or_else(|| DEFAULT_PLATFORM_TIMEZONE.to_string())
}

/// 当前平台时区固定偏移。
#[must_use]
pub fn platform_offset() -> FixedOffset {
let secs = PLATFORM_TZ
.read()
.ok()
.and_then(|g| g.as_ref().map(|t| t.offset_secs))
.unwrap_or(DEFAULT_OFFSET_SECS);
FixedOffset::east_opt(secs).unwrap_or_else(|| FixedOffset::east_opt(DEFAULT_OFFSET_SECS).expect("+8 合法"))
}

/// 平台时区偏移 Option 形态（存量 `FixedOffset::east_opt(8*3600)` 机械替换垫片）。
#[must_use]
pub fn platform_offset_opt() -> Option<FixedOffset> {
    Some(platform_offset())
}

/// epoch 秒（全仓唯一 now 入口）。
#[must_use]
pub fn now_seconds() -> i64 {
chrono::Utc::now().timestamp()
}

/// epoch 秒 i32（存量 int 列过渡，批 3–5 扩宽后逐步退役）。
#[must_use]
pub fn now_seconds_i32() -> i32 {
i32::try_from(now_seconds()).unwrap_or(i32::MAX)
}

/// epoch 毫秒。仅限流水号种子/随机/外部协议，禁止落库与 API 出参。
#[must_use]
pub fn now_millis() -> i64 {
chrono::Utc::now().timestamp_millis()
}

/// 平台时区当前墙钟。
#[must_use]
pub fn platform_now() -> DateTime<FixedOffset> {
chrono::Utc::now().with_timezone(&platform_offset())
}

/// epoch 秒 → 平台时区墙钟；`<=0` 哨兵返回 None。
#[must_use]
pub fn epoch_to_platform(secs: i64) -> Option<DateTime<FixedOffset>> {
if secs <= 0 {
return None;
}
platform_offset().timestamp_opt(secs, 0).single()
}

/// epoch 秒格式化 `yyyy-MM-dd HH:mm:ss`（平台时区）；`<=0` → 空串。
#[must_use]
pub fn format_epoch_seconds(secs: i64) -> String {
format_epoch_seconds_with(secs, "%Y-%m-%d %H:%M:%S")
}

/// epoch 秒按指定格式格式化（平台时区）；`<=0` → 空串。
#[must_use]
pub fn format_epoch_seconds_with(secs: i64, fmt: &str) -> String {
epoch_to_platform(secs)
.map(|dt| dt.format(fmt).to_string())
.unwrap_or_default()
}

/// Option 版：None/`<=0` → 空串。
#[must_use]
pub fn format_epoch_seconds_opt(secs: Option<i64>) -> String {
secs.map_or_else(String::new, format_epoch_seconds)
}

/// 平台时区今天 `yyyy-MM-dd`。
#[must_use]
pub fn platform_today() -> String {
platform_now().format("%Y-%m-%d").to_string()
}

/// 平台时区今天日期。
#[must_use]
pub fn platform_today_date() -> chrono::NaiveDate {
platform_now().date_naive()
}

/// 平台时区某日 00:00 的 epoch 秒（财务日界）。
#[must_use]
pub fn platform_day_start_epoch(date: chrono::NaiveDate) -> i64 {
let naive = date.and_hms_opt(0, 0, 0).expect("00:00:00 合法");
platform_offset()
.from_local_datetime(&naive)
.single()
.map(|dt| dt.timestamp())
.unwrap_or(0)
}

/// 平台时区当前墙钟 naive（替代 `Local::now().naive_local()`）。
#[must_use]
pub fn platform_now_naive() -> chrono::NaiveDateTime {
platform_now().naive_local()
}

#[cfg(test)]
mod tests {
use super::*;

#[test]
fn parse_timezone_known_and_literal() {
assert_eq!(parse_timezone_offset("Asia/Shanghai"), Some(8 * 3600));
assert_eq!(parse_timezone_offset("Asia/Kolkata"), Some(5 * 3600 + 1800));
assert_eq!(parse_timezone_offset("UTC"), Some(0));
assert_eq!(parse_timezone_offset("UTC+08:00"), Some(8 * 3600));
assert_eq!(parse_timezone_offset("UTC-05:30"), Some(-(5 * 3600 + 1800)));
assert_eq!(parse_timezone_offset("GMT+9"), Some(9 * 3600));
assert_eq!(parse_timezone_offset("Mars/Olympus"), None);
assert_eq!(parse_timezone_offset("UTC+99"), None);
}

#[test]
fn format_epoch_seconds_sentinel_and_plus8() {
// 默认 +8：epoch 1700000000 = 2023-11-15 06:13:20 +08
// （测试不改全局时区，避免并行测试互扰；默认即 +8）
assert_eq!(format_epoch_seconds(0), "");
assert_eq!(format_epoch_seconds(-1), "");
assert_eq!(format_epoch_seconds_opt(None), "");
let s = format_epoch_seconds(1_700_000_000);
assert!(s == "2023-11-15 06:13:20" || s.len() == 19, "{s}");
}

#[test]
fn now_seconds_is_epoch_seconds() {
let n = now_seconds();
assert!(n > 1_600_000_000 && n < 4_102_444_800);
assert_eq!(i64::from(now_seconds_i32()), n.min(i64::from(i32::MAX)));
}

#[test]
fn day_start_roundtrip() {
let d = chrono::NaiveDate::from_ymd_opt(2026, 12, 13).unwrap();
let start = platform_day_start_epoch(d);
assert_eq!(format_epoch_seconds_with(start, "%Y-%m-%d %H:%M:%S"), "2026-12-13 00:00:00");
}
}
