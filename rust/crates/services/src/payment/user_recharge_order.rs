//! 充值记录域服务（payment::user_recharge_order）。
//!
//! 对应原 Java `UserRechargeOrderController`（7 端点）→
//! `UserRechargeOrderServiceImpl` 的 admin 部分。
//!
//! # 已完整实现
//!
//! `list` / `detail` / `create` / `update` / `del` / `updateField` / `batch`。
//!
//! `update` 置「已支付」时在同一事务内：`user.balance += amount + 赠送金额`
//! → 写 `user_balance_log`（`wallet_type=0`、`change_type=1`、备注
//! 「充值订单审核通过增加余额」）→ 更新充值单（与 Java `@Transactional` 等价）。
//!
//! 【我方新增 2026-11-21，论坛帖 717721】同一入账事务内按充值单快照的
//! 档位发放实物赠品记录（marketing::recharge_gift::grant_in_tx，档位未配
//! 实物赠品时无操作）；充值单从「已支付」改回待确认时，同事务作废其
//! 未领取/异常赠品记录（已领取不自动追回，口径见 recharge_gift 服务注释）。
//! `updateField` 改 status 不入账的存量口径不变，赠品亦不随之发放/作废。
//!
//! 【接线补齐 2026-11-21，小缺口批】在线渠道支付的充值单由此服务的
//! `settle_paid_by_callback` 入账：支付日志服务按 `paylog.order_type=1`
//! 分发，与后台置「已支付」共用同一入账事务体，重复回调不重复入账。
//! 此前 `settle_order_by_pay_sn` 只结算商城订单，在线充值永不到账
//! （充值送礼品批登记的存量缺口，本批关闭）。
//!
//! # 偏差
//!
//! 1. `detail` 不存在 ID：业务 500「充值记录不存在」（Java 为异常 500）。
//! 2. `detail.addTime` 返回秒数文本（Java 未格式化）；`list.addTime` 格式化。
//! 3. `update.status` 缺失视为不修改（Java 拆箱 NPE）。
//! 4. `update` 未传 `amount` 时按旧金额入账（Java NPE）；`user_id` 同理保留旧值。
//! 5. 后台消息 / 站内信未迁移（本域 Java 未发送，故无影响）。
//! 6. `@Sensitive(PHONE)` demo 脱敏未迁移。

use std::sync::Arc;

use nextrade_common::utils::now_seconds;
use nextrade_core::entities::UserRechargeOrder;
use nextrade_core::models::payment::user_recharge_order::{
    merge_recharge_update, recharge_credit_amount, status_type, validate_status_change,
    UserRechargeOrderCreateDTO, UserRechargeOrderListQuery,
    UserRechargeOrderUpdateDTO, UserRechargeOrderVO, UserRechargeOrderUserVO, BatchDTO, OperateDTO,
    UpdateFieldDTO, DESC_RECHARGE_INC, MSG_NOT_EXISTS, MSG_STATUS_ERROR, STATUS_SUCCESS,
    STATUS_WAIT,
};
use nextrade_core::types::PageResult;
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::repo::payment::user_recharge_order::{
    RechargeUserRow, UserRechargeOrderRepository,
};
use nextrade_infrastructure::db::Repositories;

/// 充值记录域服务。
pub struct UserRechargeOrderService {
    repos: Arc<Repositories>,
}

impl UserRechargeOrderService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    fn repo(&self) -> &UserRechargeOrderRepository {
        &self.repos.payment.user_recharge_order
    }

    // ————————————————————— 1) list —————————————————————

    /// 列表（Java `list`）。
    pub async fn list(
        &self,
        q: &UserRechargeOrderListQuery,
    ) -> Result<PageResult<UserRechargeOrderVO>> {
        let page = to_page_query(q.page, q.size);
        let (limit, offset) = q.limit_offset();
        let user_ids = match q.effective_keyword() {
            Some(keyword) => {
                let ids = self.repo().find_user_ids_by_keyword(keyword).await?;
                if ids.is_empty() {
                    return Ok(PageResult::empty(&page));
                }
                Some(ids)
            }
            None => None,
        };
        let (total, rows) = self
            .repo()
            .paginate(q, user_ids.as_deref(), limit, offset)
            .await?;
        if rows.is_empty() {
            return Ok(PageResult::empty(&page));
        }
        let uids: Vec<i32> = distinct(rows.iter().map(|r| r.user_id));
        let users = UserRechargeOrderRepository::index_users(self.repo().find_users(&uids).await?);
        let list: Vec<UserRechargeOrderVO> = rows
            .iter()
            .map(|entity| to_list_vo(entity, &users))
            .collect();
        Ok(PageResult::new(
            u64::try_from(total).unwrap_or(0),
            list,
            &page,
        ))
    }

    // ————————————————————— 2) detail —————————————————————

    /// 详情（Java `detail`；`addTime` 未格式化，见模块偏差 2）。
    pub async fn detail(&self, id: i32) -> Result<UserRechargeOrderVO> {
        let entity = self
            .repo()
            .find_by_id(id)
            .await?
            .ok_or_else(|| Error::biz(500, MSG_NOT_EXISTS))?;
        let users = UserRechargeOrderRepository::index_users(
            self.repo().find_users(&[entity.user_id]).await?,
        );
        Ok(to_detail_vo(&entity, &users))
    }

    // ————————————————————— 3) create —————————————————————

    /// 创建（Java `create`）。
    pub async fn create(&self, dto: &UserRechargeOrderCreateDTO) -> Result<i32> {
        let input = dto.validate().map_err(Error::Validation)?;
        let entity = UserRechargeOrder {
            order_id: 0,
            user_id: input.user_id,
            amount: input.amount,
            discount_money: input.discount_money,
            add_time: i32::try_from(now_seconds()).unwrap_or_default(),
            paid_time: input.paid_time.unwrap_or(0),
            postscript: input.postscript,
            status: input.status,
            // 后台建单不命中档位（我方新增列）：不发放实物赠品
            recharge_id: 0,
        };
        let id = self.repo().insert(&entity).await?;
        tracing::info!("创建充值记录: order_id={id}");
        Ok(id)
    }

    // ————————————————————— 4) update —————————————————————

    /// 更新（Java `update`：状态校验 + 置已支付时入账 + 更新）。
    pub async fn update(&self, dto: &UserRechargeOrderUpdateDTO) -> Result<()> {
        let input = dto.validate().map_err(Error::Validation)?;
        let existing = self
            .repo()
            .find_by_id(input.order_id)
            .await?
            .ok_or_else(|| Error::biz(500, MSG_NOT_EXISTS))?;
        let new_status = input.status.unwrap_or(existing.status);
        validate_status_change(new_status, existing.status).map_err(Error::biz_msg)?;

        let merged = merge_recharge_update(&existing, &input);
        // 【原版有·v6修复移植】A1 同类扫仓：三分支统一在同一事务内
        // 按读到的旧状态 CAS 认领后才动钱/作废赠品（对照 v6
        // `UserRechargeOrderServiceImpl:270`）。原实现快照判断后
        // 入账、单据更新甚至不在同一事务，并发审核/回调可重复入账，
        // 非入账分支无条件更新还可覆盖已入账状态再审一次。
        let mut tx = self.repo().begin().await?;
        if self
            .repo()
            .update_in_tx(&mut tx, &merged, existing.status)
            .await?
            == 0
        {
            return Err(Error::biz_msg(MSG_STATUS_ERROR));
        }
        if new_status == STATUS_SUCCESS && existing.status != STATUS_SUCCESS {
            let amount = input.amount.unwrap_or(existing.amount);
            let discount = input.discount_money.or(existing.discount_money);
            let credit = recharge_credit_amount(amount, discount);
            self.credit_paid_in_tx(&mut tx, &merged, credit).await?;
        } else if existing.status == STATUS_SUCCESS && new_status != STATUS_SUCCESS {
            // 从「已支付」改回待确认（撤销）：同事务作废未领取/异常赠品记录
            // （已领取记录不自动追回，口径见 recharge_gift 服务）。
            crate::marketing::recharge_gift::RechargeGiftService::new(self.repos.clone())
                .void_open_in_tx(&mut tx, merged.order_id)
                .await?;
        }
        tx.commit()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        tracing::info!("更新充值记录: order_id={}", input.order_id);
        Ok(())
    }

    /// 置「已支付」的入账事务体（后台 `update` 与渠道回调结算共用单点）：
    /// 余额入账（`amount + 赠送金额`，写余额流水）+ 实物赠品发放，
    /// 与调用方开启的同一事务提交。赠品发放由记录表唯一约束防重。
    async fn credit_paid_in_tx(
        &self,
        tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
        merged: &UserRechargeOrder,
        credit: rust_decimal::Decimal,
    ) -> Result<()> {
        let now = i32::try_from(now_seconds()).unwrap_or_default();
        if !self
            .repo()
            .inc_balance_in_tx(
                tx,
                merged.user_id,
                credit,
                DESC_RECHARGE_INC,
                now,
                nextrade_core::models::payment::funds_event::funds_event_key(
                    "recharge",
                    &merged.order_id.to_string(),
                    "credit",
                )
                .as_deref(),
            )
            .await?
        {
            return Err(Error::biz(500, "会员不存在"));
        }
        // 实物赠品发放（我方新增）：与入账同一事务；档位未配实物赠品
        // 或充值单无档位快照时为无操作。重复置已支付由唯一约束防重。
        crate::marketing::recharge_gift::RechargeGiftService::new(self.repos.clone())
            .grant_in_tx(tx, merged)
            .await?;
        Ok(())
    }

    /// 渠道支付回调结算充值单（小缺口批 2026-11-21 接线，我方新增）：
    /// 在线支付的充值单此前不经任何入账链（`settle_order_by_pay_sn`
    /// 只按商城订单表结算），支付成功后余额永不到账。本入口由支付日志
    /// 服务按 `paylog.order_type = 1` 分发调用，与后台 `update` 置
    /// 「已支付」走同一入账事务体（`credit_paid_in_tx`），口径一致。
    ///
    /// 幂等：已是「已支付」→ 直接返回 `false`（重复回调不重复入账）；
    /// 「无效」等非待支付终态同样不入账。返回 `true` 表示本次完成入账。
    ///
    /// # Errors
    /// 充值单不存在、会员不存在、数据库错误。
    pub async fn settle_paid_by_callback(&self, order_id: i32) -> Result<bool> {
        let existing = self
            .repo()
            .find_by_id(order_id)
            .await?
            .ok_or_else(|| Error::biz(500, MSG_NOT_EXISTS))?;
        if existing.status != 0 {
            // 0 = 待支付才可入账；1 = 已支付（重复回调）、2 = 无效均跳过。
            tracing::info!(
                "充值单 {order_id} 状态 {} 非待支付，回调结算跳过",
                existing.status
            );
            return Ok(false);
        }
        let mut merged = existing.clone();
        merged.status = STATUS_SUCCESS;
        merged.paid_time = i32::try_from(now_seconds()).unwrap_or_default();
        let credit = recharge_credit_amount(merged.amount, merged.discount_money);
        let mut tx = self.repo().begin().await?;
        // A1：按「待确认」CAS 认领后才入账——与后台审核并发时只有
        // 一方认领成功，另一方 0 行跳过，不重复入账。
        if self
            .repo()
            .update_in_tx(&mut tx, &merged, STATUS_WAIT)
            .await?
            == 0
        {
            tracing::info!("充值单 {order_id} 已被并发处理，回调结算跳过");
            return Ok(false);
        }
        self.credit_paid_in_tx(&mut tx, &merged, credit).await?;
        tx.commit()
            .await
            .map_err(|e| Error::Database(e.to_string()))?;
        tracing::info!("充值单 {order_id} 渠道回调结算入账完成: credit={credit}");
        // 微信小程序充值虚拟发货上报（原版有·v6.0.1）：入账提交后触发，
        // 非微信支付/未配置时上报链内部明确跳过，不阻塞入账。
        crate::trade::wechat_shipping::WechatShippingService::trigger_recharge(
            self.repos.clone(),
            order_id,
        );
        Ok(true)
    }

    // ————————————————————— 5) del —————————————————————

    /// 删除（Java `del`：id 为空静默返回）。
    pub async fn delete(&self, dto: &OperateDTO) -> Result<()> {
        if let Some(id) = dto.id {
            let _ = self.repo().delete(id).await?;
            tracing::info!("删除充值记录: order_id={id}");
        }
        Ok(())
    }

    // ————————————————————— 6) updateField —————————————————————

    /// 字段更新（Java `updateField(dto, GENERAL_FIELDS)`）。
    pub async fn update_field(&self, dto: &UpdateFieldDTO) -> Result<()> {
        let input = dto.validate().map_err(Error::Validation)?;
        self.repo()
            .update_field(input.id, input.column, &input.val)
            .await?;
        Ok(())
    }

    // ————————————————————— 7) batch —————————————————————

    /// 批量操作（Java `BaseServiceImpl#batch`：仅 del）。
    pub async fn batch(&self, dto: &BatchDTO) -> Result<bool> {
        let ids = dto.ids.as_deref().unwrap_or_default();
        if dto.r#type.as_deref() == Some("del") {
            let n = self.repo().delete_batch(ids).await?;
            tracing::info!("批量删除充值记录: {n} 条");
            return Ok(n > 0);
        }
        Ok(false)
    }
}

// ——————————————————————————————————————————————
// VO 装配（纯函数）
// ——————————————————————————————————————————————

/// 列表行 → VO（`addTime` 格式化）。
#[must_use]
pub fn to_list_vo(
    entity: &UserRechargeOrder,
    users: &std::collections::HashMap<i32, RechargeUserRow>,
) -> UserRechargeOrderVO {
    let mut vo = base_vo(entity, users);
    vo.add_time = nextrade_core::models::payment::user_recharge_order::format_time(entity.add_time);
    vo
}

/// 详情行 → VO（`addTime` 秒数文本，与 Java detail 一致）。
#[must_use]
pub fn to_detail_vo(
    entity: &UserRechargeOrder,
    users: &std::collections::HashMap<i32, RechargeUserRow>,
) -> UserRechargeOrderVO {
    let mut vo = base_vo(entity, users);
    vo.add_time = entity.add_time.to_string();
    vo
}

fn base_vo(
    entity: &UserRechargeOrder,
    users: &std::collections::HashMap<i32, RechargeUserRow>,
) -> UserRechargeOrderVO {
    let user = users.get(&entity.user_id).map(|u| UserRechargeOrderUserVO {
        user_id: u.user_id,
        username: u.username.clone(),
        nickname: u.nickname.clone(),
        mobile: u.mobile.clone(),
    });
    UserRechargeOrderVO {
        order_id: entity.order_id,
        user_id: entity.user_id,
        username: user.as_ref().map(|u| u.username.clone()),
        user,
        amount: entity.amount,
        discount_money: entity.discount_money,
        add_time: String::new(),
        paid_time: entity.paid_time,
        postscript: entity.postscript.clone(),
        status: entity.status,
        status_type: status_type(entity.status).to_string(),
    }
}

fn distinct(ids: impl Iterator<Item = i32>) -> Vec<i32> {
    let mut out: Vec<i32> = Vec::new();
    for id in ids {
        if !out.contains(&id) {
            out.push(id);
        }
    }
    out
}

fn to_page_query(page: Option<i64>, size: Option<i64>) -> nextrade_core::types::PageQuery {
    let (size, offset) = UserRechargeOrderRepository::page_window(page, size);
    let page_no = if size > 0 { offset / size + 1 } else { 1 };
    nextrade_core::types::PageQuery {
        page: u64::try_from(page_no.max(1)).unwrap_or(1),
        page_size: u64::try_from(size.max(1)).unwrap_or(15),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use nextrade_core::models::payment::user_recharge_order::{
        MSG_AMOUNT_ERROR, MSG_ID_REQUIRED_DTO, MSG_STATUS_ERROR,
    };

    #[test]
    fn credit_only_after_cas_claim() {
        // A1 接线钉：update 与回调结算都必须先 CAS 认领再入账，
        // 不得回到事务外无条件 update。
        let src = include_str!("user_recharge_order.rs");
        let update = src
            .split("pub async fn update(")
            .nth(1)
            .expect("update 应存在")
            .split("async fn credit_paid_in_tx")
            .next()
            .expect("update 段");
        let claim = update.find("update_in_tx").expect("update 应 CAS 认领");
        let credit = update.find("credit_paid_in_tx").expect("update 应入账");
        assert!(claim < credit, "认领必须先于入账");
        assert!(!update.contains("self.repo().update(&merged)"));
        let settle = src
            .split("pub async fn settle_paid_by_callback")
            .nth(1)
            .expect("settle_paid_by_callback 应存在");
        let claim = settle.find("update_in_tx").expect("回调应 CAS 认领");
        let credit = settle.find("credit_paid_in_tx").expect("回调应入账");
        assert!(claim < credit, "回调认领必须先于入账");
    }

    fn entity() -> UserRechargeOrder {
        UserRechargeOrder {
            order_id: 5,
            user_id: 7,
            amount: rust_decimal::Decimal::new(10000, 2),
            discount_money: Some(rust_decimal::Decimal::new(1000, 2)),
            add_time: 1_700_000_000,
            paid_time: 0,
            postscript: "备注".into(),
            status: 0,
            recharge_id: 0,
        }
    }

    fn users() -> std::collections::HashMap<i32, RechargeUserRow> {
        let mut map = std::collections::HashMap::new();
        map.insert(
            7,
            RechargeUserRow {
                user_id: 7,
                username: "alice".into(),
                nickname: Some("爱丽丝".into()),
                mobile: "13800008000".into(),
            },
        );
        map
    }

    #[test]
    fn list_vo_formats_time_and_detail_keeps_seconds() {
        let list_vo = to_list_vo(&entity(), &users());
        assert_eq!(list_vo.add_time, "2023-11-15 06:13:20");
        assert_eq!(list_vo.username.as_deref(), Some("alice"));
        assert_eq!(
            list_vo.user.as_ref().and_then(|u| u.nickname.clone()),
            Some("爱丽丝".into())
        );
        assert_eq!(list_vo.status_type, "待确认");
        let detail_vo = to_detail_vo(&entity(), &users());
        assert_eq!(detail_vo.add_time, "1700000000");
        // 无用户时不 panic
        let vo = to_list_vo(&entity(), &std::collections::HashMap::new());
        assert!(vo.user.is_none());
        assert_eq!(vo.username, None);
    }

    #[test]
    fn page_conversion() {
        let p = to_page_query(None, None);
        assert_eq!((p.page, p.page_size), (1, 15));
        let p = to_page_query(Some(2), Some(20));
        assert_eq!((p.page, p.page_size), (2, 20));
    }

    #[test]
    fn validation_texts() {
        assert_eq!(
            UserRechargeOrderCreateDTO::default().validate().unwrap_err(),
            MSG_AMOUNT_ERROR
        );
        assert_eq!(
            UserRechargeOrderUpdateDTO::default().validate().unwrap_err(),
            MSG_ID_REQUIRED_DTO
        );
        assert_eq!(
            validate_status_change(1, 1).unwrap_err(),
            MSG_STATUS_ERROR
        );
        assert_eq!(distinct([2, 1, 2].into_iter()), vec![2, 1]);
    }
}
