//! TD-003 拆分：order_admin 服务子模块 —— 订单打印：订单打印、面单打印与批量打印。

use nextrade_common::utils;
use nextrade_core::models::trade::order_admin::{
    LogisticsApiLogVO, OrderVO,
};
use nextrade_core::Result;
use super::common::*;
use super::OrderAdminService;

impl OrderAdminService {
    /// 打印订单信息（`GET /order/order/orderPrint`）。
    ///
    /// 返回订单详情并补全 `host`（站点根地址）与 `printTime`
    /// （Java 从 `HttpServletRequest` 取 scheme/host/port 与 `DateUtil.date()`）。
    pub async fn order_print(&self, id: i32, host: &str) -> Result<OrderVO> {
        let mut vo = self.detail(id, None).await?;
        vo.host = Some(host.to_string());
        vo.print_time = Some(fmt_time(utils::now_seconds() as i32));
        Ok(vo)
    }

    /// 打印电子面单（`GET /order/order/orderPrintBill`）。
    ///
    /// 对应 Java `getOrderPrintWaybillInfo` → `logisticsApiLogService`；
    /// 无面单日志返回 `null`。
    pub async fn order_print_bill(&self, id: i32) -> Result<Option<LogisticsApiLogVO>> {
        Ok(self
            .repos
            .trade
            .order_admin
            .find_logistics_api_log(id)
            .await?
            .map(|log| LogisticsApiLogVO {
                id: log.id,
                order_id: log.order_id,
                shipment_id: log.shipment_id,
                provider_type: log.provider_type,
                order_code: log.order_code,
                logistic_code: log.logistic_code,
                add_time: log.add_time,
                print_template: log.print_template,
            }))
    }

    /// 批量打印（`GET /order/order/printSeveral?ids=1,2`）。
    ///
    /// 与 Java `printSeveral` 一致：逐单 `detail` 并补全 `host` / `printTime`。
    pub async fn print_several(&self, ids: &[i32], host: &str) -> Result<Vec<OrderVO>> {
        let mut out = Vec::with_capacity(ids.len());
        for id in ids {
            out.push(self.order_print(*id, host).await?);
        }
        Ok(out)
    }

    // ————————————————————— 导出列 —————————————————————

}
