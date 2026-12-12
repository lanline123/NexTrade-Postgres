//! 线下支付认款 DTO / VO（v5.8.61；后台登记收款入口【原版有·v5.8.67】）。

use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OfflinePaymentClaimSubmitDTO {
    pub order_id: Option<i32>,
    pub transfer_time: Option<i64>,
    pub payer_name: Option<String>,
    pub payer_account: Option<String>,
    pub bank_serial_no: Option<String>,
    pub voucher_urls: Option<Vec<String>>,
    pub remark: Option<String>,
}

/// 后台登记收款参数（【原版有·v5.8.67】`register`）。
///
/// 金额口径同 v6：固定为本期应收（全款/定金/尾款），`amount` 仅作
/// 前端回显校验——传入时必须与预览 `dueAmount` 相等，不允许登记
/// 部分金额（部分到账走驳回/改价后重新登记，避免认款金额与阶段
/// 应收不一致时入账链拒绝）。`payMethod` 为我方在 v6 转账字段之外
/// 补的收款方式枚举（银行转账/支付宝/微信/现金/其他），落
/// `offline_payment_claim.pay_method`（迁移 047）。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OfflinePaymentRegisterDTO {
    pub order_id: Option<i32>,
    pub amount: Option<Decimal>,
    pub pay_method: Option<String>,
    pub transfer_time: Option<i64>,
    pub payer_name: Option<String>,
    pub payer_account: Option<String>,
    pub bank_serial_no: Option<String>,
    pub voucher_urls: Option<Vec<String>>,
    pub remark: Option<String>,
}

/// 登记收款预览（【原版有·v5.8.67】`registerPreview`）：本期应收。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OfflinePaymentRegisterPreviewVO {
    pub order_id: i32,
    pub order_sn: String,
    pub pay_stage: i32,
    pub pay_stage_name: String,
    pub due_amount: Decimal,
    /// 已有待审核认款单时回填其 ID，前端改走审核而非登记（0 = 无）。
    pub pending_claim_id: i32,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OfflinePaymentClaimAuditDTO {
    pub claim_id: Option<i32>,
    pub pass: Option<bool>,
    pub audit_remark: Option<String>,
    pub reject_reason: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OfflinePaymentClaimVO {
    pub claim_id: i32,
    pub order_id: i32,
    pub order_sn: String,
    pub user_id: i32,
    pub shop_id: i32,
    pub claimed_amount: Decimal,
    pub pay_stage: i32,
    pub pay_stage_name: String,
    pub transfer_time: i64,
    pub payer_name: String,
    pub payer_account: String,
    pub bank_serial_no: String,
    pub voucher_urls: Vec<String>,
    pub remark: String,
    pub status: i32,
    pub status_name: String,
    pub review_admin_id: i32,
    pub review_time: i64,
    pub paid_time: i64,
    pub audit_remark: String,
    pub reject_reason: String,
    pub add_time: i64,
    pub update_time: i64,
    /// 来源：0 买家提交 / 1 后台登记（v6 `source`，迁移 047）。
    pub source: i32,
    pub source_name: String,
    /// 后台登记的收款方式枚举（买家提交为空串）。
    pub pay_method: String,
    pub pay_method_name: String,
}

pub fn stage_name(stage: i32) -> String {
    match stage {
        1 => "定金".into(),
        2 => "尾款".into(),
        _ => "全款".into(),
    }
}

pub fn status_name(status: i32) -> String {
    match status {
        1 => "审核通过".into(),
        2 => "已驳回".into(),
        _ => "待审核".into(),
    }
}

pub fn source_name(source: i32) -> String {
    match source {
        1 => "后台登记".into(),
        _ => "买家提交".into(),
    }
}

/// 后台登记收款方式枚举（值落库，文案下发）。
pub const PAY_METHODS: [(&str, &str); 5] = [
    ("bank_transfer", "银行转账"),
    ("alipay", "支付宝"),
    ("wechat", "微信"),
    ("cash", "现金"),
    ("other", "其他"),
];

#[must_use]
pub fn pay_method_name(code: &str) -> String {
    PAY_METHODS
        .iter()
        .find(|(c, _)| *c == code)
        .map(|(_, n)| (*n).to_string())
        .unwrap_or_default()
}

/// 归一化收款方式：空缺省银行转账（线下支付默认口径）；非法值返回 None。
#[must_use]
pub fn normalize_pay_method(raw: Option<&str>) -> Option<String> {
    let code = raw.map(str::trim).filter(|s| !s.is_empty()).unwrap_or("bank_transfer");
    PAY_METHODS
        .iter()
        .any(|(c, _)| *c == code)
        .then(|| code.to_string())
}

/// 管理端线下收款作用域（登记/预览/审核/详情/列表共用同一判定）。
///
/// 供应商账号没有店铺维度：旧口径 `scoped_shop_id()` 对供应商返回
/// `Some(0)`，与平台自营订单 `shop_id = 0` 重合，供应商可登记/审核
/// 自营线下单。本类型把三类账号拆开，供应商只认订单 `vendor_id`
/// 归属，绝不与自营 `shop_id = 0` 比对；作用域缺失（店铺型账号未绑
/// 店、供应商令牌无 vendor_id）一律 `Denied` fail-closed。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OfflineClaimScope {
    /// 平台账号（含自营运营）：不限店铺/供应商。
    Platform,
    /// 店铺账号：仅本店订单（`shop_id > 0`）。
    Shop(i32),
    /// 供应商账号：仅 `vendor_id` 归属本供应商的订单。
    Vendor(i32),
    /// 作用域缺失：拒绝一切。
    Denied,
}

impl OfflineClaimScope {
    /// 是否可操作该订单（认款单以其订单的 shop/vendor 归属判定；
    /// 订单缺失时 vendor_id 传 `None`，供应商即被拒）。
    #[must_use]
    pub fn can_access_order(&self, shop_id: i32, vendor_id: Option<i32>) -> bool {
        match *self {
            Self::Platform => true,
            Self::Shop(scope) => scope > 0 && shop_id == scope,
            Self::Vendor(scope) => scope > 0 && vendor_id == Some(scope),
            Self::Denied => false,
        }
    }

    #[must_use]
    pub fn is_denied(&self) -> bool {
        matches!(self, Self::Denied)
    }
}

/// 订单列表/详情「确认收款」入口门（【原版有·v5.8.67】
/// `availableActions.confirmOfflinePayment`）。
///
/// 纯状态判定（作用域/权限由列表查询与登记/审核接口强制，见服务层）：
/// 线下支付 + 未支付 + 待付款主订单，且最新认款单不是「已通过未入账」
/// （入账中不重复开入口）；无认款单（买家未申报）同样开入口走登记，
/// 待审核走审核、已驳回可重新登记。
#[must_use]
pub fn confirm_offline_payment_available(
    pay_type_id: i32,
    pay_status: i32,
    order_status: i32,
    parent_order_id: Option<i32>,
    latest_claim_status: Option<i32>,
    latest_claim_paid_time: i64,
) -> bool {
    // pay_type 3 = 线下支付（order_admin::pay_type::OFFLINE）；此处不引
    // order_admin 避免模型层循环依赖，数值与该常量单测对齐。
    if pay_type_id != 3 || pay_status != 0 || order_status != 0 {
        return false;
    }
    if parent_order_id.is_some_and(|p| p > 0) {
        return false;
    }
    !matches!(latest_claim_status, Some(1) if latest_claim_paid_time == 0)
}

/// 登记参数校验（纯函数，服务层调用；文案对齐 v6 `validateRegisterDetails`
/// 并补金额/方式两项）。返回归一化后的收款方式。
///
/// # Errors
/// 转账时间缺失/晚于当前（容忍 300 秒时钟差）、字段超长、凭证超 3 张、
/// 金额与本期应收不一致、收款方式非法时返回对应文案。
pub fn validate_register(
    dto: &OfflinePaymentRegisterDTO,
    due_amount: Decimal,
    now: i64,
) -> Result<String, &'static str> {
    let transfer_time = dto.transfer_time.unwrap_or(0);
    if transfer_time <= 0 {
        return Err("请填写转账时间");
    }
    if transfer_time > now + 300 {
        return Err("转账时间不能晚于当前时间");
    }
    if let Some(amount) = dto.amount {
        if amount != due_amount {
            return Err("登记金额须等于本期应收，请刷新后重试");
        }
    }
    let over = |v: &Option<String>, max: usize| {
        v.as_deref().map(str::trim).is_some_and(|s| s.chars().count() > max)
    };
    if over(&dto.payer_name, 100) || over(&dto.payer_account, 100) || over(&dto.bank_serial_no, 100) {
        return Err("付款人姓名、付款账号、转账流水号均不能超过 100 个字");
    }
    if over(&dto.remark, 500) {
        return Err("备注不能超过 500 个字");
    }
    let vouchers = dto
        .voucher_urls
        .as_deref()
        .map(|urls| urls.iter().filter(|u| !u.trim().is_empty()).count())
        .unwrap_or(0);
    if vouchers > 3 {
        return Err("收款凭证最多上传 3 张");
    }
    normalize_pay_method(dto.pay_method.as_deref()).ok_or("收款方式不正确")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scope_vendor_cannot_touch_self_operated_order() {
        // 自营单 shop_id=0、无 vendor 归属：供应商被拒（旧 Some(0) 口径会放行）
        let vendor = OfflineClaimScope::Vendor(3);
        assert!(!vendor.can_access_order(0, None));
        assert!(!vendor.can_access_order(0, Some(0)));
        // 他人供应商单 / 商家单同样被拒
        assert!(!vendor.can_access_order(0, Some(4)));
        assert!(!vendor.can_access_order(9, None));
        // 订单缺失（vendor 归属未知）被拒
        assert!(!vendor.can_access_order(9, None));
    }

    #[test]
    fn scope_vendor_own_order_and_platform_allowed() {
        // 自己 vendor 归属单放行（无论挂自营还是商家店铺）
        let vendor = OfflineClaimScope::Vendor(3);
        assert!(vendor.can_access_order(0, Some(3)));
        assert!(vendor.can_access_order(9, Some(3)));
        // 平台放行自营单与任意单
        assert!(OfflineClaimScope::Platform.can_access_order(0, None));
        assert!(OfflineClaimScope::Platform.can_access_order(9, Some(3)));
    }

    #[test]
    fn scope_shop_and_denied_fail_closed() {
        let shop = OfflineClaimScope::Shop(9);
        assert!(shop.can_access_order(9, None));
        assert!(shop.can_access_order(9, Some(3)));
        // 店铺账号碰自营单 / 他店单被拒
        assert!(!shop.can_access_order(0, None));
        assert!(!shop.can_access_order(8, None));
        // 缺失作用域与非法 0 作用域一律拒绝
        assert!(!OfflineClaimScope::Denied.can_access_order(0, None));
        assert!(!OfflineClaimScope::Shop(0).can_access_order(0, None));
        assert!(!OfflineClaimScope::Vendor(0).can_access_order(0, Some(0)));
        assert!(OfflineClaimScope::Denied.is_denied());
    }

    #[test]
    fn confirm_gate_matrix() {
        // 买家未申报（无认款单）：开入口走登记
        assert!(confirm_offline_payment_available(3, 0, 0, None, None, 0));
        // 待审核 / 已驳回：开入口（审核 / 重新登记）
        assert!(confirm_offline_payment_available(3, 0, 0, None, Some(0), 0));
        assert!(confirm_offline_payment_available(3, 0, 0, None, Some(2), 0));
        // 已通过未入账：入账中不开入口
        assert!(!confirm_offline_payment_available(3, 0, 0, None, Some(1), 0));
        // 非线下 / 已支付 / 非待付款 / 拆单子单：不开
        assert!(!confirm_offline_payment_available(1, 0, 0, None, None, 0));
        assert!(!confirm_offline_payment_available(3, 2, 1, None, None, 0));
        assert!(!confirm_offline_payment_available(3, 0, 3, None, None, 0));
        assert!(!confirm_offline_payment_available(3, 0, 0, Some(9), None, 0));
    }

    #[test]
    fn validate_register_rules() {
        let due = Decimal::from(100);
        let ok = OfflinePaymentRegisterDTO {
            order_id: Some(1),
            amount: Some(due),
            pay_method: Some("alipay".into()),
            transfer_time: Some(1_000),
            ..Default::default()
        };
        assert_eq!(validate_register(&ok, due, 2_000).unwrap(), "alipay");
        // 缺省方式 = 银行转账；金额不传不校验（固定本期应收）
        let bare = OfflinePaymentRegisterDTO { transfer_time: Some(1_000), ..Default::default() };
        assert_eq!(validate_register(&bare, due, 2_000).unwrap(), "bank_transfer");
        let bad_amount = OfflinePaymentRegisterDTO { amount: Some(Decimal::from(99)), ..ok.clone() };
        assert!(validate_register(&bad_amount, due, 2_000).is_err());
        let future = OfflinePaymentRegisterDTO { transfer_time: Some(9_999), ..ok.clone() };
        assert!(validate_register(&future, due, 2_000).is_err());
        let no_time = OfflinePaymentRegisterDTO { transfer_time: None, ..ok.clone() };
        assert!(validate_register(&no_time, due, 2_000).is_err());
        let many = OfflinePaymentRegisterDTO {
            voucher_urls: Some(vec!["a".into(), "b".into(), "c".into(), "d".into()]),
            ..ok.clone()
        };
        assert!(validate_register(&many, due, 2_000).is_err());
        let bad_method = OfflinePaymentRegisterDTO { pay_method: Some("btc".into()), ..ok };
        assert!(validate_register(&bad_method, due, 2_000).is_err());
    }

    #[test]
    fn register_dto_camel_case() {
        let dto: OfflinePaymentRegisterDTO = serde_json::from_str(
            r#"{"orderId":7,"amount":"12.30","payMethod":"cash","transferTime":1000,"voucherUrls":["a.png"]}"#,
        )
        .unwrap();
        assert_eq!(dto.order_id, Some(7));
        assert_eq!(dto.pay_method.as_deref(), Some("cash"));
        assert_eq!(pay_method_name("cash"), "现金");
        assert_eq!(source_name(1), "后台登记");
    }
}
