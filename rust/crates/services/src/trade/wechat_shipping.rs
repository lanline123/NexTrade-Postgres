//! 微信小程序发货信息录入上报（v6 `WechatShippingReporter` 对位移植）。
//!
//! 【原版有·v6.0.1】小程序订单发货后须向微信
//! `POST /wxa/sec/order/upload_shipping_info` 录入发货信息，否则微信侧
//! 订单中心长期「待发货」、影响资金结算与小程序交易评分。v6 口径：
//!
//! - 以**支付单（pay_sn）**为上报单位串行化：同一支付单拆出的多个
//! 子单（店铺拆分/部分发货剩余子单）汇总成一次上报；全部参与订单
//! 发完才上报（`ready`），未发完等待重评估；
//! - 快递包裹 2..=15 个走分拆发货（delivery_mode=2，
//! is_all_delivered=true），单包裹统一发货（mode=1）；无快递包裹
//! （商家配送/无需配送/虚拟）logistics_type=3 空单号一条；
//! - 账本 `order_wechat_shipping_report`（迁移 072 占位）记状态与
//! 成功次数：**最多成功上报两次**（首次 + 物流变更后的一次修正），
//! 第二次结果不确定转人工核对（status=3），不再自动重发；
//! - 发送前先查微信侧状态（`get_order`）：已发货（order_state=5）
//! 直接收口；已被旧链上报过（状态 2/3/4/6）记一次已上报，
//! 本次作为第二次修正发送；
//! - 付款人 openid/transaction_id 必须来自**原交易查单**
//! （`GET /v3/pay/transactions/out-trade-no/{pay_sn}`），并校验
//! appid=小程序 appid、mchid、trade_state SUCCESS/REFUND——后台
//! 发货请求头不代表原支付端，不能用当前会员授权记录代替；
//! - 上报失败只留痕重试，**绝不阻塞发货主链**（触发点全部
//! spawn/落延迟任务，错误只记日志与账本 last_error）。
//!
//! 与 v6 的形态差异（我方适配，均在 REPORT 明示）：
//! - NexTrade 无 `order_shipment` 包裹表：包裹 = 参与订单本身
//! （一单一条物流），部分发货剩余子单经 parent_order_id 家族
//! 展开并入参与集；
//! - 补偿重试复用通用 `delayed_task`（047）而非 v6 专用同步任务表：
//! 任务类型 [`TASK_TYPE`]，未发完时按小时链式续排（上限
//! [`MAX_WAIT_ROUNDS`] 轮），失败走 delayed_task 退避/死信；
//! - 店铺独立小程序作用域订单：原交易 appid 为店铺 appid，与平台
//! 小程序配置不一致时按 v6 同口径跳过并留痕（店铺小程序凭据
//! 上报另立项，不在此伪造）。
//!
//! 配置座位（既有，无新增）：`wechatMiniProgramAppId/Secret`
//! （支付设置→微信小程序支付）、`wechatPayMchid` 等商户 V3 配置。
//! 未配置时明确跳过并记日志，不假成功。

use std::sync::Arc;

use serde_json::{json, Value};
use nextrade_common::utils;
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

/// delayed_task 任务类型（分发键，见 `system::delayed_task`）。
pub const TASK_TYPE: &str = "wechat.shipping_report";
/// 未发完续排间隔（秒）：拆单子单可能数小时后才发，小时级足够。
pub const WAIT_RETRY_SECS: i64 = 3_600;
/// 未发完最多续排轮数（48 小时后停链，账本留痕待人工）。
pub const MAX_WAIT_ROUNDS: i64 = 48;
/// 账本认领租约（秒）：发送中进程中断后到期可被重新认领。
const CLAIM_LEASE_SECS: i64 = 300;

// 账本状态（与 v6 OrderWechatShippingReport 逐值一致）。
const ST_PENDING: i32 = 0;
const ST_SENT: i32 = 1;
const ST_FAILED: i32 = 2;
const ST_SECOND_REVIEW: i32 = 3;
const ST_SECOND_SENDING: i32 = 4;
const ST_FIRST_SENDING: i32 = 5;
const ST_FIRST_REVIEW: i32 = 6;

/// 上报结果（v6 Outcome）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outcome {
    /// 已收口（上报成功/微信侧已发货/无需上报/次数已满）。
    Done,
    /// 待重试（未发完/被拒绝/准备失败/租约冲突）。
    Retry,
    /// 第二次结果不确定，人工核对，不再自动发送。
    ManualReview,
}

// ————————————————————— 计划构建（纯函数，v6 WechatShippingPlan） —————————————————————

/// 一个包裹（NexTrade 形态：一张参与订单的物流快照）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Parcel {
    pub shipping_method: i32,
    pub tracking_no: String,
    pub express_company: String,
    pub item_desc: String,
}

/// 一张参与订单。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Member {
    pub order_id: i32,
    pub valid: bool,
    pub cancelled: bool,
    pub fulfilled: bool,
    /// 1 快递 / 3 虚拟·无需配送（v6 isPickup 恒 false，无 4 自提）。
    pub logistics_type: i32,
    pub parcels: Vec<Parcel>,
}

/// 上报条目（shipping_list 元素）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Entry {
    pub tracking_no: String,
    pub express_company: String,
    pub item_desc: String,
}

/// 支付单级上报计划。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ShippingPlan {
    pub ready: bool,
    pub delivery_mode: i32,
    pub logistics_type: i32,
    pub is_all_delivered: Option<bool>,
    pub entries: Vec<Entry>,
    pub participant_order_ids: Vec<i32>,
}

fn limit120(value: &str) -> String {
    value.chars().take(120).collect()
}

fn is_express(parcel: &Parcel) -> bool {
    // shipping_method 1 物流 / 4 电子面单（core shipping_method 常量）。
    (parcel.shipping_method == 1 || parcel.shipping_method == 4)
    &&!&&! !parcel.tracking_no.trim().is_empty()
}

/// 构建计划（逐条对照 v6 `WechatShippingPlan.build`）。
#[must_use]
pub fn build_plan(members: &[Member]) -> ShippingPlan {
    let participants: Vec<&Member> = members
    .iter()
    .filter(|m| m.valid &&!&&! !m.cancelled)
    .collect();
    let ids: Vec<i32> = participants.iter().map(|m| m.order_id).collect();
    if participants.is_empty() || participants.iter().any(|m|!m.fulfilled) {
        return ShippingPlan {
            ready: false,
            delivery_mode: 1,
            logistics_type: 0,
            is_all_delivered: None,
            entries: Vec::new(),
            participant_order_ids: ids,
        };
    }
    let parcels: Vec<&Parcel> = participants.iter().flat_map(|m| m.parcels.iter()).collect();
    let express: Vec<&Parcel> = participants
    .iter()
    .filter(|m| m.logistics_type == 1)
    .flat_map(|m| m.parcels.iter())
    .filter(|p| is_express(p))
    .collect();
    if !express.is_empty() && express.len() == parcels.len() && express.len() <= 15 {
        let split = express.len() > 1;
        return ShippingPlan {
            ready: true,
            delivery_mode: if split { 2} else { 1},
            logistics_type: 1,
            is_all_delivered: split.then_some(true),
            entries: express
            .iter()
            .map(|p| Entry {
                    tracking_no: p.tracking_no.clone(),
                    express_company: p.express_company.clone(),
                    item_desc: limit120(&p.item_desc),
            })
            .collect(),
            participant_order_ids: ids,
        };
    }
    let description = limit120(
        &parcels
        .iter()
        .map(|p| p.item_desc.trim())
        .filter(|d|!d.is_empty())
        .collect::<Vec<_>>()
        .join("，"),
    );
    if express.is_empty() {
        return ShippingPlan {
            ready: true,
            delivery_mode: 1,
            logistics_type: participants[0].logistics_type,
            is_all_delivered: None,
            entries: vec![Entry {
                    tracking_no: String::new(),
                    express_company: String::new(),
                    item_desc: description,
            }],
            participant_order_ids: ids,
        };
    }
    // 混合形态（部分快递部分非快递，或快递包裹 >15）：v6 退化为
    // 统一发货只报第一个快递包裹，描述合并全部。
    let first = express[0];
    ShippingPlan {
        ready: true,
        delivery_mode: 1,
        logistics_type: 1,
        is_all_delivered: None,
        entries: vec![Entry {
                tracking_no: first.tracking_no.clone(),
                express_company: first.express_company.clone(),
                item_desc: description,
        }],
        participant_order_ids: ids,
    }
}

/// 计划摘要哈希（v6 PaymentPlan.hash：pay_sn+mode+type+all+entries）。
/// 物流变更后摘要变化才允许第二次上报，同摘要不重复发送。
#[must_use]
pub fn plan_hash(pay_sn: &str, plan: &ShippingPlan) -> String {
    let entries: Vec<Value> = plan
    .entries
    .iter()
    .map(|e| json!([e.tracking_no, e.express_company, e.item_desc]))
    .collect();
    let raw = json!([
            pay_sn,
            plan.delivery_mode,
            plan.logistics_type,
            plan.is_all_delivered,
            entries
    ])
    .to_string();
    utils::sha256_hex(raw.as_bytes())
}

/// 收件人联系方式掩码（v6 PhoneUtil.hideBetween：保留前 3 后 4，
/// 中间打码；顺丰必填 contact，其余一并带上与 v6 一致）。
#[must_use]
pub fn mask_contact(value: &str) -> String {
    let chars: Vec<char> = value.trim().chars().collect();
    if chars.len() <= 7 {
        return value.trim().to_string();
    }
    let head: String = chars[..3].iter().collect();
    let tail: String = chars[chars.len() - 4..].iter().collect();
    format!("{head}****{tail}")
}

// ————————————————————— 服务 —————————————————————

#[derive(Debug, Clone, sqlx::FromRow)]
struct OrderRow {
    order_id: i32,
    order_status: i32,
    shipping_status: i32,
    is_valid: i32,
    shipping_method: i32,
    logistics_id: i32,
    tracking_no: String,
    mobile: String,
    order_source: String,
}

#[derive(Debug, Clone, sqlx::FromRow)]
struct LedgerRow {
    status: i32,
    upload_count: i32,
    last_request_hash: String,
    last_error: String,
}

/// 微信发货上报服务。构造方式与其它服务一致：现场 `new(repos.clone())`。
pub struct WechatShippingService {
    repos: Arc<Repositories>,
}

fn db_err(e: sqlx::Error) -> Error {
    Error::Database(e.to_string())
}

fn now_secs() -> i64 {
    utils::now_seconds()
}

impl WechatShippingService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos}
    }

    /// 发货/改物流后的触发入口（不阻塞主链）：仅小程序订单登记
    /// 补偿任务并即时尝试一次；任何失败只记日志。
    pub fn trigger_after_shipping(repos: Arc<Repositories>, order_id: i32) {
        tokio::spawn(async move {
                let svc = Self::new(repos.clone());
                match svc.order_source(order_id).await {
                    Ok(Some(source)) if source == "miniProgram" => {}
                    Ok(_) => return,
                    Err(e) => {
                        tracing::warn!("微信发货上报触发查单失败 order_id={order_id}: {e}");
                        return;
                    }
                }
                // 先落补偿任务（即时尝试崩溃/失败也有退避重试兜底），
                // 再即时上报；成功后由任务侧幂等收口（账本次数/摘要判定）。
                if let Err(e) = crate::system::delayed_task::DelayedTaskService::new(repos)
                .schedule(
                    TASK_TYPE,
                    &format!("order:{order_id}"),
                    json!({ "orderId": order_id, "waitRounds": 0}),
                    60,
                )
                .await
                {
                    tracing::warn!("微信发货补偿任务登记失败 order_id={order_id}: {e}");
                }
                match svc.report_by_order(order_id).await {
                    Ok(Outcome::Done) => {}
                    Ok(outcome) => {
                        tracing::info!("微信发货即时上报未收口 order_id={order_id} outcome={outcome:?}")
                    }
                    Err(e) => {
                        tracing::warn!("微信发货即时上报异常（不影响发货）order_id={order_id}: {e}")
                    }
                }
        });
    }

    async fn order_source(&self, order_id: i32) -> Result<Option<String>> {
        let row: Option<(String,)> =
        sqlx::query_as("SELECT order_source FROM \"order\" WHERE order_id=$1")
        .bind(order_id)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(db_err)?;
        Ok(row.map(|r| r.0))
    }

    /// 按订单重评估（发货即时/改物流/补偿任务共用入口）。
    ///
    /// # Errors
    /// 数据库读写失败（微信侧失败收敛为 Outcome::Retry，不抛错）。
    pub async fn report_by_order(&self, order_id: i32) -> Result<Outcome> {
        let Some(pay_sn) = self.find_pay_sn(order_id).await? else {
            // 无已支付微信流水：非微信支付订单无需上报，收口。
            return Ok(Outcome::Done);
        };
        self.report_by_pay_sn(&pay_sn).await
    }

    /// 充值到账后的触发入口（原版有·v6.0.1 WechatRechargeShippingService）：
    /// 虚拟商品口径上报，不阻塞入账主链。
    pub fn trigger_recharge(repos: Arc<Repositories>, recharge_order_id: i32) {
        tokio::spawn(async move {
            if let Err(e) = crate::system::delayed_task::DelayedTaskService::new(repos.clone())
                .schedule(
                    TASK_TYPE,
                    &format!("recharge:{recharge_order_id}"),
                    json!({ "rechargeOrderId": recharge_order_id }),
                    60,
                )
                .await
            {
                tracing::warn!("微信充值发货补偿任务登记失败 recharge_id={recharge_order_id}: {e}");
            }
            match Self::new(repos).report_recharge(recharge_order_id).await {
                Ok(Outcome::Done) => {}
                Ok(outcome) => tracing::info!(
                    "微信充值发货即时上报未收口 recharge_id={recharge_order_id} outcome={outcome:?}"
                ),
                Err(e) => tracing::warn!(
                    "微信充值发货即时上报异常（不影响入账）recharge_id={recharge_order_id}: {e}"
                ),
            }
        });
    }

    /// 充值单虚拟上报：status=1 已支付 + 已支付微信流水（order_type=1，
    /// 与商品订单 ID 可重叠必须限定类型）才上报，账本同表幂等。
    ///
    /// # Errors
    /// 数据库读写失败。
    pub async fn report_recharge(&self, recharge_order_id: i32) -> Result<Outcome> {
        let row: Option<(i32, String)> = sqlx::query_as(
            "SELECT r.status, COALESCE(p.pay_sn, '') FROM user_recharge_order r \
             LEFT JOIN paylog p ON p.order_id = r.order_id AND p.order_type=1 \
               AND p.pay_code='wechat' AND p.pay_status=1 AND p.pay_sn <> '' \
             WHERE r.order_id=$1 ORDER BY p.paylog_id DESC LIMIT 1",
        )
        .bind(recharge_order_id)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(db_err)?;
        let Some((status, pay_sn)) = row else {
            return Ok(Outcome::Done);
        };
        if status != 1 || pay_sn.is_empty() {
            return Ok(Outcome::Done);
        }
        let plan = ShippingPlan {
            ready: true,
            delivery_mode: 1,
            logistics_type: 3,
            is_all_delivered: Some(true),
            entries: vec![Entry {
                tracking_no: String::new(),
                express_company: String::new(),
                item_desc: "余额充值".to_string(),
            }],
            participant_order_ids: vec![recharge_order_id],
        };
        let representative = OrderRow {
            order_id: recharge_order_id,
            order_status: 5,
            shipping_status: 2,
            is_valid: 1,
            shipping_method: 3,
            logistics_id: 0,
            tracking_no: String::new(),
            mobile: String::new(),
            order_source: "miniProgram".to_string(),
        };
        self.send_plan(&pay_sn, &plan, &representative).await
    }

    /// 找订单（含祖先链：部分发货剩余子单无自身 paylog，向上找父单）
    /// 的已支付微信支付单号。
    async fn find_pay_sn(&self, order_id: i32) -> Result<Option<String>> {
        let row: Option<(String,)> = sqlx::query_as(
            "WITH RECURSIVE anc AS ( \
                SELECT order_id, parent_order_id, 0 AS depth FROM \"order\" WHERE order_id=$1 \
                UNION ALL \
                SELECT o.order_id, o.parent_order_id, a.depth+1 FROM \"order\" o \
                JOIN anc a ON o.order_id = a.parent_order_id WHERE a.depth < 5 \
            ) \
            SELECT p.pay_sn FROM paylog p JOIN anc a ON p.order_id = a.order_id \
            WHERE p.order_type=0 AND p.pay_code='wechat' AND p.pay_status=1 \
            AND p.pay_sn <> '' ORDER BY a.depth, p.paylog_id DESC LIMIT 1",
        )
        .bind(order_id)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(db_err)?;
        Ok(row.map(|r| r.0))
    }

    /// 按支付单上报（v6 `report(paySn)` 主链）。
    ///
    /// # Errors
    /// 数据库读写失败。
    pub async fn report_by_pay_sn(&self, pay_sn: &str) -> Result<Outcome> {
        let Some((plan, representative)) = self.read_plan(pay_sn).await? else {
            return Ok(Outcome::Done);
        };
        if !plan.ready {
            // 未发完：若账本已是第二次待核对，优先报人工态。
            if let Some(row) = self.read_ledger(pay_sn).await? {
                if row.status == ST_SECOND_REVIEW {
                    return Ok(Outcome::ManualReview);
                }
            }
            return Ok(if plan.participant_order_ids.is_empty() {
                    Outcome::Done
                } else {
                    Outcome::Retry
            });
        }
        self.send_plan(pay_sn, &plan, &representative).await
    }

    /// 读计划：支付单全部参与订单（paylog 订单 + parent 家族展开）。
    async fn read_plan(&self, pay_sn: &str) -> Result<Option<(ShippingPlan, OrderRow)>> {
        let orders: Vec<OrderRow> = sqlx::query_as(
            "WITH RECURSIVE fam AS ( \
                SELECT DISTINCT order_id FROM paylog \
                WHERE pay_sn=$1 AND order_type=0 AND pay_code='wechat' AND pay_status=1 \
                UNION \
                SELECT o.order_id FROM \"order\" o JOIN fam f ON o.parent_order_id = f.order_id \
            ) \
            SELECT o.order_id, o.order_status, o.shipping_status, o.is_valid, \
            o.shipping_method, o.logistics_id, o.tracking_no, o.mobile, o.order_source \
            FROM \"order\" o JOIN fam f ON f.order_id = o.order_id ORDER BY o.order_id",
        )
        .bind(pay_sn)
        .fetch_all(&self.repos.pool)
        .await
        .map_err(db_err)?;
        // 仅小程序订单参与（v6 触发面）；同支付单混源时以小程序单为准。
        let orders: Vec<OrderRow> = orders
        .into_iter()
        .filter(|o| o.order_source == "miniProgram")
        .collect();
        if orders.is_empty() {
            return Ok(None);
        }
        let mut members = Vec::with_capacity(orders.len());
        for order in &orders {
            members.push(self.member(order).await?);
        }
        let plan = build_plan(&members);
        let representative = orders
        .iter()
        .find(|o| o.is_valid!= 0 && o.order_status!= 3)
        .cloned()
        .unwrap_or_else(|| orders[0].clone());
        Ok(Some((plan, representative)))
    }

    async fn member(&self, order: &OrderRow) -> Result<Member> {
        // fulfilled：已完成，或 shipping_status 1已发货/2已收货/4配送中/5待配送。
        let fulfilled = matches!(order.order_status, 2 | 5)
            || matches!(order.shipping_status, 1 | 2 | 4 | 5);
        if !fulfilled {
            return Ok(Member {
                    order_id: order.order_id,
                    valid: order.is_valid!= 0,
                    cancelled: order.order_status == 3,
                    fulfilled: false,
                    logistics_type: 0,
                    parcels: Vec::new(),
            });
        }
        let items: Vec<(String, i32)> = sqlx::query_as(
            "SELECT product_name, quantity FROM order_item WHERE order_id=$1 ORDER BY item_id",
        )
        .bind(order.order_id)
        .fetch_all(&self.repos.pool)
        .await
        .map_err(db_err)?;
        let description = items
        .iter()
        .map(|(name, qty)| format!("{name}*{qty}"))
        .collect::<Vec<_>>()
        .join("，");
        let express_company = if order.logistics_id > 0 {
            let row: Option<(String,)> =
            sqlx::query_as("SELECT logistics_code FROM logistics_company WHERE logistics_id=$1")
            .bind(order.logistics_id)
            .fetch_optional(&self.repos.pool)
            .await
            .map_err(db_err)?;
            row.map(|r| r.0).unwrap_or_default()
        } else {
            String::new()
        };
        let parcel = Parcel {
            shipping_method: order.shipping_method,
            tracking_no: order.tracking_no.clone(),
            express_company,
            item_desc: description,
        };
        let logistics_type = if is_express(&parcel) { 1} else { 3};
        Ok(Member {
                order_id: order.order_id,
                valid: order.is_valid!= 0,
                cancelled: order.order_status == 3,
                fulfilled: true,
                logistics_type,
                parcels: vec![parcel],
        })
    }

    async fn read_ledger(&self, pay_sn: &str) -> Result<Option<LedgerRow>> {
        sqlx::query_as(
            "SELECT status, upload_count, last_request_hash, last_error \
            FROM order_wechat_shipping_report WHERE pay_sn=$1",
        )
        .bind(pay_sn)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(db_err)
    }

    async fn send_plan(
        &self,
        pay_sn: &str,
        plan: &ShippingPlan,
        representative: &OrderRow,
    ) -> Result<Outcome> {
        let now = now_secs();
        // 过期认领回收：发送中超时按结果不确定处理（首次→待核对可
        // 查微信侧收口，第二次→人工核对），与 v6 expire*Claim 同义。
        sqlx::query(
            "UPDATE order_wechat_shipping_report SET status=$1, claim_token='', \
            last_error='第二次发送结果不确定（认领过期）', update_time=$2 \
            WHERE pay_sn=$3 AND status=$4 AND claim_expire < $2",
        )
        .bind(ST_SECOND_REVIEW)
        .bind(now)
        .bind(pay_sn)
        .bind(ST_SECOND_SENDING)
        .execute(&self.repos.pool)
        .await
        .map_err(db_err)?;
        sqlx::query(
            "UPDATE order_wechat_shipping_report SET status=$1, claim_token='', \
            last_error='首次发送结果不确定（认领过期）', update_time=$2 \
            WHERE pay_sn=$3 AND status=$4 AND claim_expire < $2",
        )
        .bind(ST_FIRST_REVIEW)
        .bind(now)
        .bind(pay_sn)
        .bind(ST_FIRST_SENDING)
        .execute(&self.repos.pool)
        .await
        .map_err(db_err)?;

        sqlx::query(
            "INSERT INTO order_wechat_shipping_report \
            (pay_sn, status, upload_count, add_time, update_time) VALUES ($1,0,0,$2,$2) \
            ON CONFLICT (pay_sn) DO NOTHING",
        )
        .bind(pay_sn)
        .bind(now)
        .execute(&self.repos.pool)
        .await
        .map_err(db_err)?;
        let Some(row) = self.read_ledger(pay_sn).await? else {
            return Ok(Outcome::Retry);
        };
        if row.status == ST_SECOND_REVIEW {
            tracing::warn!("微信发货第二次结果待人工核对 pay_sn={pay_sn} err={}", row.last_error);
            return Ok(Outcome::ManualReview);
        }
        let hash = plan_hash(pay_sn, plan);
        // 幂等：成功满两次，或已成功一次且摘要未变，不重复发送。
        if row.upload_count >= 2
        || (row.upload_count == 1 && hash == row.last_request_hash)
        {
            return Ok(Outcome::Done);
        }
        // 认领（状态机 CAS）：仅待上报/已上报/失败/首次待核对可认领。
        let token = uuid::Uuid::new_v4().to_string();
        let claimed = sqlx::query(
            "UPDATE order_wechat_shipping_report SET claim_token=$1, claim_expire=$2, \
            update_time=$3 WHERE pay_sn=$4 AND status IN ($5,$6,$7,$8) \
            AND (claim_token='' OR claim_expire < $3)",
        )
        .bind(&token)
        .bind(now + CLAIM_LEASE_SECS)
        .bind(now)
        .bind(pay_sn)
        .bind(ST_PENDING)
        .bind(ST_SENT)
        .bind(ST_FAILED)
        .bind(ST_FIRST_REVIEW)
        .execute(&self.repos.pool)
        .await
        .map_err(db_err)?
        .rows_affected();
        if claimed!= 1 {
            return Ok(Outcome::Retry);
        }
        self.send_owned(pay_sn, plan, representative, &row, &token, &hash)
        .await
    }

    async fn send_owned(
        &self,
        pay_sn: &str,
        plan: &ShippingPlan,
        representative: &OrderRow,
        prior: &LedgerRow,
        token: &str,
        hash: &str,
    ) -> Result<Outcome> {
        let mut second = prior.upload_count == 1;
        let mut sending = false;
        let outcome = async {
            // 1) 原交易查单验证（appid/mchid/trade_state/openid）。
            let session = self.prepare_payment(pay_sn).await?;
            let Some(session) = session else {
                // 配置缺失/交易不属于本小程序：明确跳过收口，不重试轰炸；
                // 配置补齐后改物流/人工任务可重新触发。
                return Ok::<Outcome, Error>(Outcome::Done);
            };
            // 2) 首次发送前查微信侧状态，避免与旧链重复上报。
            if !second && matches!(prior.status, ST_PENDING | ST_FIRST_REVIEW) {
                let state = self.query_shipping_state(&session).await?;
                match state {
                    5 => {
                        // 微信侧已发货完成：释放认领收口。
                        self.release_claim(pay_sn, token, prior.status).await?;
                        return Ok(Outcome::Done);
                    }
                    1 => {} // 待发货，正常上报。
                    2 | 3 | 4 | 6 => {
                        if prior.status == ST_FIRST_REVIEW
                        &&!&&! !prior.last_request_hash.is_empty()
                        {
                            // 首次发送结果已在微信侧生效：记一次成功；
                            // 摘要已变则本轮以第二次修正继续发送。
                            let written = self
                            .complete(pay_sn, token, true, &prior.last_request_hash, "")
                            .await?;
                            if written == 1 && hash == prior.last_request_hash {
                                return Ok(Outcome::Done);
                            }
                            if written!= 1 {
                                return Ok(Outcome::Retry);
                            }
                            second = true;
                            // complete 已清认领，重新认领后继续第二次发送。
                            if !self.reclaim(pay_sn, token).await? {
                                return Ok(Outcome::Retry);
                            }
                        } else {
                            // 旧链已上报过：记一次，本次作第二次修正。
                            let written = sqlx::query(
                                "UPDATE order_wechat_shipping_report SET upload_count=1, \
                                status=$1, update_time=$2 WHERE pay_sn=$3 AND claim_token=$4",
                            )
                            .bind(ST_SENT)
                            .bind(now_secs())
                            .bind(pay_sn)
                            .bind(token)
                            .execute(&self.repos.pool)
                            .await
                            .map_err(db_err)?
                            .rows_affected();
                            if written!= 1 {
                                return Ok(Outcome::Retry);
                            }
                            second = true;
                        }
                    }
                    other => {
                        return Err(Error::Internal(format!(
                                    "微信订单发货状态无法识别: {other}"
                        )))
                    }
                }
            }
            // 3) 发送前落摘要+发送中状态（超时核对依据）。
            let sending_status = if second {
                ST_SECOND_SENDING
            } else {
                ST_FIRST_SENDING
            };
            let prepared = sqlx::query(
                "UPDATE order_wechat_shipping_report SET status=$1, \
                last_request_hash=$2, update_time=$3 \
                WHERE pay_sn=$4 AND claim_token=$5",
            )
            .bind(sending_status)
            .bind(hash)
            .bind(now_secs())
            .bind(pay_sn)
            .bind(token)
            .execute(&self.repos.pool)
            .await
            .map_err(db_err)?
            .rows_affected();
            if prepared!= 1 {
                return Ok(Outcome::Retry);
            }
            sending = true;
            let request = build_request(plan, &session, &representative.mobile);
            let result = self.upload(&session, &request).await?;
            let errcode = result.get("errcode").and_then(Value::as_i64);
            let Some(errcode) = errcode else {
                return Err(Error::Internal("微信发货返回无明确结果".into()));
            };
            let success = errcode == 0;
            let error = if success {
                String::new()
            } else {
                result
                .get("errmsg")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .chars()
                .take(500)
                .collect()
            };
            if self.complete(pay_sn, token, success, hash, &error).await?!= 1 {
                return Ok(Outcome::Retry);
            }
            if success {
                tracing::info!("微信发货上报成功 pay_sn={pay_sn} second={second}");
                Ok(Outcome::Done)
            } else {
                tracing::warn!("微信发货上报被拒绝 pay_sn={pay_sn} errcode={errcode} err={error}");
                Ok(Outcome::Retry)
            }
        }
        .await;
        match outcome {
            Ok(o) => Ok(o),
            Err(e) => {
                tracing::warn!("微信发货上报处理失败 pay_sn={pay_sn}: {e}");
                if !sending {
                    // 未真正发送：释放认领回原状态，可安全重试。
                    let restore = if second && prior.upload_count == 0 {
                        ST_SENT
                    } else {
                        prior.status
                    };
                    let _ = self.release_claim(pay_sn, token, restore).await;
                    Ok(Outcome::Retry)
                } else if second {
                    // 第二次发送结果不确定：转人工核对，不再自动发。
                    let written = sqlx::query(
                        "UPDATE order_wechat_shipping_report SET status=$1, claim_token='', \
                        last_error='微信发货结果不确定', update_time=$2 \
                        WHERE pay_sn=$3 AND claim_token=$4",
                    )
                    .bind(ST_SECOND_REVIEW)
                    .bind(now_secs())
                    .bind(pay_sn)
                    .bind(token)
                    .execute(&self.repos.pool)
                    .await
                    .map_err(db_err)?
                    .rows_affected();
                    Ok(if written == 1 {
                            Outcome::ManualReview
                        } else {
                            Outcome::Retry
                    })
                } else {
                    // 首次发送结果不确定：待核对，下轮先查微信侧状态。
                    let _ = sqlx::query(
                        "UPDATE order_wechat_shipping_report SET status=$1, claim_token='', \
                        last_error='微信发货结果不确定', update_time=$2 \
                        WHERE pay_sn=$3 AND claim_token=$4",
                    )
                    .bind(ST_FIRST_REVIEW)
                    .bind(now_secs())
                    .bind(pay_sn)
                    .bind(token)
                    .execute(&self.repos.pool)
                    .await;
                    Ok(Outcome::Retry)
                }
            }
        }
    }

    async fn reclaim(&self, pay_sn: &str, token: &str) -> Result<bool> {
        let now = now_secs();
        let written = sqlx::query(
            "UPDATE order_wechat_shipping_report SET claim_token=$1, claim_expire=$2, \
            update_time=$3 WHERE pay_sn=$4 AND status=$5 AND claim_token=''",
        )
        .bind(token)
        .bind(now + CLAIM_LEASE_SECS)
        .bind(now)
        .bind(pay_sn)
        .bind(ST_SENT)
        .execute(&self.repos.pool)
        .await
        .map_err(db_err)?
        .rows_affected();
        Ok(written == 1)
    }

    async fn release_claim(&self, pay_sn: &str, token: &str, restore_status: i32) -> Result<()> {
        sqlx::query(
            "UPDATE order_wechat_shipping_report SET status=$1, claim_token='', \
            claim_expire=0, update_time=$2 WHERE pay_sn=$3 AND claim_token=$4",
        )
        .bind(restore_status)
        .bind(now_secs())
        .bind(pay_sn)
        .bind(token)
        .execute(&self.repos.pool)
        .await
        .map_err(db_err)?;
        Ok(())
    }

    /// 发送结果落账：成功 upload_count+1/status=已上报；
    /// 明确失败 status=失败（可重试，不占成功次数）。
    async fn complete(
        &self,
        pay_sn: &str,
        token: &str,
        success: bool,
        hash: &str,
        error: &str,
    ) -> Result<u64> {
        let written = if success {
            sqlx::query(
                "UPDATE order_wechat_shipping_report SET status=$1, \
                upload_count=upload_count+1, claim_token='', claim_expire=0, \
                last_request_hash=$2, last_error='', update_time=$3 \
                WHERE pay_sn=$4 AND claim_token=$5",
            )
            .bind(ST_SENT)
            .bind(hash)
            .bind(now_secs())
            .bind(pay_sn)
            .bind(token)
            .execute(&self.repos.pool)
            .await
            .map_err(db_err)?
            .rows_affected()
        } else {
            sqlx::query(
                "UPDATE order_wechat_shipping_report SET status=$1, claim_token='', \
                claim_expire=0, last_request_hash=$2, last_error=$3, update_time=$4 \
                WHERE pay_sn=$5 AND claim_token=$6",
            )
            .bind(ST_FAILED)
            .bind(hash)
            .bind(error)
            .bind(now_secs())
            .bind(pay_sn)
            .bind(token)
            .execute(&self.repos.pool)
            .await
            .map_err(db_err)?
            .rows_affected()
        };
        Ok(written)
    }

    // ————————————————— 原交易验证与微信调用 —————————————————

    /// 原交易会话：transaction_id + payer openid（均来自查单）。
    async fn prepare_payment(&self, pay_sn: &str) -> Result<Option<PaymentSession>> {
        let mini = crate::content::wechat_mini::load_mini_config(&self.repos).await?;
        let channels = crate::payment::channels::load_channel_configs(&self.repos).await?;
        let cfg = &channels.wechat;
        // 查单只需 mchid+证书序列号+商户私钥；公钥/APIv3 密钥缺失
        // 不应阻塞发货上报（与下单链 is_configured 全量口径区分）。
        let pay_ready = !cfg.mchid.trim().is_empty()
            && !cfg.serial_no.trim().is_empty()
            && !cfg
                .private_key_pem
                .as_deref()
                .unwrap_or_default()
                .trim()
                .is_empty();
        if !mini.is_configured() || !pay_ready {
            tracing::warn!(
                "微信发货上报跳过：小程序/商户配置缺失 pay_sn={pay_sn} mini_missing={:?} pay_missing={:?}",
                mini.missing(),
                cfg.missing()
            );
            return Ok(None);
        }
        let payment = query_wechat_transaction(cfg, pay_sn).await?;
        let appid = payment.get("appid").and_then(Value::as_str).unwrap_or_default();
        let mchid = payment.get("mchid").and_then(Value::as_str).unwrap_or_default();
        let out_trade_no = payment
        .get("out_trade_no")
        .and_then(Value::as_str)
        .unwrap_or_default();
        let trade_state = payment
        .get("trade_state")
        .and_then(Value::as_str)
        .unwrap_or_default();
        let transaction_id = payment
        .get("transaction_id")
        .and_then(Value::as_str)
        .unwrap_or_default();
        let openid = payment
        .pointer("/payer/openid")
        .and_then(Value::as_str)
        .unwrap_or_default();
        if appid!= mini.app_id
        || mchid!= cfg.mchid
        || out_trade_no!= pay_sn
        || !matches!(trade_state, "SUCCESS" | "REFUND")
        || transaction_id.is_empty()
        || openid.is_empty()
        {
            tracing::warn!(
                "微信发货上报跳过：原交易不属于当前小程序/商户或信息不完整 pay_sn={pay_sn} appid_match={} trade_state={trade_state}",
                appid == mini.app_id
            );
            return Ok(None);
        }
        Ok(Some(PaymentSession {
                    transaction_id: transaction_id.to_string(),
                    openid: openid.to_string(),
        }))
    }

    async fn query_shipping_state(&self, session: &PaymentSession) -> Result<i64> {
        let client =
        crate::content::wechat_mini::WechatMiniClient::from_repos(&self.repos).await?;
        let result = client
        .post_json_raw(
            "/wxa/sec/order/get_order",
            &json!({ "transaction_id": session.transaction_id}),
        )
        .await?;
        if result.get("errcode").and_then(Value::as_i64)!= Some(0) {
            return Err(Error::Internal(format!(
                        "微信发货状态查询失败: {}",
                        result.get("errmsg").and_then(Value::as_str).unwrap_or_default()
            )));
        }
        result
        .pointer("/order/order_state")
        .and_then(Value::as_i64)
        .ok_or_else(|| Error::Internal("微信发货状态响应缺少 order_state".into()))
    }

    async fn upload(&self, session: &PaymentSession, request: &Value) -> Result<Value> {
        let _ = session;
        let client =
        crate::content::wechat_mini::WechatMiniClient::from_repos(&self.repos).await?;
        client
        .post_json_raw("/wxa/sec/order/upload_shipping_info", request)
        .await
    }
}

struct PaymentSession {
    transaction_id: String,
    openid: String,
}

/// 构建 upload_shipping_info 请求体（v6 request() 同形）。
fn build_request(plan: &ShippingPlan, session: &PaymentSession, mobile: &str) -> Value {
    let shipping_list: Vec<Value> = plan
    .entries
    .iter()
    .map(|e| {
        let mut item = json!({
            "tracking_no": e.tracking_no,
            "express_company": e.express_company,
            "item_desc": e.item_desc,
        });
        // 充值单无收货人手机号，v6 不带 contact；空值带上会被微信拒绝。
        if !mobile.trim().is_empty() {
            item["contact"] = json!({ "receiver_contact": mask_contact(mobile) });
        }
        item
    })
    .collect();
    let mut body = json!({
            "order_key": {
                "order_number_type": 2,
                "transaction_id": session.transaction_id,
            },
            "delivery_mode": plan.delivery_mode,
            "logistics_type": plan.logistics_type,
            "shipping_list": shipping_list,
            "payer": { "openid": session.openid},
            "upload_time": chrono::Local::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
    });
    if let Some(all) = plan.is_all_delivered {
        body["is_all_delivered"] = json!(all);
    }
    body
}

/// 微信支付 V3 按商户单号查单（签名口径同 payment::pay 下单链）。
async fn query_wechat_transaction(
    cfg: &crate::payment::channels::WechatPayV3Config,
    pay_sn: &str,
) -> Result<Value> {
    use crate::payment::channels::{wechat_authorization, wechat_sign, wechat_sign_message};
    let path = format!("/v3/pay/transactions/out-trade-no/{pay_sn}?mchid={}", cfg.mchid);
    let timestamp = now_secs().to_string();
    let nonce = uuid::Uuid::new_v4().simple().to_string();
    let message = wechat_sign_message("GET", &path, &timestamp, &nonce, "");
    let signature = wechat_sign(cfg.private_key_pem.as_deref().unwrap_or_default(), &message)?;
    let auth = wechat_authorization(&cfg.mchid, &cfg.serial_no, &nonce, &timestamp, &signature);
    let client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(20))
    .build()
    .map_err(|e| Error::Internal(e.to_string()))?;
    let resp = client
    .get(format!("https://api.mch.weixin.qq.com{path}"))
    .header("Authorization", auth)
    .header("Accept", "application/json")
    .send()
    .await
    .map_err(|e| Error::Internal(format!("微信支付查单网络异常: {e}")))?;
    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(Error::Internal(format!(
                    "微信支付查单失败 HTTP {status}: {}",
                    text.chars().take(300).collect::<String>()
        )));
    }
    serde_json::from_str(&text)
    .map_err(|e| Error::Internal(format!("微信支付查单响应解析失败: {e}")))
}

/// delayed_task 分发入口（system::delayed_task 注册表调用）。
/// 未发完按小时续排新任务并收口本任务，避免烧掉退避次数；
/// 明确失败抛错走 delayed_task 退避/死信；人工核对收口（账本留痕）。
///
/// # Errors
/// 上报明确失败/数据库失败（触发退避重试）。
pub async fn dispatch_delayed(repos: Arc<Repositories>, payload: &Value) -> Result<()> {
    if let Some(recharge_id) = payload.get("rechargeOrderId").and_then(Value::as_i64) {
        let svc = WechatShippingService::new(repos);
        return match svc.report_recharge(recharge_id as i32).await? {
            Outcome::Done | Outcome::ManualReview => Ok(()),
            Outcome::Retry => Err(Error::Internal(format!(
                "微信充值发货上报待重试 recharge_id={recharge_id}"
            ))),
        };
    }
    let order_id = payload
    .get("orderId")
    .and_then(Value::as_i64)
    .ok_or_else(|| Error::Internal("微信发货任务 payload 缺 orderId".into()))?
    as i32;
    let wait_rounds = payload
    .get("waitRounds")
    .and_then(Value::as_i64)
    .unwrap_or(0);
    let svc = WechatShippingService::new(repos.clone());
    // 未发完与明确失败在 Outcome 同为 Retry：先查计划 ready 区分。
    let pay_sn = svc.find_pay_sn(order_id).await?;
    let Some(pay_sn) = pay_sn else {
        return Ok(());
    };
    let ready = match svc.read_plan(&pay_sn).await? {
        None => return Ok(()),
        Some((plan, _)) => plan.ready || plan.participant_order_ids.is_empty(),
    };
    if !ready {
        if wait_rounds >= MAX_WAIT_ROUNDS {
            tracing::error!(
                "微信发货上报等待发完超限停链 order_id={order_id} pay_sn={pay_sn} rounds={wait_rounds}"
            );
            return Ok(());
        }
        crate::system::delayed_task::DelayedTaskService::new(repos)
        .schedule(
            TASK_TYPE,
            &format!("order:{order_id}:wait:{}", wait_rounds + 1),
            json!({ "orderId": order_id, "waitRounds": wait_rounds + 1}),
            WAIT_RETRY_SECS,
        )
        .await?;
        return Ok(());
    }
    match svc.report_by_pay_sn(&pay_sn).await? {
        Outcome::Done | Outcome::ManualReview => Ok(()),
        Outcome::Retry => Err(Error::Internal(format!(
                    "微信发货上报待重试 pay_sn={pay_sn}"
        ))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn member(id: i32, fulfilled: bool, method: i32, tracking: &str) -> Member {
        let parcel = Parcel {
            shipping_method: method,
            tracking_no: tracking.into(),
            express_company: "SF".into(),
            item_desc: format!("商品{id}*1"),
        };
        Member {
            order_id: id,
            valid: true,
            cancelled: false,
            fulfilled,
            logistics_type: if is_express(&parcel) { 1} else { 3},
            parcels: vec![parcel],
        }
    }

    #[test]
    fn single_express_unified_delivery() {
        let plan = build_plan(&[member(1, true, 1, "SF123")]);
        assert!(plan.ready);
        assert_eq!(plan.delivery_mode, 1);
        assert_eq!(plan.logistics_type, 1);
        assert_eq!(plan.is_all_delivered, None);
        assert_eq!(plan.entries.len(), 1);
        assert_eq!(plan.entries[0].tracking_no, "SF123");
    }

    #[test]
    fn split_orders_split_delivery_all_delivered() {
        let plan = build_plan(&[member(1, true, 1, "A"), member(2, true, 4, "B")]);
        assert!(plan.ready);
        assert_eq!(plan.delivery_mode, 2);
        assert_eq!(plan.is_all_delivered, Some(true));
        assert_eq!(plan.entries.len(), 2);
        assert_eq!(plan.participant_order_ids, vec![1, 2]);
    }

    #[test]
    fn unfulfilled_participant_not_ready() {
        let plan = build_plan(&[member(1, true, 1, "A"), member(2, false, 0, "")]);
        assert!(!plan.ready);
        assert_eq!(plan.participant_order_ids, vec![1, 2]);
    }

    #[test]
    fn cancelled_and_invalid_excluded() {
        let mut cancelled = member(2, false, 0, "");
        cancelled.cancelled = true;
        let mut invalid = member(3, false, 0, "");
        invalid.valid = false;
        let plan = build_plan(&[member(1, true, 1, "A"), cancelled, invalid]);
        assert!(plan.ready);
        assert_eq!(plan.participant_order_ids, vec![1]);
    }

    #[test]
    fn virtual_goods_type3_empty_tracking() {
        // shipping_method 3 无需配送 / 2 商家配送均走虚拟口径。
        for method in [2, 3] {
            let plan = build_plan(&[member(1, true, method, "")]);
            assert!(plan.ready);
            assert_eq!(plan.logistics_type, 3);
            assert_eq!(plan.delivery_mode, 1);
            assert_eq!(plan.entries[0].tracking_no, "");
            assert!(plan.entries[0].item_desc.contains("商品1"));
        }
    }

    #[test]
    fn mixed_express_and_virtual_degrades_to_first_express() {
        let plan = build_plan(&[member(1, true, 1, "A"), member(2, true, 3, "")]);
        assert!(plan.ready);
        assert_eq!(plan.delivery_mode, 1);
        assert_eq!(plan.logistics_type, 1);
        assert_eq!(plan.entries.len(), 1);
        assert_eq!(plan.entries[0].tracking_no, "A");
        assert!(plan.entries[0].item_desc.contains("商品2"));
    }

    #[test]
    fn over_15_parcels_degrades() {
        let members: Vec<Member> = (1..=16)
        .map(|i| member(i, true, 1, &format!("T{i}")))
        .collect();
        let plan = build_plan(&members);
        assert!(plan.ready);
        assert_eq!(plan.delivery_mode, 1);
        assert_eq!(plan.entries.len(), 1);
    }

    #[test]
    fn hash_stable_and_sensitive_to_tracking_change() {
        let a = build_plan(&[member(1, true, 1, "A")]);
        let b = build_plan(&[member(1, true, 1, "A")]);
        let c = build_plan(&[member(1, true, 1, "B")]);
        assert_eq!(plan_hash("P1", &a), plan_hash("P1", &b));
        assert_ne!(plan_hash("P1", &a), plan_hash("P1", &c));
        assert_ne!(plan_hash("P1", &a), plan_hash("P2", &a));
    }

    #[test]
    fn mask_contact_keeps_head3_tail4() {
        assert_eq!(mask_contact("13812345678"), "138****5678");
        assert_eq!(mask_contact("12345"), "12345");
        assert_eq!(mask_contact(""), "");
    }

    #[test]
    fn request_shape_matches_wechat_contract() {
        let plan = build_plan(&[member(1, true, 1, "A"), member(2, true, 1, "B")]);
        let session = PaymentSession {
            transaction_id: "4200000001".into(),
            openid: "openid-x".into(),
        };
        let body = build_request(&plan, &session, "13812345678");
        assert_eq!(body["order_key"]["order_number_type"], 2);
        assert_eq!(body["order_key"]["transaction_id"], "4200000001");
        assert_eq!(body["delivery_mode"], 2);
        assert_eq!(body["is_all_delivered"], true);
        assert_eq!(body["payer"]["openid"], "openid-x");
        assert_eq!(
            body["shipping_list"][0]["contact"]["receiver_contact"],
            "138****5678"
        );
    }
}
