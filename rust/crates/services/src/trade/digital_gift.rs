//! 数字交付按根订单封存。查看、转赠和领取均由数据库决定唯一结果。
use super::{gift_order::GiftOrderService, order::OrderService};
use crate::catalog::product_delivery::ProductDeliveryService;
use nextrade_common::utils;
use nextrade_core::{Error, Result};
use serde_json::{json, Value};

fn db(e: sqlx::Error) -> Error {
    Error::Database(e.to_string())
}

impl GiftOrderService {
    pub(super) async fn is_digital_gift(&self, id: i32) -> Result<bool> {
        sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM order_digital_access WHERE order_id=$1 AND mode='gift')",
        )
        .bind(id)
        .fetch_one(&self.repos.pool)
        .await
        .map_err(db)
    }

    pub async fn digital_decision(
        &self,
        orders: &OrderService,
        id: i32,
        uid: i32,
        share: bool,
        message: &str,
    ) -> Result<Value> {
        let (order, _) = orders.detail(id, Some(uid)).await?;
        let access = order
            .digital_access
            .ok_or_else(|| Error::biz_msg("该订单不支持虚拟礼物"))?;
        if access["paid"] != true {
            return Err(Error::biz_msg("请先完成付款"));
        }
        let root = access["rootId"]
            .as_i64()
            .ok_or_else(|| Error::biz_msg("订单不存在"))? as i32;
        if share && access["mode"] == "gift" {
            let result = self.regenerate_share_token(root, uid).await?;
            return Ok(json!({"token": result.token}));
        }
        if !share && access["ready"] != true {
            return Err(Error::biz_msg("商品尚未交付，请稍后查看"));
        }
        if message.chars().count() > 200 {
            return Err(Error::biz_msg("赠言不能超过200字"));
        }
        let days = if share {
            self.settings().await.claim_expire_days
        } else {
            0
        };
        let mut tx = self.repos.pool.begin().await.map_err(db)?;
        let sn: Option<String> = sqlx::query_scalar(
            r#"UPDATE order_digital_access d SET mode=$1
            FROM "order" o WHERE d.order_id=$2 AND d.mode='sealed' AND o.order_id=d.order_id
            AND o.user_id=$3 AND NOT EXISTS (SELECT 1 FROM "order" u
            WHERE (u.order_id=$2 OR u.parent_order_id=$2) AND u.is_valid=1
            AND (u.pay_status<>2 OR u.order_status NOT IN (1,2,5) OR u.is_del<>0))
            RETURNING o.order_sn"#,
        )
        .bind(if share { "gift" } else { "opened" })
        .bind(root)
        .bind(uid)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db)?;
        let sn = sn.ok_or_else(|| Error::biz_msg("订单已查看、已转赠或状态已改变，请刷新"))?;
        let result = if share {
            let now = utils::now_seconds() as i32;
            let token = Self::insert_in_tx(&mut tx, root, &sn, uid, message, now).await?;
            sqlx::query("UPDATE order_gift SET gift_status=1, expire_time=$1 WHERE order_id=$2")
                .bind(now + days * 86400)
                .bind(root)
                .execute(&mut *tx)
                .await
                .map_err(db)?;
            json!({"token":token})
        } else {
            json!({"opened":true})
        };
        tx.commit().await.map_err(db)?;
        Ok(result)
    }

    // 首次领取必须持有分享令牌。之后仅原领取账号或原链接与游客凭证的组合可提取。
    pub async fn digital_receipt(
        &self,
        orders: &OrderService,
        token: &str,
        received_id: Option<i32>,
        uid: Option<i32>,
        guest: Option<(String, Vec<u8>)>,
        buyer_session: Option<i32>,
    ) -> Result<Value> {
        let uid = uid.unwrap_or(0);
        if uid == 0 && guest.is_none() {
            return Err(Error::biz_msg("请登录或填写提取信息"));
        }
        if token.trim().is_empty() == received_id.is_none() {
            return Err(Error::biz_msg("请选择一份礼物"));
        }
        let token_hash = utils::sha256_hex(token.trim());
        let mut tx = self.repos.pool.begin().await.map_err(db)?;
        type ClaimRow = (i32, i32, i16, i32, i32, Option<String>, Option<Vec<u8>>);
        let row: Option<ClaimRow> = sqlx::query_as(r#"
            SELECT g.order_id,g.buyer_user_id,g.gift_status,g.claim_user_id,g.expire_time,d.recipient_contact,d.recipient_hash
            FROM order_gift g JOIN order_digital_access d ON d.order_id=g.order_id
            WHERE d.mode='gift' AND (g.token_hash=$1 OR ($2>0 AND g.order_id=$3 AND g.gift_status=2 AND g.claim_user_id=$2))
            FOR UPDATE OF g,d"#)
            .bind(&token_hash).bind(uid).bind(received_id).fetch_optional(&mut *tx).await.map_err(db)?;
        let (root, buyer, status, claimer, expiry, contact, hash) =
            row.ok_or_else(|| Error::biz_msg("领取链接无效或已更新"))?;
        if uid == buyer || buyer_session == Some(buyer) {
            return Err(Error::biz_msg("不能领取自己送出的礼物"));
        }
        let now = utils::now_seconds() as i32;
        match status {
            1 if expiry >= now => {
                if uid > 0 {
                    let same: bool = sqlx::query_scalar(
                        r#"SELECT EXISTS(
                        SELECT 1 FROM guest_order_access a JOIN "user" u ON u.user_id=$2
                        WHERE a.order_id=$1 AND (a.contact=u.mobile OR a.contact=lower(u.email)))"#,
                    )
                    .bind(root)
                    .bind(uid)
                    .fetch_one(&mut *tx)
                    .await
                    .map_err(db)?;
                    if same {
                        return Err(Error::biz_msg("不能领取自己送出的礼物"));
                    }
                }
                if let Some((c, h)) = &guest {
                    let same: bool = sqlx::query_scalar(r#"SELECT EXISTS(SELECT 1 FROM guest_order_access WHERE order_id=$1 AND contact=$2)
                        OR EXISTS(SELECT 1 FROM "user" WHERE user_id=$3 AND (mobile=$2 OR lower(email)=$2))"#)
                        .bind(root).bind(c).bind(buyer).fetch_one(&mut *tx).await.map_err(db)?;
                    if same {
                        return Err(Error::biz_msg("请使用收礼人自己的联系方式"));
                    }
                    sqlx::query("UPDATE order_digital_access SET recipient_contact=$1,recipient_hash=$2 WHERE order_id=$3")
                        .bind(c).bind(h).bind(root).execute(&mut *tx).await.map_err(db)?;
                }
                let updated = sqlx::query(r#"UPDATE order_gift SET gift_status=2,claim_user_id=$1,claim_time=$2,update_time=$2
                    WHERE order_id=$3 AND gift_status=1 AND token_hash=$4 AND expire_time >= $2
                    AND EXISTS(SELECT 1 FROM "order" WHERE (order_id=$3 OR parent_order_id=$3)
                    AND is_valid=1 AND pay_status=2 AND order_status IN (1,2,5))"#)
                    .bind(uid).bind(now).bind(root).bind(token_hash).execute(&mut *tx).await.map_err(db)?;
                if updated.rows_affected() != 1 {
                    return Err(Error::biz_msg("当前不可领取"));
                }
            }
            2 if uid > 0 && uid == claimer => (),
            2 if uid == 0 && claimer == 0 && contact.zip(hash) == guest => (),
            2 => return Err(Error::biz_msg("礼物已领取，请使用原账号或原提取信息")),
            _ => return Err(Error::biz_msg("礼物未付款、已过期或已关闭")),
        }
        tx.commit().await.map_err(db)?;
        let mut result = Vec::new();
        let delivery = ProductDeliveryService::new(self.repos.clone());
        for id in self.fulfillment_units(root).await? {
            let (vo, _) = orders.detail_inner(id, Some(buyer), true).await?;
            if vo.pay_status != 2 || !matches!(vo.order_status, 1 | 2 | 5) {
                continue;
            }
            let upstream =
                crate::catalog::upstream_source::UpstreamSourceService::new(self.repos.clone())
                    .delivery_contents(buyer, id)
                    .await?;
            for item in vo.items {
                let row = upstream
                    .iter()
                    .find(|row| item["itemId"] == row.order_item_id);
                let mut files = Vec::new();
                for file in item["deliveryFiles"].as_array().into_iter().flatten() {
                    if let Some(fid) = file["fileId"].as_i64() {
                        let grant = delivery.gift_download(buyer, id, fid as i32).await?;
                        files.push(json!({"fileName":grant.file_name,"url":grant.download_url}));
                    }
                }
                result.push(
                    json!({"productName":item["productName"],"virtualSample":item["virtualSample"],
                    "eCard":item["eCard"],"files":files,
                    "contents":row.map(|r| &r.items),"resultText":row.map(|r| &r.result_text),
                    "fulfillUrl":row.map(|r| &r.fulfill_url)}),
                );
            }
        }
        Ok(json!(result))
    }
}
