//! 退款特征测试（characterization tests）。
//!
//! 审计 A（#10）§6 P0 / 审计 B（#11）§8 高风险业务最低测试清单之
//! 「退款」部分：先锁住当前资金行为，再重构。
//!
//! - 本文件只加测试，不改任何生产代码；测试暴露的可疑行为只登记
//!   在报告里，不顺手修（修法另立线）。
//! - 行为级用例只走 `nextrade-services` / `nextrade-core` /
//!   `nextrade-infrastructure` 的公开 API，不依赖数据库、不发网络。
//! - 渠道分发、refund_sn 生成、余额幂等标记、取消/支付 CAS 接线
//!   无法从公开 API 触及，用 `include_str!` 源码断言锁定（与仓内
//!   既有 `record_refund_atomic_occupied_guard_wired` 同一 idiom）。
//! - 需要真实数据库的用例以 `NEXTTRADE_TEST_DATABASE_URL` 为显式
//!   开关：未设置时打印 `[skip]` 后返回；设置后仍连不上/建单失败
//!   时同样跳过并说明原因。切勿把该变量指向生产库。

use std::str::FromStr;
use std::sync::Arc;

use nextrade_core::models::payment::paylog::{PayOrderType, PayStatus, RefundStatus};
use nextrade_infrastructure::db::Repositories;
use nextrade_services::payment::paylog::{PaylogOrderRef, PaylogService};
use nextrade_services::payment::refund_apply::RefundApplyService;
use rust_decimal::Decimal;

/// 退款渠道分发源码（`services/src/payment/pay.rs`）。
const PAY_SVC_SRC: &str = include_str!("../src/payment/pay.rs");
/// 退款申请服务源码（`services/src/payment/refund_apply.rs`）。
const REFUND_APPLY_SRC: &str = include_str!("../src/payment/refund_apply.rs");
/// 支付流水服务源码。
const PAYLOG_SVC_SRC: &str = include_str!("../src/payment/paylog.rs");
/// 退款仓储源码。
const PAYLOG_REPO_SRC: &str = include_str!("../../infrastructure/src/db/repo/payment/paylog.rs");
/// 拉卡拉专属通道源码。
const LAKALA_SVC_SRC: &str = include_str!("../src/payment/lakala.rs");
/// 回调路由源码。
const ROUTE_SRC: &str = include_str!("../../api/public/src/routes/payment/paylog.rs");

fn dec(s: &str) -> Decimal {
    Decimal::from_str(s).unwrap()
}

/// 截取源码中 `start` 起至 `end` 之前的片段；找不到任一标记即失败。
fn slice_between<'a>(src: &'a str, start: &str, end: &str) -> &'a str {
    let s = src
        .find(start)
        .unwrap_or_else(|| panic!("源码中找不到起始标记: {start}"));
    let tail = &src[s..];
    let e = tail
        .find(end)
        .unwrap_or_else(|| panic!("源码中找不到结束标记: {end}（起始 {start} 之后）"));
    &tail[..e]
}

// —————————————————————————————— 状态词汇（公开 API） ——————————————————————————————

#[test]
fn refund_status_vocabulary() {
    assert!(matches!(RefundStatus::try_from(0), Ok(RefundStatus::Processing)));
    assert!(matches!(RefundStatus::try_from(1), Ok(RefundStatus::Success)));
    assert!(matches!(RefundStatus::try_from(2), Ok(RefundStatus::Failed)));
    assert_eq!(RefundStatus::Processing.name(), "处理中");
    assert_eq!(RefundStatus::Success.name(), "退款成功");
    assert_eq!(RefundStatus::Failed.name(), "退款失败");
    // 退款回调 `RefundStatus::try_from` 拒绝非法值（路由据此报
    // 「退款状态非法（应为 0/1/2）」）。
    assert!(RefundStatus::try_from(3).is_err());
    assert!(RefundStatus::try_from(-1).is_err());
    assert!(RefundStatus::try_from(99).is_err());
}

#[test]
fn pay_order_type_vocabulary() {
    assert!(matches!(PayOrderType::try_from(0), Ok(PayOrderType::Product)));
    assert!(matches!(PayOrderType::try_from(1), Ok(PayOrderType::Recharge)));
    assert!(matches!(PayOrderType::try_from(2), Ok(PayOrderType::Premium)));
    assert!(matches!(
        PayOrderType::try_from(3),
        Ok(PayOrderType::HubCrossOrder)
    ));
    assert!(PayOrderType::try_from(4).is_err());
    assert!(PayOrderType::try_from(-1).is_err());
}

#[test]
fn pay_status_vocabulary() {
    assert!(matches!(PayStatus::try_from(0), Ok(PayStatus::Unpaid)));
    assert!(matches!(PayStatus::try_from(1), Ok(PayStatus::Paid)));
    assert!(matches!(PayStatus::try_from(2), Ok(PayStatus::Refunded)));
    assert_eq!(PayStatus::Unpaid.name(), "待支付");
    assert_eq!(PayStatus::Paid.name(), "已支付");
    assert_eq!(PayStatus::Refunded.name(), "已退款");
    assert!(PayStatus::try_from(3).is_err());
}

#[test]
fn refund_apply_status_config_lists_five() {
    let cfg = RefundApplyService::status_config();
    assert_eq!(cfg.len(), 5);
    assert_eq!(cfg[0], (0, "待处理"));
    assert_eq!(cfg[1], (1, "处理中"));
    assert_eq!(cfg[2], (2, "已处理"));
    assert_eq!(cfg[3], (3, "已取消"));
    assert_eq!(cfg[4], (4, "已拒绝"));
}

// —————————————————————————————— 退款渠道分发（源码断言） ——————————————————————————————

#[test]
fn refund_via_channel_dispatch_table() {
    let body = slice_between(
        PAY_SVC_SRC,
        "pub async fn refund_via_channel(",
        "async fn stripe_refund(",
    );
    // 原支付交易号缺失时，任何渠道都不应发起退款。
    assert!(body.contains("原支付交易号缺失，无法退款"));
    // 已实现渠道臂：微信 / 支付宝 / Antom / Stripe / PayPal /
    // Xendit / 支付宝当面付 / 易支付族 / 码支付族 /
    // huifu 系（专属）/ lakala 系（专属）/ yabandpay 系（专属）/
    // yeepay·yunpay 族（含子渠道，gateway_family 归一后走通用）。
    for arm in [
        "\"wechat\" =>",
        "\"alipay\" =>",
        "\"antom\" =>",
        "\"stripe\" =>",
        "\"paypal\" =>",
        "\"xendit\" =>",
        "\"alipayF2f\" =>",
        "EPAY_TYPES.contains",
        "CODEPAY_TYPES.contains",
        "crate::payment::huifu::is_huifu_pay_code(other)",
        "crate::payment::lakala::is_lakala_pay_code(other)",
        "crate::payment::yabandpay::is_yabandpay_pay_code(other)",
        "gateway_family(other).is_some()",
    ] {
        assert!(body.contains(arm), "退款分发缺失渠道臂: {arm}");
    }
    // 码支付官方协议无退款接口：明确报错、走网关后台人工退款。
    assert!(body.contains("码支付渠道不支持接口退款"));
    // huifu 走专属退款（HuifuService::refund，原版协议）。
    assert!(
        body.contains("crate::payment::huifu::HuifuService::new"),
        "huifu 应走专属 HuifuService 退款"
    );
    assert!(
        body.contains(".refund(paylog, refund_sn, refund_amount)"),
        "huifu 专属退款落点缺失"
    );
    // lakala 走专属退款（lakala_refund → relation_refund）。
    assert!(
        body.contains("self.lakala_refund(paylog, refund_sn, refund_amount)"),
        "lakala 应走专属 lakala_refund"
    );
    // yabandpay 走专属退款（yabandpay_refund → v3.CreateRefund）。
    assert!(
        body.contains("self.yabandpay_refund(paylog, refund_sn, refund_amount)"),
        "yabandpay 应走专属 yabandpay_refund"
    );
    // yeepay / yunpay 走通用渠道退款（按渠道配置的退款地址 POST）。
    assert!(
        body.contains("self.generic_channel_refund(other, pay_sn, refund_sn, refund_amount)"),
        "yeepay/yunpay 应走通用渠道退款"
    );
    // 未知渠道：明确报错，不静默当作成功、不落到默认渠道。
    assert!(
        body.contains("该支付方式暂不支持退款"),
        "未知退款渠道必须明确报错"
    );
}

#[test]
fn refund_sn_is_deterministic_rf_format() {
    // refund_sn 只由申请 ID 导出（PR7-5）：同一申请任意时刻、
    // 任意次重试生成的都是同一单号，渠道侧凭此幂等。
    assert!(
        REFUND_APPLY_SRC.contains("pub(crate) fn refund_sn_for"),
        "refund_sn_for 应存在"
    );
    assert!(
        REFUND_APPLY_SRC.contains("format!(\"RF{refund_id}\")"),
        "refund_sn 格式必须为 RF{{refund_id}}"
    );
}

#[test]
fn persist_refund_sn_is_idempotent_update() {
    let body = slice_between(
        REFUND_APPLY_SRC,
        "async fn persist_refund_sn(",
        "pub async fn proactive_preview(",
    );
    // 只有空单号才写：重复落库不覆盖已生成的单号。
    assert!(
        body.contains("WHERE refund_id = $2 AND (refund_sn IS NULL OR refund_sn = '')"),
        "persist_refund_sn 必须只在空单号时写入"
    );
}

#[test]
fn duplicate_refund_sn_cross_order_is_rejected() {
    let body = slice_between(
        PAYLOG_SVC_SRC,
        "pub async fn record_refund(",
        "/// 更新退款状态（渠道回调/人工确认）。",
    );
    // 同一 refund_sn 已建行 → 幂等取回既有 ID，不重复占用额度。
    assert!(
        body.contains("WHERE refund_sn = $1"),
        "record_refund 必须按 refund_sn 幂等取回"
    );
    // 同一 refund_sn 被另一订单占用 → 明确报错。
    assert!(
        body.contains("已被其他订单占用"),
        "refund_sn 跨订单复用必须拒绝"
    );
    // 额度守卫必须把处理中（Processing）计入占用，不得只计成功。
    assert!(
        body.contains("status IN (0, 1)"),
        "record_refund 守卫必须把 Processing 纳入占用"
    );
}

#[test]
fn balance_refund_idempotency_marker() {
    let body = slice_between(
        REFUND_APPLY_SRC,
        "async fn credit_balance_refund(",
        "pub async fn handle_salesman_order_on_refund(",
    );
    // 幂等键 = 确定性 refund_sn：入账同事务落一条
    // refund_pay_code='balance'、transaction_id=refund_sn 的标记行；
    // 重复执行先查标记，已入账直接返回，余额只增一次。
    assert!(
        body.contains("refund_pay_code = 'balance'"),
        "余额退款标记行必须以 refund_pay_code='balance' 区分"
    );
    assert!(
        body.contains("transaction_id = $2"),
        "余额退款标记必须以 refund_sn 为 transaction_id"
    );
    assert!(
        body.contains("余额退款幂等命中"),
        "重复余额退款必须命中幂等分支"
    );
    // 带上限条件的原子累加：并发下即使锁失效也不得超额。
    assert!(
        body.contains("refund_amount + $1 <= pay_amount"),
        "余额退款累加必须带上限条件"
    );
    assert!(
        body.contains("FOR UPDATE"),
        "余额退款必须在事务内锁 paylog 行"
    );
}

// —————————————————————————————— 退款并发上限：无实现（源码断言） ——————————————————————————————

/// 当前行为：支付/退款三处服务文件里没有任何并发上限机制
/// （无 `Semaphore`、无令牌桶、无渠道并发数配置）。退款并发
/// 目前只靠行锁 + CAS + 事务内复核串行化（见
/// `record_refund`/`create_apply_atomic`/`credit_balance_refund`），
/// 审计 B §8 的「退款并发上限」一项在当前 main 无实现可锁定——
/// 本用例把「无上限」这一事实钉住：若后续补上限机制，须同步改
/// 本用例并补并发上限行为测试（SUSPECT-5，见报告）。
#[test]
fn no_refund_concurrency_cap_exists() {
    for (name, src) in [
        ("pay.rs", PAY_SVC_SRC),
        ("refund_apply.rs", REFUND_APPLY_SRC),
        ("paylog.rs", PAYLOG_SVC_SRC),
    ] {
        assert!(
            !src.contains("Semaphore"),
            "{name} 当前不存在并发上限机制（Semaphore）"
        );
        assert!(
            !src.contains("semaphore"),
            "{name} 当前不存在并发上限机制（semaphore）"
        );
    }
}

// —————————————————————————————— 取消订单与支付回调并发（源码断言） ——————————————————————————————

#[test]
fn cancel_vs_pay_uses_cas_transitions() {
    // 买家取消提交：先过状态门，再进事务内原子占用复核，最后
    // 条件更新支付状态（仅当仍为已支付）。
    let create = slice_between(
        REFUND_APPLY_SRC,
        "pub async fn create_buyer_cancel(",
        "/// 买家取消直退的立即执行",
    );
    assert!(
        create.contains("buyer_cancel_gate_error("),
        "买家取消必须先过状态门"
    );
    assert!(
        create.contains("create_apply_atomic("),
        "买家取消必须经事务内原子占用复核"
    );
    assert!(
        create.contains("set_order_pay_status(order_id, 2, 3)"),
        "买家取消提交后支付状态 2→3 必须条件更新"
    );
    // 订单关闭：只有仍为已支付（PAID）才可转已取消；支付状态
    // 3→4（退款中→已退款）同样条件更新。重复调用天然幂等。
    let close = slice_between(
        REFUND_APPLY_SRC,
        "pub async fn close_order_for_buyer_cancel(",
        "/// 买家取消申请提交后的站内信",
    );
    assert!(close.contains("transition_status("), "订单关闭必须走 CAS 流转");
    assert!(close.contains("PAID"), "订单关闭源状态必须为 PAID");
    assert!(close.contains("CANCELED"), "订单关闭目标状态必须为 CANCELED");
    assert!(
        close.contains("set_order_pay_status(order_id, 3, 4)"),
        "订单关闭后支付状态 3→4 必须条件更新"
    );
    // 条件更新本身：WHERE 带旧状态，不满足即 0 行、不报错。
    let cas = slice_between(
        REFUND_APPLY_SRC,
        "async fn set_order_pay_status(",
        "/// 买家取消申请提交后的站内信",
    );
    assert!(
        cas.contains("WHERE order_id = $2 AND pay_status = $3"),
        "set_order_pay_status 必须是 CAS 更新"
    );
}

#[test]
fn unknown_refund_channel_notify_is_rejected() {
    let arm = slice_between(
        ROUTE_SRC,
        "async fn refund_notify(",
        "/// 退款记录查询参数。",
    );
    assert!(arm.contains("待凭据联调"), "未知渠道退款回调必须拒绝");
    assert!(
        arm.contains("RefundStatus::try_from"),
        "退款回调状态必须过白名单转换"
    );
}

// —————————————————————————————— 退款状态更新：仓储原语无守卫（源码断言） ——————————————————————————————

/// 仓储原语口径：`update_refund_status` 是无条件 UPDATE（只按 ID），
/// `add_refund_amount` 是无条件累加；二者本身不承担「终态不可回退」
/// 或「已成功不再累加」的守卫。终态守卫与恰好一次累加位于服务层
/// 编排：`PaylogService::update_refund_status` 经仓储 CAS 变体
/// `transition_refund_status_with_event` 只允许处理中状态流转，并把
/// 成功累加与 `refund_settle` outbox 事件完成放进同一事务（SUSPECT-6
/// 已收口；DB 用例 `refund_success_webhook_accumulates_exactly_once`
/// 锁定新行为）。本用例只钉仓储原语保持无条件，供受控调用方复用。
#[test]
fn refund_status_update_has_no_terminal_guard() {
    let update = slice_between(
        PAYLOG_REPO_SRC,
        "pub async fn update_refund_status(",
        "/// 统计订单已成功退款的总额",
    );
    assert!(
        update.contains("UPDATE paylog_refund SET status = $1, notify_time = $2 WHERE paylog_refund_id = $3"),
        "update_refund_status 必须是按 ID 的无条件更新"
    );
    assert!(
        !update.contains("AND status"),
        "update_refund_status 当前无状态守卫"
    );
    let add = slice_between(
        PAYLOG_REPO_SRC,
        "pub async fn add_refund_amount(",
        "/// 取订单最新一笔",
    );
    assert!(
        add.contains("refund_amount = refund_amount + $1 WHERE paylog_id = $2"),
        "add_refund_amount 必须是无条件累加"
    );
}

// —————————————————————————————— 拉卡拉退款通知结算落点（源码断言） ——————————————————————————————

/// 拉卡拉退款通知（`apply_refund_notify`）必须走服务层
/// `PaylogService::update_refund_status` 结算：CAS 只允许处理中
/// 流转、成功时 `refund_settle` 事件与累加同事务，重复通知不
/// 重复累加。不得直调仓储原语 `PaylogRepository::
/// update_refund_status`（无条件更新、不累加——2026-12-10 核实
/// 拉卡拉曾因此漏累加 `paylog.refund_amount`），也不得在拉卡拉
/// 侧手工调 `add_refund_amount` 补累加（与事件口径双轨）。
/// DB 侧行为由 `lakala_refund_notify_accumulates_exactly_once`
/// 锁定。
#[test]
fn lakala_refund_notify_settles_through_paylog_service() {
    let body = slice_between(
        LAKALA_SVC_SRC,
        "pub async fn apply_refund_notify(",
        "#[cfg(test)]",
    );
    let compact: String = body.chars().filter(|c| !c.is_whitespace()).collect();
    assert!(
        compact.contains("PaylogService::new(repos)"),
        "拉卡拉退款通知必须经 PaylogService 结算"
    );
    assert!(
        compact.contains(".update_refund_status(refund_id,target)"),
        "拉卡拉退款通知必须调用服务层 update_refund_status"
    );
    assert!(
        compact.contains("RefundStatus::Success"),
        "拉卡拉退款通知必须以 RefundStatus 枚举流转"
    );
    assert!(
        !compact.contains(".payment.paylog.update_refund_status("),
        "拉卡拉退款通知不得直调仓储原语 update_refund_status（不累加）"
    );
    assert!(
        !compact.contains("add_refund_amount"),
        "拉卡拉侧不得手工累加 refund_amount（与 refund_settle 事件双轨）"
    );
    // 路由层接线：拉卡拉专属回调把 Arc<Repositories> 交给落点。
    assert!(
        ROUTE_SRC.contains("lakala::apply_refund_notify(state.repos.clone()"),
        "拉卡拉回调路由必须以 Arc 形式调用 apply_refund_notify"
    );
}

// —————————————————————————————— 数据库用例（需 NEXTTRADE_TEST_DATABASE_URL） ——————————————————————————————

/// 连接测试库；未设置变量或连不上时返回 None（调用方跳过）。
async fn test_pool() -> Option<sqlx::PgPool> {
    let url = std::env::var("NEXTTRADE_TEST_DATABASE_URL").ok()?;
    let conn = tokio::time::timeout(
        std::time::Duration::from_secs(5),
        sqlx::postgres::PgPoolOptions::new()
            .max_connections(2)
            .connect(&url),
    )
    .await
    .ok()?
    .ok()?;
    Some(conn)
}

fn unique_sn(prefix: &str) -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!("{prefix}{}-{}", std::process::id(), nanos % 1_000_000_000)
}

fn test_order(order_id: i32) -> PaylogOrderRef {
    PaylogOrderRef {
        order_id,
        order_sn: format!("TEST-ORDER-{order_id}"),
        total_amount: dec("100.00"),
        unpaid_amount: dec("100.00"),
        presale_type: None,
    }
}

async fn make_paylog(svc: &PaylogService, pay_sn: &str, order_id: i32) -> Option<i32> {
    match svc
        .create_or_reuse(
            Some(pay_sn),
            &test_order(order_id),
            "alipay",
            PayOrderType::Product,
            None,
            None,
        )
        .await
    {
        Ok(p) => Some(p.paylog_id),
        Err(e) => {
            eprintln!("[skip] 创建支付单失败（测试库结构/种子未就绪）: {e}");
            None
        }
    }
}

#[tokio::test]
async fn duplicate_refund_sn_returns_same_record() {
    let Some(pool) = test_pool().await else {
        eprintln!("[skip] 未设置 NEXTTRADE_TEST_DATABASE_URL，跳过重复 refund_sn DB 用例");
        return;
    };
    let repos = Arc::new(Repositories::new(pool));
    let svc = PaylogService::new(repos);
    let pay_sn = unique_sn("RFD");
    let order_id = 900_002;
    let Some(paylog_id) = make_paylog(&svc, &pay_sn, order_id).await else {
        return;
    };
    let refund_sn = unique_sn("RF");
    let first = svc
        .record_refund(paylog_id, order_id, &refund_sn, dec("10.00"), "t", 1, None)
        .await
        .expect("首次记录退款");
    // 同一 refund_sn 重复提交 → 返回既有 ID，不重复占用额度。
    let second = svc
        .record_refund(paylog_id, order_id, &refund_sn, dec("10.00"), "t", 1, None)
        .await
        .expect("重复 refund_sn 不应报错");
    assert_eq!(second, first, "重复 refund_sn 必须幂等取回既有 ID");
    // 同一 refund_sn 被另一订单占用 → 拒绝。
    let cross = svc
        .record_refund(paylog_id, order_id + 1, &refund_sn, dec("10.00"), "t", 1, None)
        .await;
    assert!(cross.is_err(), "refund_sn 跨订单复用必须拒绝");
    assert!(
        cross.unwrap_err().to_string().contains("已被其他订单占用"),
        "跨订单错误信息必须指明占用"
    );
}

/// 新口径（SUSPECT-6 已收口）：退款成功回调经服务层
/// `update_refund_status` 处理时，状态只允许从处理中流转到成功，
/// 且 `paylog.refund_amount` 只累加一次；渠道重复投递同一成功
/// 回调不得再次累加。路由层不再另行调用仓储累加原语。
#[tokio::test]
async fn refund_success_webhook_accumulates_exactly_once() {
    let Some(pool) = test_pool().await else {
        eprintln!("[skip] 未设置 NEXTTRADE_TEST_DATABASE_URL，跳过退款回调恰好一次累加 DB 用例");
        return;
    };
    let repos = Arc::new(Repositories::new(pool));
    let svc = PaylogService::new(repos.clone());
    let pay_sn = unique_sn("RFB");
    let order_id = 900_003;
    let Some(paylog_id) = make_paylog(&svc, &pay_sn, order_id).await else {
        return;
    };
    let refund_sn = unique_sn("RF");
    let refund_id = svc
        .record_refund(paylog_id, order_id, &refund_sn, dec("10.00"), "t", 1, None)
        .await
        .expect("记录退款");
    // 第一次退款成功回调：服务层完成状态流转并累加 10.00。
    svc.update_refund_status(refund_id, RefundStatus::Success)
        .await
        .expect("更新退款状态");
    // 重复的同一成功回调（渠道重发）：不得再次累加。
    svc.update_refund_status(refund_id, RefundStatus::Success)
        .await
        .expect("重复更新退款状态");
    let row = repos
        .payment
        .paylog
        .find_latest_by_pay_sn(&pay_sn)
        .await
        .expect("查询支付单")
        .expect("支付单应存在");
    assert_eq!(
        row.refund_amount,
        dec("10.00"),
        "重复退款成功回调必须只累加一次"
    );
}

/// 拉卡拉退款通知落点（`apply_refund_notify`）的恰好一次累加：
/// 同一退款成功通知重复投递两次，`paylog.refund_amount` 只增加
/// 一次（2026-12-10 漏累加修复的回归用例——修复前该函数直调
/// 仓储原语只改状态，本用例的金额断言恒为 0 而失败）。
#[tokio::test]
async fn lakala_refund_notify_accumulates_exactly_once() {
    let Some(pool) = test_pool().await else {
        eprintln!("[skip] 未设置 NEXTTRADE_TEST_DATABASE_URL，跳过拉卡拉退款通知 DB 用例");
        return;
    };
    let repos = Arc::new(Repositories::new(pool));
    let svc = PaylogService::new(repos.clone());
    let pay_sn = unique_sn("RFL");
    let order_id = 900_004;
    let Some(paylog_id) = make_paylog(&svc, &pay_sn, order_id).await else {
        return;
    };
    let refund_sn = unique_sn("RF");
    svc.record_refund(paylog_id, order_id, &refund_sn, dec("10.00"), "t", 1, None)
        .await
        .expect("记录退款");
    // 未知退款单号 → Ok(false)（路由据此回 FAIL）。
    let missing = nextrade_services::payment::lakala::apply_refund_notify(
        repos.clone(),
        "RF-NOT-EXIST",
        true,
    )
    .await
    .expect("未知退款单不应报错");
    assert!(!missing, "未知退款单号必须返回 Ok(false)");
    // 第一次成功通知：状态流转 + 累加 10.00。
    let first = nextrade_services::payment::lakala::apply_refund_notify(
        repos.clone(),
        &refund_sn,
        true,
    )
    .await
    .expect("首次退款通知");
    assert!(first, "已存在的退款单必须返回 Ok(true)");
    // 重复投递同一成功通知：不得再次累加。
    let second = nextrade_services::payment::lakala::apply_refund_notify(
        repos.clone(),
        &refund_sn,
        true,
    )
    .await
    .expect("重复退款通知");
    assert!(second, "重复退款通知必须幂等返回 Ok(true)");
    let row = repos
        .payment
        .paylog
        .find_latest_by_pay_sn(&pay_sn)
        .await
        .expect("查询支付单")
        .expect("支付单应存在");
    assert_eq!(
        row.refund_amount,
        dec("10.00"),
        "拉卡拉退款成功通知重复投递必须只累加一次"
    );
}

/// 取消订单与支付回调并发的取消侧骨架。
///
/// 完整竞态（买家取消与支付回调同时到达同一订单）需要订单行 +
/// 退款申请种子 + 取消配置种子，超出当前测试库裸表范围，故本
/// 用例只锁定可确定的一端：不存在的订单上发起买家取消永不成功
///（查不到订单 → NotFound，或功能未开启 → 400）。完整双路竞态
/// 的手动步骤见报告「待办」：以同一订单同时发起
/// `create_buyer_cancel` 与 `mark_paid_by_pay_sn`，断言最终只
/// 有一条路获胜（订单要么已取消退款、要么已支付，支付状态不
/// 应同时为「已支付」与「已退款」）。
#[tokio::test]
async fn cancel_vs_payment_race_cancel_side_skeleton() {
    let Some(pool) = test_pool().await else {
        eprintln!("[skip] 未设置 NEXTTRADE_TEST_DATABASE_URL，跳过取消侧骨架 DB 用例");
        return;
    };
    let repos = Arc::new(Repositories::new(pool));
    let svc = RefundApplyService::new(repos);
    let result = svc.create_buyer_cancel(9_999_999, 1, None).await;
    match result {
        Ok(id) => panic!("不存在的订单上发起买家取消必须失败，实际 Ok({id})"),
        Err(_) => {}
    }
}
