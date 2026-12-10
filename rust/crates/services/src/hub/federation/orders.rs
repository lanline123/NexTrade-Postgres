//! 二期：订单上行（设计 §7.1）。
//!
//! 由 `federation.rs` 按子域拆分（TD-003 后续），纯代码搬家，行为不变。

use serde_json::{json, Value};
use nextrade_core::models::hub::federation::*;
use nextrade_core::types::{PageQuery, PageResult};
use nextrade_core::{Error, Result};
use super::FederationService;
use super::common::*;

impl FederationService {
    // ———————————————————— 二期：订单上行（设计 §7.1） ————————————————————
    /// 中枢侧接收一批订单头级汇总（order.report 已由路由鉴权 + 验签）。
    /// 幂等键（连接, 远端订单号）+ status_version 守卫：旧版本不覆盖新版本。
    pub async fn receive_order_report(
        &self,
        cred: &HubCredential,
        dto: &OrderReportDTO,
    ) -> Result<OrderReportResultVO> {
        if cred.link_id <= 0 {
            return Err(Error::Validation("订单上报凭证未绑定连接".to_string()));
        }
        let link = self.load_link(cred.link_id).await?;
        let now = self.now();
        let (mut created, mut updated, mut skipped) = (0i64, 0i64, 0i64);
        for item in &dto.orders {
            let sn = item.remote_order_sn.trim();
            if sn.is_empty() {
                skipped += 1;
                continue;
            }
            match self.repo().find_order_summary(cred.link_id, sn).await? {
                None => {
                    self.repo()
                        .upsert_order_summary(cred.link_id, &link.peer_instance_uuid, item, now)
                        .await?;
                    created += 1;
                }
                Some(old) if item.status_version >= old.status_version => {
                    self.repo()
                        .upsert_order_summary(cred.link_id, &link.peer_instance_uuid, item, now)
                        .await?;
                    updated += 1;
                }
                Some(_) => skipped += 1,
            }
        }
        Ok(OrderReportResultVO {
            created,
            updated,
            skipped,
            server_time: i64::from(now),
        })
    }

    /// 成员侧手动上报订单到中枢：新增按 order_id 游标增量、存量按
    /// 「版本戳 > 上次上报时间 - 1 天」重扫补状态推进，汇总计数回执。
    pub async fn report_orders(&self, link_id: i32) -> Result<Value> {
        let settings = self.gate().await?;
        if !settings.modules.order {
            return Err(Error::Forbidden(MSG_ORDER_MODULE_OFF.to_string()));
        }
        let link = self.load_link(link_id).await?;
        if i32::from(link.role) != LINK_ROLE_MEMBER || i32::from(link.status) != LINK_ACTIVE {
            return Err(Error::Validation("仅已激活的成员连接可上报订单".to_string()));
        }
        if link.approved_modules & MODULE_ORDER == 0 {
            return Err(Error::Forbidden(MSG_ORDER_MODULE_OFF.to_string()));
        }
        let cred = self.load_credential(link.up_credential_id).await?;
        let secret = self.decrypt_secret(&cred.secret_enc)?;
        let now = self.now();
        let mut cursor = link.order_sync_cursor;
        let (mut reported, mut created, mut updated, mut skipped) = (0i64, 0i64, 0i64, 0i64);
        for _ in 0..20 {
            let rows = self.repo().list_local_orders_after(cursor, 100).await?;
            if rows.is_empty() {
                break;
            }
            let items = self.order_items_for(link_id, &rows).await?;
            let resp = hub_post_json_signed(
                &link.peer_base_url,
                "/api/hub/v1/orders/report",
                &cred.access_key,
                &secret,
                &json!({ "orders": items }),
            )
            .await?;
            created += resp.get("created").and_then(Value::as_i64).unwrap_or(0);
            updated += resp.get("updated").and_then(Value::as_i64).unwrap_or(0);
            skipped += resp.get("skipped").and_then(Value::as_i64).unwrap_or(0);
            reported += rows.len() as i64;
            cursor = rows.last().map(|r| r.order_id).unwrap_or(cursor);
            if rows.len() < 100 {
                break;
            }
        }
        // 存量变更重扫：上次上报后 1 天窗口内有状态推进的老订单（版本守卫去重）。
        if link.order_sync_time > 0 {
            let changed = self
                .repo()
                .list_local_orders_changed_since(
                    link.order_sync_time - 86_400,
                    link.order_sync_cursor,
                    200,
                )
                .await?;
            if !changed.is_empty() {
                let items = self.order_items_for(link_id, &changed).await?;
                let resp = hub_post_json_signed(
                    &link.peer_base_url,
                    "/api/hub/v1/orders/report",
                    &cred.access_key,
                    &secret,
                    &json!({ "orders": items }),
                )
                .await?;
                created += resp.get("created").and_then(Value::as_i64).unwrap_or(0);
                updated += resp.get("updated").and_then(Value::as_i64).unwrap_or(0);
                skipped += resp.get("skipped").and_then(Value::as_i64).unwrap_or(0);
                reported += changed.len() as i64;
            }
        }
        self.repo()
            .update_link_order_cursor(link_id, cursor, now, now)
            .await?;
        tracing::info!(
            "联邦订单上报完成: link={link_id}, reported={reported}, created={created}, updated={updated}, skipped={skipped}"
        );
        Ok(json!({
            "reported": reported,
            "created": created,
            "updated": updated,
            "skipped": skipped,
            "cursor": cursor,
        }))
    }

    /// 本地订单扫描行 → 上行条目（买家全局 ID 经本地映射带上，未关联为空）。
    async fn order_items_for(
        &self,
        link_id: i32,
        rows: &[LocalOrderRow],
    ) -> Result<Vec<OrderReportItem>> {
        let mut items = Vec::with_capacity(rows.len());
        for r in rows {
            let gid = self
                .repo()
                .find_member_map_by_user(link_id, r.user_id)
                .await?
                .map(|m| m.global_member_id)
                .unwrap_or_default();
            items.push(OrderReportItem {
                remote_order_sn: r.order_sn.clone(),
                remote_shop_id: r.shop_id,
                remote_shop_name: r.shop_name.clone(),
                remote_user_id: r.user_id,
                global_member_id: gid,
                order_amount: r.total_amount,
                paid_amount: r.paid_amount,
                order_status: r.order_status,
                pay_status: r.pay_status,
                item_count: r.item_count,
                order_time: r.add_time,
                pay_time: r.pay_time,
                status_version: i64::from(r.version_time),
            });
        }
        Ok(items)
    }

    /// 管理端：订单上行汇总列表（中枢侧，订单模块闸）。
    pub async fn list_order_summaries(
        &self,
        q: &HubOrderSummaryListQuery,
    ) -> Result<PageResult<HubOrderSummaryVO>> {
        self.gate_module(MODULE_ORDER, MSG_ORDER_MODULE_OFF).await?;
        let (rows, total) = self.repo().list_order_summaries(q).await?;
        let list = rows.iter().map(HubOrderSummaryVO::from).collect();
        let page = PageQuery {
            page: q.page.unwrap_or(1),
            page_size: q.page_size.unwrap_or(20),
        };
        Ok(PageResult::new(total.max(0) as u64, list, &page))
    }

}
