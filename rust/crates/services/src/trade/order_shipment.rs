//! 多包裹一单多运单（C-MID-B，cap-part2 E6）。
//!
//! 原版有：v6 `order_shipment` / `order_shipment_item` 包裹表 +
//! `OrderShipmentServiceImpl#createShipment/ensureLegacyShipment/listByOrderId`
//! （一单多包裹/多运单、包裹内商品数量、历史订单回填包裹）。
//!
//! 我方口径（与既有拆单衔接，明示差异）：
//! - 部分发货仍走既有拆单（未发商品拆待发货子单，资金/售后口径不变），
//!   每次 `deliver` 成功在本单落一条包裹；拆单家族（父单 + 子单）的
//!   包裹在详情/买家物流面聚合展示，等价「一单多包裹」视图。
//! - 已发货订单可追加包裹（分箱多运单）：`add_parcel` 在同一订单上
//!   新增包裹，累计包裹数量不得超过订单商品数量，不改订单状态。
//! - 包裹优先、旧快照回落：家族内无任何包裹行时，已发货订单按订单
//!   物流快照（tracking_no/logistics_name/shipping_time）合成一条
//!   `legacy=true, source=9` 包裹展示，存量订单不迁移、不回填写库。
//! - 微信发货上报衔接：[`OrderShipmentService::wechat_shipping_parcels`]
//!   按包裹优先取数（无包裹回落快照），供 r4 微信发货上报线消费，
//!   替代其「包裹 = 订单物流快照一单一条」的暂行口径。
//!
//! 表未迁移时读面回落快照、写面报错提示先跑迁移，不静默假成功。

use std::collections::HashMap;
use std::sync::Arc;

use nextrade_core::models::trade::order_admin::{OrderShipmentItemVO, OrderShipmentVO};
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;
use serde::Deserialize;

pub const STATUS_ACTIVE: i32 = 1;
pub const STATUS_REVOKED: i32 = 0;
pub const SOURCE_MANUAL: i32 = 1;
pub const SOURCE_BATCH: i32 = 2;
pub const SOURCE_SYSTEM: i32 = 3;
pub const SOURCE_LEGACY: i32 = 9;

/// 发货建包裹入参（deliver 主链调用；items 为本次发货明细快照）。
#[derive(Debug, Clone, Default)]
pub struct ShipmentCreate {
    pub order_id: i32,
    pub shop_id: i32,
    pub shipping_method: i32,
    pub logistics_provider: i32,
    pub logistics_id: i32,
    pub logistics_name: String,
    pub tracking_no: String,
    pub bill_remark: String,
    pub shipping_time: i64,
    pub source: i32,
    pub operator_type: String,
    pub operator_id: i64,
    /// 幂等键（同订单同键返回既有包裹）；None 不去重（v6 同口径）。
    pub request_key: Option<String>,
    pub items: Vec<ShipmentItemCreate>,
}

#[derive(Debug, Clone, Default)]
pub struct ShipmentItemCreate {
    pub order_item_id: i32,
    pub product_id: i32,
    pub sku_id: i32,
    pub product_name: String,
    pub sku_data: Option<String>,
    pub quantity: i32,
}

/// 追加包裹入参（admin `POST /order/order/shipment/add`）。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AddParcelParam {
    pub order_id: Option<i32>,
    /// 1 快递 2 商家配送 3 无需配送 4 电子面单（缺省 1）。
    pub shipping_method: Option<i32>,
    pub logistics_id: Option<i32>,
    pub logistics_name: Option<String>,
    pub tracking_no: Option<String>,
    pub bill_remark: Option<String>,
    pub request_key: Option<String>,
    pub items: Vec<AddParcelItem>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AddParcelItem {
    pub item_id: Option<i32>,
    pub quantity: Option<i32>,
}

/// 微信发货上报取数形（r4 线消费）：一个包裹一条运单。
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct WechatParcel {
    pub order_id: i32,
    pub shipping_method: i32,
    pub logistics_id: i32,
    pub logistics_name: String,
    pub tracking_no: String,
    pub legacy: bool,
    /// 包裹内商品名（上报 item_desc 拼装用）。
    pub item_names: Vec<String>,
}

type ShipmentRow = (
    i64,
    i32,
    i32,
    i32,
    i32,
    i32,
    i32,
    i32,
    String,
    String,
    String,
    i64,
    i32,
);
const SHIPMENT_COLS: &str = "shipment_id, order_id, shop_id, shipment_no, status::int, \
shipping_method::int, logistics_provider::int, logistics_id, logistics_name, tracking_no, \
bill_remark, shipping_time, source::int";

pub struct OrderShipmentService {
    repos: Arc<Repositories>,
}

impl OrderShipmentService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    fn pool(&self) -> &sqlx::PgPool {
        &self.repos.pool
    }

    // ————————————————————— 写面 —————————————————————

    /// 发货建包裹（整单/部分发货均走此入口，deliver 成功后调用）。
    /// request_key 命中既有包裹时幂等返回其 id，不重复建。
    pub async fn create_shipment(&self, cmd: &ShipmentCreate) -> Result<i64> {
        if cmd.order_id <= 0 {
            return Err(Error::Validation("订单 ID不能为空".into()));
        }
        if cmd.items.iter().all(|i| i.quantity <= 0) {
            return Err(Error::Validation("请选择需要发货的商品及数量".into()));
        }
        let mut tx = self.pool().begin().await.map_err(db_err)?;
        if let Some(key) = cmd.request_key.as_deref().filter(|k| !k.trim().is_empty()) {
            let existing: Option<(i64,)> = sqlx::query_as(
                "SELECT shipment_id FROM order_shipment WHERE order_id = $1 AND request_key = $2",
            )
            .bind(cmd.order_id)
            .bind(key.trim())
            .fetch_optional(&mut *tx)
            .await
            .map_err(db_err)?;
            if let Some((id,)) = existing {
                return Ok(id);
            }
        }
        // 同订单包裹序号串行分配：行锁订单行防并发同号（唯一约束兜底）。
        let _ = sqlx::query("SELECT order_id FROM \"order\" WHERE order_id = $1 FOR UPDATE")
            .bind(cmd.order_id)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
        let next_no: (i32,) = sqlx::query_as(
            "SELECT COALESCE(MAX(shipment_no), 0) + 1 FROM order_shipment WHERE order_id = $1",
        )
        .bind(cmd.order_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(db_err)?;
        let now = now_secs();
        let row: (i64,) = sqlx::query_as(
            "INSERT INTO order_shipment (order_id, shop_id, shipment_no, request_key, status, \
shipping_method, logistics_provider, logistics_id, logistics_name, tracking_no, bill_remark, \
shipping_time, source, operator_type, operator_id, add_time, update_time) \
VALUES ($1,$2,$3,$4,1,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$15) RETURNING shipment_id",
        )
        .bind(cmd.order_id)
        .bind(cmd.shop_id)
        .bind(next_no.0)
        .bind(
            cmd.request_key
                .as_deref()
                .map(str::trim)
                .filter(|k| !k.is_empty()),
        )
        .bind(cmd.shipping_method as i16)
        .bind(cmd.logistics_provider as i16)
        .bind(cmd.logistics_id)
        .bind(&cmd.logistics_name)
        .bind(&cmd.tracking_no)
        .bind(&cmd.bill_remark)
        .bind(if cmd.shipping_time > 0 {
            cmd.shipping_time
        } else {
            now
        })
        .bind(if cmd.source > 0 {
            cmd.source
        } else {
            SOURCE_MANUAL
        } as i16)
        .bind(&cmd.operator_type)
        .bind(cmd.operator_id)
        .bind(now)
        .fetch_one(&mut *tx)
        .await
        .map_err(db_err)?;
        for item in cmd.items.iter().filter(|i| i.quantity > 0) {
            sqlx::query(
                "INSERT INTO order_shipment_item (shipment_id, order_id, order_item_id, \
product_id, sku_id, product_name, sku_data, quantity) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
            )
            .bind(row.0)
            .bind(cmd.order_id)
            .bind(item.order_item_id)
            .bind(item.product_id)
            .bind(item.sku_id)
            .bind(&item.product_name)
            .bind(&item.sku_data)
            .bind(item.quantity)
            .execute(&mut *tx)
            .await
            .map_err(db_err)?;
        }
        tx.commit().await.map_err(db_err)?;
        Ok(row.0)
    }

    /// 已发货订单追加包裹（一单多运单分箱补发）：不改订单状态/快照，
    /// 累计包裹数量（含本次）不得超过订单商品数量。
    pub async fn add_parcel(&self, param: &AddParcelParam, operator_id: i64) -> Result<i64> {
        let order_id = param
            .order_id
            .filter(|id| *id > 0)
            .ok_or_else(|| Error::Validation("订单 ID不能为空".into()))?;
        let order = self
            .order_snapshot(order_id)
            .await?
            .ok_or_else(|| Error::biz_msg("订单不存在"))?;
        // shipping_status: 0 待发货 1 已发货（部分发货拆单后本单为已发货）。
        if order.shipping_status != 1 && order.order_status != 2 && order.order_status != 5 {
            return Err(Error::biz_msg("订单尚未发货，不能追加包裹"));
        }
        let method = param.shipping_method.unwrap_or(1);
        if !(1..=4).contains(&method) {
            return Err(Error::Validation(format!("无效的配送方式: {method}")));
        }
        let tracking_no = param
            .tracking_no
            .as_deref()
            .map(str::trim)
            .unwrap_or_default()
            .to_string();
        if method == 1 && tracking_no.is_empty() {
            return Err(Error::biz_msg("物流快递单号不能为空"));
        }
        let wanted: HashMap<i32, i32> = param
            .items
            .iter()
            .filter_map(|i| i.item_id.zip(i.quantity))
            .filter(|(_, q)| *q > 0)
            .collect();
        if wanted.is_empty() {
            return Err(Error::Validation("请选择包裹内商品及数量".into()));
        }
        let items = self.order_items(order_id).await?;
        let shipped = self.parceled_quantities(order_id).await?;
        validate_parcel_quantities(&items, &shipped, &wanted)?;
        let logistics_id = param.logistics_id.unwrap_or(0);
        let logistics_name = match param
            .logistics_name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            Some(name) => name.to_string(),
            None if method == 2 => "商家配送".to_string(),
            None if method == 3 => "无需配送".to_string(),
            None if logistics_id > 0 => self
                .repos
                .trade
                .order_admin
                .find_company_name(logistics_id)
                .await?
                .unwrap_or_default(),
            None => String::new(),
        };
        if method == 1 && logistics_name.is_empty() {
            return Err(Error::biz_msg("物流公司不能为空"));
        }
        let item_map: HashMap<i32, &OrderItemSnap> =
            items.iter().map(|i| (i.item_id, i)).collect();
        self.create_shipment(&ShipmentCreate {
            order_id,
            shop_id: order.shop_id,
            shipping_method: method,
            logistics_provider: order.logistics_provider,
            logistics_id,
            logistics_name,
            tracking_no,
            bill_remark: param.bill_remark.clone().unwrap_or_default(),
            shipping_time: now_secs(),
            source: SOURCE_MANUAL,
            operator_type: "admin".to_string(),
            operator_id,
            request_key: param.request_key.clone(),
            items: wanted
                .iter()
                .map(|(item_id, qty)| {
                    let snap = item_map[item_id];
                    ShipmentItemCreate {
                        order_item_id: *item_id,
                        product_id: snap.product_id,
                        sku_id: snap.sku_id,
                        product_name: snap.product_name.clone(),
                        sku_data: snap.sku_data.clone(),
                        quantity: *qty,
                    }
                })
                .collect(),
        })
        .await
    }

    /// 撤回单个包裹（status 1→0，展示面不再出现；订单快照不动）。
    pub async fn revoke_parcel(&self, shipment_id: i64) -> Result<()> {
        let done = sqlx::query(
            "UPDATE order_shipment SET status = 0, update_time = $2 \
WHERE shipment_id = $1 AND status = 1",
        )
        .bind(shipment_id)
        .bind(now_secs())
        .execute(self.pool())
        .await
        .map_err(db_err)?;
        if done.rows_affected() == 0 {
            return Err(Error::biz_msg("包裹不存在或已撤回"));
        }
        Ok(())
    }

    /// 撤回订单全部有效包裹（取消发货衔接，v6 revokeAll 对位）。
    /// 表未迁移时静默跳过（无包裹可撤），不挡取消发货主链。
    pub async fn revoke_all(&self, order_id: i32) {
        let _ = sqlx::query(
            "UPDATE order_shipment SET status = 0, update_time = $2 \
WHERE order_id = $1 AND status = 1",
        )
        .bind(order_id)
        .bind(now_secs())
        .execute(self.pool())
        .await;
    }

    // ————————————————————— 读面 —————————————————————

    /// 家族包裹列表：本单 + 部分发货拆单子单（本单为子单时含父单与兄弟单），
    /// 包裹优先；家族内无包裹行时已发货订单按快照合成 legacy 包裹回落。
    pub async fn list_family(&self, order_id: i32) -> Result<Vec<OrderShipmentVO>> {
        let Some(order) = self.order_snapshot(order_id).await? else {
            return Ok(Vec::new());
        };
        let root = order.parent_order_id.filter(|p| *p > 0).unwrap_or(order_id);
        let family = self.family_order_ids(root).await?;
        let parcels = self.list_by_orders(&family).await;
        if !parcels.is_empty() {
            return Ok(parcels);
        }
        // 旧快照回落：家族内每张已发货订单合成一条 legacy 包裹。
        let mut out = Vec::new();
        for fid in &family {
            if let Some(snap) = self.order_snapshot(*fid).await? {
                if let Some(vo) = legacy_parcel(&snap) {
                    out.push(vo);
                }
            }
        }
        Ok(out)
    }

    /// 买家面：仅本人订单家族包裹（非本人返回空，不泄漏存在性）。
    pub async fn list_for_buyer(&self, user_id: i32, order_id: i32) -> Result<Vec<OrderShipmentVO>> {
        let owner: Option<(i32,)> =
            sqlx::query_as("SELECT user_id FROM \"order\" WHERE order_id = $1")
                .bind(order_id)
                .fetch_optional(self.pool())
                .await
                .map_err(db_err)?;
        match owner {
            Some((uid,)) if uid == user_id => self.list_family(order_id).await,
            _ => Ok(Vec::new()),
        }
    }

    /// 微信发货上报取数：包裹优先（家族有效包裹逐条），无包裹回落
    /// 订单快照一条。r4 上报线以此替代订单快照聚合。
    pub async fn wechat_shipping_parcels(&self, order_id: i32) -> Vec<WechatParcel> {
        self.list_family(order_id)
            .await
            .unwrap_or_default()
            .into_iter()
            .map(|p| WechatParcel {
                order_id: p.order_id,
                shipping_method: p.shipping_method,
                logistics_id: p.logistics_id,
                logistics_name: p.logistics_name,
                tracking_no: p.tracking_no,
                legacy: p.legacy,
                item_names: p.items.into_iter().map(|i| i.product_name).collect(),
            })
            .collect()
    }

    async fn list_by_orders(&self, order_ids: &[i32]) -> Vec<OrderShipmentVO> {
        if order_ids.is_empty() {
            return Vec::new();
        }
        // 表未迁移时返回空，读面走快照回落（部署先 SQL 后后端仍为硬要求）。
        let rows: Vec<ShipmentRow> = match sqlx::query_as(&format!(
            "SELECT {SHIPMENT_COLS} FROM order_shipment \
WHERE order_id = ANY($1) AND status = 1 ORDER BY order_id, shipment_no, shipment_id"
        ))
        .bind(order_ids)
        .fetch_all(self.pool())
        .await
        {
            Ok(rows) => rows,
            Err(e) => {
                tracing::warn!("order_shipment 读取失败（表未迁移？）: {e}");
                return Vec::new();
            }
        };
        let mut out: Vec<OrderShipmentVO> = rows.into_iter().map(vo_of).collect();
        if out.is_empty() {
            return out;
        }
        let shipment_ids: Vec<i64> = out.iter().map(|p| p.shipment_id).collect();
        let item_rows: Vec<(i64, i32, i32, i32, String, i32)> = sqlx::query_as(
            "SELECT shipment_id, order_item_id, product_id, sku_id, product_name, quantity \
FROM order_shipment_item WHERE shipment_id = ANY($1) ORDER BY id",
        )
        .bind(&shipment_ids)
        .fetch_all(self.pool())
        .await
        .unwrap_or_default();
        let mut by_shipment: HashMap<i64, Vec<OrderShipmentItemVO>> = HashMap::new();
        for (sid, item_id, product_id, sku_id, name, qty) in item_rows {
            by_shipment.entry(sid).or_default().push(OrderShipmentItemVO {
                order_item_id: item_id,
                product_id,
                sku_id,
                product_name: name,
                quantity: qty,
            });
        }
        for parcel in &mut out {
            parcel.items = by_shipment.remove(&parcel.shipment_id).unwrap_or_default();
        }
        out
    }

    async fn family_order_ids(&self, root: i32) -> Result<Vec<i32>> {
        let rows: Vec<(i32,)> = sqlx::query_as(
            "SELECT order_id FROM \"order\" WHERE order_id = $1 OR parent_order_id = $1 \
ORDER BY order_id",
        )
        .bind(root)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        Ok(rows.into_iter().map(|r| r.0).collect())
    }

    /// 订单物流快照行（包裹回落与追加校验用）。
    async fn order_snapshot(&self, order_id: i32) -> Result<Option<OrderSnap>> {
        let row: Option<(
            i32,
            Option<i32>,
            i32,
            i32,
            i32,
            i32,
            String,
            String,
            i32,
            i32,
            i32,
        )> = sqlx::query_as(
            "SELECT order_id, parent_order_id, shop_id, shipping_method, logistics_id, \
logistics_provider, logistics_name, tracking_no, order_status, shipping_status, shipping_time \
FROM \"order\" WHERE order_id = $1",
        )
        .bind(order_id)
        .fetch_optional(self.pool())
        .await
        .map_err(db_err)?;
        Ok(row.map(|r| OrderSnap {
            order_id: r.0,
            parent_order_id: r.1,
            shop_id: r.2,
            shipping_method: r.3,
            logistics_id: r.4,
            logistics_provider: r.5,
            logistics_name: r.6,
            tracking_no: r.7,
            order_status: r.8,
            shipping_status: r.9,
            shipping_time: r.10,
        }))
    }

    async fn order_items(&self, order_id: i32) -> Result<Vec<OrderItemSnap>> {
        let rows: Vec<(i32, i32, i32, String, Option<String>, i32)> = sqlx::query_as(
            "SELECT item_id, product_id, sku_id, product_name, sku_data, quantity \
FROM order_item WHERE order_id = $1 ORDER BY item_id",
        )
        .bind(order_id)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        Ok(rows
            .into_iter()
            .map(|r| OrderItemSnap {
                item_id: r.0,
                product_id: r.1,
                sku_id: r.2,
                product_name: r.3,
                sku_data: r.4,
                quantity: r.5,
            })
            .collect())
    }

    async fn parceled_quantities(&self, order_id: i32) -> Result<HashMap<i32, i32>> {
        let rows: Vec<(i32, i64)> = sqlx::query_as(
            "SELECT i.order_item_id, SUM(i.quantity)::bigint FROM order_shipment_item i \
JOIN order_shipment s ON s.shipment_id = i.shipment_id \
WHERE i.order_id = $1 AND s.status = 1 GROUP BY i.order_item_id",
        )
        .bind(order_id)
        .fetch_all(self.pool())
        .await
        .map_err(db_err)?;
        Ok(rows
            .into_iter()
            .map(|(id, qty)| (id, qty as i32))
            .collect())
    }
}

#[derive(Debug, Clone)]
struct OrderSnap {
    order_id: i32,
    parent_order_id: Option<i32>,
    shop_id: i32,
    shipping_method: i32,
    logistics_id: i32,
    logistics_provider: i32,
    logistics_name: String,
    tracking_no: String,
    order_status: i32,
    shipping_status: i32,
    shipping_time: i32,
}

#[derive(Debug, Clone)]
struct OrderItemSnap {
    item_id: i32,
    product_id: i32,
    sku_id: i32,
    product_name: String,
    sku_data: Option<String>,
    quantity: i32,
}

fn vo_of(row: ShipmentRow) -> OrderShipmentVO {
    OrderShipmentVO {
        shipment_id: row.0,
        order_id: row.1,
        shop_id: row.2,
        shipment_no: row.3,
        status: row.4,
        shipping_method: row.5,
        logistics_provider: row.6,
        logistics_id: row.7,
        logistics_name: row.8,
        tracking_no: row.9,
        bill_remark: row.10,
        shipping_time: row.11,
        source: row.12,
        legacy: false,
        items: Vec::new(),
    }
}

/// 存量快照合成包裹：已发货（shipping_status=1 或订单处理中/已完成）
/// 且有运单号或非快递配送方式时合成；未发货不合成。
fn legacy_parcel(snap: &OrderSnap) -> Option<OrderShipmentVO> {
    let shipped = snap.shipping_status == 1 || snap.order_status == 2 || snap.order_status == 5;
    if !shipped {
        return None;
    }
    if snap.tracking_no.trim().is_empty() && snap.shipping_method == 1 {
        return None;
    }
    Some(OrderShipmentVO {
        shipment_id: 0,
        order_id: snap.order_id,
        shop_id: snap.shop_id,
        shipment_no: 1,
        status: STATUS_ACTIVE,
        shipping_method: if snap.shipping_method > 0 {
            snap.shipping_method
        } else {
            1
        },
        logistics_provider: snap.logistics_provider,
        logistics_id: snap.logistics_id,
        logistics_name: snap.logistics_name.clone(),
        tracking_no: snap.tracking_no.clone(),
        bill_remark: String::new(),
        shipping_time: i64::from(snap.shipping_time),
        source: SOURCE_LEGACY,
        legacy: true,
        items: Vec::new(),
    })
}

/// 追加包裹数量校验：明细须属本单，累计包裹量不得超过购买量。
fn validate_parcel_quantities(
    items: &[OrderItemSnap],
    parceled: &HashMap<i32, i32>,
    wanted: &HashMap<i32, i32>,
) -> Result<()> {
    let by_id: HashMap<i32, &OrderItemSnap> = items.iter().map(|i| (i.item_id, i)).collect();
    for (item_id, qty) in wanted {
        let Some(item) = by_id.get(item_id) else {
            return Err(Error::biz_msg("包裹商品不属于该订单"));
        };
        let already = parceled.get(item_id).copied().unwrap_or(0);
        if already + qty > item.quantity {
            return Err(Error::biz_msg(format!(
                "包裹数量超过商品可发数量：{}（购买 {}，已入包裹 {}，本次 {}）",
                item.product_name, item.quantity, already, qty
            )));
        }
    }
    Ok(())
}

fn now_secs() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn db_err(e: sqlx::Error) -> Error {
    Error::Internal(e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snap(status: i32, shipping: i32, tracking: &str, method: i32) -> OrderSnap {
        OrderSnap {
            order_id: 7,
            parent_order_id: None,
            shop_id: 3,
            shipping_method: method,
            logistics_id: 9,
            logistics_provider: 1,
            logistics_name: "顺丰".into(),
            tracking_no: tracking.into(),
            order_status: status,
            shipping_status: shipping,
            shipping_time: 1_700_000_000,
        }
    }

    #[test]
    fn legacy_parcel_synthesizes_from_snapshot_when_shipped() {
        let vo = legacy_parcel(&snap(2, 1, "SF123", 1)).expect("已发货应合成");
        assert!(vo.legacy);
        assert_eq!(vo.source, SOURCE_LEGACY);
        assert_eq!(vo.shipment_id, 0);
        assert_eq!(vo.tracking_no, "SF123");
        assert_eq!(vo.shipping_time, 1_700_000_000);
    }

    #[test]
    fn legacy_parcel_skips_unshipped_and_no_tracking_express() {
        assert!(legacy_parcel(&snap(1, 0, "", 1)).is_none());
        assert!(legacy_parcel(&snap(2, 1, "", 1)).is_none());
        // 商家配送无运单号也合成（展示配送方式）。
        assert!(legacy_parcel(&snap(2, 1, "", 2)).is_some());
    }

    #[test]
    fn parcel_quantities_cumulative_cap() {
        let items = vec![OrderItemSnap {
            item_id: 1,
            product_id: 10,
            sku_id: 0,
            product_name: "电池".into(),
            sku_data: None,
            quantity: 5,
        }];
        let parceled = HashMap::from([(1, 3)]);
        assert!(validate_parcel_quantities(&items, &parceled, &HashMap::from([(1, 2)])).is_ok());
        assert!(validate_parcel_quantities(&items, &parceled, &HashMap::from([(1, 3)])).is_err());
        assert!(validate_parcel_quantities(&items, &parceled, &HashMap::from([(99, 1)])).is_err());
    }

    #[test]
    fn add_parcel_param_camel_case() {
        let p: AddParcelParam = serde_json::from_str(
            r#"{"orderId":7,"shippingMethod":1,"logisticsId":9,"trackingNo":"SF1","items":[{"itemId":1,"quantity":2}]}"#,
        )
        .unwrap();
        assert_eq!(p.order_id, Some(7));
        assert_eq!(p.items[0].quantity, Some(2));
    }
}
