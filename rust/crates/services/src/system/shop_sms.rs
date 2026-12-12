//! 按订单所属店铺/门店发送商家短信（原版有·v5.8.67，v6
//! `MessageServiceImpl#sendShopSmsMessages` / `resolveShopSmsTargets` /
//! `resolveShopSmsMobile` + `ShopSmsMobile` 的 Rust 对位）。
//!
//! 规则（逐条对齐 v6）：
//! - 消息类型：`message_type.message_id = 5`（会员下单商家短信，
//!   `NEW_ORDER_SHOP`）/ `6`（会员支付完成商家短信，`ORDER_PAY_SHOP`）；
//!   开关口径 = `message_type.is_msg = 1` 才发（种子默认 0，须后台
//!   「消息类型」开启），模板取 `message_template` 中 `type = 3`（短信）
//!   行的 `template_id` / `content`，变量 `${order}`（订单号）
//!   `${fee}`（订单总额，两位小数）。
//! - 门店 POS 收银订单（`pos_user_id > 0`）不发。
//! - 支付完成短信：订单未付清（`pay_status != 2`，如预售只付定金）不发。
//! - 拆单：有拆单子单的父单——下单短信按各子单逐张发（各发所属店铺）；
//!   支付短信父单跳过，由各子单自己的支付通知发（本实现由支付钩子在
//!   拆单落定后对父单调用、内部展开到已付子单，见 `send_order_pay_shop_sms`）。
//! - 同店拆单（子单全部与父单同店铺，如同店多供应商）：只按父单发一条，
//!   子单不再发（去重，避免同一号码收到多条）。
//! - 周期购 / 次卡主单下的期次/兑换子单不算拆单子单。
//! - 已取消子单不算拆单子单。
//! - 接收号码：店铺/门店取其自己填写的 `shop.sms_mobile`（门店不回退
//!   所属店铺，空则不接收、跳过并记日志）；平台自营（`shop_id <= 0`）
//!   取平台短信设置中当前服务商对应的商家号码
//!   （`smsShopMobile` / `smsTencentShopMobile` / `smsHuaweiShopMobile` /
//!   `smsVolcengineShopMobile`，v6 `SmsChannelHelper#shopMobileKey`）。
//! - 逐单隔离异常：一张失败不影响其余订单、不阻断下单/支付主流程，
//!   结果落 `sms_log`（status 1 成功 / 0 失败，content 为模板渲染文案）。
//!
//! 与 v6 的已知差异（见 REPORT）：v6 治理模式下自营可另填
//! `SELF_OPERATED_SHOP_SMS_MOBILE`，NexTrade 无治理模式配置键，不移植；
//! v6 跨境版保存时强制选区号，NexTrade 后端无 `isOverseas` 开关，
//! 区号为空按国内处理（见 [`validate_sms_mobile`]）。

use std::sync::Arc;

use rust_decimal::Decimal;
use nextrade_core::entities::Order;
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

/// `message_type.message_id`：会员下单商家短信（v6 `NEW_ORDER_SHOP(5)`）。
pub const MESSAGE_ID_NEW_ORDER_SHOP: i32 = 5;
/// `message_type.message_id`：会员支付完成商家短信（v6 `ORDER_PAY_SHOP(6)`）。
pub const MESSAGE_ID_ORDER_PAY_SHOP: i32 = 6;

/// 商家短信类型（v6 `SHOP_SMS_TYPES`）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShopSmsKind {
    /// 会员下单商家短信。
    NewOrder,
    /// 会员支付完成商家短信。
    OrderPay,
}

impl ShopSmsKind {
    /// `message_type.message_id`。
    #[must_use]
    pub fn message_id(self) -> i32 {
        match self {
            Self::NewOrder => MESSAGE_ID_NEW_ORDER_SHOP,
            Self::OrderPay => MESSAGE_ID_ORDER_PAY_SHOP,
        }
    }

    /// 日志文案用名称。
    #[must_use]
    pub fn label(self) -> &'static str {
        match self {
            Self::NewOrder => "会员下单商家短信",
            Self::OrderPay => "会员支付完成商家短信",
        }
    }
}

/// 分发规则所需的订单快照（纯函数入参，与实体解耦便于单测）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ShopSmsOrder {
    pub order_id: i32,
    pub shop_id: i32,
    pub parent_order_id: Option<i32>,
    /// `order_status`，3 = 已取消。
    pub order_status: i32,
    /// `pay_status`，2 = 已支付（v6 `PaymentStatus.PAID`）。
    pub pay_status: i32,
    pub pos_user_id: Option<i32>,
    pub is_cycle_order: i32,
    pub is_card_order: i32,
}

impl From<&Order> for ShopSmsOrder {
    fn from(o: &Order) -> Self {
        Self {
            order_id: o.order_id,
            shop_id: o.shop_id,
            parent_order_id: o.parent_order_id,
            order_status: o.order_status,
            pay_status: o.pay_status,
            pos_user_id: o.pos_user_id,
            is_cycle_order: o.is_cycle_order,
            is_card_order: o.is_card_order,
        }
    }
}

/// 已取消订单状态（`order.order_status = 3`）。
const ORDER_STATUS_CANCELED: i32 = 3;
/// 已支付（`order.pay_status = 2`）。
const PAY_STATUS_PAID: i32 = 2;

/// 拆单子单过滤（v6 `listSplitChildren`）：周期购/次卡主单的子单不算
/// 拆单子单；已取消子单剔除。
#[must_use]
pub fn split_children(parent: &ShopSmsOrder, children: &[ShopSmsOrder]) -> Vec<ShopSmsOrder> {
    if parent.is_cycle_order == 1 || parent.is_card_order == 1 {
        return Vec::new();
    }
    children
        .iter()
        .copied()
        .filter(|c| c.order_status != ORDER_STATUS_CANCELED)
        .collect()
}

/// 同店拆单（v6 `isSameShopSplit`）：子单全部与父单同一店铺。
#[must_use]
pub fn is_same_shop_split(parent: &ShopSmsOrder, children: &[ShopSmsOrder]) -> bool {
    !children.is_empty() && children.iter().all(|c| c.shop_id == parent.shop_id)
}

/// 解析本次商家短信要发的实际订单 ID（v6 `resolveShopSmsTargets` 纯函数版）。
///
/// - `order`：触发订单；`children`：其全部子单（未过滤）；
/// - `parent` / `siblings`：触发订单的父单及其全部子单（无父单时
///   `parent = None`），用于「同店拆单子单由父单发送」的去重判定。
///
/// 返回空 vec 表示跳过（POS / 未付清 / 同店拆单子单 / 支付父单等），
/// 调用方记日志即可，不视为错误。
#[must_use]
pub fn resolve_shop_sms_targets(
    kind: ShopSmsKind,
    order: &ShopSmsOrder,
    children: &[ShopSmsOrder],
    parent: Option<&ShopSmsOrder>,
    siblings: &[ShopSmsOrder],
) -> Vec<i32> {
    if order.order_id <= 0 {
        return Vec::new();
    }
    // 门店 POS 收银订单不发。
    if order.pos_user_id.is_some_and(|id| id > 0) {
        return Vec::new();
    }
    // 会员支付完成：订单未付清（如预售只付了定金）不发。
    if kind == ShopSmsKind::OrderPay && order.pay_status != PAY_STATUS_PAID {
        return Vec::new();
    }
    let split = split_children(order, children);
    if split.is_empty() {
        // 同店拆单的子单：通知已由父单发送，本单跳过（去重）。
        if let Some(parent) = parent {
            let parent_split = split_children(parent, siblings);
            if is_same_shop_split(parent, &parent_split) {
                return Vec::new();
            }
        }
        return vec![order.order_id];
    }
    if is_same_shop_split(order, &split) {
        return vec![order.order_id];
    }
    if kind == ShopSmsKind::OrderPay {
        // 拆单父单由各子单分别发送。NexTrade 支付钩子只对父单触发一次
        // （子单不经 on_payment_success），故此处展开为已付子单逐张发，
        // 与 v6「各子单自己的支付通知」终态一致；未付清子单不发。
        return split
            .iter()
            .filter(|c| c.pay_status == PAY_STATUS_PAID)
            .filter(|c| !c.pos_user_id.is_some_and(|id| id > 0))
            .map(|c| c.order_id)
            .collect();
    }
    split.iter().map(|c| c.order_id).collect()
}

/// 去掉空格、+、- 等非数字字符（v6 `ShopSmsMobile#clean`）；
/// `None` 保持 `None`，表示「未传，保持原值」。
#[must_use]
pub fn clean_sms_mobile(value: Option<&str>) -> Option<String> {
    value.map(|v| v.chars().filter(char::is_ascii_digit).collect())
}

/// 国内区号。
pub const DOMESTIC_AREA_CODE: &str = "86";
/// 号码格式错误文案（v6 `ShopSmsMobile.INVALID_MOBILE_MESSAGE`）。
pub const INVALID_MOBILE_MESSAGE: &str = "请输入正确的手机号码";

fn is_domestic_mobile(mobile: &str) -> bool {
    let bytes = mobile.as_bytes();
    bytes.len() == 11
        && bytes[0] == b'1'
        && (b'3'..=b'9').contains(&bytes[1])
        && bytes.iter().all(u8::is_ascii_digit)
}

/// 校验商家短信号码（v6 `ShopSmsMobile#validate`，入参为已清洗值）。
/// 号码为空表示「不接收」，直接通过。区号为空或 86 按国内规则
/// （`1[3-9]` 开头 11 位）；其他区号须 1~4 位、号码 4~15 位数字。
///
/// 与 v6 的差异：v6 跨境版区号为空直接报错（前端强制选区号）；
/// NexTrade 后端无跨境版开关，区号为空按国内处理。
///
/// # Errors
/// 格式不合规时返回业务错误（文案同 v6）。
pub fn validate_sms_mobile(area_code: &str, mobile: &str) -> Result<()> {
    if mobile.is_empty() {
        return Ok(());
    }
    if area_code.is_empty() || area_code == DOMESTIC_AREA_CODE {
        if is_domestic_mobile(mobile) {
            return Ok(());
        }
        return Err(Error::biz_msg(INVALID_MOBILE_MESSAGE));
    }
    let area_ok = (1..=4).contains(&area_code.len())
        && area_code.bytes().all(|b| b.is_ascii_digit());
    let mobile_ok = (4..=15).contains(&mobile.len())
        && mobile.bytes().all(|b| b.is_ascii_digit());
    if area_ok && mobile_ok {
        Ok(())
    } else {
        Err(Error::biz_msg(INVALID_MOBILE_MESSAGE))
    }
}

/// 保存口径归一（v6 `ShopServiceImpl#applySmsMobile`）：清洗 + 校验后
/// 返回落库的 `(sms_mobile_area_code, sms_mobile)`；号码为空时区号一并
/// 清空。入参 `None` 表示未传，返回 `None` 表示保持原值。
///
/// # Errors
/// 号码格式不合规时返回业务错误。
pub fn normalize_sms_mobile(
    area_code: Option<&str>,
    mobile: Option<&str>,
) -> Result<Option<(String, String)>> {
    let Some(mobile) = clean_sms_mobile(mobile) else {
        return Ok(None);
    };
    let area = clean_sms_mobile(area_code).unwrap_or_default();
    validate_sms_mobile(&area, &mobile)?;
    if mobile.is_empty() {
        return Ok(Some((String::new(), String::new())));
    }
    Ok(Some((area, mobile)))
}

/// 拼出发送用号码（v6 `ShopSmsMobile#compose`）；号码为空返回空串。
/// 区号为空或 86 只发号码本身，其他区号拼成「区号+号码」纯数字（不带 +）。
#[must_use]
pub fn compose_sms_mobile(area_code: Option<&str>, mobile: Option<&str>) -> String {
    let mobile = clean_sms_mobile(mobile).unwrap_or_default();
    if mobile.is_empty() {
        return String::new();
    }
    let area = clean_sms_mobile(area_code).unwrap_or_default();
    if area.is_empty() || area == DOMESTIC_AREA_CODE {
        mobile
    } else {
        format!("{area}{mobile}")
    }
}

/// 平台自营订单的商家号码配置键：按当前短信服务商分别读取
/// （v6 `SmsChannelHelper#shopMobileKey`，不得统一读阿里云的
/// `smsShopMobile`）。`provider` 为 config `smsProvider` 原值。
#[must_use]
pub fn platform_shop_mobile_key(provider: &str) -> &'static str {
    match provider {
        "2" | "tencent" => "smsTencentShopMobile",
        "3" | "huawei" => "smsHuaweiShopMobile",
        "4" | "volcengine" => "smsVolcengineShopMobile",
        _ => "smsShopMobile",
    }
}

/// 模板变量（顺序即腾讯/华为位置参数顺序）：`${order}` 订单号、
/// `${fee}` 订单总额两位小数（v6 `content.put("order"/"fee")`）。
#[must_use]
pub fn shop_sms_template_params(order_sn: &str, total_amount: Decimal) -> Vec<(String, String)> {
    vec![
        ("order".to_string(), order_sn.to_string()),
        (
            "fee".to_string(),
            format!("{:.2}", total_amount.round_dp(2)),
        ),
    ]
}

/// 渲染模板文案（落 `sms_log.content` 用）：替换 `${order}` / `${fee}`。
#[must_use]
pub fn render_shop_sms_content(content: &str, order_sn: &str, total_amount: Decimal) -> String {
    let fee = format!("{:.2}", total_amount.round_dp(2));
    content.replace("${order}", order_sn).replace("${fee}", &fee)
}

/// 商家短信发送服务。全部入口 best-effort：内部吞掉并记录一切失败，
/// 绝不向调用方（下单/支付主流程）返回错误。
#[derive(Clone)]
pub struct ShopSmsService {
    repos: Arc<Repositories>,
}

impl ShopSmsService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    /// 会员下单商家短信（下单成功后调用，对应 v6
    /// `OrderCheckServiceImpl` 提交末尾的 `NEW_ORDER_SHOP`）。
    pub async fn send_new_order_shop_sms(&self, order_id: i32) {
        self.send(ShopSmsKind::NewOrder, order_id).await;
    }

    /// 会员支付完成商家短信（支付成功钩子内、拆单落定后调用，对应 v6
    /// `OrderPayMessageSender` 的 `ORDER_PAY_SHOP`）。
    pub async fn send_order_pay_shop_sms(&self, order_id: i32) {
        self.send(ShopSmsKind::OrderPay, order_id).await;
    }

    async fn send(&self, kind: ShopSmsKind, order_id: i32) {
        if let Err(e) = self.send_inner(kind, order_id).await {
            tracing::error!(
                "商家短信发送失败，不影响主流程，type={} orderId={order_id}: {e}",
                kind.label()
            );
        }
    }

    async fn send_inner(&self, kind: ShopSmsKind, order_id: i32) -> Result<()> {
        // 开关 + 模板（message_type.is_msg / message_template type=3）。
        let Some(template) = self
            .repos
            .system
            .message_type
            .find_shop_sms_template(kind.message_id())
            .await?
        else {
            tracing::info!(
                "商家短信跳过：消息类型 {} 未配置短信模板，orderId={order_id}",
                kind.label()
            );
            return Ok(());
        };
        if template.is_msg != Some(1) {
            tracing::info!(
                "商家短信跳过：消息类型 {} 短信开关未开启（is_msg != 1），orderId={order_id}",
                kind.label()
            );
            return Ok(());
        }
        let template_id = template.template_id.clone().unwrap_or_default();
        if template_id.trim().is_empty() {
            tracing::info!(
                "商家短信跳过：消息类型 {} 未填写短信模板 ID，orderId={order_id}",
                kind.label()
            );
            return Ok(());
        }

        let Some(order) = self.repos.trade.order.find_by_id(order_id).await? else {
            tracing::info!("商家短信跳过：订单不存在，orderId={order_id}");
            return Ok(());
        };
        let children = self
            .repos
            .trade
            .order_admin
            .find_children(order_id)
            .await?;
        let (parent, siblings) = match order.parent_order_id.filter(|id| *id > 0) {
            Some(parent_id) => {
                let parent = self.repos.trade.order.find_by_id(parent_id).await?;
                let siblings = if parent.is_some() {
                    self.repos
                        .trade
                        .order_admin
                        .find_children(parent_id)
                        .await?
                } else {
                    Vec::new()
                };
                (parent, siblings)
            }
            None => (None, Vec::new()),
        };

        let order_snap = ShopSmsOrder::from(&order);
        let child_snaps: Vec<ShopSmsOrder> = children.iter().map(ShopSmsOrder::from).collect();
        let parent_snap = parent.as_ref().map(ShopSmsOrder::from);
        let sibling_snaps: Vec<ShopSmsOrder> =
            siblings.iter().map(ShopSmsOrder::from).collect();
        let target_ids = resolve_shop_sms_targets(
            kind,
            &order_snap,
            &child_snaps,
            parent_snap.as_ref(),
            &sibling_snaps,
        );
        if target_ids.is_empty() {
            tracing::info!(
                "商家短信跳过：分发规则无目标订单，type={} orderId={order_id}",
                kind.label()
            );
            return Ok(());
        }

        // 目标订单实体：本单或子单（支付展开时为已付子单）。
        let mut pool: Vec<&Order> = vec![&order];
        pool.extend(children.iter());
        for target_id in target_ids {
            let Some(target) = pool.iter().find(|o| o.order_id == target_id) else {
                continue;
            };
            // 逐单隔离异常，一张失败不影响其余订单。
            if let Err(e) = self.send_one(kind, &template_id, template.content.as_deref(), target).await {
                tracing::error!(
                    "商家短信发送失败，不影响其他订单，type={} orderId={target_id}: {e}",
                    kind.label()
                );
            }
        }
        Ok(())
    }

    async fn send_one(
        &self,
        kind: ShopSmsKind,
        template_id: &str,
        template_content: Option<&str>,
        target: &Order,
    ) -> Result<()> {
        let mobile = self.resolve_mobile(target).await?;
        if mobile.is_empty() {
            tracing::info!(
                "商家短信跳过：未设置商家短信号码，type={} orderId={} shopId={}",
                kind.label(),
                target.order_id,
                target.shop_id
            );
            return Ok(());
        }
        let params = shop_sms_template_params(&target.order_sn, target.total_amount);
        let content = render_shop_sms_content(
            template_content.unwrap_or_default(),
            &target.order_sn,
            target.total_amount,
        );
        tracing::info!(
            "发送商家短信：type={} template={template_id} orderId={} mobile={mobile}",
            kind.label(),
            target.order_id
        );
        let result =
            crate::system::notify::send_sms_template(&self.repos, &mobile, template_id, &params)
                .await;
        // 发送记录落 sms_log（成功/失败都记；记录失败只告警）。
        let (status, error_content) = match &result {
            Ok(()) => (1, String::new()),
            Err(e) => (0, e.to_string()),
        };
        if let Err(e) = self
            .repos
            .system
            .message_type
            .insert_sms_log(target.user_id, &mobile, &content, status, &error_content)
            .await
        {
            tracing::warn!("商家短信发送记录落库失败 orderId={}: {e}", target.order_id);
        }
        result
    }

    /// 实际订单的接收号码（v6 `resolveShopSmsMobile`）：店铺/门店取其
    /// 自己填写的号码（门店不回退所属店铺）；平台自营取平台短信设置中
    /// 当前服务商对应的商家号码。
    async fn resolve_mobile(&self, target: &Order) -> Result<String> {
        if target.shop_id <= 0 {
            let cfg: std::collections::HashMap<String, String> = self
                .repos
                .system
                .config_basic
                .find_by_codes(&[
                    "smsProvider",
                    "smsShopMobile",
                    "smsTencentShopMobile",
                    "smsHuaweiShopMobile",
                    "smsVolcengineShopMobile",
                ])
                .await?
                .into_iter()
                .collect();
            let provider = cfg.get("smsProvider").map(String::as_str).unwrap_or("1");
            let key = platform_shop_mobile_key(provider);
            return Ok(compose_sms_mobile(
                None,
                cfg.get(key).map(String::as_str),
            ));
        }
        let Some(shop) = self.repos.merchant.shop_manage.find_shop(target.shop_id).await? else {
            return Ok(String::new());
        };
        Ok(compose_sms_mobile(
            shop.sms_mobile_area_code.as_deref(),
            shop.sms_mobile.as_deref(),
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn order(order_id: i32, shop_id: i32) -> ShopSmsOrder {
        ShopSmsOrder {
            order_id,
            shop_id,
            parent_order_id: None,
            order_status: 0,
            pay_status: 0,
            pos_user_id: None,
            is_cycle_order: 0,
            is_card_order: 0,
        }
    }

    fn child(order_id: i32, shop_id: i32, parent: i32) -> ShopSmsOrder {
        ShopSmsOrder {
            parent_order_id: Some(parent),
            ..order(order_id, shop_id)
        }
    }

    #[test]
    fn single_order_sends_itself() {
        let o = order(1, 10);
        assert_eq!(
            resolve_shop_sms_targets(ShopSmsKind::NewOrder, &o, &[], None, &[]),
            vec![1]
        );
    }

    #[test]
    fn pos_order_never_sends() {
        let mut o = order(1, 10);
        o.pos_user_id = Some(7);
        o.pay_status = 2;
        assert!(resolve_shop_sms_targets(ShopSmsKind::NewOrder, &o, &[], None, &[]).is_empty());
        assert!(resolve_shop_sms_targets(ShopSmsKind::OrderPay, &o, &[], None, &[]).is_empty());
    }

    #[test]
    fn pay_sms_requires_fully_paid() {
        let mut o = order(1, 10);
        o.pay_status = 1; // 部分支付（如预售定金）
        assert!(resolve_shop_sms_targets(ShopSmsKind::OrderPay, &o, &[], None, &[]).is_empty());
        o.pay_status = 2;
        assert_eq!(
            resolve_shop_sms_targets(ShopSmsKind::OrderPay, &o, &[], None, &[]),
            vec![1]
        );
    }

    #[test]
    fn cross_shop_split_new_order_sends_each_child() {
        let parent = order(1, 0);
        let children = vec![child(2, 10, 1), child(3, 20, 1)];
        assert_eq!(
            resolve_shop_sms_targets(ShopSmsKind::NewOrder, &parent, &children, None, &[]),
            vec![2, 3]
        );
    }

    #[test]
    fn cross_shop_split_pay_expands_to_paid_children_only() {
        let mut parent = order(1, 0);
        parent.pay_status = 2;
        let mut c2 = child(2, 10, 1);
        c2.pay_status = 2;
        let c3 = child(3, 20, 1); // 未付清子单不发
        assert_eq!(
            resolve_shop_sms_targets(
                ShopSmsKind::OrderPay,
                &parent,
                &[c2, c3],
                None,
                &[]
            ),
            vec![2]
        );
    }

    #[test]
    fn same_shop_split_sends_parent_once_and_children_skip() {
        let parent = order(1, 10);
        let children = vec![child(2, 10, 1), child(3, 10, 1)];
        assert_eq!(
            resolve_shop_sms_targets(ShopSmsKind::NewOrder, &parent, &children, None, &[]),
            vec![1]
        );
        // 子单自己触发时去重跳过（下单/支付同口径）。
        let mut c2 = children[0];
        c2.pay_status = 2;
        assert!(resolve_shop_sms_targets(
            ShopSmsKind::NewOrder,
            &c2,
            &[],
            Some(&parent),
            &children
        )
        .is_empty());
        assert!(resolve_shop_sms_targets(
            ShopSmsKind::OrderPay,
            &c2,
            &[],
            Some(&parent),
            &children
        )
        .is_empty());
    }

    #[test]
    fn cross_shop_child_sends_itself() {
        let parent = order(1, 0);
        let children = vec![child(2, 10, 1), child(3, 20, 1)];
        assert_eq!(
            resolve_shop_sms_targets(
                ShopSmsKind::NewOrder,
                &children[0],
                &[],
                Some(&parent),
                &children
            ),
            vec![2]
        );
    }

    #[test]
    fn cycle_and_card_children_are_not_split_children() {
        let mut parent = order(1, 10);
        parent.is_cycle_order = 1;
        let children = vec![child(2, 10, 1)];
        assert_eq!(
            resolve_shop_sms_targets(ShopSmsKind::NewOrder, &parent, &children, None, &[]),
            vec![1]
        );
        parent.is_cycle_order = 0;
        parent.is_card_order = 1;
        assert_eq!(
            resolve_shop_sms_targets(ShopSmsKind::NewOrder, &parent, &children, None, &[]),
            vec![1]
        );
    }

    #[test]
    fn canceled_children_ignored() {
        let parent = order(1, 0);
        let mut canceled = child(2, 10, 1);
        canceled.order_status = 3;
        // 唯一子单已取消 ⇒ 无拆单，按父单发。
        assert_eq!(
            resolve_shop_sms_targets(ShopSmsKind::NewOrder, &parent, &[canceled], None, &[]),
            vec![1]
        );
    }

    #[test]
    fn compose_and_validate_mobile() {
        assert_eq!(compose_sms_mobile(None, Some("13800138000")), "13800138000");
        assert_eq!(
            compose_sms_mobile(Some("86"), Some("138 0013-8000")),
            "13800138000"
        );
        assert_eq!(compose_sms_mobile(Some("1"), Some("4155550132")), "14155550132");
        assert_eq!(compose_sms_mobile(Some("1"), Some("")), "");
        assert_eq!(compose_sms_mobile(None, None), "");

        assert!(validate_sms_mobile("", "").is_ok());
        assert!(validate_sms_mobile("", "13800138000").is_ok());
        assert!(validate_sms_mobile("86", "13800138000").is_ok());
        assert!(validate_sms_mobile("", "12345").is_err());
        assert!(validate_sms_mobile("", "23800138000").is_err());
        assert!(validate_sms_mobile("1", "4155550132").is_ok());
        assert!(validate_sms_mobile("12345", "4155550132").is_err());
        assert!(validate_sms_mobile("1", "123").is_err());
    }

    #[test]
    fn normalize_mobile_keep_clear_and_clean() {
        assert_eq!(normalize_sms_mobile(None, None).unwrap(), None);
        assert_eq!(
            normalize_sms_mobile(Some("86"), Some("")).unwrap(),
            Some((String::new(), String::new()))
        );
        assert_eq!(
            normalize_sms_mobile(Some("+1"), Some("415-555-0132")).unwrap(),
            Some(("1".to_string(), "4155550132".to_string()))
        );
        assert!(normalize_sms_mobile(None, Some("123")).is_err());
    }

    #[test]
    fn platform_key_follows_provider() {
        assert_eq!(platform_shop_mobile_key("1"), "smsShopMobile");
        assert_eq!(platform_shop_mobile_key("2"), "smsTencentShopMobile");
        assert_eq!(platform_shop_mobile_key("3"), "smsHuaweiShopMobile");
        assert_eq!(platform_shop_mobile_key("4"), "smsVolcengineShopMobile");
        assert_eq!(platform_shop_mobile_key(""), "smsShopMobile");
    }

    #[test]
    fn template_params_and_render() {
        let params = shop_sms_template_params("20261212001", Decimal::new(12345, 2));
        assert_eq!(
            params,
            vec![
                ("order".to_string(), "20261212001".to_string()),
                ("fee".to_string(), "123.45".to_string()),
            ]
        );
        assert_eq!(
            render_shop_sms_content(
                "订单号${order}，订单额${fee}",
                "20261212001",
                Decimal::new(100, 0)
            ),
            "订单号20261212001，订单额100.00"
        );
    }
}
