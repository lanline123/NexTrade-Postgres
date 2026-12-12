//! 物流接口日志（C-LOW-1，原版有）。
//!
//! 对应 v6 `LogisticsApiLogService` / `logistics_api_log` 表：电子面单
//! 创建成功时由快递鸟（provider_type=1）/快递100（=2）落一行
//! （order_id/shipment_id/order_code/logistic_code/print_template），
//! `getOrderLogisticsApiLog(orderId[, shipmentId])` 取最新一条、无则
//! 抛「未查询到该数据!」。我方既有落库在
//! `trade::order_admin::deliver`（成功才写、add_time 写当前秒——v6
//! 两 provider 漏写 add_time，我方已修正不回退）与
//! `orderPrintBill` 最新一条查询；本模块补独立 admin 查询面：
//! 分页列表（订单/服务商/单号关键词筛选）+ 详情 + 按订单最新一条。
//! shipment_id 列由迁移 0XX 补齐（0=历史/未分包裹，v6 同口径；
//! 多包裹 E6 未落地前恒 0）。

use std::sync::Arc;

use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

/// 服务商文案（v6 provider_type：0 未知，1 快递鸟，2 快递100）。
#[must_use]
pub fn provider_label(provider_type: i32) -> &'static str {
    match provider_type {
        1 => "快递鸟",
        2 => "快递100",
        _ => "未知",
    }
}

/// admin 列表一行（print_template 列表不回传全文，只给有无标记；
/// 详情端点回传全文供面单排查）。
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogisticsApiLogRow {
    pub id: i32,
    pub order_id: Option<i32>,
    pub shipment_id: i64,
    pub provider_type: i32,
    pub provider_label: String,
    pub order_code: Option<String>,
    pub logistic_code: Option<String>,
    pub add_time: Option<i64>,
    pub has_print_template: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub print_template: Option<String>,
}

/// admin 列表分页结果（ListPage `{records,total}` 信封）。
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogisticsApiLogList {
    pub records: Vec<LogisticsApiLogRow>,
    pub total: i64,
}

/// admin 列表筛选。
#[derive(Debug, Clone, Default)]
pub struct LogisticsApiLogQuery {
    pub page: i64,
    pub size: i64,
    pub order_id: Option<i32>,
    pub provider_type: Option<i32>,
    /// 快递订单编号/物流单号模糊关键词。
    pub keyword: Option<String>,
}

impl LogisticsApiLogQuery {
    /// 规范化分页与筛选（纯函数）：page>=1、size 1..=100、
    /// provider 只认 0/1/2、keyword 去空白空串视为无。
    #[must_use]
    pub fn normalized(mut self) -> Self {
        self.page = self.page.max(1);
        self.size = self.size.clamp(1, 100);
        self.order_id = self.order_id.filter(|v| *v > 0);
        self.provider_type = self.provider_type.filter(|v| matches!(v, 0..=2));
        self.keyword = self
            .keyword
            .map(|k| k.trim().to_string())
            .filter(|k| !k.is_empty());
        self
    }
}

fn db_err(e: sqlx::Error) -> Error {
    Error::Database(e.to_string())
}

#[derive(Debug, Clone, sqlx::FromRow)]
struct LogDbRow {
    id: i32,
    order_id: Option<i32>,
    shipment_id: i64,
    provider_type: i32,
    order_code: Option<String>,
    logistic_code: Option<String>,
    add_time: Option<i64>,
    print_template: Option<String>,
}

impl LogDbRow {
    fn into_row(self, with_template: bool) -> LogisticsApiLogRow {
        LogisticsApiLogRow {
            id: self.id,
            order_id: self.order_id,
            shipment_id: self.shipment_id,
            provider_type: self.provider_type,
            provider_label: provider_label(self.provider_type).to_string(),
            order_code: self.order_code,
            logistic_code: self.logistic_code,
            add_time: self.add_time,
            has_print_template: self
                .print_template
                .as_deref()
                .is_some_and(|t| !t.is_empty()),
            print_template: if with_template {
                self.print_template
            } else {
                None
            },
        }
    }
}

const COLUMNS: &str =
    "id, order_id, shipment_id, provider_type, order_code, logistic_code, add_time, print_template";

/// 物流接口日志服务。
pub struct LogisticsApiLogService {
    repos: Arc<Repositories>,
}

impl LogisticsApiLogService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    /// admin 分页列表（id 倒序，最新在前）。
    pub async fn list_admin(&self, query: &LogisticsApiLogQuery) -> Result<LogisticsApiLogList> {
        let q = query.clone().normalized();
        let like = q.keyword.as_ref().map(|k| format!("%{k}%"));
        let total: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM logistics_api_log \
             WHERE ($1::int IS NULL OR order_id = $1) \
               AND ($2::int IS NULL OR provider_type = $2) \
               AND ($3::text IS NULL OR order_code ILIKE $3 OR logistic_code ILIKE $3)",
        )
        .bind(q.order_id)
        .bind(q.provider_type)
        .bind(like.as_deref())
        .fetch_one(&self.repos.pool)
        .await
        .map_err(db_err)?;
        let rows: Vec<LogDbRow> = sqlx::query_as(&format!(
            "SELECT {COLUMNS} FROM logistics_api_log \
             WHERE ($1::int IS NULL OR order_id = $1) \
               AND ($2::int IS NULL OR provider_type = $2) \
               AND ($3::text IS NULL OR order_code ILIKE $3 OR logistic_code ILIKE $3) \
             ORDER BY id DESC LIMIT $4 OFFSET $5"
        ))
        .bind(q.order_id)
        .bind(q.provider_type)
        .bind(like.as_deref())
        .bind(q.size)
        .bind((q.page - 1) * q.size)
        .fetch_all(&self.repos.pool)
        .await
        .map_err(db_err)?;
        Ok(LogisticsApiLogList {
            records: rows.into_iter().map(|r| r.into_row(false)).collect(),
            total,
        })
    }

    /// 详情（含 print_template 全文）；不存在报 v6 文案。
    pub async fn detail(&self, id: i32) -> Result<LogisticsApiLogRow> {
        let row: Option<LogDbRow> = sqlx::query_as(&format!(
            "SELECT {COLUMNS} FROM logistics_api_log WHERE id = $1"
        ))
        .bind(id)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(db_err)?;
        row.map(|r| r.into_row(true))
            .ok_or_else(|| Error::biz_msg("未查询到该数据!"))
    }

    /// 按订单取最新一条（v6 `getOrderLogisticsApiLog`；shipment_id
    /// 给定时按包裹过滤）；无记录报 v6 文案。
    pub async fn latest_for_order(
        &self,
        order_id: i32,
        shipment_id: Option<i64>,
    ) -> Result<LogisticsApiLogRow> {
        let row: Option<LogDbRow> = sqlx::query_as(&format!(
            "SELECT {COLUMNS} FROM logistics_api_log \
             WHERE order_id = $1 AND ($2::bigint IS NULL OR shipment_id = $2) \
             ORDER BY id DESC LIMIT 1"
        ))
        .bind(order_id)
        .bind(shipment_id)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(db_err)?;
        row.map(|r| r.into_row(true))
            .ok_or_else(|| Error::biz_msg("未查询到该数据!"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn provider_labels_match_v6() {
        assert_eq!(provider_label(0), "未知");
        assert_eq!(provider_label(1), "快递鸟");
        assert_eq!(provider_label(2), "快递100");
        assert_eq!(provider_label(9), "未知");
    }

    #[test]
    fn query_normalization_clamps_and_filters() {
        let q = LogisticsApiLogQuery {
            page: 0,
            size: 500,
            order_id: Some(-1),
            provider_type: Some(7),
            keyword: Some("  ".into()),
        }
        .normalized();
        assert_eq!((q.page, q.size), (1, 100));
        assert!(q.order_id.is_none() && q.provider_type.is_none() && q.keyword.is_none());
        let q = LogisticsApiLogQuery {
            page: 2,
            size: 10,
            order_id: Some(5),
            provider_type: Some(2),
            keyword: Some(" SF123 ".into()),
        }
        .normalized();
        assert_eq!(q.keyword.as_deref(), Some("SF123"));
        assert_eq!(q.provider_type, Some(2));
    }
}
