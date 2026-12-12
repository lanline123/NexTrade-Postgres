//! 管理员日志 域服务（identity::admin_log）。
//!
//! 构造签名固定 `pub fn new(repos: Arc<Repositories>) -> Self`。
//! 详见 `rust/docs/prompts/identity::admin_log.md`。
//!
//! 对应 Java `AdminLogController.page`
//! （`java/nextrade-adminapi/src/main/java/com/nextrade/adminapi/controller/authority/AdminLogController.java:51`，
//! `@PreAuthorize("@pms.hasPermission('adminLogManage','EmployeeLogManagement')")`）
//! → `AdminLogServiceImpl#adminLogPage`
//! （`java/nextrade-service/src/main/java/com/nextrade/service/authority/impl/AdminLogServiceImpl.java:90`）。
//!
//! ## 权限语义（与 Java 的已知缺口）
//!
//! Java 有**方法级** `@PreAuthorize`，要求当前账号具备
//! `adminLogManage` 或 `EmployeeLogManagement` 权限点。Rust 侧
//! `require_auth`（`api/admin/src/lib.rs::router` 统一套在 `/adminapi` 外层）
//! 只校验登录态，**权限矩阵尚未实现**（与 product_manage / 002 / 005 / 012 / 014 /
//! 018 / 027 同一已知缺口）：当前任何已登录管理员都能调用本接口。
//! 数据越权风险由下面已迁移的 **作用域过滤** 兜住一半：
//! 店铺 / 供应商账号只能看到自己 `scope_id` 的日志，
//! 但**平台账号（`admin`）可看全量**这一点与 Java 的
//! 「有权限点才能看」不同。
//!
//! ## 已迁移的作用域过滤（重要，容易漏）
//!
//! Java `applyScopeFilter` 读 `x-admin-type` 决定可见范围，
//! 且**在拿不到合法作用域 ID 时直接返回空页**（不是返回全量）：
//! `admin` → 全量；`shop` / `store` / `pickup` / `pos` →
//! `scope_type='shop' AND scope_id=x-shop-id`；`vendor` →
//! `scope_type='vendor' AND scope_id=x-vendor-id`；
//! 其它类型 / 缺失 / ID 非正 / ID 非数字（`NumberFormatException`）→ **空页**。
//! 详见 [`nextrade_core::models::identity::admin_log::Scope::resolve`]。

use std::sync::Arc;

use nextrade_core::models::identity::admin_log::{
    action_label, admin_log_config, biz_type_label, classify_config_save, classify_log_info,
    config_save_log_info, format_log_time, module_label, normalize_scope_type, scope_label,
    AdminLogConfigDTO, AdminLogDTO, AdminLogPageQuery, AdminLogRequestLogVO, Scope, SCOPE_ADMIN,
    SCOPE_SHOP, SCOPE_VENDOR,
};
use nextrade_core::types::PageResult;
use nextrade_core::Result;
use nextrade_infrastructure::db::repo::identity::admin_log::{resolve_sort, AdminLogRow};
use nextrade_infrastructure::db::Repositories;

/// 管理员日志 域服务。
pub struct AdminLogService {
    repos: Arc<Repositories>,
}

impl AdminLogService {
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    /// 本片仓储。
    #[must_use]
    pub fn repo(&self) -> &nextrade_infrastructure::db::repo::identity::admin_log::AdminLogRepository {
        &self.repos.identity.admin_log
    }

    /// 管理员日志分页（对应 Java `AdminLogServiceImpl#adminLogPage`）。
    ///
    /// # Errors
    /// 数据库失败 → `Error::Database`。
    pub async fn list(
        &self,
        q: &AdminLogPageQuery,
        scope: Scope,
    ) -> Result<PageResult<AdminLogDTO>> {
        let page = q.page_query();

        // Java：`if (!applyScopeFilter(queryWrapper)) return PageUtil.convertPage(page, List.of());`
        // —— 无合法作用域直接空页，连 COUNT 都不查。
        if scope == Scope::Nothing {
            return Ok(PageResult::empty(&page));
        }

        let sort = resolve_sort(q.sort_field.as_deref(), q.sort_order.as_deref());
        let (total, rows) = self.repo().paginate(q, &scope, &sort).await?;

        // Java：`if (CollUtil.isEmpty(records)) return PageUtil.convertPage(resultPage, List.of());`
        if rows.is_empty() {
            return Ok(PageResult::empty(&page));
        }

        // Java `getAdminLogListWithUsernames` + v6 结构化字段组装
        let usernames = self.load_usernames(&rows).await?;
        let request_logs = self.load_request_logs(&rows).await?;
        let shop_names = self.load_scope_names(&rows, SCOPE_SHOP).await?;
        let vendor_names = self.load_scope_names(&rows, SCOPE_VENDOR).await?;

        let list = rows
            .into_iter()
            .map(|row| {
                Self::to_dto(
                    row,
                    &usernames,
                    &request_logs,
                    &shop_names,
                    &vendor_names,
                )
            })
            .collect();

        Ok(PageResult::new(total, list, &page))
    }

    /// 行 → DTO（结构化字段中文名/所属名称在此组装）。
    fn to_dto(
        row: AdminLogRow,
        usernames: &std::collections::HashMap<i32, String>,
        request_logs: &std::collections::HashMap<i32, AdminLogRequestLogVO>,
        shop_names: &std::collections::HashMap<i32, String>,
        vendor_names: &std::collections::HashMap<i32, String>,
    ) -> AdminLogDTO {
        let scope_type = normalize_scope_type(&row.scope_type).to_string();
        let scope_name = match scope_type.as_str() {
            SCOPE_ADMIN => scope_label(SCOPE_ADMIN),
            SCOPE_SHOP => shop_names
                .get(&row.scope_id)
                .filter(|name| !name.is_empty())
                .cloned()
                .unwrap_or_else(|| format!("店铺#{}", row.scope_id)),
            SCOPE_VENDOR => vendor_names
                .get(&row.scope_id)
                .filter(|name| !name.is_empty())
                .cloned()
                .unwrap_or_else(|| format!("供应商#{}", row.scope_id)),
            _ => scope_label(&scope_type),
        };
        AdminLogDTO {
            log_id: row.log_id,
            log_time: format_log_time(row.log_time),
            user_id: row.user_id,
            log_info: row.log_info,
            ip_address: row.ip_address,
            username: if row.username.is_empty() {
                usernames.get(&row.user_id).cloned()
            } else {
                Some(row.username.clone())
            },
            scope_type,
            scope_id: row.scope_id,
            scope_name,
            module_name: module_label(&row.module),
            module: row.module,
            action_name: action_label(&row.action),
            action: row.action,
            biz_type_name: biz_type_label(&row.biz_type),
            biz_type: row.biz_type,
            biz_id: row.biz_id,
            has_detail: row.request_log_id.is_some(),
            request_log: row
                .request_log_id
                .and_then(|id| request_logs.get(&id).cloned()),
        }
    }

    /// 筛选配置（v6 `authority/adminLog/config`，静态目录）。
    #[must_use]
    pub fn config(&self) -> AdminLogConfigDTO {
        admin_log_config()
    }

    /// 导出管理日志 xlsx（同筛选同作用域守卫，上限 10000 行，v6 口径）。
    /// 无合法作用域时只导出表头，绝不导出全量。
    ///
    /// # Errors
    /// 数据库/生成失败 → `Error`。
    pub async fn export_xlsx(
        &self,
        q: &AdminLogPageQuery,
        scope: Scope,
    ) -> Result<(String, Vec<u8>)> {
        const EXPORT_LIMIT: i64 = 10_000;
        let headers = [
            "编号", "操作者", "所属", "模块", "动作", "操作对象", "IP地址", "操作日期",
            "操作记录",
        ];
        let rows = if scope == Scope::Nothing {
            Vec::new()
        } else {
            self.repo().export_rows(q, &scope, EXPORT_LIMIT).await?
        };
        let usernames = self.load_usernames(&rows).await?;
        let shop_names = self.load_scope_names(&rows, SCOPE_SHOP).await?;
        let vendor_names = self.load_scope_names(&rows, SCOPE_VENDOR).await?;
        let empty_logs = std::collections::HashMap::new();
        let data: Vec<Vec<String>> = rows
            .into_iter()
            .map(|row| {
                let dto = Self::to_dto(row, &usernames, &empty_logs, &shop_names, &vendor_names);
                let biz = if dto.biz_type_name.is_empty() {
                    dto.biz_id.clone()
                } else if dto.biz_id.is_empty() {
                    dto.biz_type_name.clone()
                } else {
                    format!("{}#{}", dto.biz_type_name, dto.biz_id)
                };
                vec![
                    dto.log_id.to_string(),
                    dto.username.unwrap_or_default(),
                    dto.scope_name,
                    dto.module_name,
                    dto.action_name,
                    biz,
                    dto.ip_address,
                    dto.log_time,
                    dto.log_info,
                ]
            })
            .collect();
        let bytes = crate::system::excel::build_xlsx(&headers, &data, "管理日志")?;
        Ok(("管理日志.xlsx".to_string(), bytes))
    }

    async fn load_scope_names(
        &self,
        rows: &[AdminLogRow],
        scope_type: &str,
    ) -> Result<std::collections::HashMap<i32, String>> {
        let mut ids: Vec<i32> = Vec::new();
        for row in rows {
            if normalize_scope_type(&row.scope_type) == scope_type
                && row.scope_id > 0
                && !ids.contains(&row.scope_id)
            {
                ids.push(row.scope_id);
            }
        }
        let pairs = self.repo().scope_names(scope_type, &ids).await?;
        Ok(pairs.into_iter().collect())
    }

    /// 写入操作审计日志（对应 Java AdminLogService#createByLogInfo）。
    pub async fn create_by_log_info(
        &self,
        admin_id: i32,
        log_info: impl AsRef<str>,
    ) -> Result<i32> {
        let now = nextrade_common::utils::now_seconds() as i32;
        let (module, action, biz_type) = classify_log_info(log_info.as_ref());
        let username = self.username_snapshot(admin_id).await;
        self.repo()
            .insert_structured_log(
                now,
                admin_id,
                SCOPE_ADMIN,
                0,
                log_info.as_ref(),
                "",
                None,
                module,
                action,
                biz_type,
                "",
                &username,
            )
            .await
    }

    /// `admin_id → username`（Java `selectBatchIds` + `toMap`）。
    async fn load_usernames(&self, rows: &[AdminLogRow]) -> Result<std::collections::HashMap<i32, String>> {
        let mut ids: Vec<i32> = Vec::with_capacity(rows.len());
        for row in rows {
            if !ids.contains(&row.user_id) {
                ids.push(row.user_id);
            }
        }
        let pairs = self.repo().usernames_by_admin_id(&ids).await?;
        Ok(pairs.into_iter().collect())
    }

    /// `request_log_id → 请求日志`（Java 在循环里逐条 `selectById`，
    /// 这里按去重后的 ID 批量查，结果集相同、往返更少）。
    async fn load_request_logs(
        &self,
        rows: &[AdminLogRow],
    ) -> Result<std::collections::HashMap<i32, AdminLogRequestLogVO>> {
        let mut ids: Vec<i32> = Vec::new();
        for row in rows {
            if let Some(id) = row.request_log_id {
                if !ids.contains(&id) {
                    ids.push(id);
                }
            }
        }
        let logs = self.repo().request_logs_by_ids(&ids).await?;
        Ok(logs.into_iter().map(|l| (l.request_log_id, l)).collect())
    }

    /// 记录管理员操作日志（对应 Java `AdminLogService#createByLogInfo` / `save`）。
    pub async fn record_log(
        &self,
        user_id: i32,
        scope_type: &str,
        scope_id: i32,
        log_info: &str,
        ip_address: Option<&str>,
        request_log_id: Option<i32>,
    ) -> Result<i32> {
        let now = nextrade_common::utils::now_seconds() as i32;
        let ip = ip_address.unwrap_or("unknown");
        let (module, action, biz_type) = classify_log_info(log_info);
        let username = self.username_snapshot(user_id).await;
        self.repo()
            .insert_structured_log(
                now,
                user_id,
                normalize_scope_type(scope_type),
                scope_id,
                log_info,
                ip,
                request_log_id,
                module,
                action,
                biz_type,
                "",
                &username,
            )
            .await
    }

    /// 记录当前请求的操作日志：actor/IP 取自 [`nextrade_security::audit::current`]。
    ///
    /// 不在请求上下文（如定时任务/直接调用）时退化为 `user_id=0, ip=unknown`。
    pub async fn record_current_log(
        &self,
        scope_type: &str,
        scope_id: i32,
        log_info: &str,
    ) -> Result<i32> {
        let actor = nextrade_security::audit::current();
        let admin_id = actor.as_ref().map(|a| a.admin_id).unwrap_or(0);
        let ip = actor.map(|a| a.ip);
        self.record_log(admin_id, scope_type, scope_id, log_info, ip.as_deref(), None)
            .await
    }

    /// 根据日志文本记录操作日志（对应 Java `adminLogService.createByLogInfo(logInfo)`）。
    pub async fn create_scoped_log_info(
        &self,
        user_id: i32,
        scope_type: &str,
        scope_id: i32,
        log_info: &str,
    ) -> Result<i32> {
        self.record_log(user_id, scope_type, scope_id, log_info, None, None).await
    }

    /// 显式结构化写入（调用方已知模块/动作/对象时用，优先于文案分类）。
    #[allow(clippy::too_many_arguments)]
    pub async fn record_structured_log(
        &self,
        user_id: i32,
        scope_type: &str,
        scope_id: i32,
        log_info: &str,
        module: &str,
        action: &str,
        biz_type: &str,
        biz_id: &str,
        username: &str,
    ) -> Result<i32> {
        let now = nextrade_common::utils::now_seconds() as i32;
        let actor = nextrade_security::audit::current();
        let ip = actor.map(|a| a.ip).unwrap_or_else(|| "unknown".to_string());
        // 调用方未给快照时按 admin_id 回查填充（审计 F12：快照恒空）；
        // 查不到/失败留空，读侧仍有 admin_user 回查兜底。
        let snapshot;
        let username = if username.is_empty() {
            snapshot = self.username_snapshot(user_id).await;
            &snapshot
        } else {
            username
        };
        self.repo()
            .insert_structured_log(
                now,
                user_id,
                normalize_scope_type(scope_type),
                scope_id,
                log_info,
                &ip,
                None,
                module,
                action,
                biz_type,
                biz_id,
                username,
            )
            .await
    }

    /// 操作人用户名快照（best-effort：查不到或查询失败回空串，不阻断写入）。
    async fn username_snapshot(&self, user_id: i32) -> String {
        if user_id <= 0 {
            return String::new();
        }
        self.repo()
            .usernames_by_admin_id(&[user_id])
            .await
            .ok()
            .and_then(|pairs| pairs.into_iter().next().map(|(_, name)| name))
            .unwrap_or_default()
    }

    /// 配置保存审计（当前请求操作人）：结构化 module/action/biz_type 由
    /// [`classify_config_save`] 按变更字段/端点分类，`biz_id` 为配置组标识
    /// （端点路径或 biz_code），文案只列变更字段名（敏感字段标注、不记值）。
    /// 无变更字段时不写日志（无操作不刷审计）。日志失败由调用方 best-effort
    /// 处理（见 [`record_config_save_best_effort`]），不阻断保存。
    ///
    /// # Errors
    /// 数据库失败 → `Error::Database`。
    pub async fn record_config_save(
        &self,
        scope_type: &str,
        scope_id: i32,
        summary: &str,
        biz_id: &str,
        changed_fields: &[String],
    ) -> Result<Option<i32>> {
        if changed_fields.is_empty() {
            return Ok(None);
        }
        let (module, action, biz_type) = classify_config_save(biz_id, summary, changed_fields);
        let actor = nextrade_security::audit::current();
        let admin_id = actor.as_ref().map(|a| a.admin_id).unwrap_or(0);
        let log_info = config_save_log_info(summary, changed_fields);
        let id = self
            .record_structured_log(
                admin_id,
                scope_type,
                scope_id,
                &log_info,
                module,
                action,
                biz_type,
                biz_id,
                "",
            )
            .await?;
        Ok(Some(id))
    }
}

/// 配置保存审计的 best-effort 入口（各配置保存域共用一处收口）：
/// 写入失败只 `tracing::warn`，绝不阻断配置保存本身（既有口径）。
/// `scope_type/scope_id`：平台配置传 `("admin", 0)`，店铺级配置传
/// `("shop", shop_id)`。`biz_id` 传端点路径或配置 biz_code。
pub async fn record_config_save_best_effort(
    repos: &Arc<Repositories>,
    scope_type: &str,
    scope_id: i32,
    summary: &str,
    biz_id: &str,
    changed_fields: &[String],
) {
    if changed_fields.is_empty() {
        return;
    }
    let svc = AdminLogService::new(repos.clone());
    if let Err(e) = svc
        .record_config_save(scope_type, scope_id, summary, biz_id, changed_fields)
        .await
    {
        tracing::warn!("写配置保存管理日志失败[{summary}]: {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 作用域短路必须是「空页」而不是「全量」——这是本域最关键的越权防线。
    #[test]
    fn scope_nothing_maps_to_empty_page_semantics() {
        assert_eq!(Scope::resolve(Some("shop"), None, None), Scope::Nothing);
        assert_eq!(Scope::resolve(Some("vendor"), Some(2), None), Scope::Nothing);
        assert_eq!(Scope::resolve(Some("legacy"), Some(2), Some(2)), Scope::Nothing);
        assert_eq!(Scope::resolve(None, Some(2), Some(2)), Scope::Nothing);
    }

    /// Java `HeaderUtils.getShopId()` 只在**原始** `x-admin-type` 为
    /// `shop` / `pos` 时读 `x-shop-id`，其它类型返回 `null`。
    #[test]
    fn shop_id_resolution_matches_header_utils() {
        for (header, expected) in [
            (("shop", Some("9")), Some(9)),
            (("pos", Some("3")), Some(3)),
            (("shop", None), None),
            (("admin", Some("9")), None),
            (("vendor", Some("9")), None),
            // 非数字 → Java Integer.parseInt 抛 NumberFormatException → 空页
            (("shop", Some("abc")), None),
        ] {
            let (admin_type, raw) = header;
            let shop_id = raw.and_then(|v| v.trim().parse::<i32>().ok());
            let scope = if admin_type == "admin" {
                Scope::All
            } else {
                Scope::resolve(Some(admin_type), shop_id, None)
            };
            match expected {
                Some(id) => assert_eq!(scope, Scope::Shop { shop_id: id }, "{admin_type}/{raw:?}"),
                None if admin_type == "admin" => {
                    assert_eq!(scope, Scope::All, "{admin_type}/{raw:?}")
                }
                None => assert_eq!(scope, Scope::Nothing, "{admin_type}/{raw:?}"),
            }
        }
    }
}