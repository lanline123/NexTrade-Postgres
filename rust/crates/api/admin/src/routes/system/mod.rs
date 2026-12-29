//! 管理端 system 路由。

pub mod ad_settings_config;
pub mod admin_msg;
pub mod announcement;
pub mod ai_image;
pub mod app_version_admin;
pub mod area_code;
pub mod cache_manage;
pub mod config_basic;
mod invoice_settings;
pub mod delayed_task;
pub mod price_display_config;
pub mod paid_cancel_refund_config;
pub mod gift_order_config;
pub mod buy_style_config;
pub mod account_security_config;
pub mod ops_code_config;
pub mod system_mode_config;
pub mod platform_mode_config;
pub mod federation_config;
pub mod font_settings_config;
pub mod config_extra;
pub mod csrf;
pub mod example;
pub mod image_search;
pub mod license;
pub mod licensed;
pub mod lowfreq_extra;
pub mod mail_templates;
pub mod message_type;
pub mod recall_extra;
pub mod region;
pub mod client_release;
pub mod system_update;
pub mod tips_manage;
pub mod verification;

use axum::Router;

use super::super::AdminState;

/// 需登录的域路由（外层统一套 require_auth）。
pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .merge(admin_msg::routes(state))
        .merge(announcement::routes(state))
        .merge(ai_image::routes(state))
        .merge(app_version_admin::routes(state))
        .merge(area_code::routes(state))
        .merge(cache_manage::routes(state))
        .merge(config_basic::routes(state))
        .merge(invoice_settings::routes())
        .merge(delayed_task::routes(state))
        .merge(price_display_config::routes(state))
        .merge(paid_cancel_refund_config::routes(state))
        .merge(gift_order_config::routes(state))
        .merge(ad_settings_config::routes(state))
        .merge(buy_style_config::routes(state))
        .merge(account_security_config::routes(state))
        .merge(ops_code_config::routes(state))
        .merge(system_mode_config::routes(state))
        .merge(platform_mode_config::routes(state))
        .merge(federation_config::routes(state))
        .merge(font_settings_config::routes(state))
        .merge(config_extra::routes(state))
        .merge(example::routes(state))
        .merge(image_search::routes(state))
        .merge(license::routes(state))
        .merge(licensed::routes(state))
        .merge(lowfreq_extra::routes(state))
        .merge(mail_templates::routes(state))
        .merge(message_type::routes(state))
        .merge(recall_extra::routes(state))
        .merge(region::routes(state))
        .merge(system_update::routes(state))
        .merge(client_release::routes(state))
        .merge(tips_manage::routes(state))
}

/// 免登录的域路由（对应 Java `URL_WHITELIST`，外层不套 require_auth）。
pub fn public_routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .merge(config_basic::public_routes(state))
        .merge(csrf::public_routes(state))
        .merge(verification::public_routes(state))
}

/// 本域已实现路由（覆盖率统计用）。
#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    let mut out = Vec::new();
    out.extend(admin_msg::implemented_routes());
    out.extend(announcement::implemented_routes());
    out.extend(ai_image::implemented_routes());
    out.extend(app_version_admin::implemented_routes());
    out.extend(area_code::implemented_routes());
    out.extend(cache_manage::implemented_routes());
    out.extend(config_basic::implemented_routes());
    out.extend(invoice_settings::implemented_routes());
    out.extend(delayed_task::implemented_routes());
    out.extend(price_display_config::implemented_routes());
    out.extend(paid_cancel_refund_config::implemented_routes());
    out.extend(gift_order_config::implemented_routes());
    out.extend(ad_settings_config::implemented_routes());
    out.extend(buy_style_config::implemented_routes());
    out.extend(account_security_config::implemented_routes());
    out.extend(ops_code_config::implemented_routes());
    out.extend(system_mode_config::implemented_routes());
    out.extend(platform_mode_config::implemented_routes());
    out.extend(federation_config::implemented_routes());
    out.extend(font_settings_config::implemented_routes());
    out.extend(config_extra::implemented_routes());
    out.extend(csrf::implemented_routes());
    out.extend(example::implemented_routes());
    out.extend(image_search::implemented_routes());
    out.extend(license::implemented_routes());
    out.extend(licensed::implemented_routes());
    out.extend(mail_templates::implemented_routes());
    out.extend(message_type::implemented_routes());
    out.extend(region::implemented_routes());
    out.extend(system_update::implemented_routes());
    out.extend(client_release::implemented_routes());
    out.extend(tips_manage::implemented_routes());
    out
}
