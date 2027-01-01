//! 退款申请服务：创建、审核（通过/退回/拒绝）、线下转账确认、可退额度校验。
//! 对应原 Java `RefundApplyServiceImpl`（1356 行）。
//!
//! 迁移要点（逐条对照 Java 源）：
//! - `assertRefundable`：**可退额度 = 实付 - 已占用**，
//!   已占用只统计待处理/处理中/已处理（`occupies_quota` 判定）
//! - `audit` 拒绝分支：拒绝原因必填且 ≤ 255 字；仅当状态为「待处理」时才可拒绝
//!   （用条件更新防并发重复处理）
//! - `refundRecordTx`：Java 用 REQUIRES_NEW 独立事务保证流水不随外层回滚 ——
//!   Rust 侧对应为「流水先落库，失败时显式置为失败态」
//! - `markRefundRecordFailed`：渠道未扣款时把流水置为失败，释放已占用额度
//!   （否则该笔支付永久无法再退款）
//!
//! 未迁移（依赖其他域）：
//! - 售后单状态同步（`aftersales` 域）
//! - 信用订单退款额度恢复已补齐（完成点钩子
//!   `restore_credit_quota_on_refund_completed`，见该方法）
//! - 积分退还（`returnUsePoints`）
//! - 渠道实际扣款（依赖各支付渠道实现）
//!
//! 已补齐【原版有·v6修复移植】：积分退还（v6 `returnUsePoints`）
//! 照迁为 [`RefundApplyService::return_use_points_on_refund_completed`]，
//! 挂全部退款完成点（与礼品卡返还同点）：售后自动执行、财务审核
//! 同步完成 / 渠道回调收尾（`mark_processed`）、线下确认到账
//! （`offline_audit`）、主动/系统退款自动执行、买家取消直退自动
//! 执行。售后按 v6 口径（普通抵扣单本单份额 × 退货数量比例、
//! 累计全退返全部份额、拆单子单按父单份额分摊、兑换单按兑换
//! 积分）；无退货项的主动/买家取消/手工退款按累计退款金额比例
//! （买家取消整单退返剩余份额）。同一退款申请只返一次（积分
//! 流水描述含退款申请号，仓储 `inc_points_once` 幂等入账）。
//!
//! 已补齐（2026-11-20）：分销佣金回退——Java `handleSalesmanOrderOnRefund`
//! 照迁为 [`RefundApplyService::handle_salesman_order_on_refund`]，触发点
//! 与 Java 一致为财务审核通过（本服务 `audit` 的 Processing 流转成功后；
//! 售后自动执行路径在 `aftersales` 域的流转成功点同口径补挂，见该文件）。

use std::sync::Arc;

use rust_decimal::{Decimal, RoundingStrategy};
use nextrade_common::utils;
use nextrade_core::entities::{RefundApply, RefundLog};
use nextrade_core::models::payment::refund_apply::{
    total_refund, validate_reject_reason, OfflineAuditDTO, ProactiveRefundPreviewVO,
    RefundApplyAuditDTO, RefundApplyCreateDTO, RefundApplyDetailVO, RefundApplyListQuery,
    RefundApplyStatus, RefundApplyUpdateDTO, RefundApplyVO, RefundInitiator, RefundLogVO,
    RefundType,
};
use nextrade_core::types::{PageQuery, PageResult};
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::repo::payment::paylog::ORDER_TYPE_PRODUCT;
use nextrade_infrastructure::db::Repositories;

/// 退款资金执行结果（`RefundApplyService::execute_refund_money`）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MoneyOutcome {
    /// 现金部分已同步执行完毕（余额已回补 / 渠道同步退款成功 /
    /// 无现金部分），申请可置已处理。
    Completed,
    /// 渠道退款已受理待回调，或该支付方式无自动退款轨——申请
    /// 停在处理中等待收尾，不得置已处理。
    ChannelPending,
}

pub struct RefundApplyService {
    repos: Arc<Repositories>,
}

impl RefundApplyService {
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    // ————————————————————— 查询 —————————————————————

    /// 退款申请分页。
    pub async fn list(&self, q: &RefundApplyListQuery) -> Result<PageResult<RefundApplyVO>> {
        let page = PageQuery {
            page: q.page.unwrap_or(1),
            page_size: q.page_size.unwrap_or(20),
        };
        let keyword = q.keyword.as_deref().or(q.order_sn.as_deref());
        let (total, rows) = self
            .repos.payment.refund_apply
            .paginate_tab(
                keyword,
                q.refund_status,
                q.shop_id,
                q.refund_tab.as_deref(),
                &page,
            )
            .await?;
        let list = rows.iter().map(to_vo).collect();
        Ok(PageResult::new(total, list, &page))
    }

    /// 退款审核页签角标【原版有】：(pending 待审核, refunding 退款中)，
    /// 跟随 keyword / 店铺筛选（原版 refundTabCount）。
    pub async fn tab_count(&self, q: &RefundApplyListQuery) -> Result<(i64, i64)> {
        let keyword = q.keyword.as_deref().or(q.order_sn.as_deref());
        self.repos
            .payment
            .refund_apply
            .tab_count(keyword, q.shop_id)
            .await
    }

    /// 退款申请详情（含操作日志）。
    /// 退款申请归属店铺（供管理端租户归属校验）。
    pub async fn shop_id_of(&self, refund_id: i32) -> Result<i32> {
        self.repos
            .payment
            .refund_apply
            .find_shop_id(refund_id)
            .await?
            .ok_or_else(|| Error::NotFound("退款申请不存在".into()))
    }

    pub async fn detail(&self, refund_id: i32) -> Result<RefundApplyDetailVO> {
        let r = self
            .repos.payment.refund_apply
            .find_by_id(refund_id)
            .await?
            .ok_or_else(|| Error::NotFound("退款申请不存在".into()))?;
        let logs = self.repos.payment.refund_apply.find_logs(refund_id).await?;
        let mut base = to_vo(&r);
        // R2 拆腿：详情带未结算账期剩余（v6 isCreditOrder/creditAmount）
        let credit_remaining = self
            .repos
            .payment
            .credit_order
            .unsettled_credit_amount(r.order_id)
            .await
            .unwrap_or(Decimal::ZERO);
        if credit_remaining > Decimal::ZERO || r.credit_balance > Decimal::ZERO {
            base.is_credit_order = 1;
            base.credit_amount = credit_remaining;
        }
        Ok(RefundApplyDetailVO {
            base,
            logs: logs.iter().map(to_log_vo).collect(),
        })
    }

    /// 按退款流水反查申请。
    pub async fn by_paylog_refund_id(
        &self,
        paylog_refund_id: i32,
    ) -> Result<Option<RefundApplyVO>> {
        let r = self
            .repos.payment.refund_apply
            .find_by_paylog_refund_id(paylog_refund_id)
            .await?;
        Ok(r.as_ref().map(to_vo))
    }

    /// 审核状态配置（供前端下拉）。
    ///
    /// 关联函数（不依赖 `repos`），便于直接测试。
    pub fn status_config() -> Vec<(i32, &'static str)> {
        [
            RefundApplyStatus::Wait,
            RefundApplyStatus::Processing,
            RefundApplyStatus::Processed,
            RefundApplyStatus::Cancel,
            RefundApplyStatus::Rejected,
        ]
        .iter()
        .map(|s| (*s as i32, s.name()))
        .collect()
    }

    // ————————————————————— 创建 —————————————————————

    /// 创建退款申请。
    ///
    /// 校验链：
    /// 1. 退款类型合法（1/2）
    /// 2. 订单/用户/售后单 ID 合法
    /// 3. 线上+线下退款金额 > 0
    /// 4. **退款总额不得超过可退额度**（实付 - 已占用）
    pub async fn create(&self, dto: &RefundApplyCreateDTO) -> Result<i32> {
        let refund_type = match dto.refund_type {
            Some(t) => RefundType::try_from(t)
                .map_err(|_| Error::Validation("退款类型非法（应为 1/2）".into()))?,
            None => RefundType::Order,
        };

        let order_id = dto
            .order_id
            .filter(|id| *id > 0)
            .ok_or_else(|| Error::Validation("订单ID无效".into()))?;
        let user_id = dto.user_id.filter(|id| *id > 0).unwrap_or(0);
        let aftersale_id = dto.aftersale_id.unwrap_or(0);
        let shop_id = dto.shop_id.unwrap_or(0);

        let online = dto.online_balance.unwrap_or_default().max(Decimal::ZERO);
        let offline = dto.offline_balance.unwrap_or_default().max(Decimal::ZERO);
        // R2 拆腿：账期腿由财务显式填写（v6 creditRefundAmount），
        // 服务端在原子占用内按腿校验上限，不采信超额填写。
        let credit = dto
            .credit_refund_amount
            .unwrap_or_default()
            .max(Decimal::ZERO);
        let total = total_refund(online, offline) + credit;
        if total <= Decimal::ZERO {
            return Err(Error::Validation("退款金额必须大于0".into()));
        }

        // 可退额度校验 + 插入由原子占用入口在单事务内完成（PR7-1，
        // 见 create_apply_atomic；新申请尚无自身，占用不排除任何行）
        let r = RefundApply {
            // 自增主键占位
            refund_id: 0,
            refund_type: refund_type as i32,
            order_id,
            user_id,
            aftersale_id,
            refund_status: RefundApplyStatus::Wait as i32,
            add_time: utils::now_seconds() as i32,
            refund_note: dto.refund_note.clone().unwrap_or_default(),
            online_balance: online,
            offline_balance: offline,
            refund_balance: total,
            // 线上/线下标记由金额推导
            is_online: i32::from(online > Decimal::ZERO),
            is_offline: i32::from(offline > Decimal::ZERO),
            is_receive: 0,
            paylog_refund_id: 0,
            shop_id,
            payment_voucher: None,
            // 通用创建（财务手工）发起方恒为 0；主动退款走 create_proactive
            initiator: 0,
            credit_balance: credit,
        };
        let mut r = r;
        let id = self.create_apply_atomic(&mut r, total, None).await?;
        tracing::info!(
            "创建退款申请: id={id} order_id={order_id} amount={total}（线上{online}/线下{offline}）"
        );
        Ok(id)
    }

    /// 原子占用入口（PR7-1 修复）：额度检查 + 申请插入收进单个
    /// 事务，四条创建路径（create / create_proactive /
    /// create_system_refund / create_buyer_cancel）统一经此落库，
    /// 自动执行只能在本方法提交成功之后发生——占用先行、出款在后。
    ///
    /// 串行化手段选型：事务内对该订单全部商品 paylog 行
    /// `SELECT ... FOR UPDATE`。理由：① 额度基数（实付）本就取自
    /// paylog 行，锁住基数行即锁住同一订单的全部额度判定，与提现链
    /// 既有 `FOR UPDATE` 先例风格一致；② 不引入 advisory lock 的
    /// 键空间约定（order_id 与其他域的咨询锁键可能撞号）；③ 无
    /// paylog 行时实付为 0、额度校验必然失败，无需额外兜底行。
    /// 锁内按 `assert_refundable` 同一口径重算占用（待处理/处理中/
    /// 已处理，见 `sum_occupied_by_order` 的 SQL 口径，此处为其
    /// 事务内等价实现）。
    ///
    /// `dedupe_initiator`：买家取消路径传其 initiator，事务内复核
    /// 「同订单同发起方进行中申请」防重（函数外层同名检查只是
    /// 快速失败，并发下以此处为准）；其余路径传 None。
    async fn create_apply_atomic(
        &self,
        apply: &mut RefundApply,
        check_amount: Decimal,
        dedupe_initiator: Option<i32>,
    ) -> Result<i32> {
        let order_id = apply.order_id;
        let mut tx = self
            .repos
            .pool
            .begin()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;

        // 锁住该订单全部商品 paylog 行并取最新一笔的实付口径
        // （与 paid_amount 的 find_last_by_order + pay_status==1
        // 判定等价：按 paylog_id 倒序取首行）
        let paylog_rows: Vec<(Decimal, i32)> = sqlx::query_as(
            "SELECT pay_amount, pay_status FROM paylog \
             WHERE order_id = $1 AND order_type = $2 \
             ORDER BY paylog_id DESC FOR UPDATE",
        )
        .bind(order_id)
        .bind(ORDER_TYPE_PRODUCT)
        .fetch_all(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let paid = match paylog_rows.first() {
            Some((amount, status)) if *status == 1 => *amount,
            _ => Decimal::ZERO,
        };

        // R2 拆腿：锁未结算账期行，账期腿基数与现金腿基数分开
        // 记占用。现金占用 = 已占用申请的 online+offline（存量
        // 售后行 online 即总额）；账期占用只计待处理/处理中
        // credit_balance（已完成账期腿已从 credit_amount 扣减，
        // 再计入会双扣）。已结算账期不进基数（现金腿处理）。
        let credit_row: Option<(Decimal,)> = sqlx::query_as(
            "SELECT credit_amount FROM credit_order \
             WHERE order_id = $1 AND settlement_status IN (0, 3) \
             ORDER BY credit_order_id ASC LIMIT 1 FOR UPDATE",
        )
        .bind(order_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let credit_remaining = credit_row
            .map(|(v,)| v.max(Decimal::ZERO))
            .unwrap_or(Decimal::ZERO);
        let leg_occupied: (Option<Decimal>, Option<Decimal>) = sqlx::query_as(
            "SELECT SUM(online_balance + offline_balance), \
                    SUM(CASE WHEN refund_status IN (0, 1) \
                             THEN COALESCE(credit_balance, 0) ELSE 0 END) \
             FROM refund_apply \
             WHERE order_id = $1 AND refund_status IN (0, 1, 2)",
        )
        .bind(order_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let cash_occupied = leg_occupied.0.unwrap_or(Decimal::ZERO);
        let credit_occupied = leg_occupied.1.unwrap_or(Decimal::ZERO);
        let (cash_refundable, credit_refundable) =
            refundable_legs(paid, cash_occupied, credit_remaining, credit_occupied);
        let occupied = cash_occupied + credit_occupied;

        if let Some(initiator) = dedupe_initiator {
            let active: (i64,) = sqlx::query_as(
                "SELECT COUNT(*) FROM refund_apply WHERE order_id = $1 \
                 AND initiator = $2 AND refund_status IN (0, 1)",
            )
            .bind(order_id)
            .bind(initiator)
            .fetch_one(&mut *tx)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
            if active.0 > 0 {
                return Err(Error::biz(400, "已提交取消退款申请，请勿重复提交"));
            }
            // 买家取消须整单全额可退：有任何占用即不成立
            if occupied > Decimal::ZERO
                || check_amount > cash_refundable + credit_refundable
            {
                return Err(Error::biz(
                    400,
                    "订单已有退款或售后处理中，请通过售后通道处理",
                ));
            }
        } else {
            refundable_check(
                cash_refundable + credit_refundable,
                Decimal::ZERO,
                check_amount,
            )?;
        }

        // R2 拆腿落位：总额口径（售后/主动/系统/买家取消，
        // online 占位为总额）按两腿可退比例分摊，online 改写为
        // 现金腿、credit_balance 记账期腿；手工申请三腿已显式
        // 填写，只做分腿上限校验（现金腿/账期腿各自不超可退）。
        let total_caliber = apply.aftersale_id > 0 || apply.initiator > 0;
        if total_caliber {
            let (cash_part, credit_part) =
                split_refund_legs(check_amount, cash_refundable, credit_refundable);
            apply.online_balance = cash_part;
            apply.offline_balance = Decimal::ZERO;
            apply.credit_balance = credit_part;
            apply.is_online = i32::from(cash_part > Decimal::ZERO);
            apply.is_offline = 0;
        } else {
            if apply.online_balance + apply.offline_balance > cash_refundable {
                return Err(Error::biz(
                    400,
                    format!("现金退款金额超出可退余额，本笔最多可退 {cash_refundable}"),
                ));
            }
            if apply.credit_balance > credit_refundable {
                return Err(Error::biz(
                    400,
                    format!(
                        "账期退款金额超出未结算账期剩余，本笔最多可退 {credit_refundable}"
                    ),
                ));
            }
        }

        let refund_id: i32 = sqlx::query_scalar(
            "INSERT INTO refund_apply
             (refund_type, order_id, user_id, aftersale_id, refund_status,
              add_time, refund_note, online_balance, offline_balance,
              refund_balance, is_online, is_offline, is_receive,
              paylog_refund_id, shop_id, payment_voucher, initiator,
              credit_balance)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) RETURNING refund_id",
        )
        .bind(apply.refund_type)
        .bind(order_id)
        .bind(apply.user_id)
        .bind(apply.aftersale_id)
        .bind(apply.refund_status)
        .bind(apply.add_time)
        .bind(&apply.refund_note)
        .bind(apply.online_balance)
        .bind(apply.offline_balance)
        .bind(apply.refund_balance)
        .bind(apply.is_online)
        .bind(apply.is_offline)
        .bind(apply.is_receive)
        .bind(apply.paylog_refund_id)
        .bind(apply.shop_id)
        .bind(&apply.payment_voucher)
        .bind(apply.initiator)
        .bind(apply.credit_balance)
        .fetch_one(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;

        tx.commit()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;

        // refund_sn 在申请创建时即生成并落库（PR7-5）：单号由
        // refund_id 确定性导出，执行/重试恒用同一单号。落库列由
        // 迁移 2026-12-10_refund_sn_unique.sql 提供，迁移未执行
        // 的库上此处失败只告警不阻断创建（生成不依赖落库值，
        // 执行层按同一函数现算，语义不受影响）。
        self.persist_refund_sn(refund_id).await;
        Ok(refund_id)
    }

    /// 把确定性 refund_sn 落库到 refund_apply（PR7-5；尽力而为，
    /// 失败只告警——见 create_apply_atomic 的口径说明）。
    async fn persist_refund_sn(&self, refund_id: i32) {
        let sn = refund_sn_for(refund_id);
        if let Err(e) = sqlx::query(
            "UPDATE refund_apply SET refund_sn = $1 \
             WHERE refund_id = $2 AND (refund_sn IS NULL OR refund_sn = '')",
        )
        .bind(&sn)
        .bind(refund_id)
        .execute(&self.repos.pool)
        .await
        {
            tracing::warn!(
                "refund_sn 落库失败（迁移未执行？）refund_id={refund_id}: {e}"
            );
        }
    }

    // ————————————————————— 主动退款（我方新增） —————————————————————

    /// 主动退款预检：作用域 + 订单状态门校验后，返回实付与可退余额
    /// （后台弹窗打开时拉取，金额默认 = 可退余额）。
    pub async fn proactive_preview(
        &self,
        order_id: i32,
        scope_shop_id: Option<i32>,
    ) -> Result<ProactiveRefundPreviewVO> {
        let order = self.load_proactive_order(order_id, scope_shop_id).await?;
        Ok(ProactiveRefundPreviewVO {
            order_id: order.order_id,
            order_sn: order.order_sn.clone(),
            paid_amount: self.paid_amount(order_id).await?,
            credit_amount: self
                .repos
                .payment
                .credit_order
                .unsettled_credit_amount(order_id)
                .await
                .unwrap_or(Decimal::ZERO),
            refundable_amount: self.refundable_amount(order_id).await?,
            is_settlement: order.is_settlement.unwrap_or(0),
        })
    }

    /// 发起主动退款（平台/商家对已支付订单协商退款：退差价等场景）。
    ///
    /// 口径（我方新增功能，评估 forum-post-877927 定版）：
    /// - 买家、店铺一律取订单本身，发起方 `initiator` 与作用域由
    ///   路由层按登录态推导（1 平台 / 2 商家），请求参数不采信；
    /// - 金额为**退款总额口径**（与售后来源申请一致）：资金执行时
    ///   先扣礼品卡抵扣部分走完成点返还钩子，现金部分走支付轨；
    /// - 落 Wait 态 refund_apply 后走既有财务审核出款链；
    ///   `financialReview != 1` 时与售后同口径自动执行；
    /// - 不回补库存（纯资金返还，无退货语义）；买家以站内信通知。
    pub async fn create_proactive(
        &self,
        order_id: i32,
        amount: Decimal,
        reason: &str,
        initiator: i32,
        scope_shop_id: Option<i32>,
    ) -> Result<i32> {
        let reason = reason.trim();
        if reason.is_empty() {
            return Err(Error::Validation("退款原因不能为空".into()));
        }
        if reason.chars().count() > 255 {
            return Err(Error::Validation("退款原因不能超过255字".into()));
        }
        if amount <= Decimal::ZERO {
            return Err(Error::Validation("退款金额必须大于0".into()));
        }
        if initiator != RefundInitiator::Platform as i32
            && initiator != RefundInitiator::Merchant as i32
        {
            return Err(Error::Validation("发起方标记非法".into()));
        }
        let order = self.load_proactive_order(order_id, scope_shop_id).await?;
        // 可退额度校验 + 插入由原子占用入口在单事务内完成（PR7-1）；
        // 自动执行在本调用返回后才发生，届时占用已落库
        let now = utils::now_seconds() as i32;
        let mut apply = RefundApply {
            refund_id: 0,
            refund_type: RefundType::Order as i32,
            order_id,
            user_id: order.user_id,
            aftersale_id: 0,
            refund_status: RefundApplyStatus::Wait as i32,
            add_time: now,
            refund_note: reason.to_string(),
            online_balance: amount,
            offline_balance: Decimal::ZERO,
            refund_balance: amount,
            is_online: 1,
            is_offline: 0,
            is_receive: 0,
            paylog_refund_id: 0,
            shop_id: order.shop_id,
            payment_voucher: None,
            initiator: i16::try_from(initiator).unwrap_or_default(),
            credit_balance: Decimal::ZERO,
        };
        let refund_id = self.create_apply_atomic(&mut apply, amount, None).await?;
        apply.refund_id = refund_id;
        let who = if initiator == RefundInitiator::Merchant as i32 {
            "商家"
        } else {
            "平台"
        };
        // 发起日志（财务详情时间线可见，与售后建单日志同构；尽力而为）
        let _ = self.repos.payment.refund_apply.insert_log(&RefundLog {
            log_id: 0,
            refund_apply_id: refund_id,
            order_id,
            refund_type: RefundType::Order as i32,
            refund_pay_code: "online".into(),
            transaction_id: String::new(),
            refund_amount: amount,
            add_time: now,
            description: Some(format!("{who}主动退款发起：{reason}")),
            user_id: order.user_id,
        }).await;
        tracing::info!(
            "主动退款发起: id={refund_id} order_id={order_id} amount={amount} initiator={initiator}（{who}）"
        );

        // 买家站内信（best-effort：失败只告警，不回滚已创建的申请）
        self.notify_buyer_proactive(&order, amount, reason, initiator)
            .await;

        // 财务审核关闭（financialReview != 1）时与售后同口径自动执行
        let financial_review = self
            .repos
            .system
            .config_basic
            .find_by_code("financialReview")
            .await?
            .unwrap_or_default();
        if financial_review != "1" {
            self.dispatch_auto_refund_execution(&apply, refund_id, "proactive", false)
                .await;
        }
        Ok(refund_id)
    }

    /// 系统规则退款（我方新增，送礼物订单流使用）：与主动退款同一资金
    /// 执行链（`execute_refund_money` 原路退回 / 余额回补 / 礼品卡返还 /
    /// 结算扣回），区别只有两点：
    /// 1. 发起方固定记为平台（initiator=Platform），备注与日志写明系统
    ///    触发原因，财务侧可追溯；
    /// 2. **不经财务审核队列、无条件立即自动执行**：这类退款由明确的
    ///    业务规则触发（礼物超时未领取 / 买家领取前取消），买家无过错，
    ///    「到期自动退款」的承诺不能卡在人工队列里；financialReview
    ///    开关只管人工发起的主动退款，不覆盖系统规则退款。
    pub async fn create_system_refund(
        &self,
        order_id: i32,
        amount: Decimal,
        reason: &str,
    ) -> Result<i32> {
        let reason = reason.trim();
        if reason.is_empty() {
            return Err(Error::Validation("退款原因不能为空".into()));
        }
        if reason.chars().count() > 255 {
            return Err(Error::Validation("退款原因不能超过255字".into()));
        }
        if amount <= Decimal::ZERO {
            return Err(Error::Validation("退款金额必须大于0".into()));
        }
        let order = self.load_proactive_order(order_id, None).await?;
        // 额度校验 + 插入走原子占用入口（PR7-1），提交后才无条件自动执行
        let now = utils::now_seconds() as i32;
        let mut apply = RefundApply {
            refund_id: 0,
            refund_type: RefundType::Order as i32,
            order_id,
            user_id: order.user_id,
            aftersale_id: 0,
            refund_status: RefundApplyStatus::Wait as i32,
            add_time: now,
            refund_note: reason.to_string(),
            online_balance: amount,
            offline_balance: Decimal::ZERO,
            refund_balance: amount,
            is_online: 1,
            is_offline: 0,
            is_receive: 0,
            paylog_refund_id: 0,
            shop_id: order.shop_id,
            payment_voucher: None,
            initiator: RefundInitiator::Platform as i16,
            credit_balance: Decimal::ZERO,
        };
        let refund_id = self.create_apply_atomic(&mut apply, amount, None).await?;
        apply.refund_id = refund_id;
        let _ = self.repos.payment.refund_apply.insert_log(&RefundLog {
            log_id: 0,
            refund_apply_id: refund_id,
            order_id,
            refund_type: RefundType::Order as i32,
            refund_pay_code: "online".into(),
            transaction_id: String::new(),
            refund_amount: amount,
            add_time: now,
            description: Some(format!("系统自动退款发起：{reason}")),
            user_id: order.user_id,
        }).await;
        tracing::info!(
            "系统自动退款发起: id={refund_id} order_id={order_id} amount={amount} reason={reason}"
        );
        self.notify_buyer_proactive(&order, amount, reason, RefundInitiator::Platform as i32)
            .await;
        self.dispatch_auto_refund_execution(&apply, refund_id, "proactive", false)
            .await;
        Ok(refund_id)
    }

    /// 主动退款的目标订单加载 + 强校验：
    /// - 作用域：商家账号（scope 有值）只能操作本店订单——店铺取
    ///   订单本身比对，**不采信请求参数**；平台账号不限制；
    /// - 状态门：见 [`proactive_gate_error`]（拆单父单/未支付/
    ///   已取消/已失效一律拒绝，退款单位是有效（子）订单）。
    async fn load_proactive_order(
        &self,
        order_id: i32,
        scope_shop_id: Option<i32>,
    ) -> Result<nextrade_core::entities::Order> {
        if order_id <= 0 {
            return Err(Error::Validation("订单ID无效".into()));
        }
        let order = self
            .repos
            .trade
            .order_admin
            .find_order(order_id)
            .await?
            .ok_or_else(|| Error::NotFound("订单不存在".into()))?;
        if let Some(scope) = scope_shop_id {
            if order.shop_id != scope {
                return Err(Error::Forbidden(format!(
                    "无权访问店铺 {} 的数据",
                    order.shop_id
                )));
            }
        }
        if let Some(msg) = proactive_gate_error(order.order_status, order.pay_status, order.is_valid)
        {
            return Err(Error::biz(400, msg));
        }
        Ok(order)
    }

    /// 财务审核关闭时的主动退款自动执行（与售后自动路径同构）：
    /// 资金执行 → Wait 流转到已处理/处理中 → 完成点钩子（礼品卡
    /// 返还 + 已结算扣回）与分销回退挂点（无退货项，自然空转）。
    /// 返回 true = 资金执行结果未知（渠道 Err），outbox 事件应
    /// 转重试由 worker 以同一 refund_sn 收敛（PR7 §5）。
    async fn auto_execute_proactive(&self, apply: &RefundApply, refund_id: i32) -> bool {
        let (to_status, completed, card_part, retryable) =
            match self.execute_refund_money(apply, refund_id).await {
            Ok((MoneyOutcome::Completed, _, part)) => {
                (RefundApplyStatus::Processed as i32, true, part, false)
            }
            Ok((MoneyOutcome::ChannelPending, _, _)) => {
                (
                    RefundApplyStatus::Processing as i32,
                    false,
                    Decimal::ZERO,
                    false,
                )
            }
            Err(e) => {
                tracing::warn!(
                    "主动退款自动执行 资金执行失败 refund_id={refund_id} order_id={}: {e}",
                    apply.order_id
                );
                (
                    RefundApplyStatus::Processing as i32,
                    false,
                    Decimal::ZERO,
                    true,
                )
            }
        };
        let transitioned = self
            .repos
            .payment
            .refund_apply
            .transition_status(
                refund_id,
                &[RefundApplyStatus::Wait as i32],
                to_status,
                Some("财务审核关闭自动执行退款"),
            )
            .await
            .unwrap_or(false);
        if !transitioned {
            return retryable;
        }
        // 分销佣金回退挂点与财务审核路径保持同点：主动退款无退货
        // 商品项，handler 按 aftersale_id=0 查不到退货项即空转返回
        // （不退货即不按件回退佣金，口径见 handler 文档）。
        if let Err(e) = self
            .handle_salesman_order_on_refund(apply.order_id, 0)
            .await
        {
            tracing::warn!(
                "主动退款自动执行 分销佣金回退失败 refund_id={refund_id} order_id={}: {e}",
                apply.order_id
            );
        }
        if completed {
            // 礼品卡返还（与 mark_processed 同为退款完成点）：按
            // 资金执行算出的本笔卡构成按额返还（子单/部分退款
            // 精确化口径），仓储层以归属份额剩余额度钳制防重。
            if apply.order_id > 0 {
                if let Err(e) = self
                    .repos
                    .marketing
                    .gift_card_issue
                    .return_stored_cards_amount(
                        apply.order_id,
                        card_part,
                        utils::now_seconds(),
                    )
                    .await
                {
                    tracing::warn!(
                        "主动退款自动执行 礼品卡返还失败 refund_id={refund_id} order_id={}: {e}",
                        apply.order_id
                    );
                }
            }
            // 积分返还（与礼品卡同完成点）：主动/系统退款无退货项，
            // 按累计退款金额比例返还抵扣积分份额。
            self.return_use_points_on_refund_completed(apply).await;
            self.restore_credit_quota_on_refund_completed(apply).await;
            self.enqueue_invoice_red_on_refund_completed(apply).await;
            self.settle_proactive_refund(refund_id, apply).await;
            self.sync_order_pay_status_after_refund(apply.order_id).await;
        }
        retryable
    }

    /// 待结算账期订单退款恢复授信额度（尽力而为，与礼品卡返还
    /// 同为退款完成点钩子）：仓储层单事务台账认领 + CAS 扣减
    /// `credit_order.credit_amount` + 恢复 `credit_user` 可用
    /// 额度，已结算订单恒不恢复（防与结算恢复重复），部分退款
    /// 按本笔退款总额封顶剩余账期额。失败只告警、不回滚已完成
    /// 的退款（台账未认领时可由人工/重放补恢复，认领后恒不
    /// 重复）。五完成点共用：mark_processed / offline_audit /
    /// auto_execute_proactive / execute_buyer_cancel_now /
    /// 售后自动执行（aftersales 域同点调用）。
    /// 发票红冲建单（C-INV，与积分/授信同完成点，尽力而为）：
    /// 已开票订单退款完成 → 建红冲单待执行/人工入账，同退款幂等，
    /// 失败只告警不回滚退款。金额为本笔退款总额，服务层按票面封顶。
    pub async fn enqueue_invoice_red_on_refund_completed(&self, apply: &RefundApply) {
        let total = apply.online_balance + apply.offline_balance + apply.refund_balance;
        crate::trade::invoice_chain::InvoiceChainService::new(self.repos.clone())
            .enqueue_red_for_refund(apply.order_id, apply.refund_id, total)
            .await;
    }

    pub async fn restore_credit_quota_on_refund_completed(&self, apply: &RefundApply) {
        if apply.order_id <= 0 || apply.refund_id <= 0 {
            return;
        }
        // R2 拆腿：新行按落库账期腿精确恢复；存量行
        // credit_balance=0 回落 W3B 总额口径（封顶剩余账期额，
        // 已结算恒 0，不超恢复）。
        let total = if apply.credit_balance > Decimal::ZERO {
            apply.credit_balance
        } else {
            refund_total_for_credit(
                apply.online_balance,
                apply.offline_balance,
                apply.refund_balance,
            )
        };
        if total <= Decimal::ZERO {
            return;
        }
        match self
            .repos
            .payment
            .credit_order
            .restore_for_refund(
                apply.refund_id,
                apply.order_id,
                total,
                utils::now_seconds(),
            )
            .await
        {
            Ok(amount) if amount > Decimal::ZERO => {
                tracing::info!(
                    "账期退款恢复授信额度 refund_id={} order_id={} amount={amount}",
                    apply.refund_id, apply.order_id
                );
            }
            Ok(_) => {}
            Err(e) => {
                tracing::warn!(
                    "账期退款恢复授信额度失败 refund_id={} order_id={}: {e}",
                    apply.refund_id, apply.order_id
                );
            }
        }
    }

    /// 主动退款完成后的结算收尾（best-effort）：已结算订单由
    /// [`crate::trade::settlement::SettlementService`] 从商家结算款
    /// 扣回并落负向流水；未结算订单在日后店铺结算时净额扣除
    /// （store_settlement 已计入已完成主动退款）。售后来源申请的
    /// 同等收尾由售后域 `on_refund_completed` 承担，互不重复。
    async fn settle_proactive_refund(&self, refund_id: i32, apply: &RefundApply) {
        let svc = crate::trade::settlement::SettlementService::new(self.repos.clone());
        if let Err(e) = svc
            .on_proactive_refund_completed(refund_id, apply.order_id, apply.refund_balance)
            .await
        {
            tracing::warn!(
                "主动退款结算扣回失败 refund_id={refund_id} order_id={}: {e}",
                apply.order_id
            );
        }
    }

    /// 主动退款买家站内信（best-effort）。
    async fn notify_buyer_proactive(
        &self,
        order: &nextrade_core::entities::Order,
        amount: Decimal,
        reason: &str,
        initiator: i32,
    ) {
        if order.user_id <= 0 {
            return;
        }
        let who = if initiator == RefundInitiator::Merchant as i32 {
            "商家"
        } else {
            "平台"
        };
        let content = format!(
            "您的订单 {} 已由{}发起退款，退款金额 ¥{}，原因：{}。退款将在审核通过后原路退回，请注意查收。",
            order.order_sn, who, amount, reason
        );
        if let Err(e) = self
            .repos
            .member
            .user_message
            .insert_user_message(order.user_id, "退款通知", &content, 1, None)
            .await
        {
            tracing::warn!(
                "主动退款买家通知失败 order_id={} user={}: {e}",
                order.order_id, order.user_id
            );
        }
    }

    // ————————————————————— 买家取消直退（我方新增·按用户口径） —————————————————————

    /// 读取买家取消直退设置（生效值）。
    async fn paid_cancel_settings(
        &self,
    ) -> Result<crate::system::paid_cancel_refund::PaidCancelRefundSettings> {
        let raw = self
            .repos
            .system
            .config_basic
            .find_by_code(crate::system::paid_cancel_refund::PAID_CANCEL_REFUND_CODE)
            .await?;
        Ok(crate::system::paid_cancel_refund::effective_paid_cancel_refund(
            raw.as_deref(),
        ))
    }

    /// 买家取消已付未发货订单并发起直退（论坛帖 347748，用户
    /// 2026-11-21 20:45–20:46 拍板口径，我方新增）：
    /// - 平台级设置主开关默认关：关时端点直接拒绝，买家侧无入口，
    ///   全站零行为变化；
    /// - 仅「已支付 + 未发货」的（子）订单可走本通道：整单实付
    ///   （paylog 口径）全额退款，已有售后/退款占用时拒绝并引导
    ///   售后通道；拆单以子单为单位判定，已发货子单不走本通道；
    /// - 落 Wait 态 `refund_apply`（来源 `initiator = 3` 买家取消），
    ///   按设置矩阵分流：小额免审命中 → 自动通过直达出款；进财务
    ///   审核队列开 → 留在队列等财务审核；否则直接出款；
    /// - 出款一律走既有财务退款链的资金执行（`execute_refund_money`）
    ///   与完成点钩子（礼品卡按额返还、结算扣回、佣金回冲），
    ///   不新造出款通道；退款完成即关闭订单（见
    ///   [`Self::close_order_for_buyer_cancel`]）。
    pub async fn create_buyer_cancel(
        &self,
        order_id: i32,
        user_id: i32,
        reason: Option<&str>,
    ) -> Result<i32> {
        let settings = self.paid_cancel_settings().await?;
        if !settings.enabled {
            return Err(Error::biz(400, "买家取消退款功能未开启"));
        }
        if order_id <= 0 {
            return Err(Error::Validation("订单ID无效".into()));
        }
        let order = self
            .repos
            .trade
            .order_admin
            .find_order(order_id)
            .await?
            .ok_or_else(|| Error::NotFound("订单不存在".into()))?;
        if order.user_id != user_id {
            return Err(Error::Forbidden("无权操作该订单".into()));
        }
        if let Some(msg) = buyer_cancel_gate_error(
            order.order_status,
            order.pay_status,
            order.shipping_status,
            order.is_valid,
            order.order_type,
        ) {
            return Err(Error::biz(400, msg));
        }
        // 定金预售：已付定金、待付尾款阶段不可取消（与后台取消同口径）
        if order.presale_type == Some(2) {
            if let Some(presale) = self
                .repos
                .payment
                .pay
                .find_presale_by_order_id(order_id)
                .await?
            {
                if presale.presale_status == 1 {
                    return Err(Error::biz(
                        400,
                        "预售订单已支付定金，待付尾款阶段无法取消",
                    ));
                }
            }
        }
        // 防重复提交：已有进行中的买家取消申请
        if self
            .repos
            .payment
            .refund_apply
            .exists_active_by_order_initiator(
                order_id,
                RefundInitiator::BuyerCancel as i32,
            )
            .await?
        {
            return Err(Error::biz(400, "已提交取消退款申请，请勿重复提交"));
        }
        // 金额 = 整单可退（现金实付 + 未结算账期剩余，R2 拆腿；
        // 纯账期单现金实付为 0 亦可整单取消恢复额度）；必须全额
        // 可退（部分占用说明已有售后/退款在途，整单关闭语义不
        // 成立，引导回售后通道）
        let amount = self.refundable_amount(order_id).await?;
        if amount <= Decimal::ZERO {
            return Err(Error::biz(400, "订单无可退金额"));
        }
        if self.refundable_amount(order_id).await? < amount {
            return Err(Error::biz(
                400,
                "订单已有退款或售后处理中，请通过售后通道处理",
            ));
        }

        let reason = reason
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("买家取消订单");
        if reason.chars().count() > 255 {
            return Err(Error::Validation("取消原因不能超过255字".into()));
        }
        let now = utils::now_seconds() as i32;
        let mut apply = RefundApply {
            refund_id: 0,
            refund_type: RefundType::Order as i32,
            order_id,
            user_id,
            aftersale_id: 0,
            refund_status: RefundApplyStatus::Wait as i32,
            add_time: now,
            refund_note: reason.to_string(),
            online_balance: amount,
            offline_balance: Decimal::ZERO,
            refund_balance: amount,
            is_online: 1,
            is_offline: 0,
            is_receive: 0,
            paylog_refund_id: 0,
            shop_id: order.shop_id,
            payment_voucher: None,
            initiator: i16::try_from(RefundInitiator::BuyerCancel as i32)
                .unwrap_or_default(),
            credit_balance: Decimal::ZERO,
        };
        // 原子占用入口内复核防重 + 全额可退（PR7-1）：函数前段的同名
        // 检查只是快速失败，事务内复核才是并发下的权威判定
        let refund_id = self
            .create_apply_atomic(
                &mut apply,
                amount,
                Some(RefundInitiator::BuyerCancel as i32),
            )
            .await?;
        apply.refund_id = refund_id;
        let _ = self
            .add_log(
                refund_id,
                order_id,
                RefundType::Order as i32,
                "",
                "",
                amount,
                format!("买家取消订单发起退款：{reason}"),
                user_id,
            )
            .await;
        // 支付状态置「退款中」（条件更新，仅当仍为已支付）
        self.set_order_pay_status(order_id, 2, 3).await;
        tracing::info!(
            "买家取消直退发起: id={refund_id} order_id={order_id} amount={amount}"
        );
        self.notify_buyer_cancel_submitted(&order, amount).await;

        match settings.route_for(amount) {
            crate::system::paid_cancel_refund::PaidCancelRoute::FinanceAudit => {
                tracing::info!("买家取消直退进财务审核队列: id={refund_id}");
            }
            route => {
                let exempt =
                    route == crate::system::paid_cancel_refund::PaidCancelRoute::Exempt;
                self.dispatch_auto_refund_execution(
                    &apply,
                    refund_id,
                    "buyer_cancel",
                    exempt,
                )
                .await;
            }
        }
        Ok(refund_id)
    }

    /// 买家取消直退的立即执行（小额免审 / 不进审核队列两条直达
    /// 路径，与主动退款自动执行 `auto_execute_proactive` 同构）：
    /// 资金执行 → Wait 流转 → 分销佣金回冲 → 完成点钩子
    /// （礼品卡按额返还 + 已结算扣回 + 订单关闭）。
    /// 返回 true = 资金执行结果未知（渠道 Err），outbox 事件应
    /// 转重试由 worker 以同一 refund_sn 收敛（PR7 §5）。
    async fn execute_buyer_cancel_now(
        &self,
        apply: &RefundApply,
        refund_id: i32,
        exempt: bool,
    ) -> bool {
        if exempt {
            let _ = self
                .add_log(
                    refund_id,
                    apply.order_id,
                    apply.refund_type,
                    "",
                    "",
                    apply.refund_balance,
                    format!(
                        "小额免审自动通过（退款额 ¥{} 在免审上限内，系统免审）",
                        apply.refund_balance
                    ),
                    apply.user_id,
                )
                .await;
        }
        let note = if exempt {
            "小额免审自动执行退款"
        } else {
            "买家取消退款自动执行"
        };
        let (to_status, completed, card_part, retryable) =
            match self.execute_refund_money(apply, refund_id).await {
                Ok((MoneyOutcome::Completed, _, part)) => {
                    (RefundApplyStatus::Processed as i32, true, part, false)
                }
                Ok((MoneyOutcome::ChannelPending, _, _)) => {
                    (
                        RefundApplyStatus::Processing as i32,
                        false,
                        Decimal::ZERO,
                        false,
                    )
                }
                Err(e) => {
                    tracing::warn!(
                        "买家取消直退 资金执行失败 refund_id={refund_id} order_id={}: {e}",
                        apply.order_id
                    );
                    (
                        RefundApplyStatus::Processing as i32,
                        false,
                        Decimal::ZERO,
                        true,
                    )
                }
            };
        let transitioned = self
            .repos
            .payment
            .refund_apply
            .transition_status(
                refund_id,
                &[RefundApplyStatus::Wait as i32],
                to_status,
                Some(note),
            )
            .await
            .unwrap_or(false);
        if !transitioned {
            return retryable;
        }
        // 分销佣金回冲（与财务审核路径同点，尽力而为）：买家取消无
        // 退货商品项，handler 按 aftersale_id=0 整单口径回冲。
        if let Err(e) = self
            .handle_salesman_order_on_refund(apply.order_id, 0)
            .await
        {
            tracing::warn!(
                "买家取消直退 分销佣金回退失败 refund_id={refund_id} order_id={}: {e}",
                apply.order_id
            );
        }
        if completed {
            // 礼品卡返还（与 mark_processed 同为退款完成点）：按
            // 资金执行的本笔卡构成按额返还（子单精确化口径）。
            if apply.order_id > 0 {
                if let Err(e) = self
                    .repos
                    .marketing
                    .gift_card_issue
                    .return_stored_cards_amount(
                        apply.order_id,
                        card_part,
                        utils::now_seconds(),
                    )
                    .await
                {
                    tracing::warn!(
                        "买家取消直退 礼品卡返还失败 refund_id={refund_id} order_id={}: {e}",
                        apply.order_id
                    );
                }
            }
            // 积分返还（与礼品卡同完成点）：买家取消整单全额退款，
            // 返还抵扣积分剩余份额。
            self.return_use_points_on_refund_completed(apply).await;
            self.restore_credit_quota_on_refund_completed(apply).await;
            self.enqueue_invoice_red_on_refund_completed(apply).await;
            self.settle_proactive_refund(refund_id, apply).await;
            self.close_order_for_buyer_cancel(apply.order_id).await;
        }
        retryable
    }

    /// 自动执行决策点的 outbox 接线（主动/系统退款、买家取消
    /// 直退）：先落 `refund_execute` 事件（持久化退款意图），再
    /// 认领执行既有执行体；资金执行结果未知时事件转重试，由
    /// worker 以同一 refund_sn 收敛（PR7 §5）。outbox 不可用
    /// （迁移未执行等）时回落直接执行（现行行为）。
    async fn dispatch_auto_refund_execution(
        &self,
        apply: &RefundApply,
        refund_id: i32,
        origin: &str,
        exempt: bool,
    ) {
        let outbox = crate::payment::outbox::OutboxService::new(self.repos.clone());
        match outbox
            .enqueue_refund_execute(refund_id, origin, exempt)
            .await
        {
            Ok(_) => {
                let key =
                    nextrade_infrastructure::db::repo::payment::outbox::refund_execute_key(
                        refund_id,
                    );
                match outbox.claim_by_key(&key).await {
                    Ok(Some(ev)) => {
                        let retryable = self
                            .run_auto_executor(apply, refund_id, origin, exempt)
                            .await;
                        outbox
                            .finish(
                                &ev,
                                if retryable {
                                    Err(
                                        "退款资金执行结果未知（渠道未收敛）"
                                            .to_string(),
                                    )
                                } else {
                                    Ok(())
                                },
                            )
                            .await;
                    }
                    // 已被 worker 认领或已完成：由其负责收敛。
                    Ok(None) => {}
                    Err(e) => {
                        tracing::warn!(
                            "refund_execute 认领失败，回落直接执行: refund_id={refund_id} err={e}"
                        );
                        self.run_auto_executor(apply, refund_id, origin, exempt)
                            .await;
                    }
                }
            }
            Err(e) => {
                tracing::warn!(
                    "refund_execute 落库失败（outbox 未就绪？），回落直接执行: refund_id={refund_id} err={e}"
                );
                self.run_auto_executor(apply, refund_id, origin, exempt)
                    .await;
            }
        }
    }

    /// 按 origin 复用既有自动执行体，返回是否需要重试。
    async fn run_auto_executor(
        &self,
        apply: &RefundApply,
        refund_id: i32,
        origin: &str,
        exempt: bool,
    ) -> bool {
        match origin {
            "buyer_cancel" => {
                self.execute_buyer_cancel_now(apply, refund_id, exempt)
                    .await
            }
            _ => self.auto_execute_proactive(apply, refund_id).await,
        }
    }

    /// outbox worker 的退款执行重放入口：按事件 origin 复用
    /// 既有执行体（审核路径在此补执行 + `mark_processed`
    /// 收尾）。返回 Err = 资金执行结果未知/收尾失败，事件转
    /// 重试；Ok = 已收敛（完成、渠道受理待回调、或申请已
    /// 不存在/无在线金额可执行）。
    pub async fn run_refund_execution_from_outbox(
        &self,
        refund_id: i32,
        origin: &str,
        exempt: bool,
    ) -> std::result::Result<(), String> {
        let Some(apply) = self
            .repos
            .payment
            .refund_apply
            .find_by_id(refund_id)
            .await
            .map_err(|e| e.to_string())?
        else {
            return Ok(());
        };
        match origin {
            "proactive" => {
                if self.auto_execute_proactive(&apply, refund_id).await {
                    Err("主动退款资金执行结果未知（渠道未收敛）".to_string())
                } else {
                    Ok(())
                }
            }
            "buyer_cancel" => {
                if self
                    .execute_buyer_cancel_now(&apply, refund_id, exempt)
                    .await
                {
                    Err("买家取消退款资金执行结果未知（渠道未收敛）".to_string())
                } else {
                    Ok(())
                }
            }
            "audit" => {
                if apply.online_balance <= Decimal::ZERO {
                    return Ok(());
                }
                match self.execute_refund_money(&apply, refund_id).await {
                    Ok((MoneyOutcome::Completed, refund_sn, card_part)) => self
                        .mark_processed(
                            refund_id,
                            refund_sn.as_deref().unwrap_or_default(),
                            card_part,
                        )
                        .await
                        .map_err(|e| e.to_string()),
                    Ok((MoneyOutcome::ChannelPending, _, _)) => Ok(()),
                    Err(e) => Err(e.to_string()),
                }
            }
            _ => Ok(()),
        }
    }

    /// 买家取消退款完成后的订单关闭（完成点唯一收口：立即执行与
    /// 财务审核两条路径的完成都经此，含渠道受理后经 `mark_processed`
    /// 收尾的情形）：待发货 → 已取消（原子流转，成功才做后续收尾，
    /// 重复调用天然幂等）、支付状态置已退款、回补库存、释放优惠券
    /// 占用、买家站内信。
    ///
    /// 收尾口径与既有链对齐，不另定：库存回补同买家取消未支付单
    /// （`OrderService::cancel`）；优惠券释放同售后完成/后台取消
    /// （`release_by_order` + 父单兜底）；抵扣积分由退款完成点
    /// 钩子返还（`return_use_points_on_refund_completed`，整单
    /// 全额退款返剩余份额），不在关单收尾重复处理。
    pub async fn close_order_for_buyer_cancel(&self, order_id: i32) {
        if order_id <= 0 {
            return;
        }
        let ok = self
            .repos
            .trade
            .order
            .transition_status(
                order_id,
                &[crate::trade::order::status::PAID],
                crate::trade::order::status::CANCELED,
            )
            .await
            .unwrap_or(false);
        if !ok {
            return;
        }
        self.set_order_pay_status(order_id, 3, 4).await;
        // 取消备注（仅当为空时写，不覆盖已有备注）
        let _ = sqlx::query(
            "UPDATE \"order\" SET cancel_remark = '买家取消并退款' \
             WHERE order_id = $1 AND (cancel_remark IS NULL OR cancel_remark = '')",
        )
        .bind(order_id)
        .execute(&self.repos.pool)
        .await;
        // 回补库存（订单从未发货，库存与下单扣减对冲）
        if let (Ok(items), Ok(reserved)) = (self.repos.trade.order.find_items(order_id).await,
            self.repos.catalog.upstream_source.reserved_items(order_id).await) {
            for item in items {
                if reserved.contains(&item.item_id) {continue;}
                let sku = if item.sku_id > 0 {
                    Some(item.sku_id)
                } else {
                    None
                };
                if let Err(e) = self
                    .repos
                    .catalog
                    .product
                    .restore_stock(item.product_id, sku, item.quantity)
                    .await
                {
                    tracing::warn!(
                        "买家取消关单 回补库存失败 order={order_id} product={}: {e}",
                        item.product_id
                    );
                }
            }
        }
        if let Ok(Some(order)) = self.repos.trade.order.find_by_id(order_id).await {
            // 优惠券释放（本单释放为空时兜底父单，同售后完成口径）
            if order.coupon_amount > Decimal::ZERO {
                match self
                    .repos
                    .marketing
                    .coupon
                    .release_by_order(order_id)
                    .await
                {
                    Ok(0) => {
                        if let Some(parent_id) =
                            order.parent_order_id.filter(|v| *v > 0)
                        {
                            let _ = self
                                .repos
                                .marketing
                                .coupon
                                .release_by_order(parent_id)
                                .await;
                        }
                    }
                    Ok(_) => {}
                    Err(e) => {
                        tracing::warn!(
                            "买家取消关单 优惠券释放失败 order={order_id}: {e}"
                        );
                    }
                }
            }
            if order.user_id > 0 {
                let content = format!(
                    "您的订单 {} 已取消，退款已原路退回，请注意查收。",
                    order.order_sn
                );
                if let Err(e) = self
                    .repos
                    .member
                    .user_message
                    .insert_user_message(
                        order.user_id,
                        "订单取消退款完成",
                        &content,
                        1,
                        None,
                    )
                    .await
                {
                    tracing::warn!(
                        "买家取消关单 买家通知失败 order={order_id}: {e}"
                    );
                }
            }
        }
        tracing::info!("买家取消退款完成，订单已关闭: {order_id}");
    }

    /// 退款完成点回写订单支付状态（售后/后台取消/主动退款共用，
    /// 2026-12-10 订单状态审计 E 项）：累计已处理退款额达到实付额
    /// → 4 已退款；部分退款 → 3 退款中（仍可继续退）。此前售后与
    /// 后台取消退款全程不写 pay_status，退完恒显「已支付」。
    /// 失败只告警不阻断主流程。
    async fn sync_order_pay_status_after_refund(&self, order_id: i32) {
        if order_id <= 0 {
            return;
        }
        let row: std::result::Result<(Decimal, Decimal), _> = sqlx::query_as(
            "SELECT COALESCE(o.paid_amount, 0) + COALESCE(o.credit_amount, 0) \
                    + COALESCE((SELECT SUM(COALESCE(r.credit_balance, 0)) \
                                FROM refund_apply r \
                                WHERE r.order_id = o.order_id \
                                  AND r.refund_status = 2), 0), \
                    COALESCE((SELECT SUM(GREATEST(r.refund_balance, \
                        r.online_balance + r.offline_balance \
                        + COALESCE(r.credit_balance, 0))) \
                              FROM refund_apply r \
                              WHERE r.order_id = o.order_id AND r.refund_status = 2), 0) \
             FROM \"order\" o WHERE o.order_id = $1",
        )
        .bind(order_id)
        .fetch_one(&self.repos.pool)
        .await;
        let (paid_amount, refunded_total) = match row {
            Ok(v) => v,
            Err(e) => {
                tracing::warn!(
                    "退款完成回写支付状态 查询失败 order={order_id}: {e}"
                );
                return;
            }
        };
        if paid_amount <= Decimal::ZERO || refunded_total <= Decimal::ZERO {
            return;
        }
        let target = if refunded_total >= paid_amount { 4 } else { 3 };
        let res = sqlx::query(
            "UPDATE \"order\" SET pay_status = $1 \
             WHERE order_id = $2 AND pay_status IN (2, 3)",
        )
        .bind(target)
        .bind(order_id)
        .execute(&self.repos.pool)
        .await;
        if let Err(e) = res {
            tracing::warn!(
                "退款完成回写支付状态失败 order={order_id} ->{target}: {e}"
            );
        }
    }

    /// 订单支付状态条件迁移（买家取消直退专用：2 已支付 → 3 退款中
    /// → 4 已退款；被拒/退回时 3 → 2 恢复）。失败只告警不阻断主流程。
    async fn set_order_pay_status(&self, order_id: i32, from: i32, to: i32) {
        let res = sqlx::query(
            "UPDATE \"order\" SET pay_status = $1 WHERE order_id = $2 AND pay_status = $3",
        )
        .bind(to)
        .bind(order_id)
        .bind(from)
        .execute(&self.repos.pool)
        .await;
        if let Err(e) = res {
            tracing::warn!(
                "买家取消直退 更新订单支付状态失败 order={order_id} {from}->{to}: {e}"
            );
        }
    }

    /// 买家取消申请提交后的站内信（best-effort）。
    async fn notify_buyer_cancel_submitted(
        &self,
        order: &nextrade_core::entities::Order,
        amount: Decimal,
    ) {
        if order.user_id <= 0 {
            return;
        }
        let content = format!(
            "您已申请取消订单 {} 并退款，退款金额 ¥{}。审核通过后将原路退回，请注意查收。",
            order.order_sn, amount
        );
        if let Err(e) = self
            .repos
            .member
            .user_message
            .insert_user_message(order.user_id, "取消退款申请已提交", &content, 1, None)
            .await
        {
            tracing::warn!(
                "买家取消直退 买家通知失败 order_id={} user={}: {e}",
                order.order_id, order.user_id
            );
        }
    }

    /// 更新退款申请金额/备注（仅待处理状态可改）。
    pub async fn update(&self, dto: &RefundApplyUpdateDTO) -> Result<()> {
        let existing = self
            .repos.payment.refund_apply
            .find_by_id(dto.refund_id)
            .await?
            .ok_or_else(|| Error::NotFound("退款申请不存在".into()))?;

        if RefundApplyStatus::try_from(existing.refund_status)
            .map(|s| s as i32)
            != Ok(RefundApplyStatus::Wait as i32)
        {
            return Err(Error::biz(400, "仅待处理的申请允许修改"));
        }

        let online = dto.online_balance.unwrap_or(existing.online_balance);
        let offline = dto.offline_balance.unwrap_or(existing.offline_balance);
        let credit = dto
            .credit_refund_amount
            .unwrap_or(existing.credit_balance)
            .max(Decimal::ZERO);
        let total = total_refund(online, offline) + credit;
        if total <= Decimal::ZERO {
            return Err(Error::Validation("退款金额必须大于0".into()));
        }

        // 分腿校验：占用统计排除原申请自身（与审核复核同一口径）
        let (cash_refundable, credit_refundable) = self
            .refundable_legs(existing.order_id, existing.refund_id)
            .await?;
        if online + offline > cash_refundable {
            return Err(Error::biz(
                400,
                format!("现金退款金额超出可退余额，本笔最多可退 {cash_refundable}"),
            ));
        }
        if credit > credit_refundable {
            return Err(Error::biz(
                400,
                format!("账期退款金额超出未结算账期剩余，本笔最多可退 {credit_refundable}"),
            ));
        }

        let mut updated = existing.clone();
        updated.online_balance = online;
        updated.offline_balance = offline;
        updated.credit_balance = credit;
        updated.refund_balance = total;
        updated.is_online = i32::from(online > Decimal::ZERO);
        updated.is_offline = i32::from(offline > Decimal::ZERO);
        if let Some(note) = &dto.refund_note {
            updated.refund_note = note.clone();
        }
        self.repos.payment.refund_apply.update_amounts(&updated).await
    }

    // ————————————————————— 审核 —————————————————————

    /// 财务审核。
    ///
    /// 对应 Java `audit`：
    /// - 目标状态必须是 1（处理中）/ 3（退回售后）/ 4（拒绝）
    /// - 拒绝(4)：原因必填（trim 后非空、≤255），且**仅当当前为待处理(0)**时可拒绝，
    ///   用条件更新防并发；成功后不产生任何资金副作用
    /// - 3（退回售后）：标记取消，释放占用额度
    /// - 1（处理中）：进入退款流程
    pub async fn audit(&self, dto: &RefundApplyAuditDTO) -> Result<()> {
        let target = RefundApplyStatus::try_from(dto.refund_status)
            .map_err(|_| Error::biz(400, "审核状态值错误"))?;

        // Java 只允许这三种目标状态
        if !matches!(
            target,
            RefundApplyStatus::Processing
                | RefundApplyStatus::Cancel
                | RefundApplyStatus::Rejected
        ) {
            return Err(Error::biz(400, "审核状态值错误"));
        }

        let existing = self
            .repos.payment.refund_apply
            .find_by_id(dto.refund_id)
            .await?
            .ok_or_else(|| Error::biz(400, "该申请不存在"))?;

        // 仅待处理状态可被审核（对应 Java Assert refundStatus == 0）
        if RefundApplyStatus::try_from(existing.refund_status)
            .map(|s| s as i32)
            != Ok(RefundApplyStatus::Wait as i32)
        {
            return Err(Error::biz(400, "申请状态值错误"));
        }

        match target {
            RefundApplyStatus::Rejected => {
                let reason = validate_reject_reason(dto.refund_note.as_deref())
                    .map_err(Error::Validation)?;
                let ok = self
                    .repos.payment.refund_apply
                    .transition_status(
                        dto.refund_id,
                        &[RefundApplyStatus::Wait as i32],
                        RefundApplyStatus::Rejected as i32,
                        Some(&reason),
                    )
                    .await?;
                if !ok {
                    return Err(Error::biz(400, "退款申请已处理，请刷新后重试"));
                }
                self.add_log(
                    dto.refund_id,
                    existing.order_id,
                    existing.refund_type,
                    "",
                    "",
                    Decimal::ZERO,
                    format!("财务审核拒绝：{reason}"),
                    existing.user_id,
                )
                .await?;
                // 买家取消来源被拒：退款不发生，订单继续履约——
                // 支付状态从「退款中」恢复「已支付」，发货拦截随
                // 申请终态自动解除。
                if existing.initiator == RefundInitiator::BuyerCancel as i16 {
                    self.set_order_pay_status(existing.order_id, 3, 2).await;
                }
                tracing::info!("退款申请已拒绝: id={} 原因={}", dto.refund_id, reason);
            }
            RefundApplyStatus::Cancel => {
                // 退回售后人员重新处理：释放占用额度（状态不在 occupies_quota 集合内）
                let ok = self
                    .repos.payment.refund_apply
                    .transition_status(
                        dto.refund_id,
                        &[RefundApplyStatus::Wait as i32],
                        RefundApplyStatus::Cancel as i32,
                        dto.refund_note.as_deref(),
                    )
                    .await?;
                if !ok {
                    return Err(Error::biz(400, "退款申请已处理，请刷新后重试"));
                }
                self.add_log(
                    dto.refund_id,
                    existing.order_id,
                    existing.refund_type,
                    "",
                    "",
                    Decimal::ZERO,
                    "财务审核退回售后人员重新处理".to_string(),
                    existing.user_id,
                )
                .await?;
                // 买家取消来源被退回：同拒绝口径，订单恢复「已支付」
                // 继续履约（买家可改走售后通道）。
                if existing.initiator == RefundInitiator::BuyerCancel as i16 {
                    self.set_order_pay_status(existing.order_id, 3, 2).await;
                }
                tracing::info!("退款申请退回售后: id={}", dto.refund_id);
            }
            RefundApplyStatus::Processing => {
                // 进入退款流程前再次校验额度（防止排队期间被其他申请占满）。
                // 占用统计必须排除被审申请自身：它处于待处理态、本身计入
                // 占用，不排除则可退余额恒少自身金额，全额退款与分笔退款
                // 的最后一笔永远审不过（误报「该笔支付已全额退款」）。
                self.assert_refundable(
                    existing.order_id,
                    existing.refund_balance,
                    existing.refund_id,
                )
                .await?;
                let ok = self
                    .repos.payment.refund_apply
                    .transition_status(
                        dto.refund_id,
                        &[RefundApplyStatus::Wait as i32],
                        RefundApplyStatus::Processing as i32,
                        dto.refund_note.as_deref(),
                    )
                    .await?;
                if !ok {
                    return Err(Error::biz(400, "退款申请已处理，请刷新后重试"));
                }
                self.add_log(
                    dto.refund_id,
                    existing.order_id,
                    existing.refund_type,
                    "",
                    "",
                    existing.refund_balance,
                    "财务审核通过，进入退款流程".to_string(),
                    existing.user_id,
                )
                .await?;
                tracing::info!("退款申请进入处理中: id={}", dto.refund_id);
                // 分销佣金回退（尽力而为）：财务审核通过即触发（Java 在
                // audit 审核通过段调用 handleSalesmanOrderOnRefund，与
                // 退款流水创建同点）；失败只告警，不阻断退款主流程
                // （状态流转已落库，申请已进入处理中不会再被重复审核）。
                if existing.order_id > 0 {
                    if let Err(e) = self
                        .handle_salesman_order_on_refund(
                            existing.order_id,
                            existing.aftersale_id,
                        )
                        .await
                    {
                        tracing::warn!(
                            "财务审核通过 分销佣金回退失败 refund_id={} order_id={}: {e}",
                            dto.refund_id, existing.order_id
                        );
                    }
                }
                // 资金执行（与售后自动执行共用同一核心
                // `execute_refund_money`）：现金部分按订单支付构成
                // 选轨——余额支付同步回补买家余额、渠道支付发起渠道
                // 退款；礼品卡抵扣部分由完成点钩子按本笔卡构成返还。
                // 同步执行完成 → mark_processed 置已处理（内含礼品卡
                // 返还钩子）；渠道受理中/无自动退款轨 → 停在处理中，
                // 等待渠道回调或人工收尾（钱未动前不置已处理）。
                if existing.online_balance <= rust_decimal::Decimal::ZERO
                    && existing.credit_balance > rust_decimal::Decimal::ZERO
                    && existing.offline_balance <= rust_decimal::Decimal::ZERO
                {
                    // R2 纯账期腿：无现金出款，审核通过即完成，
                    // mark_processed 内完成点钩子恢复授信额度
                    // （v6 handleCreditOrderRefund 审核即完成同口径）。
                    self.mark_processed(dto.refund_id, "", Decimal::ZERO)
                        .await?;
                } else if existing.online_balance > rust_decimal::Decimal::ZERO {
                    // outbox 接线（PR7 §5）：执行前落 refund_execute
                    // 事件（持久化意图）并认领；资金执行结果未知
                    // （Err）时事件转重试，由 worker 以同一
                    // refund_sn 收敛，本请求仍按现行口径向管理员
                    // 返回错误。outbox 不可用（迁移未执行）时回落
                    // 直接执行。
                    let outbox =
                        crate::payment::outbox::OutboxService::new(self.repos.clone());
                    let mut claimed = None;
                    let mut proceed = true;
                    if outbox
                        .enqueue_refund_execute(dto.refund_id, "audit", false)
                        .await
                        .is_ok()
                    {
                        let key = nextrade_infrastructure::db::repo::payment::outbox::refund_execute_key(dto.refund_id);
                        match outbox.claim_by_key(&key).await {
                            Ok(Some(ev)) => claimed = Some(ev),
                            // 已完成/已被 worker 接管：不再重复执行
                            Ok(None) => proceed = false,
                            Err(_) => {}
                        }
                    }
                    if proceed {
                        match self.execute_refund_money(&existing, dto.refund_id).await
                        {
                            Ok((outcome, refund_sn, card_part)) => {
                                if outcome == MoneyOutcome::Completed {
                                    let mp_result = self.mark_processed(
                                        dto.refund_id,
                                        refund_sn.as_deref().unwrap_or_default(),
                                        card_part,
                                    )
                                    .await;
                                    match mp_result {
                                        Ok(()) => {
                                            if let Some(ev) = &claimed {
                                                outbox.finish(ev, Ok(())).await;
                                            }
                                        }
                                        Err(e) => {
                                            if let Some(ev) = &claimed {
                                                outbox
                                                    .finish(ev, Err(e.to_string()))
                                                    .await;
                                            }
                                            return Err(e);
                                        }
                                    }
                                } else if let Some(ev) = &claimed {
                                    outbox.finish(ev, Ok(())).await;
                                }
                            }
                            Err(e) => {
                                if let Some(ev) = &claimed {
                                    outbox.finish(ev, Err(e.to_string())).await;
                                }
                                return Err(e);
                            }
                        }
                    }
                }

            }
            // 其余状态不可作为审核目标
            _ => return Err(Error::biz(400, "审核状态值错误")),
        }
        Ok(())
    }

    /// 确认线下转账（上传支付凭证 + 标记已收款）。
    ///
    /// 对应 Java `offlineAudit`：线下退款需人工确认到账并留痕凭证。
    pub async fn offline_audit(&self, dto: &OfflineAuditDTO) -> Result<()> {
        let existing = self
            .repos.payment.refund_apply
            .find_by_id(dto.refund_id)
            .await?
            .ok_or_else(|| Error::NotFound("退款申请不存在".into()))?;

        if existing.is_offline != 1 {
            return Err(Error::biz(400, "该申请非线下退款，无需确认转账"));
        }

        if let Some(v) = &dto.payment_voucher {
            self.repos.payment.refund_apply
                .update_voucher(dto.refund_id, v)
                .await?;
        }

        let ok = self.repos.payment.refund_apply.confirm_receive(dto.refund_id).await?;
        if !ok {
            return Err(Error::biz(400, "已确认收款，无需重复操作"));
        }

        self.add_log(
            dto.refund_id,
            existing.order_id,
            existing.refund_type,
            "offline",
            "",
            existing.offline_balance,
            "确认线下转账到账".to_string(),
            existing.user_id,
        )
        .await?;
        tracing::info!(
            "确认线下转账: refund_id={} amount={}",
            dto.refund_id,
            existing.offline_balance
        );
        // 礼品卡返还（尽力而为）：线下退款以确认到账为完成点，口径同
        // mark_processed；仓储层幂等，重复确认/重复调用不会重复返还。
        if existing.order_id > 0 {
            if let Err(e) = self
                .repos
                .marketing
                .gift_card_issue
                .return_stored_cards_for_order(existing.order_id, utils::now_seconds())
                .await
            {
                tracing::warn!(
                    "线下退款确认 礼品卡返还失败 refund_id={} order_id={}: {e}",
                    dto.refund_id, existing.order_id
                );
            }
        }
        // 积分返还（与礼品卡同完成点）：线下退款以确认到账为完成
        // 点；同一申请线上部分另经 mark_processed 完成时，积分
        // 流水幂等键保证只返一次。
        self.return_use_points_on_refund_completed(&existing).await;
        self.restore_credit_quota_on_refund_completed(&existing)
            .await;
        self.enqueue_invoice_red_on_refund_completed(&existing).await;
        Ok(())
    }

    /// 标记退款完成（渠道扣款成功后调用）。
    ///
    /// `card_part` = 本笔退款的礼品卡构成，必须由调用方从
    /// [`Self::execute_refund_money`] 的返回值贯穿传入（总额口径
    /// 申请按此额返还到卡）。手工申请（非总额口径）不经资金
    /// 执行拆分，完成点仍按归属剩余份额全额返还（历史口径）。
    /// 未来新增完成点调用方（如渠道回调收尾）若无法经 execute
    /// 取得 card_part，须按「含本笔的累计比例公式」自行补算
    /// （见 [`gift_card_refund_part`]），不得以 0 冒充——0 只对
    /// 「本笔卡构成确为 0」成立。
    pub async fn mark_processed(
        &self,
        refund_id: i32,
        transaction_id: &str,
        card_part: Decimal,
    ) -> Result<()> {
        let ok = self
            .repos.payment.refund_apply
            .transition_status(
                refund_id,
                &[RefundApplyStatus::Processing as i32],
                RefundApplyStatus::Processed as i32,
                None,
            )
            .await?;
        if !ok {
            return Err(Error::biz(400, "退款申请已处理，请刷新后重试"));
        }

        let existing = self
            .repos.payment.refund_apply
            .find_by_id(refund_id)
            .await?
            .unwrap_or_default();
        self.add_log(
            refund_id,
            existing.order_id,
            existing.refund_type,
            "",
            transaction_id,
            existing.refund_balance,
            format!("退款完成，交易号 {transaction_id}"),
            existing.user_id,
        )
        .await?;
        tracing::info!("退款完成: refund_id={refund_id} trade_no={transaction_id}");
        // 礼品卡返还（尽力而为）：退款完成後返还储值卡抵扣并写
        // type=2 流水，失败只告警、不回滚已完成的退款（与订单
        // 取消返还口径一致）。总额口径申请（售后/主动退款）按
        // 资金执行贯穿的本笔卡构成按额返还（子单/部分退款精确
        // 化口径，仓储层以归属份额剩余额度钳制防重）；手工申请
        // 沿用全额返还口径（其 online_balance 本就是财务填写的
        // 现金部分，卡腿不经拆分）。
        if existing.order_id > 0 {
            let returned = if existing.aftersale_id > 0 || existing.initiator > 0 {
                self.repos
                    .marketing
                    .gift_card_issue
                    .return_stored_cards_amount(
                        existing.order_id,
                        card_part,
                        utils::now_seconds(),
                    )
                    .await
            } else {
                self.repos
                    .marketing
                    .gift_card_issue
                    .return_stored_cards_for_order(existing.order_id, utils::now_seconds())
                    .await
            };
            if let Err(e) = returned {
                tracing::warn!(
                    "退款完成 礼品卡返还失败 refund_id={refund_id} order_id={}: {e}",
                    existing.order_id
                );
            }
        }
        // 积分返还（与礼品卡同完成点）：售后按退货数量比例/兑换
        // 积分、主动与买家取消按各自口径，见钩子文档；渠道受理中
        // 不提前返还，完成收尾到此处才触发。
        self.return_use_points_on_refund_completed(&existing).await;
        // 主动退款（initiator > 0）完成收尾：已结算订单从商家结算
        // 款扣回（best-effort）。售后来源申请的同等收尾由售后域
        // on_refund_completed 承担，两条路径互不重复触发。
        self.restore_credit_quota_on_refund_completed(&existing)
            .await;
        self.enqueue_invoice_red_on_refund_completed(&existing).await;
        if existing.initiator > 0 {
            self.settle_proactive_refund(refund_id, &existing).await;
        }
        // 买家取消来源（initiator = 3）：退款完成即关闭订单
        // （待发货 → 已取消 + 库存回补 + 券释放 + 置已退款），
        // 收口在 close_order_for_buyer_cancel（原子流转，幂等）。
        if existing.initiator == RefundInitiator::BuyerCancel as i16 {
            self.close_order_for_buyer_cancel(existing.order_id).await;
        } else {
            // 售后/后台取消/主动退款完成回写支付状态（全额→已退款、
            // 部分→退款中）；买家取消由 close_order 收口置 4。
            self.sync_order_pay_status_after_refund(existing.order_id)
                .await;
        }
        Ok(())
    }

    // ————————————————————— 积分返还（完成点钩子） —————————————————————

    /// 退款完成点返还下单抵扣积分【原版有·v6修复移植】（v6
    /// `RefundApplyServiceImpl.returnUsePoints`）：全部退款完成点
    /// 共用本钩子（与礼品卡返还同点挂载）——售后自动执行、财务
    /// 审核同步完成 / 渠道回调收尾（`mark_processed`）、线下确认
    /// 到账（`offline_audit`）、主动/系统退款自动执行、买家取消
    /// 直退自动执行。尽力而为：失败只告警、不回滚已完成的退款
    /// （与礼品卡返还口径一致）。
    ///
    /// 计算口径：
    /// - 先定本单份额（[`Self::resolve_points_share`]）：未拆单 =
    /// `use_points`；拆单子单按父单份额 × 本单 `points_amount`
    /// 占比向下取整、兄弟分摊完毕时末子单承尾差（次卡兑换子单
    /// `points_amount` 为 0，份额 0，积分随次卡主订单返还）；
    /// 且不盲信子单 `use_points`——存量子单全额复制父单值时以
    /// 父单份额占比封顶，新拆子单已分摊落库（见 `order_split`）。
    /// - 售后退款（`aftersale_id > 0`，照 v6）：兑换订单按退货项
    /// 兑换积分（配置 `exchange_integral` × 退货数量）返还；普通
    /// 抵扣单按退货数量比例返还，多次售后累计全退返全部份额
    /// （[`normal_order_return_points`]）。售后无明细行时回落
    /// 按额比例（v6 空项不返，我方仅退款无明细时避免资产单向
    /// 损失，此为与 v6 的一处有意差异）。
    /// - 无退货项退款（主动/系统/手工，v6 无此链、按任务口径
    /// 扩展）：按累计已完成退款额 / 实付额比例返还份额
    /// （[`amount_ratio_return_points`]，分次退累计封顶份额）；
    /// 买家取消为整单全额退款，直接返剩余份额。
    /// - 双重封顶：累计返还不超过本单份额，且同一父单家族
    /// （父单 + 全部子单）累计不超过父单总份额，防存量子单
    /// 全额复制或部分发货剩余子单与原单重复返还。
    /// - 幂等：流水描述含退款申请号（[`refund_points_desc`]），
    /// 仓储 `inc_points_once` 同一申请只入账一次，并发/重试
    /// 不重复返；完成点本身另有状态流转认领（transition /
    /// confirm_receive）保证钩子只被胜出方触发。
    pub async fn return_use_points_on_refund_completed(&self, apply: &RefundApply) {
        if apply.order_id <= 0 || apply.refund_id <= 0 {
            return;
        }
        if let Err(e) = self.return_use_points_inner(apply).await {
            tracing::warn!(
                "退款完成 积分返还失败 refund_id={} order_id={}: {e}",
                apply.refund_id, apply.order_id
            );
        }
    }

    async fn return_use_points_inner(&self, apply: &RefundApply) -> Result<()> {
        let Some(order) = self.repos.trade.order.find_by_id(apply.order_id).await? else {
            return Ok(());
        };
        // 收款人取退款申请归属（送礼物订单已在建单时改写为买家），
        // 申请无归属时回落订单归属。
        let user_id = if apply.user_id > 0 {
            apply.user_id
        } else {
            order.user_id
        };
        if user_id <= 0 {
            return Ok(());
        }
        let (share, pool_total, family_ids) = self.resolve_points_share(&order).await?;
        if share <= 0 {
            return Ok(());
        }
        let points_log = &self.repos.member.user_points_log;
        let own_already = points_log
            .sum_refund_returned_points(user_id, &[order.order_id])
            .await?;
        let pool_already = if family_ids.len() > 1 {
            points_log
                .sum_refund_returned_points(user_id, &family_ids)
                .await?
        } else {
            own_already
        };

        let computed = if apply.aftersale_id > 0 {
            match self
                .aftersale_return_points(apply, &order, share)
                .await?
            {
                Some(points) => points,
                // 售后无明细行：回落按额比例（见钩子文档差异说明）
                None => self
                    .amount_ratio_return_points_for(apply, &order, share, own_already)
                    .await?,
            }
        } else if apply.initiator == RefundInitiator::BuyerCancel as i16 {
            // 买家取消整单全额退款：返剩余份额（封顶在 cap 内收口）
            share
        } else {
            self.amount_ratio_return_points_for(apply, &order, share, own_already)
                .await?
        };
        let points = cap_points_return(computed, share, own_already, pool_total, pool_already);
        if points <= 0 {
            return Ok(());
        }
        let integral_name = self
            .repos
            .system
            .config_basic
            .find_by_code("integralName")
            .await
            .ok()
            .flatten()
            .unwrap_or_default();
        let desc = refund_points_desc(&integral_name, apply.refund_id);
        let granted = points_log
            .inc_points_once(points, user_id, &desc, order.order_id)
            .await?;
        if granted {
            tracing::info!(
                "退款完成 积分返还 refund_id={} order_id={} user_id={user_id} points={points}",
                apply.refund_id, order.order_id
            );
        }
        Ok(())
    }

    /// 本单可返还积分份额 + 父单总份额 + 家族订单 ID 集
    /// （v6 `resolveOrderUsePoints` 口径）：子单按父单份额与
    /// `points_amount` 占比分摊（存量子单 `use_points` 全额复制
    /// 父单值，不盲信）；父单找不到时份额 0 不返（v6 同口径）。
    async fn resolve_points_share(
        &self,
        order: &nextrade_core::entities::Order,
    ) -> Result<(i32, i32, Vec<i32>)> {
        let parent_id = order.parent_order_id.filter(|v| *v > 0);
        let Some(parent_id) = parent_id else {
            let share = order.use_points.max(0);
            let mut family_ids = vec![order.order_id];
            if let Ok(children) = self.repos.trade.order_admin.find_children(order.order_id).await
            {
                family_ids.extend(children.iter().map(|c| c.order_id));
            }
            return Ok((share, share, family_ids));
        };
        let Some(parent) = self.repos.trade.order.find_by_id(parent_id).await? else {
            tracing::warn!(
                "子单找不到父单，不返还抵扣积分 order_id={} parent_order_id={parent_id}",
                order.order_id
            );
            return Ok((0, 0, vec![order.order_id]));
        };
        let siblings = self
            .repos
            .trade
            .order_admin
            .find_children(parent_id)
            .await
            .unwrap_or_default();
        let sibling_shares: Vec<(i32, Decimal)> = siblings
            .iter()
            .map(|c| (c.order_id, c.points_amount))
            .collect();
        let resolved = resolve_child_points_share(
            parent.use_points,
            parent.points_amount,
            order.order_id,
            order.points_amount,
            &sibling_shares,
        );
        // 新拆子单 use_points 已分摊落库、存量子单为父单全额复制：
        // 取两者较小者，任一口径都不会多返。
        let share = resolved.min(order.use_points.max(0));
        let mut family_ids = vec![parent_id];
        family_ids.extend(siblings.iter().map(|c| c.order_id));
        if !family_ids.contains(&order.order_id) {
            family_ids.push(order.order_id);
        }
        Ok((share, parent.use_points.max(0), family_ids))
    }

    /// 售后退款应返积分（v6 `calculateExchangeOrderReturnPoints` /
    /// `calculateNormalOrderReturnPoints`）；售后无明细行返回
    /// `None`，由调用方回落按额比例。
    async fn aftersale_return_points(
        &self,
        apply: &RefundApply,
        order: &nextrade_core::entities::Order,
        share: i32,
    ) -> Result<Option<i32>> {
        let rows = self
            .repos
            .trade
            .aftersales
            .find_items_by_aftersale_id(apply.aftersale_id)
            .await?;
        if rows.is_empty() {
            return Ok(None);
        }
        if order.is_exchange_order == Some(1) {
            // 积分兑换订单：按退货商品实际兑换积分返还（配置已删/
            // 改价时照 v6 取当前配置，无配置的退货项不返该部分）
            let mut pairs: Vec<(i32, i32)> = Vec::new();
            for row in &rows {
                let number = row.item.number.unwrap_or(0);
                let integral = match &row.order_item {
                    Some(item) => self
                        .repos
                        .marketing
                        .points_exchange
                        .find_by_product(item.product_id, item.sku_id)
                        .await
                        .ok()
                        .flatten()
                        .map(|cfg| cfg.exchange_integral)
                        .unwrap_or(0),
                    None => 0,
                };
                pairs.push((integral, number));
            }
            return Ok(Some(exchange_order_return_points(&pairs)));
        }
        // 普通抵扣单：退货数量比例。订单商品总数量取本单明细
        // （子单明细为拆分后的本单行，份额与数量同为本单口径）。
        let order_items = self.repos.trade.order.find_items(order.order_id).await?;
        let total_qty: i32 = order_items.iter().map(|i| i.quantity.max(0)).sum();
        let current_qty: i32 = rows.iter().map(|r| r.item.number.unwrap_or(0).max(0)).sum();
        // 此前已完成售后（不含本次）的退货数量（v6 同口径）
        let completed = self
            .repos
            .trade
            .aftersales
            .find_aftersales_by_order_and_status(
                order.order_id,
                &[nextrade_core::models::trade::aftersales::aftersales_status::COMPLETE],
            )
            .await?;
        let previous_ids: Vec<i32> = completed
            .iter()
            .map(|a| a.aftersale_id)
            .filter(|id| *id != apply.aftersale_id)
            .collect();
        let previous_qty = if previous_ids.is_empty() {
            0
        } else {
            self.repos
                .trade
                .aftersales
                .find_items_by_aftersale_ids(&previous_ids)
                .await?
                .iter()
                .map(|r| r.item.number.unwrap_or(0).max(0))
                .sum()
        };
        Ok(Some(normal_order_return_points(
            share,
            total_qty,
            previous_qty,
            current_qty,
        )))
    }

    /// 无退货项退款（主动/系统/手工）的按额比例应返积分：累计
    /// 已完成退款额（含本笔）/ 实付额 × 份额 − 已返还。基数取
    /// 实付额（现金退款累计上限即实付，全额退时恰返全部份额；
    /// 与礼品卡以订单总额为基数的差异源于卡构成包含在售后退款
    /// 总额内、而主动退款金额为现金口径），无支付流水时回落
    /// 订单总额。
    async fn amount_ratio_return_points_for(
        &self,
        apply: &RefundApply,
        order: &nextrade_core::entities::Order,
        share: i32,
        own_already: i32,
    ) -> Result<i32> {
        let prior = self
            .repos
            .payment
            .refund_apply
            .sum_completed_refund_amount_by_order(order.order_id, apply.refund_id)
            .await?;
        let this = if apply.aftersale_id > 0 || apply.initiator > 0 {
            apply.online_balance
        } else {
            apply.refund_balance
        };
        let paid = self.paid_amount(order.order_id).await?;
        let base = if paid > Decimal::ZERO {
            paid
        } else {
            order.total_amount
        };
        Ok(amount_ratio_return_points(
            share, base, prior, this, own_already,
        ))
    }

    // ————————————————————— 资金执行 —————————————————————

    /// 执行一笔已审核通过申请的现金部分退款（财务审核与售后自动
    /// 执行共用；状态流转与完成点钩子由调用方负责）。
    ///
    /// 金额拆分（对齐 Java `createRefundFlow` 按订单支付构成执行）：
    /// - 礼品卡抵扣部分不走支付轨，由完成点按额返还到卡
    ///   （`return_stored_cards_amount`）。总额口径来源（售后 /
    ///   主动退款）的 `online_balance` 是退款总额（建单时写入
    ///   落定金额），现金部分须扣减**本笔退款的卡构成**——按
    ///   归属份额与累计退款比例算出（纯函数
    ///   [`gift_card_refund_part`]，子单/部分退款精确化口径；
    ///   单笔全额退款时恒等于整单抵扣额，与历史口径一致），
    ///   再经纯函数 [`cash_refund_amount`] 扣减；手工申请的
    ///   `online_balance` 本就是财务填写的线上部分，不扣减。
    /// - 现金部分按订单最后一笔成功支付流水的 `pay_code` 选轨：
    ///   `balance` → 同步回补买家余额（写 user_balance_log
    ///   「退款到账」，Java `incBalance` 同口径）并累加 paylog
    ///   退款额，执行即完成；已实现渠道 → 建退款流水 + 调渠道
    ///   退款，同步 SUCCESS 才算完成，受理/处理中为
    ///   `ChannelPending`；无支付流水或未支持的支付方式 →
    ///   `ChannelPending`（停处理中等待人工处理，不静默置已处理）。
    ///
    /// 返回 (结果, 退款单号, 本笔礼品卡构成)：渠道与余额两轨都
    /// 生成 `RF...` 单号，供完成日志引用；卡构成由完成点钩子
    /// 按额返还（仅同步完成时生效，渠道受理中不提前返还）。
    pub async fn execute_refund_money(
        &self,
        existing: &RefundApply,
        refund_id: i32,
    ) -> Result<(MoneyOutcome, Option<String>, Decimal)> {
        if existing.order_id <= 0 || existing.online_balance <= Decimal::ZERO {
            return Ok((MoneyOutcome::Completed, None, Decimal::ZERO));
        }
        let total_caliber = existing.aftersale_id > 0 || existing.initiator > 0;
        // 本笔退款的礼品卡构成（子单/部分退款精确化）：归属份额
        // （子单按拆单分摊、未拆单按流水总额）乘以累计退款比例，
        // 尾差归本单最后一笔；手工申请不走此口径（恒 0）。
        let mut card_part = Decimal::ZERO;
        if total_caliber {
            let share = self
                .repos
                .marketing
                .gift_card_issue
                .deducted_total_for_order(existing.order_id)
                .await?;
            if share > Decimal::ZERO {
                let already_returned = self
                    .repos
                    .marketing
                    .gift_card_issue
                    .returned_total_for_order(existing.order_id)
                    .await?;
                let base = self
                    .repos
                    .trade
                    .order_admin
                    .find_order(existing.order_id)
                    .await?
                    .map(|o| o.total_amount)
                    .unwrap_or(Decimal::ZERO);
                let prior_refunded = self
                    .repos
                    .payment
                    .refund_apply
                    .sum_completed_refund_total_by_order(existing.order_id, refund_id)
                    .await?;
                card_part = gift_card_refund_part(
                    share,
                    already_returned,
                    base,
                    prior_refunded,
                    existing.online_balance,
                );
            }
        }
        let cash = cash_refund_amount(existing.online_balance, card_part, total_caliber);
        if cash <= Decimal::ZERO {
            // 全额由礼品卡抵扣构成：无现金可退，完成点钩子返还卡即可
            return Ok((MoneyOutcome::Completed, None, card_part));
        }
        let Some(paylog) = self
            .repos
            .payment
            .pay
            .find_last_success_paylog(existing.order_id, 0)
            .await?
        else {
            tracing::warn!(
                "退款资金执行：订单 {} 无成功支付流水，申请 {refund_id} 停处理中等待人工处理",
                existing.order_id
            );
            return Ok((MoneyOutcome::ChannelPending, None, card_part));
        };
        let code = paylog.pay_code.as_str();
        if code == "balance" {
            self.credit_balance_refund(existing, &paylog, cash).await?;
            // 单号确定性生成（PR7-5）：重试恒同号，余额轨凭此幂等
            let refund_sn = refund_sn_for(refund_id);
            return Ok((MoneyOutcome::Completed, Some(refund_sn), card_part));
        }
        if matches!(code, "stripe" | "paypal" | "xendit" | "wechat" | "alipay" | "antom" | "huifu" | "lakala" | "yeepay" | "yabandpay" | "yunpay") {
            // 单号确定性生成（PR7-5）：同申请重试复用同一单号，
            // record_refund 凭单号幂等取回既有流水、不重复占用
            let refund_sn = refund_sn_for(refund_id);
            let paylog_service = crate::payment::paylog::PaylogService::new(self.repos.clone());
            let paylog_refund_id = paylog_service
                .record_refund(
                    paylog.paylog_id,
                    existing.order_id,
                    &refund_sn,
                    cash,
                    "退款审核通过",
                    0,
                    Some(code),
                )
                .await?;
            // 关联幂等：重试时 record_refund 返回既有流水 ID，
            // 已建关联不再重复插入
            let linked = self
                .repos
                .payment
                .refund_apply
                .linked_paylog_refund_ids(refund_id)
                .await?;
            if !linked.contains(&paylog_refund_id) {
                self.repos
                    .payment
                    .refund_apply
                    .link_paylog_refund(refund_id, paylog_refund_id)
                    .await?;
            }
            let _ = sqlx::query("UPDATE refund_apply SET paylog_refund_id=$1 WHERE refund_id=$2")
                .bind(paylog_refund_id)
                .bind(refund_id)
                .execute(&self.repos.pool)
                .await;
            let pay = crate::payment::pay::PayService::new(self.repos.clone());
            // 拆单子单：渠道退款的订单总额取父单同 paySn 的 paylog
            // （原版 RefundApplyServiceImpl L965-975）；退款流水与占用
            // 仍记在子单自身 paylog 上（assertRefundable 口径不变）。
            let channel_paylog = match self
                .channel_total_paylog(existing.order_id, &paylog)
                .await
            {
                Ok(p) => p,
                Err(e) => {
                    tracing::warn!("退款资金执行：父单 paylog 解析失败 refund_id={refund_id}: {e}");
                    paylog.clone()
                }
            };
            match pay
                .refund_via_channel(&channel_paylog, &refund_sn, cash)
                .await
            {
                Ok(status) => {
                    let upper = status.to_ascii_uppercase();
                    if upper.contains("SUCCESS") || upper.contains("COMPLETED") {
                        return Ok((MoneyOutcome::Completed, Some(refund_sn), card_part));
                    }
                    tracing::info!("渠道退款已受理: refund_id={refund_id} status={status}");
                    return Ok((MoneyOutcome::ChannelPending, Some(refund_sn), card_part));
                }
                Err(e) => {
                    // PR7-4 最小收口：渠道 Err（含超时）只代表「结果
                    // 未知」，不得据此把退款当失败终局——paylog_refund
                    // 保持 Processing（占用不释放）、申请停处理中，
                    // 后续只能以同一 refund_sn 重试/等回调收敛，禁止
                    // 另建新单（新单号）重退。Unknown 态与 outbox 化
                    // 属架构级改造，另行立项（见 PR7 报告施工结果）。
                    tracing::warn!(
                        "渠道退款结果未知（保持处理中待查）: refund_id={refund_id} refund_sn={refund_sn} error={e}"
                    );
                    return Err(e);
                }
            }
        }
        tracing::warn!(
            "退款资金执行：支付方式 {code} 暂无自动退款轨，申请 {refund_id} 停处理中等待人工处理"
        );
        Ok((MoneyOutcome::ChannelPending, None, card_part))
    }

    /// 渠道退款的总额基准 paylog：拆单子单（parent_order_id > 0）时取
    /// 父单同 paySn 的 paylog（其 pay_amount 为整单实付）；非子单或父单
    /// 无对应记录时回退本单 paylog。对应原版 RefundApplyServiceImpl
    /// 在渠道退款时以 (parentOrderId, paySn) 查父单 paylog 的口径——
    /// 子单 paylog 只承载分摊额，不能作渠道总额。
    async fn channel_total_paylog(
        &self,
        order_id: i32,
        paylog: &nextrade_core::entities::Paylog,
    ) -> Result<nextrade_core::entities::Paylog> {
        let Some(order) = self.repos.trade.order_admin.find_order(order_id).await? else {
            return Ok(paylog.clone());
        };
        if let Some(parent_id) = order.parent_order_id.filter(|id| *id > 0) {
            if let Some(parent_log) = self
                .repos
                .payment
                .paylog
                .find_by_order_and_pay_sn(parent_id, &paylog.pay_sn)
                .await?
            {
                return Ok(parent_log);
            }
        }
        Ok(paylog.clone())
    }

    /// 余额支付部分的退款回补（Java `createRefundFlow` 余额分支 →
    /// `userBalanceService.incBalance(amount, userId, "退款到账")`）。
    ///
    /// 同一事务内：买家余额入账 + `user_balance_log`（复用充值域
    /// `inc_balance_in_tx`，即 Java incBalance 的等价实现）+ paylog
    /// 累加退款额。额度守卫与 `BalancePayService::refund` 同口径：
    /// 该笔余额支付流水的累计退款不得超过其实付额。
    ///
    /// PR7-3 修复（与旧实现逐项对照）：
    /// - 额度检查移入事务：先对 paylog 行 `FOR UPDATE` 读最新
    ///   `refund_amount`/`pay_amount`（入参 `paylog` 是
    ///   `execute_refund_money` 早先加载的快照，只取其 paylog_id，
    ///   金额一律以锁内重读为准）；
    /// - 累加改带上限条件的原子更新并断言 rows_affected == 1，
    ///   为 0 即整事务回滚报错（与锁内检查双保险）；
    /// - 幂等键 = 本申请的确定性 refund_sn（PR7-5）：入账同事务
    ///   在 refund_log 落一条 `refund_pay_code='balance'`、
    ///   `transaction_id=refund_sn` 的标记行；重复执行先查标记，
    ///   已入账直接返回成功，余额只增一次。
    async fn credit_balance_refund(
        &self,
        existing: &RefundApply,
        paylog: &nextrade_core::entities::Paylog,
        amount: Decimal,
    ) -> Result<()> {
        let refund_sn = refund_sn_for(existing.refund_id);
        let now = utils::now_seconds() as i32;
        let mut tx = self
            .repos
            .pool
            .begin()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;

        // 事务内锁行读最新额度（禁止再用入参旧快照判定）
        let locked: Option<(Decimal, Decimal)> = sqlx::query_as(
            "SELECT pay_amount, refund_amount FROM paylog WHERE paylog_id = $1 FOR UPDATE",
        )
        .bind(paylog.paylog_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let Some((pay_amount, refund_amount)) = locked else {
            return Err(Error::NotFound("支付日志不存在".into()));
        };

        // 幂等：本申请已完成余额入账（标记行存在）→ 不重复入账
        let credited: (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM refund_log \
             WHERE refund_apply_id = $1 AND refund_pay_code = 'balance' \
               AND transaction_id = $2",
        )
        .bind(existing.refund_id)
        .bind(&refund_sn)
        .fetch_one(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        if credited.0 > 0 {
            tx.commit()
                .await
                .map_err(|e| Error::Database(e.to_string()))?;
            tracing::info!(
                "余额退款幂等命中（已入账，跳过）: refund_id={} refund_sn={refund_sn}",
                existing.refund_id
            );
            return Ok(());
        }

        if refund_amount + amount > pay_amount {
            return Err(Error::biz(400, "退款金额超出余额支付金额"));
        }

        // 带上限条件的原子累加：并发下即使锁失效也不得超额
        let affected = sqlx::query(
            "UPDATE paylog SET refund_amount = refund_amount + $1 \
             WHERE paylog_id = $2 AND refund_amount + $1 <= pay_amount",
        )
        .bind(amount)
        .bind(paylog.paylog_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?
        .rows_affected();
        if affected != 1 {
            return Err(Error::biz(400, "退款金额超出余额支付金额"));
        }

        let ok = self
            .repos
            .payment
            .user_recharge_order
            .inc_balance_in_tx(
                &mut tx,
                existing.user_id,
                amount,
                "退款到账",
                now,
                nextrade_core::models::payment::funds_event::funds_event_key(
                    "refund",
                    &existing.refund_id.to_string(),
                    "balance_credit",
                )
                .as_deref(),
            )
            .await?;
        if !ok {
            return Err(Error::NotFound("退款用户不存在".into()));
        }

        // 幂等标记行（与入账同事务落库，崩溃回滚则标记同回滚）
        sqlx::query(
            "INSERT INTO refund_log
             (refund_apply_id, refund_type, refund_pay_code, transaction_id,
              refund_amount, add_time, description, user_id)
             VALUES ($1, $2, 'balance', $3, $4, $5, $6, $7)",
        )
        .bind(existing.refund_id)
        .bind(existing.refund_type)
        .bind(&refund_sn)
        .bind(amount)
        .bind(now)
        .bind(Some(format!("余额退款到账（{refund_sn}）")))
        .bind(existing.user_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;

        tx.commit()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        tracing::info!(
            "余额退款到账: refund_id={} user={} amount={amount}",
            existing.refund_id,
            existing.user_id
        );
        Ok(())
    }

    // ————————————————————— 分销佣金回退 —————————————————————

    /// 分销佣金回退（Java `RefundApplyServiceImpl#handleSalesmanOrderOnRefund` 照迁）。
    ///
    /// 触发点与 Java 一致：财务审核通过（退款进入执行）。Java 在 `audit`
    /// 审核通过段与退款流水创建同事务调用；本仓为分步落库，挂点为：
    /// - 本服务 `audit` 的 Wait→Processing 流转成功后；
    /// - 售后域自动执行路径（`aftersales::create_refund_apply_and_handle_finance`
    ///   的流转成功后——Java 自动退款走同一 `audit` 方法，本仓自动路径
    ///   绕过服务层 `audit`，在该处同口径补挂）。
    ///
    /// 两处互斥（一笔退款申请只经其一），且都以状态流转成功为前提——
    /// **严禁再从其他完成点重复调用**：部分退款的金额按历史已退数量
    /// 反推原始金额，重复触发会把已扣减金额再次按比例扣减。
    ///
    /// 口径（逐条对照 Java）：
    /// - 按售后商品项精确匹配 `salesman_order`（order_id + item_id）；
    /// - 只处理 `status=0`（待结算）行；已结算（1）行原版**不动**——
    ///   不置失效、不扣钱包；已失效（2）行跳过；
    /// - 本次 + 历史已完成售后（`aftersales.status=6`，不含本次）的
    ///   累计退货数量 ≥ 购买数量 → 整行置 `status=2`（已失效）；
    /// - 未退满 → 按剩余数量占比扣减 `amount` / `order_amount`
    ///   （占比 4 位小数 HALF_UP，金额 2 位；状态保持 0）；
    /// - 不触碰 `salesman_customer` 与分销员钱包（Java 同）。
    ///
    /// 与 Java 的防御性差异（正常数据下为恒等）：本次售后同项多行先
    /// 按订单项聚合数量；购买数量缺失、历史占比反推分母为 0 时跳过
    /// 该项（Java 此处会除零异常）。
    pub async fn handle_salesman_order_on_refund(
        &self,
        order_id: i32,
        aftersale_id: i32,
    ) -> Result<()> {
        let pool = &self.repos.pool;
        // 本次售后商品项（按订单项聚合本次退货数量）
        let item_rows: Vec<(Option<i32>, Option<i32>)> = sqlx::query_as(
            "SELECT order_item_id, number FROM aftersales_item WHERE aftersale_id = $1",
        )
        .bind(aftersale_id)
        .fetch_all(pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        if item_rows.is_empty() {
            return Ok(());
        }
        let mut refund_qty_by_item: std::collections::HashMap<i32, i32> =
            std::collections::HashMap::new();
        for (order_item_id, number) in item_rows {
            if let Some(item_id) = order_item_id {
                *refund_qty_by_item.entry(item_id).or_insert(0) += number.unwrap_or(0);
            }
        }

        for (item_id, refund_qty) in refund_qty_by_item {
            // 该商品项的分销佣金行（一件商品可有两级分销两行）
            let rows: Vec<(i32, Option<i32>, Option<Decimal>, Option<Decimal>)> =
                sqlx::query_as(
                    "SELECT salesman_order_id, status, amount, order_amount \
                     FROM salesman_order WHERE order_id = $1 AND item_id = $2",
                )
                .bind(order_id)
                .bind(item_id)
                .fetch_all(pool)
                .await
                .map_err(|e| Error::Database(e.to_string()))?;
            if rows.is_empty() {
                continue;
            }
            // 原订单商品项购买数量（缺失则无从按比例处理，跳过该项）
            let buy_qty: Option<i32> =
                sqlx::query_scalar("SELECT quantity FROM order_item WHERE item_id = $1")
                    .bind(item_id)
                    .fetch_optional(pool)
                    .await
                    .map_err(|e| Error::Database(e.to_string()))?;
            let Some(buy_qty) = buy_qty else {
                continue;
            };
            // 历史已完成售后（不含本次）对该商品项的累计退货数量
            let prev_qty: i64 = sqlx::query_scalar(
                "SELECT COALESCE(SUM(ai.number), 0) \
                 FROM aftersales_item ai \
                 JOIN aftersales a ON a.aftersale_id = ai.aftersale_id \
                 WHERE a.order_id = $1 AND a.status = 6 \
                   AND a.aftersale_id <> $2 AND ai.order_item_id = $3",
            )
            .bind(order_id)
            .bind(aftersale_id)
            .bind(item_id)
            .fetch_one(pool)
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
            let prev_qty = i32::try_from(prev_qty).unwrap_or(i32::MAX);
            let total_qty = prev_qty.saturating_add(refund_qty);

            for (row_id, status, amount, order_amount) in rows {
                // 只处理待结算行（Java 同：status != 0 跳过，
                // 已结算行不置失效、不扣钱包）
                if status != Some(0) {
                    continue;
                }
                match salesman_clawback_decision(
                    buy_qty,
                    prev_qty,
                    total_qty,
                    amount.unwrap_or(Decimal::ZERO),
                    order_amount.unwrap_or(Decimal::ZERO),
                ) {
                    ClawbackDecision::Invalidate => {
                        let n = sqlx::query(
                            "UPDATE salesman_order SET status = 2 \
                             WHERE salesman_order_id = $1 AND status = 0",
                        )
                        .bind(row_id)
                        .execute(pool)
                        .await
                        .map_err(|e| Error::Database(e.to_string()))?
                        .rows_affected();
                        if n > 0 {
                            tracing::info!(
                                "分销佣金回退：订单 {order_id} 商品项 {item_id} 已全部退货，佣金行 {row_id} 置已失效"
                            );
                        }
                    }
                    ClawbackDecision::Rescale {
                        amount: new_amount,
                        order_amount: new_order_amount,
                    } => {
                        let n = sqlx::query(
                            "UPDATE salesman_order SET amount = $1, order_amount = $2 \
                             WHERE salesman_order_id = $3 AND status = 0",
                        )
                        .bind(new_amount)
                        .bind(new_order_amount)
                        .bind(row_id)
                        .execute(pool)
                        .await
                        .map_err(|e| Error::Database(e.to_string()))?
                        .rows_affected();
                        if n > 0 {
                            tracing::info!(
                                "分销佣金回退：订单 {order_id} 商品项 {item_id} 部分退货，佣金行 {row_id} 金额扣减为 {new_amount}（订单金额 {new_order_amount}）"
                            );
                        }
                    }
                    ClawbackDecision::Skip => {}
                }
            }
        }
        Ok(())
    }

    // ————————————————————— 额度校验 —————————————————————

    /// 校验订单在给定退款金额下是否可退。
    ///
    /// 对应 Java `assertRefundable`：
    /// - 可退额度 ≤ 0 → 「该笔支付已全额退款，无需重复发起」
    /// - 本次金额 > 可退额度 → 「退款金额超出可退余额，本笔最多可退 X」
    ///
    /// `exclude_refund_id`：占用统计排除的申请自身（口径同仓储层
    /// `sum_occupied_by_order`）。创建路径传 0；财务审核复核传被审
    /// 申请的 refund_id——被审申请处于待处理态、本身计入占用，
    /// 不排除会把全额退款（及分笔退款的最后一笔）恒误判为超额。
    pub async fn assert_refundable(
        &self,
        order_id: i32,
        refund_amount: Decimal,
        exclude_refund_id: i32,
    ) -> Result<()> {
        let (cash_refundable, credit_refundable) =
            self.refundable_legs(order_id, exclude_refund_id).await?;
        let refundable = cash_refundable + credit_refundable;
        if refundable <= Decimal::ZERO {
            tracing::warn!("订单 {} 已无可退余额（现金腿+账期腿）", order_id);
        }
        refundable_check(refundable, Decimal::ZERO, refund_amount)
    }

    /// 订单可退余额（现金腿 + 账期腿，无申请自身上下文）。
    pub async fn refundable_amount(&self, order_id: i32) -> Result<Decimal> {
        let (cash_refundable, credit_refundable) =
            self.refundable_legs(order_id, 0).await?;
        Ok(cash_refundable + credit_refundable)
    }

    /// 分腿可退额（R2 拆腿）：现金腿 = 现金实付 − 已占用现金
    /// （online+offline，状态 0/1/2）；账期腿 = 未结算账期剩余
    /// − 待处理/处理中已占用账期腿（已完成账期腿已从
    /// credit_amount 扣减，不再计占用防双扣）。已结算账期
    /// 剩余恒 0，退款全走现金腿（v6 同口径）。
    pub async fn refundable_legs(
        &self,
        order_id: i32,
        exclude_refund_id: i32,
    ) -> Result<(Decimal, Decimal)> {
        let paid = self.paid_amount(order_id).await?;
        let credit_remaining = self
            .repos
            .payment
            .credit_order
            .unsettled_credit_amount(order_id)
            .await
            .unwrap_or(Decimal::ZERO);
        let row: (Option<Decimal>, Option<Decimal>) = sqlx::query_as(
            "SELECT SUM(online_balance + offline_balance), \
                    SUM(CASE WHEN refund_status IN (0, 1) \
                             THEN COALESCE(credit_balance, 0) ELSE 0 END) \
             FROM refund_apply \
             WHERE order_id = $1 AND refund_status IN (0, 1, 2) \
               AND refund_id <> $2",
        )
        .bind(order_id)
        .bind(exclude_refund_id)
        .fetch_one(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        Ok(refundable_legs(
            paid,
            row.0.unwrap_or(Decimal::ZERO),
            credit_remaining,
            row.1.unwrap_or(Decimal::ZERO),
        ))
    }

    /// 总额退款分腿（售后建单用）：按两腿可退比例分摊，
    /// 返回 (现金腿, 账期腿)。
    pub async fn split_legs_for_total(
        &self,
        order_id: i32,
        total: Decimal,
    ) -> Result<(Decimal, Decimal)> {
        let (cash_refundable, credit_refundable) =
            self.refundable_legs(order_id, 0).await?;
        Ok(split_refund_legs(total, cash_refundable, credit_refundable))
    }

    // ————————————————————— 内部 —————————————————————

    /// 取订单实付金额（从已支付的 `paylog` 取）。
    ///
    /// **必须限定 `order_type = 0`（商品订单）** —— `paylog` 三类业务共表，
    /// `order_id` 会撞号。
    async fn paid_amount(&self, order_id: i32) -> Result<Decimal> {
        match self
            .repos.payment.paylog
            .find_last_by_order(order_id, ORDER_TYPE_PRODUCT)
            .await?
        {
            Some(p) if p.pay_status == 1 => Ok(p.pay_amount),
            // 无已支付记录 → 可退额度为 0
            _ => Ok(Decimal::ZERO),
        }
    }

    /// 写退款操作日志。
    async fn add_log(
        &self,
        refund_apply_id: i32,
        order_id: i32,
        refund_type: i32,
        pay_code: &str,
        transaction_id: &str,
        amount: Decimal,
        description: String,
        user_id: i32,
    ) -> Result<()> {
        let log = RefundLog {
            log_id: 0,
            refund_apply_id,
            order_id,
            refund_type,
            refund_pay_code: pay_code.to_string(),
            transaction_id: transaction_id.to_string(),
            refund_amount: amount,
            add_time: utils::now_seconds() as i32,
            description: Some(description),
            user_id,
        };
        self.repos.payment.refund_apply.insert_log(&log).await?;
        Ok(())
    }
}

/// 可退额度判定（纯函数，供单测）：`assert_refundable` 与原子
/// 占用入口 `create_apply_atomic` 共用同一判定与同一报错文案，
/// 保证事务内外口径逐字一致（PR7-1）。
pub(crate) fn refundable_check(
    paid: Decimal,
    occupied: Decimal,
    refund_amount: Decimal,
) -> Result<()> {
    let refundable = (paid - occupied).max(Decimal::ZERO);
    if refundable <= Decimal::ZERO {
        return Err(Error::biz(400, "该笔支付已全额退款，无需重复发起"));
    }
    if refund_amount > refundable {
        return Err(Error::biz(
            400,
            format!("退款金额超出可退余额，本笔最多可退 {refundable}"),
        ));
    }
    Ok(())
}

/// 退款单号的确定性生成（纯函数，供单测；PR7-5）：只由申请 ID
/// 导出，不含时间戳——同一申请任意时刻、任意次重试/重放生成的
/// 都是同一单号，渠道侧凭此幂等。旧格式 `RF{秒级时间戳}{id}`
/// 跨秒重试即变号，已废弃（存量在途单号不变，新执行一律本格式）。
pub(crate) fn refund_sn_for(refund_id: i32) -> String {
    format!("RF{refund_id}")
}

/// 现金退款部分拆分（纯函数，供单测）。
///
/// 总额口径来源（售后 / 主动退款）的 `online_balance` 为退款
/// 总额：扣减**本笔退款的礼品卡构成**（[`gift_card_refund_part`]
/// 按归属份额与累计比例算出）后才是走支付轨的现金部分（卡
/// 部分由完成点钩子按同一构成额返还到卡）。手工申请的
/// `online_balance` 本就是线上部分，不扣减。
/// 本笔退款总额（账期额度恢复的度量基，纯函数，供单测）：
/// NexTrade 建单口径下 `refund_balance` 或为总额副本（手工/
/// 主动/买家取消）或为 0（售后，`online_balance` 即总额），
/// 故取 `max(online+offline, refund_balance)`，不三列相加
/// （相加会把总额副本重复计入）。存量 Java 行三列为分腿口径
/// 时本式为下界、恢复额再封顶剩余账期额，不超恢复。
pub(crate) fn refund_total_for_credit(
    online_balance: Decimal,
    offline_balance: Decimal,
    refund_balance: Decimal,
) -> Decimal {
    (online_balance.max(Decimal::ZERO) + offline_balance.max(Decimal::ZERO))
        .max(refund_balance.max(Decimal::ZERO))
}

/// 分腿可退额（纯函数，供单测）：现金腿与账期腿各自封顶于
/// 本腿基数减本腿占用，互不挪用（现金超退不能吃账期额度，
/// 反之亦然）。
pub(crate) fn refundable_legs(
    cash_paid: Decimal,
    cash_occupied: Decimal,
    credit_remaining: Decimal,
    credit_occupied_pending: Decimal,
) -> (Decimal, Decimal) {
    (
        (cash_paid - cash_occupied).max(Decimal::ZERO),
        (credit_remaining - credit_occupied_pending).max(Decimal::ZERO),
    )
}

/// 总额退款按两腿可退比例分摊（纯函数，供单测；R2 拆腿）。
/// v6 账期单整单账期、审核填 creditRefundAmount 即全额账期腿；
/// NexTrade 混合支付（账期抵一部分、现金付余款）按构成比例
/// 分摊，部分退款两腿同比例退、整单全退恒等于两腿构成，
/// 尾差归现金腿。结果钳制于各腿可退上限，Σ 恒等于总额
/// （总额超两腿可退之和时按上限截断，由上层额度校验拒绝）。
pub(crate) fn split_refund_legs(
    total: Decimal,
    cash_refundable: Decimal,
    credit_refundable: Decimal,
) -> (Decimal, Decimal) {
    let total = total.max(Decimal::ZERO);
    let cash_refundable = cash_refundable.max(Decimal::ZERO);
    let credit_refundable = credit_refundable.max(Decimal::ZERO);
    let base = cash_refundable + credit_refundable;
    let total = total.min(base);
    if total <= Decimal::ZERO || base <= Decimal::ZERO {
        return (total.min(cash_refundable), Decimal::ZERO);
    }
    if credit_refundable <= Decimal::ZERO {
        return (total.min(cash_refundable), Decimal::ZERO);
    }
    if cash_refundable <= Decimal::ZERO {
        return (Decimal::ZERO, total.min(credit_refundable));
    }
    let credit_part = (total * credit_refundable / base)
        .round_dp_with_strategy(2, RoundingStrategy::MidpointAwayFromZero)
        .min(credit_refundable)
        .min(total)
        .max((total - cash_refundable).max(Decimal::ZERO));
    (total - credit_part, credit_part)
}

pub(crate) fn cash_refund_amount(
    online_balance: Decimal,
    gift_card_part: Decimal,
    is_total_caliber: bool,
) -> Decimal {
    if is_total_caliber {
        (online_balance - gift_card_part).max(Decimal::ZERO)
    } else {
        online_balance.max(Decimal::ZERO)
    }
}

/// 本笔退款的礼品卡构成（纯函数，供单测）——子单/部分退款
/// 精确化口径：
///
/// ```text
/// 本笔卡构成 = round2(归属份额 × min(此前已完成退款累计 + 本笔退款额, 可退基数) / 可退基数) − 已返还卡额
/// ```
///
/// - `share`：归属份额（子单 = 拆单分摊额，未拆单 = 流水抵扣
///   总额，仓储 `deducted_total_for_order` 口径）；
/// - `base`：可退基数 = 订单 `total_amount`（退款额的度量基，
///   与原版「退款累计与订单总额比对」同口径）；
/// - 结果钳制于 [0, share − already_returned]：单笔全额退款
///   （累计达到基数）时尾差归一、恒等于剩余额度，与历史整单
///   口径逐分一致；分次退款时卡随退款进度同比例返还，Σ 恒
///   等于份额；基数 ≤ 0（异常数据）时返回 0，不产生卡返还。
pub(crate) fn gift_card_refund_part(
    share: Decimal,
    already_returned: Decimal,
    base: Decimal,
    prior_refunded: Decimal,
    this_refund: Decimal,
) -> Decimal {
    if share <= Decimal::ZERO || base <= Decimal::ZERO {
        return Decimal::ZERO;
    }
    let remaining = (share - already_returned).max(Decimal::ZERO);
    if remaining <= Decimal::ZERO {
        return Decimal::ZERO;
    }
    let cumulative = (prior_refunded + this_refund).min(base).max(Decimal::ZERO);
    let target = (share * cumulative / base)
        .round_dp_with_strategy(2, RoundingStrategy::MidpointAwayFromZero);
    (target - already_returned).max(Decimal::ZERO).min(remaining)
}

/// 退款返还积分流水描述【原版有·v6修复移植】：含固定标记
/// 「退款返还」（累计查询据此识别）与退款申请号（幂等键，
/// 同一申请只返一次）；积分名称取配置 `integralName`，
/// 空时回落「积分」（v6 同口径）。
#[must_use]
pub(crate) fn refund_points_desc(integral_name: &str, refund_id: i32) -> String {
    let name = integral_name.trim();
    let name = if name.is_empty() { "积分" } else { name };
    format!("退款返还{name}（退款申请#{refund_id}）")
}

/// 子单积分份额的向下取整分摊（v6 `floorPointsShare`）：
/// `floor(父单积分 × 子单 points_amount / 父单 points_amount)`；
/// 任一金额 ≤ 0（次卡兑换子单 `points_amount` 为 0 等）份额 0。
#[must_use]
pub(crate) fn floor_points_share(
    parent_use_points: i32,
    child_points_amount: Decimal,
    parent_points_amount: Decimal,
) -> i32 {
    use rust_decimal::prelude::ToPrimitive;
    if parent_use_points <= 0
        || child_points_amount <= Decimal::ZERO
        || parent_points_amount <= Decimal::ZERO
    {
        return 0;
    }
    (Decimal::from(parent_use_points) * child_points_amount / parent_points_amount)
        .trunc()
        .to_i32()
        .unwrap_or(0)
        .max(0)
}

/// 拆单子单可返还积分份额（v6 `resolveOrderUsePoints` 子单段）：
/// 按 `points_amount` 占比向下取整；兄弟子单 `points_amount`
/// 已分摊完毕（合计 ≥ 父单）时，`order_id` 最大的子单承担
/// 尾差，保证各子单份额之和等于父单积分。周期购配送子单未
/// 生成完毕时合计未达父单，各子单只取向下取整份额（v6 同
/// 口径，尾差随最后一期配送子单出现后归其承担）。
#[must_use]
pub(crate) fn resolve_child_points_share(
    parent_use_points: i32,
    parent_points_amount: Decimal,
    order_id: i32,
    child_points_amount: Decimal,
    siblings: &[(i32, Decimal)],
) -> i32 {
    if parent_use_points <= 0 || parent_points_amount <= Decimal::ZERO {
        return 0;
    }
    if child_points_amount <= Decimal::ZERO {
        return 0;
    }
    let siblings_amount: Decimal = siblings.iter().map(|(_, amount)| *amount).sum();
    let last_sibling_id = siblings.iter().map(|(id, _)| *id).max();
    if siblings_amount >= parent_points_amount && last_sibling_id == Some(order_id) {
        let others: i32 = siblings
            .iter()
            .filter(|(id, _)| *id != order_id)
            .map(|(_, amount)| floor_points_share(parent_use_points, *amount, parent_points_amount))
            .sum();
        return (parent_use_points - others).max(0);
    }
    floor_points_share(parent_use_points, child_points_amount, parent_points_amount)
}

/// 普通抵扣单售后应返积分（v6 `calculateNormalOrderReturnPoints`
/// 数量段，纯函数）：先定本单份额，再按退货数量比例——
/// `round(份额 × 累计退货数量 / 订单总数量) − round(份额 ×
/// 此前退货数量 / 订单总数量)`，累计全退时返全部剩余份额；
/// 四舍五入与 Java `Math.round` 同口径（正数半入）。
#[must_use]
pub(crate) fn normal_order_return_points(
    share: i32,
    total_qty: i32,
    previous_qty: i32,
    current_qty: i32,
) -> i32 {
    if share <= 0 || total_qty <= 0 || current_qty <= 0 {
        return 0;
    }
    let round_share = |qty: i32| -> i32 {
        // floor(share*qty/total + 1/2)，i64 防溢出
        let numerator = 2i64 * i64::from(share) * i64::from(qty.max(0)) + i64::from(total_qty);
        i32::try_from(numerator / (2i64 * i64::from(total_qty))).unwrap_or(i32::MAX)
    };
    let previous = previous_qty.max(0);
    let already = if previous > 0 { round_share(previous) } else { 0 };
    let total_return_qty = previous + current_qty;
    let should = if total_return_qty >= total_qty {
        share
    } else {
        round_share(total_return_qty)
    };
    (should - already).max(0)
}

/// 积分兑换订单售后应返积分（v6
/// `calculateExchangeOrderReturnPoints`，纯函数）：
/// Σ 单件兑换积分 × 退货数量（无配置的退货项以 0 传入）。
#[must_use]
pub(crate) fn exchange_order_return_points(items: &[(i32, i32)]) -> i32 {
    items
        .iter()
        .map(|(integral, number)| {
            i64::from((*integral).max(0)) * i64::from((*number).max(0))
        })
        .sum::<i64>()
        .clamp(0, i64::from(i32::MAX)) as i32
}

/// 无退货项退款的按额比例应返积分（纯函数）：
/// `round(份额 × min(此前已完成退款累计 + 本笔, 基数) / 基数)
/// − 已返还`，钳制于 [0, 份额 − 已返还]；累计达到基数
/// （全额退）时恒返剩余份额，分次退 Σ 恒等于份额。基数 ≤ 0
/// （异常数据）返回 0，不产生返还（与礼品卡构成同守卫）。
#[must_use]
pub(crate) fn amount_ratio_return_points(
    share: i32,
    base: Decimal,
    prior_refunded: Decimal,
    this_refund: Decimal,
    already_returned: i32,
) -> i32 {
    use rust_decimal::prelude::ToPrimitive;
    if share <= 0 || base <= Decimal::ZERO {
        return 0;
    }
    let remaining = (share - already_returned.max(0)).max(0);
    if remaining <= 0 {
        return 0;
    }
    let cumulative = (prior_refunded + this_refund).min(base).max(Decimal::ZERO);
    let target = (Decimal::from(share) * cumulative / base)
        .round_dp_with_strategy(0, RoundingStrategy::MidpointAwayFromZero)
        .to_i32()
        .unwrap_or(0);
    (target - already_returned.max(0)).max(0).min(remaining)
}

/// 积分返还双重封顶（纯函数）：本笔不超过本单份额剩余
/// （份额 − 本单已返还），且同一父单家族累计不超过父单总
/// 份额剩余（总份额 − 家族已返还），防存量子单全额复制
/// `use_points`、部分发货剩余子单与原单重复返还等场景多倍
/// 返还。`pool_total` 为本单自身时第二重封顶与第一重等价。
#[must_use]
pub(crate) fn cap_points_return(
    computed: i32,
    share: i32,
    own_already: i32,
    pool_total: i32,
    pool_already: i32,
) -> i32 {
    computed
        .max(0)
        .min((share - own_already.max(0)).max(0))
        .min((pool_total - pool_already.max(0)).max(0))
}

/// 主动退款的订单状态门（纯函数，供单测）：返回 `Some(拒绝原因)`
/// 表示不可发起。退款单位必须是有效订单（拆单后父单为支付壳
/// `is_valid=0`，退款落到子单）；订单状态限待发货（1）/ 已发货
/// （2）/ 已完成（5，一期主场景）；支付状态限已支付（2）/ 退款中
/// （3，部分退后仍可继续退，额度由 assert_refundable 兜底）。
pub(crate) fn proactive_gate_error(
    order_status: i32,
    pay_status: i32,
    is_valid: i32,
) -> Option<&'static str> {
    if is_valid != 1 {
        return Some("该订单为拆单父单，请对子订单发起退款");
    }
    match order_status {
        1 | 2 | 5 => {}
        0 => return Some("订单尚未支付，无法发起退款"),
        3 => return Some("订单已取消，无法发起退款"),
        4 => return Some("订单已失效，无法发起退款"),
        _ => return Some("当前订单状态不支持主动退款"),
    }
    match pay_status {
        2 | 3 => None,
        _ => Some("订单未支付，无法发起退款"),
    }
}

/// 买家取消直退的状态门（纯函数，供单测）：仅「已支付 + 未发货」
/// 的有效（子）订单可走本通道。
///
/// - 拆单父单（`is_valid != 1`）拒绝，退款单位是（子）订单；
/// - 已部分发货（`shipping_status != 0`）拒绝——以（子）单为单位
///   判定「未发货」，部分发货单仍走售后；
/// - 拍卖单（11）与买家取消未支付单同口径拒绝；拼团单（2）的
///   成团/解散口径走售后与结算既有链，本通道不接；
/// - 支付状态须恰为 2（已支付）：3（退款中）说明已有退款在途，
///   与「整单全额退」语义冲突。
#[must_use]
pub(crate) fn buyer_cancel_gate_error(
    order_status: i32,
    pay_status: i32,
    shipping_status: i32,
    is_valid: i32,
    order_type: Option<i32>,
) -> Option<&'static str> {
    if is_valid != 1 {
        return Some("该订单为拆单父单，请对子订单操作");
    }
    match order_type {
        Some(11) => return Some("拍卖订单不可取消"),
        Some(2) => return Some("拼团订单请通过售后处理"),
        _ => {}
    }
    match order_status {
        1 => {}
        0 => return Some("订单尚未支付，请直接取消订单"),
        2 => return Some("订单已发货，请通过售后处理"),
        3 => return Some("订单已取消"),
        4 => return Some("订单已失效"),
        5 => return Some("订单已完成，请通过售后处理"),
        _ => return Some("当前订单状态不支持取消退款"),
    }
    if shipping_status != 0 {
        return Some("订单已部分发货，请通过售后处理");
    }
    if pay_status != 2 {
        return Some("订单支付状态不支持取消退款");
    }
    None
}

/// 分销佣金回退的单行决策（纯函数，供单测；金额数学对照 Java
/// `handleSalesmanOrderOnRefund`：占比 scale 4 HALF_UP、金额 2 位）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ClawbackDecision {
    /// 累计退货数量已达购买数量：整行置已失效（status=2）。
    Invalidate,
    /// 部分退货：`amount` / `order_amount` 扣减后的新值（状态保持 0）。
    Rescale {
        amount: Decimal,
        order_amount: Decimal,
    },
    /// 不处理（购买数量异常等防御分支）。
    Skip,
}

/// 计算一行待结算佣金的回退决策。
///
/// - `buy_qty`：订单商品项购买数量；
/// - `prev_refund_qty`：历史已完成售后（不含本次）累计退货数量；
/// - `total_refund_qty`：prev + 本次退货数量；
/// - `amount` / `order_amount`：佣金行当前值（可能已被先前部分退款扣减）。
pub(crate) fn salesman_clawback_decision(
    buy_qty: i32,
    prev_refund_qty: i32,
    total_refund_qty: i32,
    amount: Decimal,
    order_amount: Decimal,
) -> ClawbackDecision {
    if buy_qty <= 0 {
        return ClawbackDecision::Skip;
    }
    if total_refund_qty >= buy_qty {
        return ClawbackDecision::Invalidate;
    }
    // 剩余有效数量占比（Java：divide(buyQuantity, 4, HALF_UP)）
    let ratio = (Decimal::from(buy_qty - total_refund_qty) / Decimal::from(buy_qty))
        .round_dp_with_strategy(4, RoundingStrategy::MidpointAwayFromZero);
    // 历史已部分退货时，行内金额已被扣减过：先按历史剩余占比反推
    // 原始金额（Java：divide(previousRatio, 4, HALF_UP)），再乘本次占比
    let (orig_amount, orig_order_amount) = if prev_refund_qty > 0 {
        let prev_ratio = (Decimal::from(buy_qty - prev_refund_qty) / Decimal::from(buy_qty))
            .round_dp_with_strategy(4, RoundingStrategy::MidpointAwayFromZero);
        if prev_ratio <= Decimal::ZERO {
            return ClawbackDecision::Skip;
        }
        (
            (amount / prev_ratio)
                .round_dp_with_strategy(4, RoundingStrategy::MidpointAwayFromZero),
            (order_amount / prev_ratio)
                .round_dp_with_strategy(4, RoundingStrategy::MidpointAwayFromZero),
        )
    } else {
        (amount, order_amount)
    };
    ClawbackDecision::Rescale {
        amount: (orig_amount * ratio)
            .round_dp_with_strategy(2, RoundingStrategy::MidpointAwayFromZero),
        order_amount: (orig_order_amount * ratio)
            .round_dp_with_strategy(2, RoundingStrategy::MidpointAwayFromZero),
    }
}

/// 实体 → VO。
fn to_vo(r: &RefundApply) -> RefundApplyVO {
    RefundApplyVO {
        refund_id: r.refund_id,
        refund_type: r.refund_type,
        refund_type_name: RefundType::try_from(r.refund_type)
            .map(|t| t.name().to_string())
            .unwrap_or_default(),
        order_id: r.order_id,
        user_id: r.user_id,
        aftersale_id: r.aftersale_id,
        refund_status: r.refund_status,
        refund_status_name: RefundApplyStatus::try_from(r.refund_status)
            .map(|s| s.name().to_string())
            .unwrap_or_default(),
        add_time: r.add_time,
        refund_note: r.refund_note.clone(),
        online_balance: r.online_balance,
        offline_balance: r.offline_balance,
        credit_balance: r.credit_balance,
        refund_balance: r.refund_balance,
        is_credit_order: 0,
        credit_amount: Decimal::ZERO,
        is_online: r.is_online,
        is_offline: r.is_offline,
        is_receive: r.is_receive,
        paylog_refund_id: r.paylog_refund_id,
        shop_id: r.shop_id,
        payment_voucher: r.payment_voucher.clone(),
        initiator: i32::from(r.initiator),
        initiator_name: RefundInitiator::name(i32::from(r.initiator), r.aftersale_id).to_string(),
    }
}

/// 日志实体 → VO。
fn to_log_vo(l: &RefundLog) -> RefundLogVO {
    RefundLogVO {
        log_id: l.log_id,
        refund_apply_id: l.refund_apply_id,
        refund_type: l.refund_type,
        refund_type_name: RefundType::try_from(l.refund_type)
            .map(|t| t.name().to_string())
            .unwrap_or_default(),
        refund_pay_code: l.refund_pay_code.clone(),
        transaction_id: l.transaction_id.clone(),
        refund_amount: l.refund_amount,
        add_time: l.add_time,
        description: l.description.clone(),
        user_id: l.user_id,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rust_decimal::Decimal as D;
    use std::str::FromStr;

    fn dec(s: &str) -> D {
        D::from_str(s).unwrap()
    }

    fn apply(status: i32, online: &str, offline: &str) -> RefundApply {
        let on = dec(online);
        let off = dec(offline);
        RefundApply {
            refund_id: 1,
            refund_type: 1,
            order_id: 100,
            user_id: 9,
            refund_status: status,
            online_balance: on,
            offline_balance: off,
            refund_balance: total_refund(on, off),
            is_online: i32::from(on > Decimal::ZERO),
            is_offline: i32::from(off > Decimal::ZERO),
            ..Default::default()
        }
    }

    #[test]
    fn vo_maps_status_and_type_names() {
        let vo = to_vo(&apply(0, "10.00", "0"));
        assert_eq!(vo.refund_status_name, "待处理");
        assert_eq!(vo.refund_type_name, "订单");
        assert_eq!(vo.refund_balance, dec("10.00"));
        assert_eq!(vo.is_online, 1);
        assert_eq!(vo.is_offline, 0);
    }

    #[test]
    fn vo_totals_online_plus_offline() {
        let vo = to_vo(&apply(1, "10.00", "5.50"));
        assert_eq!(vo.refund_balance, dec("15.50"));
        assert_eq!(vo.is_online, 1);
        assert_eq!(vo.is_offline, 1);
    }

    #[test]
    fn log_vo_maps_type_name() {
        let l = RefundLog {
            log_id: 3,
            refund_apply_id: 1,
            refund_type: 2,
            refund_amount: dec("20.00"),
            user_id: 9,
            ..Default::default()
        };
        let vo = to_log_vo(&l);
        assert_eq!(vo.refund_type_name, "商品");
        assert_eq!(vo.refund_amount, dec("20.00"));
    }

    #[test]
    fn status_config_lists_all_five() {
        let cfg = RefundApplyService::status_config();
        assert_eq!(cfg.len(), 5);
        assert_eq!(cfg[0], (0, "待处理"));
        assert_eq!(cfg[2], (2, "已处理"));
        assert_eq!(cfg[4], (4, "已拒绝"));
    }

    /// 复刻审核的目标状态白名单（纯逻辑，不依赖数据库）。
    fn audit_target_ok(status: i32) -> bool {
        matches!(
            RefundApplyStatus::try_from(status),
            Ok(RefundApplyStatus::Processing)
                | Ok(RefundApplyStatus::Cancel)
                | Ok(RefundApplyStatus::Rejected)
        )
    }

    #[test]
    fn audit_accepts_only_three_targets() {
        assert!(audit_target_ok(1)); // 处理中
        assert!(audit_target_ok(3)); // 退回售后
        assert!(audit_target_ok(4)); // 拒绝
        assert!(!audit_target_ok(0)); // 待处理不可作为审核目标
        assert!(!audit_target_ok(2)); // 已处理不可作为审核目标
        assert!(!audit_target_ok(9));
    }

    /// 礼品卡返还挂点不变量：两个退款完成点（mark_processed 置已处理、
    /// offline_audit 确认线下到账）都必须在完成动作之后挂返还钩子，
    /// 防止后续重构把返还钩子误删或误挂到完成之前。
    ///
    /// 2026-11-21 子单退款精确化 re-pin：mark_processed 的总额
    /// 口径分支已由整笔 `return_stored_cards_for_order` 改为按额
    /// `return_stored_cards_amount`（本笔卡构成贯穿），手工口径
    /// 分支保留全额函数——断言随之双钉两条调用形态，挂点位置
    /// （完成流转之后）与防重强度不变；offline_audit 仍为全额
    /// 口径，断言不变。
    #[test]
    fn gift_card_return_wired_after_refund_completion() {
        let src = include_str!("refund_apply.rs");

        // mark_processed：先流转到 Processed，再返还礼品卡
        let mp = src
            .find("pub async fn mark_processed")
            .expect("mark_processed 应存在");
        let tail = &src[mp..];
        let transition = tail
            .find("RefundApplyStatus::Processed as i32")
            .expect("mark_processed 应流转到已处理");
        let hook = tail
            .find("return_stored_cards_amount")
            .expect("mark_processed 应挂按额礼品卡返还");
        assert!(
            transition < hook,
            "礼品卡返还必须在退款完成流转之后执行"
        );
        let full_hook = tail
            .find("return_stored_cards_for_order")
            .expect("mark_processed 手工口径应保留全额礼品卡返还");
        assert!(
            transition < full_hook,
            "手工口径全额返还同样必须在退款完成流转之后执行"
        );

        // offline_audit：先 confirm_receive 成功，再返还礼品卡
        let oa = src
            .find("pub async fn offline_audit")
            .expect("offline_audit 应存在");
        let tail = &src[oa..];
        let confirm = tail
            .find("confirm_receive")
            .expect("offline_audit 应确认线下到账");
        let hook = tail
            .find("return_stored_cards_for_order")
            .expect("offline_audit 应挂礼品卡返还");
        assert!(confirm < hook, "礼品卡返还必须在确认到账之后执行");
    }

    /// 分销回退决策：全部退货 → 整行失效（含历史累计达到购买数量）。
    #[test]
    fn refund_total_for_credit_takes_max_not_sum_of_three() {
        assert_eq!(
            refund_total_for_credit(dec("80"), dec("0"), dec("0")),
            dec("80")
        );
        assert_eq!(
            refund_total_for_credit(dec("60"), dec("40"), dec("100")),
            dec("100")
        );
        assert_eq!(
            refund_total_for_credit(dec("50"), dec("0"), dec("50")),
            dec("50")
        );
        assert_eq!(
            refund_total_for_credit(dec("0"), dec("0"), dec("0")),
            Decimal::ZERO
        );
    }

    #[test]
    fn split_legs_pure_credit_order() {
        // 纯账期单：现金实付 0、未结算账期 100，全退/部分退
        // 全额账期腿（恢复额度、不退现金，v6 同口径）
        let (cash_ref, credit_ref) =
            refundable_legs(dec("0"), dec("0"), dec("100"), dec("0"));
        assert_eq!((cash_ref, credit_ref), (dec("0"), dec("100")));
        assert_eq!(
            split_refund_legs(dec("100"), cash_ref, credit_ref),
            (dec("0"), dec("100"))
        );
        assert_eq!(
            split_refund_legs(dec("30"), cash_ref, credit_ref),
            (dec("0"), dec("30"))
        );
    }

    #[test]
    fn split_legs_mixed_order_proportional() {
        // 混合单：现金实付 40 + 账期 60，部分退 50 按构成比例
        // 分摊（现金 20 / 账期 30），整单全退恒等于两腿构成
        assert_eq!(
            split_refund_legs(dec("50"), dec("40"), dec("60")),
            (dec("20"), dec("30"))
        );
        assert_eq!(
            split_refund_legs(dec("100"), dec("40"), dec("60")),
            (dec("40"), dec("60"))
        );
        // 尾差归现金腿，Σ 恒等于总额
        let (cash, credit) = split_refund_legs(dec("10"), dec("33.33"), dec("66.67"));
        assert_eq!(cash + credit, dec("10"));
        assert!(credit <= dec("66.67") && cash <= dec("33.33"));
    }

    #[test]
    fn split_legs_partial_after_prior_refund() {
        // 已部分退：现金占用 20（已退）、账期已完成恢复 30 后
        // 剩余 30，待处理账期占用 10 不再进可退
        let (cash_ref, credit_ref) =
            refundable_legs(dec("40"), dec("20"), dec("30"), dec("10"));
        assert_eq!((cash_ref, credit_ref), (dec("20"), dec("20")));
        assert_eq!(
            split_refund_legs(dec("40"), cash_ref, credit_ref),
            (dec("20"), dec("20"))
        );
        // 超额总额被两腿上限截断（上层额度校验拒绝）
        let (cash, credit) = split_refund_legs(dec("999"), cash_ref, credit_ref);
        assert!(cash <= cash_ref && credit <= credit_ref);
    }

    #[test]
    fn split_legs_settled_credit_cash_only() {
        // 已结算账期：未结算剩余恒 0（unsettled_credit_amount
        // 口径），退款全走现金腿，不恢复额度
        let (cash_ref, credit_ref) =
            refundable_legs(dec("100"), dec("0"), dec("0"), dec("0"));
        assert_eq!(
            split_refund_legs(dec("100"), cash_ref, credit_ref),
            (dec("100"), dec("0"))
        );
        // 现金超退不能挪用账期额度，反之亦然
        let (cash_ref, credit_ref) =
            refundable_legs(dec("10"), dec("10"), dec("90"), dec("0"));
        assert_eq!((cash_ref, credit_ref), (dec("0"), dec("90")));
    }

    #[test]
    fn credit_restore_hook_wired_at_completion_points() {
        let src = include_str!("refund_apply.rs");
        // 模块头注 1 + 定义 1 + 本文件四完成点调用 + 本测试自引用 1
        // （售后完成点在 aftersales.rs）
        assert_eq!(
            src.matches("restore_credit_quota_on_refund_completed").count(),
            7
        );
    }

    #[test]
    fn clawback_full_refund_invalidates() {
        assert_eq!(
            salesman_clawback_decision(3, 0, 3, dec("90.00"), dec("900.00")),
            ClawbackDecision::Invalidate
        );
        // 历史已退 2、本次再退 1，累计达到购买数量 3
        assert_eq!(
            salesman_clawback_decision(3, 2, 3, dec("30.00"), dec("300.00")),
            ClawbackDecision::Invalidate
        );
    }

    /// 分销回退决策：首次部分退货按剩余占比扣减。
    /// 买 3 退 1：占比 2/3（4 位 HALF_UP）=0.6667；
    /// 90.00×0.6667=60.003→60.00；900.00×0.6667=600.03。
    #[test]
    fn clawback_first_partial_rescales_by_remaining_ratio() {
        assert_eq!(
            salesman_clawback_decision(3, 0, 1, dec("90.00"), dec("900.00")),
            ClawbackDecision::Rescale {
                amount: dec("60.00"),
                order_amount: dec("600.03"),
            }
        );
    }

    /// 分销回退决策：二次部分退货先按历史占比反推原始金额再扣减。
    /// 买 3、首退 1 后金额为 60.00 / 600.03；再退 1：
    /// 历史占比 0.6667 → 反推 60.00/0.6667=89.9955、600.03/0.6667=900.0000；
    /// 本次占比 1/3=0.3333 → 89.9955×0.3333=29.9955→30.00、
    /// 900.0000×0.3333=299.97。
    #[test]
    fn clawback_second_partial_back_derives_original() {
        assert_eq!(
            salesman_clawback_decision(3, 1, 2, dec("60.00"), dec("600.03")),
            ClawbackDecision::Rescale {
                amount: dec("30.00"),
                order_amount: dec("299.97"),
            }
        );
    }

    /// 买家取消直退状态门：仅已支付 + 未发货 + 有效单可走。
    #[test]
    fn buyer_cancel_gate_allows_paid_unshipped() {
        // (order_status, pay_status, shipping_status, is_valid, order_type)
        assert_eq!(buyer_cancel_gate_error(1, 2, 0, 1, Some(1)), None);
        assert_eq!(buyer_cancel_gate_error(1, 2, 0, 1, None), None);
    }

    #[test]
    fn buyer_cancel_gate_rejects() {
        // 未支付
        assert!(buyer_cancel_gate_error(0, 0, 0, 1, Some(1)).is_some());
        // 已发货
        assert!(buyer_cancel_gate_error(2, 2, 2, 1, Some(1)).is_some());
        // 部分发货（待发货态但 shipping_status=1）
        assert!(buyer_cancel_gate_error(1, 2, 1, 1, Some(1)).is_some());
        // 已取消 / 已完成
        assert!(buyer_cancel_gate_error(3, 4, 0, 1, Some(1)).is_some());
        assert!(buyer_cancel_gate_error(5, 2, 2, 1, Some(1)).is_some());
        // 拆单父单
        assert!(buyer_cancel_gate_error(1, 2, 0, 0, Some(1)).is_some());
        // 退款中（已有退款在途）
        assert!(buyer_cancel_gate_error(1, 3, 0, 1, Some(1)).is_some());
        // 拍卖 / 拼团
        assert!(buyer_cancel_gate_error(1, 2, 0, 1, Some(11)).is_some());
        assert!(buyer_cancel_gate_error(1, 2, 0, 1, Some(2)).is_some());
    }

    /// 分销回退决策：购买数量异常时跳过（Java 此处会除零，我方防御）。
    #[test]
    fn clawback_skips_on_invalid_buy_qty() {
        assert_eq!(
            salesman_clawback_decision(0, 0, 0, dec("90.00"), dec("900.00")),
            ClawbackDecision::Skip
        );
    }

    /// 主动退款状态门：待发货/已发货/已完成 + 已支付可发起。
    #[test]
    fn proactive_gate_allows_paid_active_orders() {
        assert_eq!(proactive_gate_error(1, 2, 1), None);
        assert_eq!(proactive_gate_error(2, 2, 1), None);
        assert_eq!(proactive_gate_error(5, 2, 1), None);
        // 部分退款后 pay_status=3（退款中）仍可继续退
        assert_eq!(proactive_gate_error(5, 3, 1), None);
    }

    /// 主动退款状态门：父单壳/未支付/已取消/已失效一律拒绝。
    #[test]
    fn proactive_gate_rejects_shell_and_unpaid() {
        assert!(proactive_gate_error(5, 2, 0).is_some()); // 拆单父单
        assert!(proactive_gate_error(0, 0, 1).is_some()); // 待支付
        assert!(proactive_gate_error(1, 0, 1).is_some()); // 状态在途但未支付
        assert!(proactive_gate_error(3, 2, 1).is_some()); // 已取消
        assert!(proactive_gate_error(4, 2, 1).is_some()); // 已失效
    }

    /// 发起方来源名：主动（平台/商家）与售后/手工四分，VO 透出。
    #[test]
    fn vo_maps_initiator_names() {
        let mut a = apply(0, "10.00", "0");
        a.initiator = 1;
        assert_eq!(to_vo(&a).initiator_name, "平台主动");
        a.initiator = 2;
        assert_eq!(to_vo(&a).initiator_name, "商家主动");
        a.initiator = 0;
        a.aftersale_id = 9;
        assert_eq!(to_vo(&a).initiator_name, "买家售后");
        a.aftersale_id = 0;
        assert_eq!(to_vo(&a).initiator_name, "手工退款");
    }

    /// 现金拆分：售后来源申请扣减本笔礼品卡构成（E2E 订单 77
    /// 口径：退款总额 100 = 卡构成 50 + 现金 50；整单全额退款时
    /// 本笔卡构成恒等于整单抵扣额，见 gift_card_refund_part）。
    #[test]
    fn cash_split_aftersale_deducts_gift_card() {
        assert_eq!(
            cash_refund_amount(dec("100.00"), dec("50.00"), true),
            dec("50.00")
        );
        // 无卡抵扣：全额现金
        assert_eq!(
            cash_refund_amount(dec("66.60"), dec("0"), true),
            dec("66.60")
        );
        // 全额卡抵扣：现金为 0（完成点钩子返还卡即可）
        assert_eq!(cash_refund_amount(dec("50.00"), dec("50.00"), true), dec("0"));
        // 抵扣大于金额（数据异常）时下限为 0，不产生负数退款
        assert_eq!(cash_refund_amount(dec("40.00"), dec("50.00"), true), dec("0"));
    }

    /// 现金拆分：手工申请的 online_balance 本就是线上部分，不扣减。
    #[test]
    fn cash_split_manual_keeps_online_amount() {
        assert_eq!(
            cash_refund_amount(dec("50.00"), dec("50.00"), false),
            dec("50.00")
        );
    }

    /// 卡构成：单笔全额退款恒等于归属份额（与历史整单口径逐分
    /// 一致，E2E 订单 77：份额 50 / 基数 100 / 本笔 100 → 50）。
    #[test]
    fn card_part_full_refund_equals_share() {
        assert_eq!(
            gift_card_refund_part(dec("50.00"), dec("0"), dec("100.00"), dec("0"), dec("100.00")),
            dec("50.00")
        );
        // 子单份额同理（份额 20 / 子单基数 40 / 全额退 40 → 20）
        assert_eq!(
            gift_card_refund_part(dec("20.00"), dec("0"), dec("40.00"), dec("0"), dec("40.00")),
            dec("20.00")
        );
    }

    /// 卡构成：分次退款同比例返还且总额守恒（修复历史口径下
    /// 「首笔整笔回卡 + 后续现金被整单抵扣重复扣减」的少退）：
    /// 份额 50 / 基数 100，分两笔退 30 / 70 → 卡 15 + 35 = 50，
    /// 现金 (30−15) + (70−35) = 50，合计恰 100。
    #[test]
    fn card_part_partial_sequence_conserves_total() {
        let p1 = gift_card_refund_part(
            dec("50.00"),
            dec("0"),
            dec("100.00"),
            dec("0"),
            dec("30.00"),
        );
        assert_eq!(p1, dec("15.00"));
        let p2 = gift_card_refund_part(
            dec("50.00"),
            dec("15.00"),
            dec("100.00"),
            dec("30.00"),
            dec("70.00"),
        );
        assert_eq!(p2, dec("35.00"));
        assert_eq!(p1 + p2, dec("50.00"));
    }

    /// 卡构成：尾差归最后一笔——分币级拆分（如 33.33 分三笔）
    /// 累计返还恰等于份额，不多不少。
    #[test]
    fn card_part_tail_difference_lands_on_last_refund() {
        // 份额 10.00 / 基数 30.00，三笔各退 10.00
        let p1 = gift_card_refund_part(
            dec("10.00"),
            dec("0"),
            dec("30.00"),
            dec("0"),
            dec("10.00"),
        );
        assert_eq!(p1, dec("3.33"));
        let p2 = gift_card_refund_part(
            dec("10.00"),
            dec("3.33"),
            dec("30.00"),
            dec("10.00"),
            dec("10.00"),
        );
        assert_eq!(p2, dec("3.34"));
        let p3 = gift_card_refund_part(
            dec("10.00"),
            dec("6.67"),
            dec("30.00"),
            dec("20.00"),
            dec("10.00"),
        );
        assert_eq!(p3, dec("3.33"));
        assert_eq!(p1 + p2 + p3, dec("10.00"));
    }

    /// 卡构成：未退满基数时（已发货不退运费等）卡只按已退比例
    /// 返还，未退部分对应的卡份额不返还；已全额返还后再退恒 0；
    /// 基数异常（≤0）恒 0。
    #[test]
    fn card_part_partial_base_and_guards() {
        // 基数 100（运费 10 不退），只退 90 → 卡返还 50×90% = 45
        assert_eq!(
            gift_card_refund_part(dec("50.00"), dec("0"), dec("100.00"), dec("0"), dec("90.00")),
            dec("45.00")
        );
        // 已返还满额
        assert_eq!(
            gift_card_refund_part(
                dec("50.00"),
                dec("50.00"),
                dec("100.00"),
                dec("100.00"),
                dec("10.00")
            ),
            dec("0")
        );
        // 基数 ≤ 0
        assert_eq!(
            gift_card_refund_part(dec("50.00"), dec("0"), dec("0"), dec("0"), dec("10.00")),
            dec("0")
        );
        // 无卡份额
        assert_eq!(
            gift_card_refund_part(dec("0"), dec("0"), dec("100.00"), dec("0"), dec("10.00")),
            dec("0")
        );
    }

    /// 资金执行接线不变量：`audit` 审核通过段必须经
    /// `execute_refund_money` 执行资金（余额回补/渠道退款共用
    /// 核心），且仅在同步完成（Completed）时才 mark_processed——
    /// 防止后续重构退回「只有渠道分支、余额支付永不执行」的
    /// 缺陷 B 形态。
    ///
    /// 扫描口径（2026-11-20 re-pin）：限定 `audit` 函数体，且匹配
    /// 调用形态（`.execute_refund_money(` / `self.mark_processed(`）。
    /// 原裸标识符全文件尾扫描会被 `audit` 内说明注释污染——注释按
    /// 「同步执行完成 → mark_processed 置已处理」叙述，`mark_processed`
    /// 字样先于代码中的 `MoneyOutcome::Completed` 判定出现，顺序
    /// 断言误报（check-rust 首个完整跑实证；生产代码的实际调用
    /// 顺序为 执行→Completed 判定→mark_processed，无误）。改扫
    /// 调用形态后断言的是真实调用顺序，强度不降。
    #[test]
    fn audit_executes_money_via_shared_core() {
        let src = include_str!("refund_apply.rs");
        let a = src.find("pub async fn audit").expect("audit 应存在");
        let tail = &src[a..];
        let end = tail
            .find("\n    pub async fn ")
            .expect("audit 后应有下一个方法");
        let body = &tail[..end];
        let exec = body
            .find("self.execute_refund_money(")
            .expect("audit 应调用统一资金执行");
        let done = body
            .find("MoneyOutcome::Completed")
            .expect("audit 应按执行结果分支");
        // R2 纯账期腿分支在资金执行前 mark_processed（无现金出款）；
        // 现金腿完成判定后的 mark_processed 须在 Completed 之后。
        let mp = body[done..]
            .find("self.mark_processed(")
            .map(|i| done + i)
            .expect("audit 完成时应 mark_processed");
        assert!(exec < done && done < mp, "资金执行→完成判定→置已处理 顺序不可乱");
    }

    /// 分销佣金回退挂点不变量：`audit` 必须在 Wait→Processing 流转
    /// 之后调用 `handle_salesman_order_on_refund`（触发点=财务审核
    /// 通过，与 Java 一致），防止后续重构把回退钩子误删或误挂到
    /// 审核之前。部分退款金额数学非幂等，回退只许在此与售后自动
    /// 执行路径两处触发（见 handler 方法文档）。
    #[test]
    fn salesman_clawback_wired_after_audit_processing_transition() {
        let src = include_str!("refund_apply.rs");
        let a = src.find("pub async fn audit").expect("audit 应存在");
        let tail = &src[a..];
        let transition = tail
            .find("RefundApplyStatus::Processing as i32")
            .expect("audit 应流转到处理中");
        let hook = tail
            .find("handle_salesman_order_on_refund")
            .expect("audit 应挂分销佣金回退");
        assert!(transition < hook, "分销佣金回退必须在审核通过流转之后执行");
    }

    /// 改金额状态门不变量：`update` 的状态门必须以 `!= Wait` 拒绝
    /// 非待处理申请（与方法文档「仅待处理状态可改」、报错文案
    /// 「仅待处理的申请允许修改」及 `audit` 的 Java Assert 口径一致）。
    /// 2026-11-20 前该门误写 `== Wait`，待处理单恒被拒、已处理单
    /// 反被放行改金额——本测试防止该反转回归。作用域限定在
    /// `update` 函数体内（其后紧邻的 `audit` 用同一 `!=` 形态，
    /// 不得串扰）。
    #[test]
    fn update_gate_rejects_non_wait_status() {
        let src = include_str!("refund_apply.rs");
        let u = src.find("pub async fn update").expect("update 应存在");
        let tail = &src[u..];
        let end = tail
            .find("\n    pub async fn ")
            .expect("update 后应有下一个方法");
        let body = &tail[..end];

        let gate = body
            .find("!= Ok(RefundApplyStatus::Wait as i32)")
            .expect("update 状态门必须以 != Wait 形式拒绝非待处理申请");
        let err = body
            .find("仅待处理的申请允许修改")
            .expect("update 应保留状态门报错文案");
        assert!(gate < err, "状态门必须先于报错返回出现");
        assert!(
            !body.contains("== Ok(RefundApplyStatus::Wait as i32)"),
            "update 内不得再出现 == Wait 的反转状态门"
        );
    }

    /// 源码不变量（拆单子单退款）：渠道退款的总额基准必须经
    /// `channel_total_paylog` 解析（子单 → 父单同 paySn paylog），
    /// 不得直接以子单自身 paylog 的分摊额充当渠道总额。
    #[test]
    fn channel_refund_total_resolves_parent_paylog_for_children() {
        let src = include_str!("refund_apply.rs");
        let start = src
            .find("pub async fn execute_refund_money")
            .expect("execute_refund_money 应存在");
        let tail = &src[start..];
        let end = tail
            .find("\n    async fn credit_balance_refund")
            .expect("execute_refund_money 后应有 credit_balance_refund");
        let body = &tail[..end];
        assert!(
            body.contains(".channel_total_paylog(existing.order_id, &paylog)"),
            "渠道退款前必须解析总额基准 paylog"
        );
        assert!(
            body.contains(".refund_via_channel(&channel_paylog, &refund_sn, cash)"),
            "渠道退款必须以解析后的 paylog 执行"
        );
        // channel_total_paylog 本体：按 parent_order_id + pay_sn 查父单
        let helper = src
            .find("async fn channel_total_paylog")
            .expect("channel_total_paylog 应存在");
        let htail = &src[helper..];
        let hend = htail
            .find("\n    /// 余额支付部分的退款回补")
            .expect("channel_total_paylog 后应有 credit_balance_refund 注释");
        let hbody = &htail[..hend];
        assert!(
            hbody.contains("find_by_order_and_pay_sn(parent_id, &paylog.pay_sn)"),
            "父单 paylog 必须以 (parent_order_id, pay_sn) 解析"
        );
    }

    /// 审核复核排除自身不变量（2026-11-22 存量缺陷修复）：`audit`
    /// 的 Processing 分支复核额度时必须把被审申请自身排除出占用
    /// 统计——被审申请处于待处理态、本身计入占用，不排除则可退
    /// 余额恒少自身金额，全额退款与分笔退款最后一笔永远审不过
    ///（误报「该笔支付已全额退款」）。创建路径尚无申请自身（PR7-1
    /// 后统一经 `create_apply_atomic` 在事务内按不排除任何行重算）；
    /// `update` 改额度的差额校验同口径排除自身；
    /// `refundable_amount` 无申请上下文，必须传 0。
    #[test]
    fn audit_recheck_excludes_self_from_occupied() {
        let src = include_str!("refund_apply.rs").replace("\r\n", "\n");
        let a = src.find("pub async fn audit").expect("audit 应存在");
        let tail = &src[a..];
        let end = tail
            .find("\n    pub async fn ")
            .expect("audit 后应有下一个方法");
        let body = &tail[..end];
        assert!(
            body.contains(
                "existing.refund_balance,\n                    existing.refund_id,"
            ),
            "audit 复核必须以 existing.refund_id 排除被审申请自身"
        );
        // 计数只许在生产代码段（tests 模块自身的字符串字面量含同样
        // 文本，全文计数会自计入）
        let prod = &src[..src.find("#[cfg(test)]").expect("应有 tests 模块")];
        // PR7-1 后四条创建路径不再各自「先 assert 后 insert」，统一
        // 经原子占用入口在事务内重算占用；创建路径不得再出现裸
        // assert_refundable 调用（audit 复核的调用形态不同，不在此列）
        assert_eq!(
            prod.matches("assert_refundable(order_id, total, 0)").count(),
            0,
            "create 创建路径必须经 create_apply_atomic 原子占用"
        );
        assert_eq!(
            prod.matches("assert_refundable(order_id, amount, 0)").count(),
            0,
            "主动退款/系统退款创建路径必须经 create_apply_atomic 原子占用"
        );
        assert_eq!(
            prod.matches(".create_apply_atomic(").count(),
            4,
            "四条创建路径必须全部经原子占用入口落库"
        );
        let u = src.find("pub async fn update").expect("update 应存在");
        let utail = &src[u..];
        let uend = utail
            .find("\n    pub async fn ")
            .expect("update 后应有下一个方法");
        assert!(
            utail[..uend].contains("refundable_legs(existing.order_id, existing.refund_id)"),
            "update 差额校验必须排除原申请自身"
        );
        let r = src
            .find("pub async fn refundable_amount")
            .expect("refundable_amount 应存在");
        let rtail = &src[r..];
        let rend = rtail
            .find("\n    /// ")
            .expect("refundable_amount 后应有下一节注释");
        assert!(
            rtail[..rend].contains("refundable_legs(order_id, 0)"),
            "refundable_amount 无申请上下文，排除参数必须传 0"
        );
    }

    /// 占用状态判定表：计入占用的状态恰为待处理(0)/处理中(1)/
    /// 已处理(2)，与仓储层 `sum_occupied_by_order` 的
    /// `refund_status IN (0, 1, 2)` 逐项对应；已取消(3)/已拒绝(4)
    /// 不计入（否则被拒申请会永久占用额度）。审核复核排除自身后：
    /// 被审申请（待处理）不计入、其他申请按本表计入——全额退款
    /// 与分笔末笔可审过，另一笔独立申请占用时仍拦截超额。
    #[test]
    fn occupied_status_table_matches_quota_enum() {
        for (status, occupies) in [
            (RefundApplyStatus::Wait, true),
            (RefundApplyStatus::Processing, true),
            (RefundApplyStatus::Processed, true),
            (RefundApplyStatus::Cancel, false),
            (RefundApplyStatus::Rejected, false),
        ] {
            assert_eq!(status.occupies_quota(), occupies);
            assert_eq!(status as i32 <= 2, occupies);
        }
    }

    /// PR7-1 额度判定纯函数表：事务内（create_apply_atomic）与
    /// 事务外（assert_refundable）共用同一判定——边界逐项钉死：
    /// 恰满额可退、超一分拒绝、无可退额拒绝。
    #[test]
    fn refundable_check_boundary_table() {
        // 无占用：全额可退
        assert!(refundable_check(dec("100.00"), dec("0"), dec("100.00")).is_ok());
        // 部分占用：剩余额度恰好可退
        assert!(refundable_check(dec("100.00"), dec("60.00"), dec("40.00")).is_ok());
        // 超剩余额度一分即拒
        assert!(refundable_check(dec("100.00"), dec("60.00"), dec("40.01")).is_err());
        // 已全额占用：任何金额都拒
        assert!(refundable_check(dec("100.00"), dec("100.00"), dec("0.01")).is_err());
        // 未支付（实付 0）：拒
        assert!(refundable_check(dec("0"), dec("0"), dec("10.00")).is_err());
        // 占用超过实付（异常数据）：可退钳为 0 后拒
        assert!(refundable_check(dec("100.00"), dec("120.00"), dec("10.00")).is_err());
    }

    /// PR7-5 单号确定性：同一申请恒同号（不随时间变化）、不同
    /// 申请不同号——旧时间戳格式跨秒变号的缺陷不得回归。
    #[test]
    fn refund_sn_is_deterministic_per_apply() {
        assert_eq!(refund_sn_for(123), refund_sn_for(123));
        assert_eq!(refund_sn_for(123), "RF123");
        assert_ne!(refund_sn_for(123), refund_sn_for(124));
    }

    /// PR7-1/PR7-3 源码不变量：原子占用入口必须在事务内锁 paylog
    /// 行；余额退款必须在事务内锁行重读 + 带上限条件原子更新，
    /// 且不得再出现事务外旧快照判定形态。
    #[test]
    fn pr7_atomic_guards_wired() {
        let src = include_str!("refund_apply.rs");
        let prod = &src[..src.find("#[cfg(test)]").expect("应有 tests 模块")];
        let atomic = prod
            .find("async fn create_apply_atomic")
            .expect("原子占用入口应存在");
        let atail = &prod[atomic..];
        let aend = atail
            .find("\n    /// 把确定性 refund_sn 落库")
            .expect("create_apply_atomic 后应有 persist_refund_sn");
        let abody = &atail[..aend];
        assert!(
            abody.contains("FOR UPDATE"),
            "原子占用入口必须在事务内对 paylog 行 FOR UPDATE"
        );
        assert!(
            abody.contains("refund_status IN (0, 1, 2)"),
            "原子占用入口必须按待处理/处理中/已处理口径重算占用"
        );
        let cb = prod
            .find("async fn credit_balance_refund")
            .expect("credit_balance_refund 应存在");
        let ctail = &prod[cb..];
        assert!(
            ctail.contains("refund_amount + $1 <= pay_amount"),
            "余额退款累加必须带上限条件并断言 rows_affected"
        );
        assert!(
            !prod.contains("if paylog.refund_amount + amount > paylog.pay_amount"),
            "余额退款不得再以事务外旧快照做额度判定（PR7-3）"
        );
        assert!(
            !prod.contains("format!(\"RF{}{}\", utils::now_seconds(), refund_id)"),
            "refund_sn 不得再用时间戳现场生成（PR7-5）"
        );
    }

    /// 普通抵扣单整单退货返全部份额。
    #[test]
    fn points_return_full_refund_returns_all_share() {
        assert_eq!(normal_order_return_points(100, 4, 0, 4), 100);
        // 退货数量超过订单总量（异常数据）同样封顶全部份额
        assert_eq!(normal_order_return_points(100, 4, 0, 9), 100);
    }

    /// 部分退货按数量比例四舍五入
    /// （Java Math.round 口径）。
    #[test]
    fn points_return_partial_by_quantity_ratio() {
        assert_eq!(normal_order_return_points(100, 4, 0, 1), 25);
        assert_eq!(normal_order_return_points(10, 3, 0, 1), 3);
        assert_eq!(normal_order_return_points(10, 3, 0, 2), 7);
        // 半入：5 * 1/2 = 2.5 → 3
        assert_eq!(normal_order_return_points(5, 2, 0, 1), 3);
        assert_eq!(normal_order_return_points(0, 4, 0, 1), 0);
        assert_eq!(normal_order_return_points(100, 0, 0, 1), 0);
        assert_eq!(normal_order_return_points(100, 4, 0, 0), 0);
    }

    /// 多次售后累计全退返全部份额且
    /// 累计封顶：逐笔之和恒等于份额，尾差在最后一笔归一。
    #[test]
    fn points_return_cumulative_caps_at_share() {
        // 份额 10、共 3 件：3 + 4 + 3 = 10
        let first = normal_order_return_points(10, 3, 0, 1);
        let second = normal_order_return_points(10, 3, 1, 1);
        let third = normal_order_return_points(10, 3, 2, 1);
        assert_eq!((first, second, third), (3, 4, 3));
        assert_eq!(first + second + third, 10);
        // 已全退后再退恒 0
        assert_eq!(normal_order_return_points(10, 3, 3, 1), 0);
    }

    /// 拆单子单份额：按 points_amount
    /// 占比向下取整、末子单承尾差、次卡兑换子单份额 0。
    #[test]
    fn points_share_child_split_and_tail() {
        let siblings = [(11, dec("3.00")), (12, dec("7.00"))];
        // 父单 100 积分 / 10.00 元：子单份额 30 / 70
        assert_eq!(
            resolve_child_points_share(100, dec("10.00"), 11, dec("3.00"), &siblings),
            30
        );
        assert_eq!(
            resolve_child_points_share(100, dec("10.00"), 12, dec("7.00"), &siblings),
            70
        );
        // 尾差：父单 10 积分三等分金额，末子单承尾差 10-3-3=4
        let thirds = [(11, dec("1.00")), (12, dec("1.00")), (13, dec("1.00"))];
        assert_eq!(
            resolve_child_points_share(10, dec("3.00"), 11, dec("1.00"), &thirds),
            3
        );
        assert_eq!(
            resolve_child_points_share(10, dec("3.00"), 13, dec("1.00"), &thirds),
            4
        );
        // 次卡兑换子单 points_amount 为 0，份额 0
        assert_eq!(
            resolve_child_points_share(100, dec("10.00"), 11, dec("0"), &siblings),
            0
        );
        // 兄弟未分摊完毕（周期购未生成完）：末子单也只取向下取整
        let partial = [(11, dec("3.00"))];
        assert_eq!(
            resolve_child_points_share(100, dec("10.00"), 11, dec("3.00"), &partial),
            30
        );
        assert_eq!(floor_points_share(100, dec("3.00"), dec("0")), 0);
    }

    /// 兑换订单按兑换积分 × 退货数量。
    #[test]
    fn points_return_exchange_order() {
        assert_eq!(exchange_order_return_points(&[(500, 2), (300, 1)]), 1300);
        // 无配置的退货项（0）不返该部分
        assert_eq!(exchange_order_return_points(&[(0, 2), (300, 1)]), 300);
        assert_eq!(exchange_order_return_points(&[]), 0);
    }

    /// 无退货项退款按额比例：分次退
    /// 累计封顶份额，全额退返剩余份额。
    #[test]
    fn points_return_amount_ratio_sequence() {
        // 份额 100、实付 200：先退 50 → 25，再退 150 → 75
        let first = amount_ratio_return_points(100, dec("200"), dec("0"), dec("50"), 0);
        assert_eq!(first, 25);
        let second =
        amount_ratio_return_points(100, dec("200"), dec("50"), dec("150"), first);
        assert_eq!(second, 75);
        assert_eq!(first + second, 100);
        // 已全额返还后再退恒 0；基数异常不返
        assert_eq!(
            amount_ratio_return_points(100, dec("200"), dec("200"), dec("10"), 100),
            0
        );
        assert_eq!(
            amount_ratio_return_points(100, dec("0"), dec("0"), dec("10"), 0),
            0
        );
    }

    /// 双重封顶：本单份额剩余与父单
    /// 家族总份额剩余取小，防存量子单多倍返还。
    #[test]
    fn points_return_double_cap() {
        assert_eq!(cap_points_return(100, 30, 0, 100, 0), 30);
        assert_eq!(cap_points_return(30, 30, 20, 100, 90), 10);
        assert_eq!(cap_points_return(30, 30, 30, 100, 30), 0);
        assert_eq!(cap_points_return(-5, 30, 0, 100, 0), 0);
    }

    /// 流水描述含固定标记与退款申请号
    /// （幂等键），积分名称空时回落「积分」。
    #[test]
    fn points_return_desc_carries_refund_id() {
        assert_eq!(refund_points_desc("积分", 42), "退款返还积分（退款申请#42）");
        assert_eq!(refund_points_desc("", 42), "退款返还积分（退款申请#42）");
        assert_eq!(refund_points_desc("金币", 7), "退款返还金币（退款申请#7）");
    }

    /// 挂点不变量：四个退款完成点
    /// （主动/系统自动执行、买家取消自动执行、线下确认到账、
    /// mark_processed）都必须挂积分返还钩子，且 mark_processed
    /// 在状态流转到已处理之后触发，防止重构误删/误挂。
    #[test]
    fn points_return_wired_at_completion_points() {
        let src = include_str!("refund_apply.rs");
        let prod = &src[..src.find("#[cfg(test)]").expect("测试段应存在")];
        assert_eq!(
            prod.matches("self.return_use_points_on_refund_completed(")
                .count(),
            4,
            "四个完成点都应挂积分返还钩子"
        );
        let mp = prod
            .find("pub async fn mark_processed")
            .expect("mark_processed 应存在");
        let tail = &prod[mp..];
        let transition = tail
            .find("RefundApplyStatus::Processed as i32")
            .expect("mark_processed 应流转到已处理");
        let hook = tail
            .find("return_use_points_on_refund_completed")
            .expect("mark_processed 应挂积分返还");
        assert!(transition < hook, "积分返还必须在退款完成流转之后执行");
    }
}
