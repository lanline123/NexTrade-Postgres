//! 管理员日志 域仓储（identity::admin_log）。
//!
//! 表名/列名均来自权威 schema `java/database/pure.sql`
//! （核对命令：`cd rust && python tools/schema_parser.py --table <表名>`）：
//! - `admin_log`：`log_id` / `log_time` / `user_id` / `scope_type` / `scope_id` /
//!   `log_info` / `ip_address` / `request_log_id`
//! - `admin_user`：`admin_id` / `username`
//! - `request_log`：`request_log_id` / `url` / `http_method` / `class_method` /
//!   `request_params` / `add_time` / `admin_username` / `admin_id` / `admin_ip` /
//!   `platform`
//!
//! SQL 一律运行时 `sqlx::query_as`（**不用** `query!` 宏），每条 SQL 单行字面量。

use sqlx::{FromRow,PgPool};
use nextrade_core::models::identity::admin_log::{
    parse_day_end_exclusive, parse_day_start, AdminLogPageQuery, AdminLogRequestLogVO, Scope,
    SCOPE_ADMIN, SCOPE_LEGACY, SCOPE_SHOP, SCOPE_VENDOR,
};
use nextrade_core::{Error, Result};

/// 一行管理员日志（含 v6 结构化列，迁移 048）。
#[derive(Debug, Clone, FromRow)]
pub struct AdminLogRow {
    /// 日志ID
    pub log_id: i32,
    /// 写日志时间（秒级时间戳）
    pub log_time: i32,
    /// 操作者ID（对应 `admin_user.admin_id`）
    pub user_id: i32,
    /// 所属类型（admin/shop/vendor/legacy，存量可能为 platform）
    pub scope_type: String,
    /// 所属ID
    pub scope_id: i32,
    /// 日志内容
    pub log_info: String,
    /// 登录 IP
    pub ip_address: String,
    /// 关联请求日志ID（可空）
    pub request_log_id: Option<i32>,
    /// 模块代码（空串未标注）
    pub module: String,
    /// 动作代码（空串未标注）
    pub action: String,
    /// 操作对象类型（空串未标注）
    pub biz_type: String,
    /// 操作对象ID（空串未标注）
    pub biz_id: String,
    /// 操作人名称快照（空串未标注）
    pub username: String,
}

/// WHERE 绑定值（按占位符顺序绑定，全部参数化防注入）。
#[derive(Debug, Clone, PartialEq)]
pub enum AdminLogBind {
    /// 文本
    Text(String),
    /// 整数
    Int(i64),
}

const LOG_COLUMNS: &str = "log_id, log_time, user_id, scope_type, scope_id, log_info, ip_address, request_log_id, module, action, biz_type, biz_id, username";

/// 排序解析结果（`None` = 不拼 ORDER BY，对应 Java 的第三分支）。
#[derive(Debug, Clone)]
pub struct Sort {
    /// 白名单化后的列名
    pub column: &'static str,
    /// 升/降/不排序
    pub ascending: Option<bool>,
}

/// Java `AdminLog` 主键列（`BaseServiceImpl#getKeyColumn()`）。
const KEY_COLUMN: &str = "log_id";
/// Java `AdminLog` 主键属性名（`getKeyProperty()`）。
const KEY_PROPERTY: &str = "logId";

/// `AdminLog` 实体的「属性名 → 列名」映射。
///
/// 逐条来自 Java 模型
/// `java/nextrade-bean/src/main/java/com/nextrade/bean/model/authority/AdminLog.java`
/// 的 `@TableField` 声明（该实体**没有** `exist = false` 字段）。
const SORTABLE: [(&str, &str); 8] = [
    ("logId", "log_id"),
    ("logTime", "log_time"),
    ("userId", "user_id"),
    ("scopeType", "scope_type"),
    ("scopeId", "scope_id"),
    ("logInfo", "log_info"),
    ("ipAddress", "ip_address"),
    ("requestLogId", "request_log_id"),
];

/// 仓储（持有连接池）。
#[derive(Clone)]
pub struct AdminLogRepository {
    pool: PgPool,
}

impl AdminLogRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// 暴露连接池（供服务层做事务编排）。
    #[must_use]
    pub fn pool_clone(&self) -> PgPool {
        self.pool.clone()
    }

    /// 管理员日志分页（结构化筛选 + 作用域守卫）。
    ///
    /// WHERE = 作用域守卫（恒 AND，店铺/供应商账号不可借筛选参数放宽）
    /// AND 结构化筛选（所属/模块/动作/操作人/对象/时间/关键词）。
    pub async fn paginate(
        &self,
        q: &AdminLogPageQuery,
        scope: &Scope,
        sort: &Sort,
    ) -> Result<(u64, Vec<AdminLogRow>)> {
        let (where_sql, binds) = build_where(q, scope);
        let (size, offset) = q.limit_offset();

        let total_sql = crate::db::to_pg_placeholders(&format!("SELECT COUNT(*) FROM admin_log{where_sql}"));
        let mut total_q = sqlx::query_as::<_, (i64,)>(&total_sql);
        for bind in &binds {
            total_q = bind_value(total_q, bind);
        }
        let total: (i64,) = total_q.fetch_one(&self.pool).await.map_err(map_err)?;

        let order_sql = match sort.ascending {
            Some(asc) => format!(
                " ORDER BY {} {}",
                sort.column,
                if asc { "ASC" } else { "DESC" }
            ),
            None => String::new(),
        };
        let rows_sql = crate::db::to_pg_placeholders(&format!(
            "SELECT {LOG_COLUMNS} FROM admin_log{where_sql}{order_sql} LIMIT ? OFFSET ?"
        ));
        let mut rows_q = sqlx::query_as::<_, AdminLogRow>(&rows_sql);
        for bind in &binds {
            rows_q = bind_value(rows_q, bind);
        }
        let rows = rows_q
            .bind(i64::try_from(size).unwrap_or(0))
            .bind(i64::try_from(offset).unwrap_or(0))
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)?;

        Ok((u64::try_from(total.0).unwrap_or(0), rows))
    }

    /// 导出查询：同筛选同作用域守卫，上限 `limit` 行（v6 上限 10000）。
    pub async fn export_rows(
        &self,
        q: &AdminLogPageQuery,
        scope: &Scope,
        limit: i64,
    ) -> Result<Vec<AdminLogRow>> {
        let (where_sql, binds) = build_where(q, scope);
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT {LOG_COLUMNS} FROM admin_log{where_sql} ORDER BY log_id DESC LIMIT ?"
        ));
        let mut query = sqlx::query_as::<_, AdminLogRow>(&sql);
        for bind in &binds {
            query = bind_value(query, bind);
        }
        query
            .bind(limit)
            .fetch_all(&self.pool)
            .await
            .map_err(map_err)
    }

    /// 所属名称批量查：店铺名（`shop.shop_title`）/ 供应商名
    /// （`vendor.vendor_name`），返回 `id → 名称`。
    pub async fn scope_names(&self, scope_type: &str, ids: &[i32]) -> Result<Vec<(i32, String)>> {
        if ids.is_empty() {
            return Ok(Vec::new());
        }
        let (table, id_col, name_col) = match scope_type {
            SCOPE_SHOP => ("shop", "shop_id", "shop_title"),
            SCOPE_VENDOR => ("vendor", "vendor_id", "vendor_name"),
            _ => return Ok(Vec::new()),
        };
        let placeholders = vec!["?"; ids.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT {id_col}, COALESCE({name_col}, '') FROM {table} WHERE {id_col} IN ({placeholders})"
        ));
        let mut q = sqlx::query_as::<_, (i32, String)>(&sql);
        for id in ids {
            q = q.bind(*id);
        }
        q.fetch_all(&self.pool).await.map_err(map_err)
    }

    /// 批量取管理员用户名（对应 Java
    /// `adminUserMapper.selectBatchIds(userIds)` → `Collectors.toMap(
    /// AdminUser::getAdminId, AdminUser::getUsername)`）。
    ///
    /// 返回 `admin_id → username`；查不到的 id 不出现在映射里，
    /// 服务层据此把 `username` 置 `null`（与 Java 一致）。
    pub async fn usernames_by_admin_id(&self, admin_ids: &[i32]) -> Result<Vec<(i32, String)>> {
        if admin_ids.is_empty() {
            return Ok(Vec::new());
        }
        let placeholders = vec!["?"; admin_ids.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!("SELECT admin_id, username FROM admin_user WHERE admin_id IN ({placeholders})"));
        let mut q = sqlx::query_as::<_, (i32, String)>(&sql);
        for id in admin_ids {
            q = q.bind(*id);
        }
        let rows = q.fetch_all(&self.pool).await.map_err(map_err)?;
        Ok(rows)
    }

    /// 批量取请求日志（对应 Java 在循环里逐条
    /// `requestLogMapper.selectById(requestLogId)`；这里按 `id` 去重后一次
    /// `IN` 查询，结果集与逐条查询完全相同，只是少了往返）。
    pub async fn request_logs_by_ids(
        &self,
        request_log_ids: &[i32],
    ) -> Result<Vec<AdminLogRequestLogVO>> {
        if request_log_ids.is_empty() {
            return Ok(Vec::new());
        }
        let placeholders = vec!["?"; request_log_ids.len()].join(", ");
        let sql = crate::db::to_pg_placeholders(&format!(
            "SELECT request_log_id, url, http_method, class_method, request_params, add_time, admin_username, admin_id, admin_ip, platform FROM request_log WHERE request_log_id IN ({placeholders})"
        ));
        let mut q = sqlx::query_as::<_, RequestLogRow>(&sql);
        for id in request_log_ids {
            q = q.bind(*id);
        }
        let rows = q.fetch_all(&self.pool).await.map_err(map_err)?;
        Ok(rows.into_iter().map(AdminLogRequestLogVO::from).collect())
    }

    /// 插入管理日志记录（对应 Java AdminLogService#createByLogInfo / save）。
    #[allow(clippy::too_many_arguments)]
    pub async fn insert_log(
        &self,
        log_time: i32,
        user_id: i32,
        scope_type: &str,
        scope_id: i32,
        log_info: &str,
        ip_address: &str,
        request_log_id: Option<i32>,
    ) -> Result<i32> {
        self.insert_structured_log(
            log_time,
            user_id,
            scope_type,
            scope_id,
            log_info,
            ip_address,
            request_log_id,
            "",
            "",
            "",
            "",
            "",
        )
        .await
    }

    /// 插入结构化管理日志（v6 字段集：模块/动作/对象/操作人快照）。
    #[allow(clippy::too_many_arguments)]
    pub async fn insert_structured_log(
        &self,
        log_time: i32,
        user_id: i32,
        scope_type: &str,
        scope_id: i32,
        log_info: &str,
        ip_address: &str,
        request_log_id: Option<i32>,
        module: &str,
        action: &str,
        biz_type: &str,
        biz_id: &str,
        username: &str,
    ) -> Result<i32> {
        let sql = "INSERT INTO admin_log (log_time, user_id, scope_type, scope_id, log_info, ip_address, request_log_id, module, action, biz_type, biz_id, username) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING log_id";
        let res: i32 = sqlx::query_scalar(sql)
            .bind(log_time)
            .bind(user_id)
            .bind(scope_type)
            .bind(scope_id)
            .bind(log_info)
            .bind(ip_address)
            .bind(request_log_id)
            .bind(module)
            .bind(action)
            .bind(biz_type)
            .bind(biz_id)
            .bind(username)
            .fetch_one(&self.pool)
            .await
            .map_err(map_err)?;
        Ok(res)
    }
}

/// `request_log` 行（列顺序与上面 SELECT 一致）。
#[derive(Debug, Clone, FromRow)]
pub struct RequestLogRow {
    /// 主键
    pub request_log_id: i32,
    /// 地址
    pub url: String,
    /// 请求类型
    pub http_method: String,
    /// 类名 + 方法名
    pub class_method: String,
    /// 请求参数
    pub request_params: Option<String>,
    /// 操作时间（varchar）
    pub add_time: Option<String>,
    /// 后台用户名称
    pub admin_username: Option<String>,
    /// 后台用户id
    pub admin_id: Option<i32>,
    /// ip地址
    pub admin_ip: Option<String>,
    /// 平台信息
    pub platform: Option<String>,
}

impl From<RequestLogRow> for AdminLogRequestLogVO {
    fn from(r: RequestLogRow) -> Self {
        Self {
            request_log_id: r.request_log_id,
            url: r.url,
            http_method: r.http_method,
            class_method: r.class_method,
            request_params: r.request_params,
            add_time: r.add_time,
            admin_username: r.admin_username,
            admin_id: r.admin_id,
            admin_ip: r.admin_ip,
            platform: r.platform,
        }
    }
}

fn bind_value<'q, O>(
    query: sqlx::query::QueryAs<'q, sqlx::Postgres, O, sqlx::postgres::PgArguments>,
    bind: &'q AdminLogBind,
) -> sqlx::query::QueryAs<'q, sqlx::Postgres, O, sqlx::postgres::PgArguments> {
    match bind {
        AdminLogBind::Text(v) => query.bind(v.as_str()),
        AdminLogBind::Int(v) => query.bind(*v),
    }
}

/// 拼装 WHERE：作用域守卫恒在最前且不可被筛选参数覆盖；
/// 所属筛选（scopeType/scopeId）仅平台账号（[`Scope::All`]）生效。
/// 全部用户输入走绑定参数，不拼字符串。
fn build_where(q: &AdminLogPageQuery, scope: &Scope) -> (String, Vec<AdminLogBind>) {
    let mut conds: Vec<String> = Vec::new();
    let mut binds: Vec<AdminLogBind> = Vec::new();
    let text = |binds: &mut Vec<AdminLogBind>, v: &str| binds.push(AdminLogBind::Text(v.to_string()));

    // 作用域守卫（安全边界，先于一切筛选）
    match scope {
        Scope::All => {}
        Scope::Shop { shop_id } => {
            conds.push("scope_type = ? AND scope_id = ?".to_string());
            text(&mut binds, SCOPE_SHOP);
            binds.push(AdminLogBind::Int(i64::from(*shop_id)));
        }
        Scope::Vendor { vendor_id } => {
            conds.push("scope_type = ? AND scope_id = ?".to_string());
            text(&mut binds, SCOPE_VENDOR);
            binds.push(AdminLogBind::Int(i64::from(*vendor_id)));
        }
        Scope::Nothing => conds.push("1 = 0".to_string()),
    }

    // 所属筛选：仅平台账号；admin 含存量 platform 行，legacy 含空串行
    if matches!(scope, Scope::All) {
        if let Some(scope_type) = q.scope_type.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
            match scope_type {
                SCOPE_ADMIN => conds.push("(scope_type = 'admin' OR scope_type = 'platform')".to_string()),
                SCOPE_LEGACY => conds.push("(scope_type = 'legacy' OR scope_type = '')".to_string()),
                SCOPE_SHOP | SCOPE_VENDOR => {
                    conds.push("scope_type = ?".to_string());
                    text(&mut binds, scope_type);
                }
                _ => conds.push("1 = 0".to_string()),
            }
            if let Some(scope_id) = q.scope_id.filter(|v| *v > 0) {
                conds.push("scope_id = ?".to_string());
                binds.push(AdminLogBind::Int(i64::from(scope_id)));
            }
        }
    }

    // 结构化精确筛选
    for (column, value) in [
        ("module", &q.module),
        ("action", &q.action),
        ("biz_type", &q.biz_type),
        ("biz_id", &q.biz_id),
    ] {
        if let Some(v) = value.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
            conds.push(format!("{column} = ?"));
            text(&mut binds, v);
        }
    }
    if let Some(user_id) = q.user_id.filter(|v| *v > 0) {
        conds.push("user_id = ?".to_string());
        binds.push(AdminLogBind::Int(i64::from(user_id)));
    }
    // 操作人模糊：快照列优先，存量行回查 admin_user
    if let Some(username) = q.username.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
        conds.push(
            "(username ILIKE ? OR user_id IN (SELECT admin_id FROM admin_user WHERE username ILIKE ?))"
                .to_string(),
        );
        text(&mut binds, &format!("%{username}%"));
        text(&mut binds, &format!("%{username}%"));
    }
    // 时间范围（含起止当日）
    if let Some(start) = q.start_time.as_deref().and_then(parse_day_start) {
        conds.push("log_time >= ?".to_string());
        binds.push(AdminLogBind::Int(start));
    }
    if let Some(end) = q.end_time.as_deref().and_then(parse_day_end_exclusive) {
        conds.push("log_time < ?".to_string());
        binds.push(AdminLogBind::Int(end));
    }
    // 关键词：log_info / ip
    if let Some(kw) = q.keyword.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
        conds.push("(log_info ILIKE ? OR ip_address ILIKE ?)".to_string());
        text(&mut binds, &format!("%{kw}%"));
        text(&mut binds, &format!("%{kw}%"));
    }

    if conds.is_empty() {
        (String::new(), binds)
    } else {
        (format!(" WHERE {}", conds.join(" AND ")), binds)
    }
}

/// Java `buildSortOrder(page, sortField, sortOrder)` 的等价实现
/// （规则与 user_balance_log 的同名函数一致，只是白名单换成 `AdminLog` 实体）。
#[must_use]
pub fn resolve_sort(sort_field: Option<&str>, sort_order: Option<&str>) -> Sort {
    let column = match sort_field {
        None | Some("") | Some(KEY_PROPERTY) => KEY_COLUMN,
        Some(raw) => SORTABLE
            .iter()
            .find(|(property, column)| *property == raw || *column == raw)
            .map_or(KEY_COLUMN, |(_, column)| *column),
    };
    let ascending = match sort_order {
        Some(order) if order.eq_ignore_ascii_case("asc") => Some(true),
        Some(order) if order.eq_ignore_ascii_case("desc") || order.is_empty() => Some(false),
        None => Some(false),
        Some(_) => None,
    };
    Sort { column, ascending }
}

fn map_err(e: sqlx::Error) -> Error {
    Error::Database(e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn q(json: serde_json::Value) -> AdminLogPageQuery {
        serde_json::from_value(json).unwrap()
    }

    #[test]
    fn no_keyword_no_scope_means_no_where() {
        let (sql, binds) = build_where(&q(serde_json::json!({})), &Scope::All);
        assert_eq!(sql, "");
        assert!(binds.is_empty());
    }

    #[test]
    fn keyword_binds_twice_for_two_likes() {
        let (sql, binds) = build_where(&q(serde_json::json!({"keyword": " 10.0.0.1 " })), &Scope::All);
        assert_eq!(sql, " WHERE (log_info ILIKE ? OR ip_address ILIKE ?)");
        assert_eq!(
            binds,
            vec![
                AdminLogBind::Text("%10.0.0.1%".into()),
                AdminLogBind::Text("%10.0.0.1%".into())
            ]
        );
    }

    #[test]
    fn blank_keyword_is_ignored_like_java_isnotblank() {
        let (sql, binds) = build_where(&q(serde_json::json!({"keyword": "   "})), &Scope::All);
        assert_eq!(sql, "");
        assert!(binds.is_empty());
    }

    #[test]
    fn scope_guard_is_parameterized_and_first() {
        let (sql, binds) = build_where(
            &q(serde_json::json!({"keyword": "x"})),
            &Scope::Shop { shop_id: 7 },
        );
        assert_eq!(
            sql,
            " WHERE scope_type = ? AND scope_id = ? AND (log_info ILIKE ? OR ip_address ILIKE ?)"
        );
        assert_eq!(binds[0], AdminLogBind::Text("shop".into()));
        assert_eq!(binds[1], AdminLogBind::Int(7));

        let (sql, _) = build_where(&q(serde_json::json!({})), &Scope::Nothing);
        assert_eq!(sql, " WHERE 1 = 0");
    }

    #[test]
    fn scope_filter_cannot_widen_shop_or_vendor_guard() {
        // 店铺账号传 scopeType=admin/scopeId=别的店：守卫不变，筛选被忽略
        let (sql, binds) = build_where(
            &q(serde_json::json!({"scopeType": "admin", "scopeId": 99})),
            &Scope::Shop { shop_id: 7 },
        );
        assert_eq!(sql, " WHERE scope_type = ? AND scope_id = ?");
        assert_eq!(binds.len(), 2);
    }

    #[test]
    fn platform_scope_filter_includes_legacy_platform_rows() {
        let (sql, binds) = build_where(
            &q(serde_json::json!({"scopeType": "admin"})),
            &Scope::All,
        );
        assert_eq!(sql, " WHERE (scope_type = 'admin' OR scope_type = 'platform')");
        assert!(binds.is_empty());

        let (sql, binds) = build_where(
            &q(serde_json::json!({"scopeType": "shop", "scopeId": 5})),
            &Scope::All,
        );
        assert_eq!(sql, " WHERE scope_type = ? AND scope_id = ?");
        assert_eq!(binds[0], AdminLogBind::Text("shop".into()));
        assert_eq!(binds[1], AdminLogBind::Int(5));
    }

    #[test]
    fn structured_filters_are_exact_and_bound() {
        let (sql, binds) = build_where(
            &q(serde_json::json!({
                "module": "product", "action": "delete", "bizType": "product",
                "bizId": "42", "userId": 3, "username": "张",
                "startTime": "2026-12-01", "endTime": "2026-12-01"
            })),
            &Scope::All,
        );
        assert!(sql.contains("module = ? AND action = ? AND biz_type = ? AND biz_id = ?"));
        assert!(sql.contains("user_id = ?"));
        assert!(sql.contains("username ILIKE ?"));
        assert!(sql.contains("log_time >= ? AND log_time < ?"));
        // 注入串只进绑定值，不进 SQL 文本
        let (sql2, binds2) = build_where(
            &q(serde_json::json!({"module": "x' OR '1'='1"})),
            &Scope::All,
        );
        assert_eq!(sql2, " WHERE module = ?");
        assert_eq!(binds2[0], AdminLogBind::Text("x' OR '1'='1".into()));
        assert_eq!(binds.len(), 9);
    }

    #[test]
    fn sort_whitelist_matches_java_admin_log_entity() {
        assert_eq!(resolve_sort(Some("logTime"), Some("asc")).column, "log_time");
        assert_eq!(resolve_sort(Some("ip_address"), Some("asc")).column, "ip_address");
        assert_eq!(resolve_sort(Some("scopeType"), Some("desc")).column, "scope_type");
        assert_eq!(resolve_sort(Some("logId"), None).column, "log_id");
        // 未知字段 / 注入串 → 主键列
        assert_eq!(resolve_sort(Some("username"), Some("asc")).column, "log_id");
        assert_eq!(
            resolve_sort(Some("log_id; DELETE admin_log"), Some("asc")).column,
            "log_id"
        );
        assert_eq!(resolve_sort(None, None).column, "log_id");
    }

    #[test]
    fn sort_direction_third_branch_disables_order_by() {
        assert_eq!(resolve_sort(None, Some("ASC")).ascending, Some(true));
        assert_eq!(resolve_sort(None, Some("Desc")).ascending, Some(false));
        assert_eq!(resolve_sort(None, Some("")).ascending, Some(false));
        assert_eq!(resolve_sort(None, None).ascending, Some(false));
        assert_eq!(resolve_sort(None, Some("random")).ascending, None);
    }

    #[test]
    fn scope_nothing_falls_back_to_always_false() {
        // 服务层会先短路返回空页；仓储兜底条件保证万一被调用也查不到行
        let (sql, _) = build_where(&q(serde_json::json!({"keyword": "k"})), &Scope::Nothing);
        assert_eq!(
            sql,
            " WHERE 1 = 0 AND (log_info ILIKE ? OR ip_address ILIKE ?)"
        );
    }
}