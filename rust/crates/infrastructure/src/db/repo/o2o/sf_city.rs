//! 顺丰同城配送仓储（carrier_type=3）：店铺级配置 `shop_sf_delivery_config`
//! 与派送单 `delivery_order.sf_*` 列的读写。原版有 v5.8.67
//! （字段照 v6 迁移 V20261202_1139；本仓迁移 047 占位号）。
//!
//! 回调落库带 SQL 幂等守卫：终态不回退、非终态 push_time 单调，
//! 与 core `decide_callback` 纯判定双层兜底（并发重复回调只应用一次）。

use sqlx::PgPool;

use nextrade_core::entities::o2o::ShopSfDeliveryConfig;
use nextrade_core::{Error, Result};

const CONFIG_COLS: &str = "shop_sf_delivery_config_id, shop_id, enabled, sf_shop_id, \
    sf_shop_name, sf_shop_type, product_type, bind_status, bind_remark, bind_time, \
    out_shop_id, submitted_shop_name, submitted_city_name, submitted_address, \
    submitted_longitude, submitted_latitude, submitted_contact_name, \
    submitted_contact_phone, change_status, change_time, change_payload, \
    create_time, update_time, is_delete";

/// 派送单顺丰相关投影（呼叫/取消/查状态/回调共用）。
#[derive(Debug, Clone, Default, sqlx::FromRow)]
pub struct SfDeliveryRow {
    pub delivery_order_id: i32,
    pub delivery_order_sn: String,
    pub order_id: i32,
    pub order_sn: String,
    pub shop_id: i32,
    pub status: i32,
    pub carrier_type: i32,
    pub consignee: String,
    pub mobile: String,
    pub address: String,
    pub region_names: Option<String>,
    pub latitude: Option<rust_decimal::Decimal>,
    pub longitude: Option<rust_decimal::Decimal>,
    pub pickup_address: Option<String>,
    pub pickup_phone: Option<String>,
    pub pickup_latitude: Option<rust_decimal::Decimal>,
    pub pickup_longitude: Option<rust_decimal::Decimal>,
    pub order_amount: rust_decimal::Decimal,
    pub buyer_note: Option<String>,
    pub sf_order_id: Option<String>,
    pub sf_bill_id: Option<String>,
    pub sf_status: Option<i32>,
    pub sf_fee: Option<rust_decimal::Decimal>,
    pub sf_distance: Option<i32>,
    pub sf_push_time: Option<i64>,
    pub sf_call_state: Option<i32>,
}

const DELIVERY_COLS: &str = "delivery_order_id, delivery_order_sn, order_id, order_sn, \
    shop_id, status, carrier_type, consignee, mobile, address, region_names, latitude, \
    longitude, pickup_address, pickup_phone, pickup_latitude, pickup_longitude, \
    order_amount, buyer_note, sf_order_id, sf_bill_id, sf_status, sf_fee, sf_distance, \
    sf_push_time, sf_call_state";

/// 回调应用参数（服务层由顺丰推送报文解析后传入）。
#[derive(Debug, Clone, Default)]
pub struct SfCallbackApply {
    pub sf_order_id: String,
    pub sf_status: i32,
    pub push_time: i64,
    pub sf_bill_id: Option<String>,
    pub sf_fee: Option<rust_decimal::Decimal>,
    pub sf_distance: Option<i32>,
    pub sf_cancel_code: Option<i32>,
    pub sf_cancel_reason: Option<String>,
    pub sf_ex_id: Option<i32>,
    pub sf_ex_content: Option<String>,
    pub sf_order_ver: Option<i32>,
    /// 本地派送单目标状态（None=不推进，如异常码）。
    pub local_status: Option<i32>,
    pub is_terminal: bool,
}

/// 仓储（持有连接池）。
#[derive(Clone)]
pub struct SfCityRepository {
    pool: PgPool,
}

impl SfCityRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// 店铺顺丰配置（按 shop_id 唯一；无行返回 None）。
    pub async fn find_shop_config(
        &self,
        shop_id: i32,
    ) -> Result<Option<ShopSfDeliveryConfig>> {
        sqlx::query_as::<_, ShopSfDeliveryConfig>(&format!(
            "SELECT {CONFIG_COLS} FROM shop_sf_delivery_config \
             WHERE shop_id = $1 AND is_delete = 0 LIMIT 1"
        ))
        .bind(shop_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 保存店铺顺丰配置（upsert by shop_id 唯一索引）。
    pub async fn save_shop_config(&self, cfg: &ShopSfDeliveryConfig) -> Result<()> {
        sqlx::query(
            "INSERT INTO shop_sf_delivery_config (shop_id, enabled, sf_shop_id, sf_shop_name, \
             sf_shop_type, product_type, bind_status, bind_remark, bind_time, out_shop_id, \
             submitted_shop_name, submitted_city_name, submitted_address, submitted_longitude, \
             submitted_latitude, submitted_contact_name, submitted_contact_phone, \
             create_time, update_time, is_delete) \
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$18,0) \
             ON CONFLICT (shop_id) WHERE is_delete = 0 DO UPDATE SET \
             enabled = EXCLUDED.enabled, sf_shop_id = EXCLUDED.sf_shop_id, \
             sf_shop_name = EXCLUDED.sf_shop_name, sf_shop_type = EXCLUDED.sf_shop_type, \
             product_type = EXCLUDED.product_type, bind_status = EXCLUDED.bind_status, \
             bind_remark = EXCLUDED.bind_remark, \
             bind_time = COALESCE(EXCLUDED.bind_time, shop_sf_delivery_config.bind_time), \
             out_shop_id = EXCLUDED.out_shop_id, \
             submitted_shop_name = EXCLUDED.submitted_shop_name, \
             submitted_city_name = EXCLUDED.submitted_city_name, \
             submitted_address = EXCLUDED.submitted_address, \
             submitted_longitude = EXCLUDED.submitted_longitude, \
             submitted_latitude = EXCLUDED.submitted_latitude, \
             submitted_contact_name = EXCLUDED.submitted_contact_name, \
             submitted_contact_phone = EXCLUDED.submitted_contact_phone, \
             update_time = EXCLUDED.update_time",
        )
        .bind(cfg.shop_id)
        .bind(cfg.enabled)
        .bind(&cfg.sf_shop_id)
        .bind(&cfg.sf_shop_name)
        .bind(cfg.sf_shop_type)
        .bind(cfg.product_type)
        .bind(cfg.bind_status)
        .bind(&cfg.bind_remark)
        .bind(cfg.bind_time)
        .bind(&cfg.out_shop_id)
        .bind(&cfg.submitted_shop_name)
        .bind(&cfg.submitted_city_name)
        .bind(&cfg.submitted_address)
        .bind(&cfg.submitted_longitude)
        .bind(&cfg.submitted_latitude)
        .bind(&cfg.submitted_contact_name)
        .bind(&cfg.submitted_contact_phone)
        .bind(cfg.update_time)
        .execute(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(())
    }

    /// 按派送单 ID 读顺丰投影。
    pub async fn find_delivery(&self, delivery_order_id: i32) -> Result<Option<SfDeliveryRow>> {
        sqlx::query_as::<_, SfDeliveryRow>(&format!(
            "SELECT {DELIVERY_COLS} FROM delivery_order \
             WHERE delivery_order_id = $1 AND is_delete = 0 LIMIT 1"
        ))
        .bind(delivery_order_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 按商城订单解析 type=1 派送单投影。
    pub async fn find_delivery_by_order_id(
        &self,
        order_id: i32,
    ) -> Result<Option<SfDeliveryRow>> {
        sqlx::query_as::<_, SfDeliveryRow>(&format!(
            "SELECT {DELIVERY_COLS} FROM delivery_order \
             WHERE order_id = $1 AND type = 1 AND is_delete = 0 \
             ORDER BY delivery_order_id DESC LIMIT 1"
        ))
        .bind(order_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 按顺丰订单号读投影（回调定位）。
    pub async fn find_delivery_by_sf_order_id(
        &self,
        sf_order_id: &str,
    ) -> Result<Option<SfDeliveryRow>> {
        sqlx::query_as::<_, SfDeliveryRow>(&format!(
            "SELECT {DELIVERY_COLS} FROM delivery_order \
             WHERE sf_order_id = $1 AND is_delete = 0 LIMIT 1"
        ))
        .bind(sf_order_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(map_err)
    }

    /// 发单预留：carrier_type 置 3、sf_call_state=1 发单中、记录尝试店铺。
    /// 守卫：已受理（sf_call_state=2 且 sf_order_id 非空）不重复发单，返回 false。
    pub async fn reserve_call(
        &self,
        delivery_order_id: i32,
        sf_shop_id: &str,
        now: i64,
    ) -> Result<bool> {
        let res = sqlx::query(
            "UPDATE delivery_order SET carrier_type = 3, sf_call_state = 1, \
             sf_call_time = $3, sf_attempt_shop_id = $2, update_time = $3::int \
             WHERE delivery_order_id = $1 AND is_delete = 0 \
             AND NOT (COALESCE(sf_call_state, 0) = 2 AND COALESCE(sf_order_id, '') <> '')",
        )
        .bind(delivery_order_id)
        .bind(sf_shop_id)
        .bind(now)
        .execute(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(res.rows_affected() > 0)
    }

    /// 发单受理落库：顺丰单号/运单号/费用/距离，sf_call_state=2，清预留时间。
    pub async fn mark_accepted(
        &self,
        delivery_order_id: i32,
        sf_order_id: &str,
        sf_bill_id: Option<&str>,
        sf_status: Option<i32>,
        sf_fee: Option<rust_decimal::Decimal>,
        sf_distance: Option<i32>,
        now: i64,
    ) -> Result<()> {
        sqlx::query(
            "UPDATE delivery_order SET sf_order_id = $2, \
             sf_bill_id = COALESCE($3, sf_bill_id), sf_status = COALESCE($4, sf_status), \
             sf_fee = COALESCE($5, sf_fee), sf_distance = COALESCE($6, sf_distance), \
             sf_call_state = 2, sf_call_time = NULL, update_time = $7::int \
             WHERE delivery_order_id = $1 AND is_delete = 0",
        )
        .bind(delivery_order_id)
        .bind(sf_order_id)
        .bind(sf_bill_id)
        .bind(sf_status)
        .bind(sf_fee)
        .bind(sf_distance)
        .bind(now)
        .execute(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(())
    }

    /// 发单失败回滚预留：sf_call_state 回 0（carrier_type 保留 3 供重试/排查，
    /// 商家可改自送——转自送座位不在本线范围，见 REPORT 未做项）。
    pub async fn release_call(&self, delivery_order_id: i32, now: i64) -> Result<()> {
        sqlx::query(
            "UPDATE delivery_order SET sf_call_state = 0, sf_call_time = NULL, \
             update_time = $2::int WHERE delivery_order_id = $1 AND is_delete = 0 \
             AND COALESCE(sf_call_state, 0) = 1",
        )
        .bind(delivery_order_id)
        .bind(now)
        .execute(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(())
    }

    /// 本地取消落库（顺丰取消接口成功后）：sf_call_state=3 + 取消原因，
    /// 本地派送单状态置 50 已取消（未完成时）。
    pub async fn mark_cancelled(
        &self,
        delivery_order_id: i32,
        cancel_code: Option<i32>,
        cancel_reason: Option<&str>,
        now: i64,
    ) -> Result<()> {
        sqlx::query(
            "UPDATE delivery_order SET sf_call_state = 3, sf_status = 7, \
             sf_cancel_code = COALESCE($2, sf_cancel_code), \
             sf_cancel_reason = COALESCE($3, sf_cancel_reason), \
             status = CASE WHEN status = 40 THEN status ELSE 50 END, \
             cancel_time = $4::int, update_time = $4::int \
             WHERE delivery_order_id = $1 AND is_delete = 0",
        )
        .bind(delivery_order_id)
        .bind(cancel_code)
        .bind(cancel_reason)
        .bind(now)
        .execute(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(())
    }

    /// 回调应用（SQL 幂等守卫）：已终态不应用；非终态要求 push_time
    /// 严格大于已应用值。返回是否实际应用（false=重复/过期，仍应答成功）。
    pub async fn apply_callback(&self, a: &SfCallbackApply, now: i64) -> Result<bool> {
        let res = sqlx::query(
            "UPDATE delivery_order SET sf_status = $2, \
             sf_bill_id = COALESCE($4, sf_bill_id), sf_fee = COALESCE($5, sf_fee), \
             sf_distance = COALESCE($6, sf_distance), \
             sf_cancel_code = COALESCE($7, sf_cancel_code), \
             sf_cancel_reason = COALESCE($8, sf_cancel_reason), \
             sf_ex_id = COALESCE($9, sf_ex_id), \
             sf_ex_content = COALESCE($10, sf_ex_content), \
             sf_order_ver = COALESCE($11, sf_order_ver), \
             sf_push_time = CASE WHEN $13 THEN sf_push_time ELSE $3 END, \
             sf_call_state = CASE WHEN $2 = 7 THEN 3 ELSE sf_call_state END, \
             status = COALESCE($12, status), \
             complete_time = CASE WHEN $12 = 40 AND complete_time IS NULL THEN $14::int \
                                  ELSE complete_time END, \
             cancel_time = CASE WHEN $12 = 50 AND cancel_time IS NULL THEN $14::int \
                                ELSE cancel_time END, \
             update_time = $14::int \
             WHERE sf_order_id = $1 AND is_delete = 0 \
             AND COALESCE(sf_status, 0) NOT IN (6, 7) \
             AND ($13 OR COALESCE(sf_push_time, 0) < $3)",
        )
        .bind(&a.sf_order_id)
        .bind(a.sf_status)
        .bind(a.push_time)
        .bind(&a.sf_bill_id)
        .bind(a.sf_fee)
        .bind(a.sf_distance)
        .bind(a.sf_cancel_code)
        .bind(&a.sf_cancel_reason)
        .bind(a.sf_ex_id)
        .bind(&a.sf_ex_content)
        .bind(a.sf_order_ver)
        .bind(a.local_status)
        .bind(a.is_terminal)
        .bind(now)
        .execute(&self.pool)
        .await
        .map_err(map_err)?;
        Ok(res.rows_affected() > 0)
    }
}

fn map_err(e: sqlx::Error) -> Error {
    Error::Database(e.to_string())
}
