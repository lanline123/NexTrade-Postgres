//! 会员积分日志 域 DTO / VO（member::user_points_log）。
//!
//! 约定：`#[serde(rename_all = "camelCase")]`；金额 `rust_decimal::Decimal`；
//! 时间毫秒 `i64`；可选数值用 `Option<...>`，与 Java VO 的 `null` 语义一致。
//!
//! # 本片为什么几乎没有 DTO / VO
//!
//! 原 Java `UserPointsLogController.getPoints()`（`UserPointsLogController.java:39`）
//! 的签名是裸 `Integer`：
//!
//! ```java
//! @GetMapping("/getPoints")
//! @Operation(summary = "获取会员积分")
//! public Integer getPoints() {return userPointsLogService.getPoints();}
//! ```
//!
//! 既无查询入参（身份取自 JWT / 会话），返回也只是标量，经 `AjaxResult`
//! 包装后为 `{"code":0,"msg":"success","data":<积分整数>,"timestamp":..}`。
//! 因此本片**不定义**任何结构体，`data` 直接用 `i32`
//! （`user.points` 列为 `int unsigned NOT NULL`，见
//! `python tools/schema_parser.py --table user`）。

/// 当前登录管理员没有对应会员记录时的错误文案。
///
/// 原 Java `UserPointsLogServiceImpl#getPoints`（`UserPointsLogServiceImpl.java:59-66`）
/// 对 `userMapper.selectOne(...)` 的返回值**没有判空**，查不到行时
/// `currentUser.getPoints()` 抛 NPE，最终由 `GlobalExceptionHandler`
/// 兜底为 `AjaxResult.error(SERVICE_DATA_ERROR, e.getMessage())`，
/// 而 NPE 的 `getMessage()` 在多数 JVM 下为 `null`，前端拿到的是
/// `{"code":500,"msg":null}` 这种无信息量的响应。
/// Rust 侧改为显式业务错误（与 category / shop_manage 的既有做法一致）。
pub const USER_POINTS_NOT_FOUND_MSG: &str = "当前账号未绑定会员，无法获取积分";

/// 积分/成长值 Decimal → i32 钳制【原版有·v6修复移植 C4】。
///
/// 积分链全程 i32（`user.points` / `user_points_log.points` /
/// `user_growth_points_log.points` 均为 int 量级，与 v6 5.8.66
/// 把 mediumint 扩为 int 后的上限同级）。大额订单赠分
/// （金额×比例×倍数）超 i32 时旧实现 `parse::<i32>().unwrap_or(0)`
/// 静默丢弃整笔赠分；改为钳制到 i32::MAX / i32::MIN 并以第二
/// 返回值标记已钳制，由调用方 `tracing::warn` 留痕。入参小数
/// 部分向零截断（调用方需要 ceil 时先自行 ceil）。
#[must_use]
pub fn clamp_points_to_i32(value: rust_decimal::Decimal) -> (i32, bool) {
    use rust_decimal::prelude::ToPrimitive;
    if value > rust_decimal::Decimal::from(i32::MAX) {
        (i32::MAX, true)
    } else if value < rust_decimal::Decimal::from(i32::MIN) {
        (i32::MIN, true)
    } else {
        (value.to_i32().unwrap_or(0), false)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn error_message_is_not_empty_like_java_npe() {
        assert!(!USER_POINTS_NOT_FOUND_MSG.trim().is_empty());
        // 中文文案，UTF-8 源码不得被转成乱码（本项目历史事故：PowerShell 读写 .rs）
        assert!(USER_POINTS_NOT_FOUND_MSG.chars().any(|c| c > '\u{2e80}'));
    }

    #[test]
    fn clamp_points_to_i32_clamps_instead_of_dropping() {
        use rust_decimal::Decimal;
        let d = |v: &str| v.parse::<Decimal>().unwrap();
        // 常规值原样（小数向零截断）
        assert_eq!(clamp_points_to_i32(d("12345")), (12345, false));
        assert_eq!(clamp_points_to_i32(d("123.9")), (123, false));
        assert_eq!(clamp_points_to_i32(d("-123.9")), (-123, false));
        assert_eq!(clamp_points_to_i32(Decimal::ZERO), (0, false));
        // 边界值不算钳制
        assert_eq!(
            clamp_points_to_i32(Decimal::from(i32::MAX)),
            (i32::MAX, false)
        );
        assert_eq!(
            clamp_points_to_i32(Decimal::from(i32::MIN)),
            (i32::MIN, false)
        );
        // 超限钳制到边界并标记，不再静默归零
        assert_eq!(clamp_points_to_i32(d("2147483648")), (i32::MAX, true));
        assert_eq!(clamp_points_to_i32(d("99999999999999")), (i32::MAX, true));
        assert_eq!(clamp_points_to_i32(d("-2147483649")), (i32::MIN, true));
    }
}
