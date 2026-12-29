//! 功能开关后端判定口径（FIX3-B 假开关清理，我方新增）。
//!
//! 历史开关在 `config` 表中的存量形态不一：种子值、admin 保存值、
//! 缺行、空串并存。统一三档语义，避免接线后误关现行功能：
//!
//! - [`switch_explicitly_off`]：仅显式 `0` / `false` 视为关。用于
//!   「默认开 / 现行已在用」的开关（买家秀、邮箱注册、个人入驻、
//!   询价、佣金提现、渠道分账子开关等）——缺行/空串保持现行行为，
//!   admin 在后台明确关闭后后端才拦截。
//! - [`switch_explicitly_on`]：仅显式 `1` / `true` 视为开。用于
//!   「默认关」的开关（第三方登录、线上提现、自动分账等）。
//! - [`parse_points_amount`]：积分赠送数量（`showSendPoint` 等
//!   字符串型配置），非法/非正一律 0（不赠送，与原版 `>0` 才送一致）。

/// 开关是否被显式关闭（`0` / `false`，忽略首尾空白与大小写）。
#[must_use]
pub fn switch_explicitly_off(raw: Option<&str>) -> bool {
    matches!(
        raw.map(|v| v.trim().to_ascii_lowercase()).as_deref(),
        Some("0" | "false")
    )
}

/// 开关是否被显式开启（`1` / `true`，忽略首尾空白与大小写）。
#[must_use]
pub fn switch_explicitly_on(raw: Option<&str>) -> bool {
    matches!(
        raw.map(|v| v.trim().to_ascii_lowercase()).as_deref(),
        Some("1" | "true")
    )
}

/// 普通会员认证渠道。旧站只有用户名自助注册需要显式授权。
pub const MEMBER_CHANNELS: [&str; 6] = [
    "openMobileRegister", "openMobileLogin", "openEmailRegister",
    "openEmailLogin", "openUsernameRegister", "openUsernameLogin",
];

pub fn member_channel_enabled(key: &str, raw: Option<&str>) -> bool {
    if key == "openUsernameRegister" {
        switch_explicitly_on(raw)
    } else {
        MEMBER_CHANNELS.contains(&key) && !switch_explicitly_off(raw)
    }
}

/// 积分赠送数量解析：正整数原样返回，其余（缺失/空/非法/非正）为 0。
#[must_use]
pub fn parse_points_amount(raw: Option<&str>) -> i32 {
    raw.and_then(|v| v.trim().parse::<i32>().ok())
        .filter(|v| *v > 0)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn member_channels_preserve_old_sites_and_allow_independent_overrides() {
        for key in MEMBER_CHANNELS {
            assert_eq!(member_channel_enabled(key, None), key != "openUsernameRegister");
            assert!(!member_channel_enabled(key, Some("0")));
            assert!(member_channel_enabled(key, Some("1")));
        }
        assert!(!member_channel_enabled("unknown", Some("1")));
    }

    #[test]
    fn explicitly_off_only_for_zero_or_false() {
        assert!(switch_explicitly_off(Some("0")));
        assert!(switch_explicitly_off(Some(" 0 ")));
        assert!(switch_explicitly_off(Some("false")));
        assert!(switch_explicitly_off(Some("FALSE")));
        // 缺行/空串/开启值不拦截（存量兼容，现行行为不变）
        assert!(!switch_explicitly_off(None));
        assert!(!switch_explicitly_off(Some("")));
        assert!(!switch_explicitly_off(Some("1")));
        assert!(!switch_explicitly_off(Some("true")));
    }

    #[test]
    fn explicitly_on_only_for_one_or_true() {
        assert!(switch_explicitly_on(Some("1")));
        assert!(switch_explicitly_on(Some(" true ")));
        assert!(!switch_explicitly_on(None));
        assert!(!switch_explicitly_on(Some("")));
        assert!(!switch_explicitly_on(Some("0")));
        assert!(!switch_explicitly_on(Some("2")));
    }

    #[test]
    fn points_amount_positive_only() {
        assert_eq!(parse_points_amount(Some("5")), 5);
        assert_eq!(parse_points_amount(Some(" 10 ")), 10);
        assert_eq!(parse_points_amount(Some("0")), 0);
        assert_eq!(parse_points_amount(Some("-3")), 0);
        assert_eq!(parse_points_amount(Some("abc")), 0);
        assert_eq!(parse_points_amount(Some("")), 0);
        assert_eq!(parse_points_amount(None), 0);
    }
}
