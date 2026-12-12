//! 分销临时订单对位（C-LOW-1，原版有·空壳）。
//!
//! v6 实查结论：`SalesmanTmpOrderService` / `SalesmanTmpOrderServiceImpl`
//! 是空壳——接口继承 `BaseService<Salesman>`、实现继承
//! `BaseServiceImpl<SalesmanMapper, Salesman>`，无临时订单实体、无表、
//! 无生成/转正/清理逻辑、无控制器。唯一调用方
//! `SalesmanOrderServiceImpl` 把它当分销员查询用：`getOne(eq salesmanId)`
//! 回填业绩行、`listByIds` 批量回填导出行；分销员不存在时不带
//! salesman、整页不报错。
//!
//! 因此本模块不臆造临时订单表（那会是「我方新增」且与 v6 资金口径
//! 无据），只补齐 v6 实际存在的等价能力：按 ID 单查/批量查分销员
//! 摘要（缺失 ID 静默跳过），并给 admin 一个只读座位端点供业绩面
//! 回填/排查。生成/转正/清理在 v6 不存在，无可移植口径（见 REPORT）。

use std::collections::HashSet;
use std::sync::Arc;

use nextrade_core::Result;
use nextrade_infrastructure::db::Repositories;

/// 单次批量查询上限（防 ids 无界放大；v6 listByIds 无上限，此处收口）。
pub const MAX_BATCH_IDS: usize = 500;

/// 分销员摘要（v6 回填业绩行所用的 Salesman 字段子集）。
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SalesmanTmpOrderRow {
    pub salesman_id: i32,
    pub user_id: Option<i32>,
    pub level: Option<i32>,
    pub group_id: Option<i32>,
    pub pid: i32,
    pub shop_id: Option<i32>,
    pub add_time: Option<i32>,
}

/// 规范化 ids：去非正、去重保序、截断上限。纯函数便于单测。
#[must_use]
pub fn normalize_ids(ids: &[i32]) -> Vec<i32> {
    let mut seen = HashSet::new();
    ids.iter()
        .copied()
        .filter(|id| *id > 0 && seen.insert(*id))
        .take(MAX_BATCH_IDS)
        .collect()
}

/// 解析 admin 入参 `ids=1,2,3`（容忍空格/空段/非法段跳过）。
#[must_use]
pub fn parse_ids(raw: Option<&str>) -> Vec<i32> {
    let parsed: Vec<i32> = raw
        .unwrap_or_default()
        .split(',')
        .filter_map(|s| s.trim().parse::<i32>().ok())
        .collect();
    normalize_ids(&parsed)
}

/// 分销临时订单对位服务（实为分销员批量查询，见模块头）。
pub struct SalesmanTmpOrderService {
    repos: Arc<Repositories>,
}

impl SalesmanTmpOrderService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    /// 单查（v6 `getOne(eq salesmanId)`）；不存在返回 None 不报错。
    pub async fn get_one(&self, salesman_id: i32) -> Result<Option<SalesmanTmpOrderRow>> {
        if salesman_id <= 0 {
            return Ok(None);
        }
        Ok(self
            .repos
            .marketing
            .salesman_admin
            .find_salesman(salesman_id)
            .await?
            .map(|s| SalesmanTmpOrderRow {
                salesman_id: s.salesman_id,
                user_id: s.user_id,
                level: s.level,
                group_id: s.group_id,
                pid: s.pid,
                shop_id: s.shop_id,
                add_time: s.add_time,
            }))
    }

    /// 批量查（v6 `listByIds`）；按入参顺序返回，缺失 ID 跳过。
    pub async fn list_by_ids(&self, ids: &[i32]) -> Result<Vec<SalesmanTmpOrderRow>> {
        let ids = normalize_ids(ids);
        if ids.is_empty() {
            return Ok(Vec::new());
        }
        let rows = self
            .repos
            .marketing
            .salesman_admin
            .find_salesmen_by_ids(&ids)
            .await?;
        let mut by_id: std::collections::HashMap<i32, SalesmanTmpOrderRow> = rows
            .into_iter()
            .map(|s| {
                (
                    s.salesman_id,
                    SalesmanTmpOrderRow {
                        salesman_id: s.salesman_id,
                        user_id: s.user_id,
                        level: s.level,
                        group_id: s.group_id,
                        pid: s.pid,
                        shop_id: s.shop_id,
                        add_time: s.add_time,
                    },
                )
            })
            .collect();
        Ok(ids.iter().filter_map(|id| by_id.remove(id)).collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_dedupes_filters_and_caps() {
        assert_eq!(normalize_ids(&[3, 0, -1, 3, 1, 2]), vec![3, 1, 2]);
        let many: Vec<i32> = (1..=600).collect();
        assert_eq!(normalize_ids(&many).len(), MAX_BATCH_IDS);
    }

    #[test]
    fn parse_ids_tolerates_junk() {
        assert_eq!(parse_ids(Some(" 1, 2,,x,2, -3 ")), vec![1, 2]);
        assert!(parse_ids(None).is_empty());
        assert!(parse_ids(Some("")).is_empty());
    }
}
