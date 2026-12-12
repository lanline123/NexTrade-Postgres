//! 管理员日志 域 DTO / VO（identity::admin_log）。
//!
//! 约定：`#[serde(rename_all = "camelCase")]`；金额 `rust_decimal::Decimal`；
//! 时间毫秒 `i64`；可选数值用 `Option<...>`，与 Java VO 的 `null` 语义一致。
//!
//! 对应 Java：
//! - 入参 `com.nextrade.bean.query.adminlog.AdminLogPageQuery`
//!   （`java/nextrade-bean/src/main/java/com/nextrade/bean/query/adminlog/AdminLogPageQuery.java`，
//!   继承 `BasePage`，只多一个 `keyword`）
//! - 出参 `com.nextrade.bean.dto.authority.AdminLogDTO`
//!   （`java/nextrade-bean/src/main/java/com/nextrade/bean/dto/authority/AdminLogDTO.java`）

use crate::types::PageQuery;
use serde::{Deserialize, Serialize};

/// Java `BasePage` 默认页大小。
pub const DEFAULT_PAGE_SIZE: u64 = 15;
/// Java `BasePage` 页大小上限。
pub const MAX_PAGE_SIZE: u64 = 100;

/// 作用域类型（Java `AdminLogServiceImpl` 的四个常量）。
pub const SCOPE_ADMIN: &str = "admin";
/// 作用域类型：店铺
pub const SCOPE_SHOP: &str = "shop";
/// 作用域类型：供应商
pub const SCOPE_VENDOR: &str = "vendor";
/// 作用域类型：历史未标注
pub const SCOPE_LEGACY: &str = "legacy";

/// `GET /adminapi/authority/adminLog/list` 查询参数。
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AdminLogPageQuery {
    /// 当前页码（Java `BasePage.page`，缺省 1）
    pub page: Option<u64>,
    /// 分页大小（Java `BasePage.size`，缺省 15，上限 100）
    pub size: Option<u64>,
    /// 排序字段（Java `BasePage.sortField`）
    pub sort_field: Option<String>,
    /// 排序方向（`asc` / `desc`；其它值 Java 不设 ORDER BY）
    pub sort_order: Option<String>,
    /// 关键字：日志信息 / IP 地址（Java `AdminLogPageQuery.keyword`）
    pub keyword: Option<String>,
    /// 操作人ID（精确，v6 `userId`）
    pub user_id: Option<i32>,
    /// 操作人名称（模糊，v6 `username`；快照列优先、回查兜底）
    pub username: Option<String>,
    /// 模块（精确，v6 `module`，如 `product` / `order`）
    pub module: Option<String>,
    /// 动作（精确，v6 `action`，如 `create` / `update` / `delete`）
    pub action: Option<String>,
    /// 操作对象类型（精确，v6 `bizType`）
    pub biz_type: Option<String>,
    /// 操作对象ID（精确，v6 `bizId`）
    pub biz_id: Option<String>,
    /// 所属类型筛选（v6 `scopeType`：admin/shop/vendor/legacy；
    /// 仅平台账号生效，店铺/供应商账号的作用域守卫不因它放松）
    pub scope_type: Option<String>,
    /// 所属ID筛选（v6 `scopeId`；仅平台账号生效）
    pub scope_id: Option<i32>,
    /// 起始日期 `YYYY-MM-DD`（含当日，v6 `startTime`）
    pub start_time: Option<String>,
    /// 结束日期 `YYYY-MM-DD`（含当日，v6 `endTime`）
    pub end_time: Option<String>,
}

impl AdminLogPageQuery {
    /// 归一化分页（Java `BasePage#getPage` / `#getSize`）。
    #[must_use]
    pub fn page_params(&self) -> (u64, u64) {
        let page = self.page.unwrap_or(1).max(1);
        let size = self
            .size
            .unwrap_or(DEFAULT_PAGE_SIZE)
            .clamp(1, MAX_PAGE_SIZE);
        (page, size)
    }

    /// SQL `LIMIT` / `OFFSET`。
    #[must_use]
    pub fn limit_offset(&self) -> (i64, i64) {
        let (page, size) = self.page_params();
        (size as i64, ((page - 1) * size) as i64)
    }

    /// 通用分页参数（供 [`PageResult`] 口径使用）。
    #[must_use]
    pub fn page_query(&self) -> PageQuery {
        let (page, size) = self.page_params();
        PageQuery {
            page,
            page_size: size,
        }
    }
}

/// 管理员日志列表项（对应 Java `AdminLogDTO`）。
///
/// 与实体 `AdminLog` 的差异（逐条来自
/// `AdminLogServiceImpl#getAdminLogListWithUsernames`）：
/// - `logTime` 由**秒级时间戳**转成 `yyyy-MM-dd HH:mm:ss` 字符串
///   （`DateUtil.date(logTime * 1000)` + `DATE_FORMAT`）；
/// - `username` 由 `admin_user` 批量回查填充，查不到时为 `null`；
/// - `requestLog` 由 `request_log_id` 回查 `request_log`，
///   `request_log_id` 为 `null` 时不查（保持 `null`）；
/// - v5.8.61 Java DTO 没有 `scopeType` / `scopeId`；v6.0.1 结构化后
///   输出所属/模块/动作/操作对象全集，本 DTO 按 v6 字段集扩展
///   （【原版有·v6.0.1】），旧字段原样保留兼容。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminLogDTO {
    /// 日志ID
    pub log_id: i32,
    /// 日志时间（`yyyy-MM-dd HH:mm:ss`）
    pub log_time: String,
    /// 管理员ID
    pub user_id: i32,
    /// 日志详情
    pub log_info: String,
    /// ip
    pub ip_address: String,
    /// 管理员名称（写入快照优先，缺失时 `admin_user.username` 回查，可空）
    pub username: Option<String>,
    /// 所属类型（admin/shop/vendor/legacy；存量 platform 归一为 admin）
    pub scope_type: String,
    /// 所属ID（平台为 0）
    pub scope_id: i32,
    /// 所属名称（平台/店铺名/供应商名；查不到时回退 `店铺#id` 形态）
    pub scope_name: String,
    /// 模块代码（空串 = 未标注）
    pub module: String,
    /// 模块中文名（未标注为空串）
    pub module_name: String,
    /// 动作代码（空串 = 未标注）
    pub action: String,
    /// 动作中文名（未标注为空串）
    pub action_name: String,
    /// 操作对象类型代码（空串 = 未标注）
    pub biz_type: String,
    /// 操作对象类型中文名（未标注为空串）
    pub biz_type_name: String,
    /// 操作对象ID（空串 = 未标注）
    pub biz_id: String,
    /// 是否有请求日志详情（v6 `hasDetail`）
    pub has_detail: bool,
    /// 请求日志（可空；v6 改详情接口懒加载，本实现保留列表内嵌兼容）
    pub request_log: Option<AdminLogRequestLogVO>,
}

/// 筛选下拉选项（v6 `authority/adminLog/config`）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminLogOptionDTO {
    /// 选项值（代码）
    pub value: String,
    /// 选项中文名
    pub label: String,
}

/// 管理日志筛选配置（v6 `AdminLogConfig`：modules/actions/scopeTypes）。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminLogConfigDTO {
    /// 模块选项
    pub modules: Vec<AdminLogOptionDTO>,
    /// 动作选项
    pub actions: Vec<AdminLogOptionDTO>,
    /// 操作对象类型选项
    pub biz_types: Vec<AdminLogOptionDTO>,
    /// 所属类型选项
    pub scope_types: Vec<AdminLogOptionDTO>,
}

/// 模块目录（代码 → 中文名，对齐 v6 `AdminLogCatalog` 模块集，
/// 按 NexTrade 现行域裁剪；未知代码原样显示代码）。
pub const MODULE_CATALOG: &[(&str, &str)] = &[
    ("login", "登录"),
    ("product", "商品"),
    ("order", "订单"),
    ("user", "会员"),
    ("promotion", "营销"),
    ("finance", "财务"),
    ("setting", "设置"),
    ("authority", "权限"),
    ("admin", "管理员"),
    ("shop", "店铺"),
    ("merchant", "商家"),
    ("vendor", "供应商"),
    ("decorate", "装修"),
    ("content", "内容"),
    ("salesman", "分销员"),
    ("deposit", "保证金"),
    ("supplyChain", "供应链"),
    ("wholesale", "批发"),
    ("credit", "授信"),
    ("im", "客服"),
    ("wechat", "微信"),
    ("message", "消息"),
    ("print", "打印"),
    ("lang", "语言"),
    ("panel", "面板"),
    ("openapi", "开放接口"),
    ("common", "通用"),
    ("file", "文件"),
    ("search", "搜索"),
    ("other", "其他"),
];

/// 动作目录（代码 → 中文名，对齐 v6 `AdminLogCatalog` 动作集）。
pub const ACTION_CATALOG: &[(&str, &str)] = &[
    ("create", "新增"),
    ("update", "修改"),
    ("delete", "删除"),
    ("batch", "批量操作"),
    ("audit", "审核"),
    ("import", "导入"),
    ("export", "导出"),
    ("login", "登录"),
    ("login_fail", "登录失败"),
    ("logout", "退出登录"),
    ("sale_status", "上下架"),
    ("platform_disable", "平台禁用"),
    ("platform_enable", "平台启用"),
    ("other", "其他"),
];

/// 操作对象类型目录（代码 → 中文名）。
pub const BIZ_TYPE_CATALOG: &[(&str, &str)] = &[
    ("product", "商品"),
    ("order", "订单"),
    ("coupon", "优惠券"),
    ("user", "会员"),
    ("shop", "店铺"),
    ("vendor", "供应商"),
    ("brand", "品牌"),
    ("category", "分类"),
    ("article", "文章"),
    ("admin", "管理员"),
    ("other", "其他"),
];

/// 所属类型目录（代码 → 中文名，对齐 v6）。
pub const SCOPE_CATALOG: &[(&str, &str)] = &[
    (SCOPE_ADMIN, "平台"),
    (SCOPE_SHOP, "店铺"),
    (SCOPE_VENDOR, "供应商"),
    (SCOPE_LEGACY, "未标注"),
];

fn catalog_label(catalog: &[(&str, &str)], code: &str) -> String {
    if code.is_empty() {
        return String::new();
    }
    catalog
        .iter()
        .find(|(value, _)| *value == code)
        .map(|(_, label)| (*label).to_string())
        .unwrap_or_else(|| code.to_string())
}

/// 模块中文名。
#[must_use]
pub fn module_label(code: &str) -> String {
    catalog_label(MODULE_CATALOG, code)
}

/// 动作中文名。
#[must_use]
pub fn action_label(code: &str) -> String {
    catalog_label(ACTION_CATALOG, code)
}

/// 操作对象类型中文名。
#[must_use]
pub fn biz_type_label(code: &str) -> String {
    catalog_label(BIZ_TYPE_CATALOG, code)
}

/// 所属类型中文名（存量 `platform` 归一为平台）。
#[must_use]
pub fn scope_label(code: &str) -> String {
    catalog_label(SCOPE_CATALOG, normalize_scope_type(code))
}

/// 存量写入侧曾用 `platform` 表示平台所属，读侧归一为 `admin`。
#[must_use]
pub fn normalize_scope_type(code: &str) -> &str {
    match code {
        "platform" => SCOPE_ADMIN,
        "" => SCOPE_LEGACY,
        other => other,
    }
}

/// 筛选配置（静态目录组装）。
#[must_use]
pub fn admin_log_config() -> AdminLogConfigDTO {
    let options = |catalog: &[(&str, &str)]| {
        catalog
            .iter()
            .map(|(value, label)| AdminLogOptionDTO {
                value: (*value).to_string(),
                label: (*label).to_string(),
            })
            .collect()
    };
    AdminLogConfigDTO {
        modules: options(MODULE_CATALOG),
        actions: options(ACTION_CATALOG),
        biz_types: options(BIZ_TYPE_CATALOG),
        scope_types: options(SCOPE_CATALOG),
    }
}

/// 写入侧结构化分类：由日志文案推导（模块， 动作， 对象类型）。
///
/// NexTrade 审计上下文只有 admin_id/ip、没有请求路径（v6 靠 API 路径
/// 首段自动分类），故按文案关键词归类；归不出的留空串（未标注），
/// 不猜测。显式结构化写入入口见 services `record_structured_log`。
/// 【原版有·我方改口径】分类来源不同，字段集与 v6 一致。
#[must_use]
pub fn classify_log_info(log_info: &str) -> (&'static str, &'static str, &'static str) {
    let module_biz: &[(&[&str], &str, &str)] = &[
        (&["登录", "退出"], "login", ""),
        (&["商品", "货品", "SKU"], "product", "product"),
        (&["订单", "发货", "退款", "售后"], "order", "order"),
        (&["优惠券", "拼团", "秒杀", "促销", "活动"], "promotion", "coupon"),
        (&["会员", "用户积分", "余额"], "user", "user"),
        (&["店铺", "商家入驻", "保证金"], "shop", "shop"),
        (&["供应商"], "vendor", "vendor"),
        (&["品牌"], "product", "brand"),
        (&["分类"], "product", "category"),
        (&["文章", "资讯"], "content", "article"),
        (&["装修", "页面发布"], "decorate", ""),
        (&["客服", "会话"], "im", ""),
        (&["管理员", "角色", "权限"], "authority", "admin"),
        (&["设置", "配置"], "setting", ""),
        (&["提现", "佣金", "结算", "财务"], "finance", ""),
    ];
    let (module, biz_type) = module_biz
        .iter()
        .find(|(keys, _, _)| keys.iter().any(|k| log_info.contains(k)))
        .map(|(_, m, b)| (*m, *b))
        .unwrap_or(("", ""));
    let action = if log_info.contains("登录失败") {
        "login_fail"
    } else if log_info.contains("登录") {
        "login"
    } else if log_info.contains("退出") {
        "logout"
    } else if log_info.contains("删除") || log_info.contains("移除") {
        "delete"
    } else if log_info.contains("审核") || log_info.contains("通过") || log_info.contains("驳回") {
        "audit"
    } else if log_info.contains("导入") {
        "import"
    } else if log_info.contains("导出") {
        "export"
    } else if log_info.contains("上架") || log_info.contains("下架") {
        "sale_status"
    } else if log_info.contains("新增")
        || log_info.contains("创建")
        || log_info.contains("添加")
        || log_info.contains("新建")
    {
        "create"
    } else if log_info.contains("修改")
        || log_info.contains("编辑")
        || log_info.contains("更新")
        || log_info.contains("保存")
        || log_info.contains("设置")
    {
        "update"
    } else {
        ""
    };
    (module, action, biz_type)
}

/// 日期筛选解析：`YYYY-MM-DD` → 本地时区当日零点秒级时间戳。
/// 非法格式返回 `None`（调用方忽略该界，不报错）。
#[must_use]
pub fn parse_day_start(day: &str) -> Option<i64> {
    use chrono::TimeZone;
    let date = chrono::NaiveDate::parse_from_str(day.trim(), "%Y-%m-%d").ok()?;
    let naive = date.and_hms_opt(0, 0, 0)?;
    chrono::Local
        .from_local_datetime(&naive)
        .single()
        .map(|dt| dt.timestamp())
}

/// 日期筛选上界（不含）：结束日次日零点，实现「含当日」。
#[must_use]
pub fn parse_day_end_exclusive(day: &str) -> Option<i64> {
    parse_day_start(day).map(|start| start + 86_400)
}

/// 请求日志（对应 Java 直接把实体 `RequestLog` 塞进 DTO 的 `requestLog`）。
///
/// 字段与列一一对应（`request_log`：`request_log_id` / `url` / `http_method` /
/// `class_method` / `request_params` / `add_time` / `admin_username` /
/// `admin_id` / `admin_ip` / `platform`）；`add_time` 在库里就是
/// `varchar(32)`，故原样透传字符串。
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminLogRequestLogVO {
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
    /// 操作时间（库里是字符串）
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

/// 日志作用域（Java `applyScopeFilter` 的三种结论）。
///
/// - [`Scope::All`]：平台账号，看全部；
/// - [`Scope::Shop`] / [`Scope::Vendor`]：按 `scope_type` + `scope_id` 过滤；
/// - [`Scope::Nothing`]：Java 里 `applyScopeFilter` 返回 `false`
///   （非以上账号类型、或作用域 ID 非法/缺失）→ 直接返回空页，**不查库**。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Scope {
    /// 平台账号：不加作用域条件
    All,
    /// 店铺类账号（shop / store / pickup / pos）
    Shop {
        /// `x-shop-id`
        shop_id: i32,
    },
    /// 供应商账号
    Vendor {
        /// `x-vendor-id`
        vendor_id: i32,
    },
    /// 无权查看任何日志
    Nothing,
}

impl Scope {
    /// 由「账号类型 + 作用域ID」推导 Java 的作用域结论。
    ///
    /// 逐条对照 `AdminLogServiceImpl#applyScopeFilter` / `#isShopScope` /
    /// `#isValidScopeId`：
    /// - `admin` → 全部（**不**校验 id）；
    /// - `shop` / `store` / `pickup` / `pos` → `scope_type='shop'` +
    ///   `scope_id=shopId`；`shopId` 为 `null` 或 `<= 0` → 空页；
    /// - `vendor` → `scope_type='vendor'` + `scope_id=vendorId`；
    ///   `vendorId` 为 `null` 或 `<= 0` → 空页；
    /// - 其它（含 `None`、`legacy`、未知字符串）→ 空页；
    /// - 大小写敏感（Java 用 `String.equals`）。
    #[must_use]
    pub fn resolve(admin_type: Option<&str>, shop_id: Option<i32>, vendor_id: Option<i32>) -> Self {
        match admin_type {
            Some(SCOPE_ADMIN) => Self::All,
            Some(t) if is_shop_scope(t) => match valid_id(shop_id) {
                Some(id) => Self::Shop { shop_id: id },
                None => Self::Nothing,
            },
            Some(SCOPE_VENDOR) => match valid_id(vendor_id) {
                Some(id) => Self::Vendor { vendor_id: id },
                None => Self::Nothing,
            },
            _ => Self::Nothing,
        }
    }
}

/// Java `isShopScope`：`shop` / `store` / `pickup` / `pos`。
#[must_use]
pub fn is_shop_scope(admin_type: &str) -> bool {
    matches!(admin_type, SCOPE_SHOP | "store" | "pickup" | "pos")
}

/// Java `isValidScopeId`：非空且 `> 0`。
#[must_use]
fn valid_id(id: Option<i32>) -> Option<i32> {
    id.filter(|v| *v > 0)
}

/// 秒级时间戳 → `yyyy-MM-dd HH:mm:ss`
/// （Java `DateUtil.date(logTime * 1000)` + `DateUtil.format(.., DATE_FORMAT)`）。
///
/// 与 [`crate::models::payment::user_balance_log::format_change_time`] 的差别：
/// Java 本域**没有**走 `TigUtils.handelTime`，而是直接 `logTime * 1000`，
/// 因此 `0` 会被格式化成纪元时间而**不是**空串；负数同理（hutool 不抛异常）。
/// 这里保持一致：任何整数都尝试格式化，只有超出 `chrono` 可表示范围才回退空串。
#[must_use]
pub fn format_log_time(secs: i32) -> String {
    use chrono::TimeZone;
    match chrono::Local.timestamp_opt(i64::from(secs), 0) {
        chrono::LocalResult::Single(dt) => dt.format("%Y-%m-%d %H:%M:%S").to_string(),
        _ => String::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn q(json: serde_json::Value) -> AdminLogPageQuery {
        serde_json::from_value(json).unwrap()
    }

    #[test]
    fn page_defaults_match_java_base_page() {
        assert_eq!(q(serde_json::json!({})).page_params(), (1, 15));
        assert_eq!(q(serde_json::json!({"size": 101})).page_params(), (1, 100));
        assert_eq!(
            q(serde_json::json!({"page": 4, "size": 10})).limit_offset(),
            (10, 30)
        );
        let pq = q(serde_json::json!({"page": 2})).page_query();
        assert_eq!((pq.page, pq.page_size), (2, 15));
    }

    #[test]
    fn keyword_is_camel_case_and_optional() {
        assert_eq!(
            q(serde_json::json!({"keyword": "1.2.3.4"}))
                .keyword
                .as_deref(),
            Some("1.2.3.4")
        );
        assert_eq!(q(serde_json::json!({})).keyword, None);
    }

    #[test]
    fn scope_admin_sees_everything() {
        assert_eq!(Scope::resolve(Some("admin"), None, None), Scope::All);
        // Java 对 admin 不看 shopId（即便传了也不加条件）
        assert_eq!(Scope::resolve(Some("admin"), Some(9), Some(9)), Scope::All);
    }

    #[test]
    fn scope_shop_variants_all_map_to_shop_type() {
        for t in ["shop", "store", "pickup", "pos"] {
            assert_eq!(
                Scope::resolve(Some(t), Some(7), None),
                Scope::Shop { shop_id: 7 },
                "{t}"
            );
        }
    }

    #[test]
    fn scope_missing_or_non_positive_id_yields_nothing() {
        for t in ["shop", "store", "pickup", "pos"] {
            assert_eq!(
                Scope::resolve(Some(t), None, Some(3)),
                Scope::Nothing,
                "{t}"
            );
            assert_eq!(
                Scope::resolve(Some(t), Some(0), None),
                Scope::Nothing,
                "{t}"
            );
            assert_eq!(
                Scope::resolve(Some(t), Some(-2), None),
                Scope::Nothing,
                "{t}"
            );
        }
        assert_eq!(Scope::resolve(Some("vendor"), None, None), Scope::Nothing);
        assert_eq!(
            Scope::resolve(Some("vendor"), Some(5), Some(0)),
            Scope::Nothing
        );
        assert_eq!(
            Scope::resolve(Some("vendor"), None, Some(5)),
            Scope::Vendor { vendor_id: 5 }
        );
    }

    #[test]
    fn scope_other_types_yield_nothing_and_are_case_sensitive() {
        assert_eq!(Scope::resolve(None, Some(1), Some(1)), Scope::Nothing);
        assert_eq!(
            Scope::resolve(Some("legacy"), Some(1), Some(1)),
            Scope::Nothing
        );
        // Java 用 equals，"Admin" 不是平台账号
        assert_eq!(
            Scope::resolve(Some("Admin"), Some(1), Some(1)),
            Scope::Nothing
        );
        assert_eq!(Scope::resolve(Some("Shop"), Some(1), None), Scope::Nothing);
        assert_eq!(
            Scope::resolve(Some("Vendor"), None, Some(1)),
            Scope::Nothing
        );
    }

    #[test]
    fn log_time_formats_zero_as_epoch_not_empty() {
        // 本域 Java 走 DateUtil.date(0*1000)，不是 handelTime → 0 也有文本
        let s = format_log_time(0);
        assert_eq!(s.len(), 19, "{s}");
        assert!(s.starts_with("1970-01-01"), "{s}");
        // 1733000000 秒 → 19 位日期时间
        assert_eq!(format_log_time(1_733_000_000).len(), 19);
    }

    #[test]
    fn dto_serializes_camel_case_without_scope_columns() {
        let dto = AdminLogDTO {
            log_id: 5,
            log_time: "2024-10-28 10:57:00".into(),
            user_id: 2,
            log_info: "登录后台".into(),
            ip_address: "127.0.0.1".into(),
            username: Some("admin".into()),
            scope_type: "admin".into(),
            scope_id: 0,
            scope_name: "平台".into(),
            module: "login".into(),
            module_name: "登录".into(),
            action: "login".into(),
            action_name: "登录".into(),
            biz_type: String::new(),
            biz_type_name: String::new(),
            biz_id: String::new(),
            has_detail: false,
            request_log: None,
        };
        let v = serde_json::to_value(&dto).unwrap();
        assert_eq!(v["logId"], 5);
        assert_eq!(v["ipAddress"], "127.0.0.1");
        assert_eq!(v["logTime"], "2024-10-28 10:57:00");
        assert!(v["requestLog"].is_null());
        // v6 结构化字段集
        assert_eq!(v["scopeType"], "admin");
        assert_eq!(v["scopeName"], "平台");
        assert_eq!(v["module"], "login");
        assert_eq!(v["actionName"], "登录");
        assert_eq!(v["hasDetail"], false);
    }

    #[test]
    fn structured_query_fields_camel_case() {
        let parsed = q(serde_json::json!({
            "module": "product", "action": "delete", "bizType": "product",
            "bizId": "42", "scopeType": "shop", "scopeId": 7,
            "username": "张", "userId": 3,
            "startTime": "2026-12-01", "endTime": "2026-12-12"
        }));
        assert_eq!(parsed.module.as_deref(), Some("product"));
        assert_eq!(parsed.action.as_deref(), Some("delete"));
        assert_eq!(parsed.biz_id.as_deref(), Some("42"));
        assert_eq!(parsed.scope_id, Some(7));
        assert_eq!(parsed.start_time.as_deref(), Some("2026-12-01"));
    }

    #[test]
    fn catalog_labels_and_scope_normalization() {
        assert_eq!(module_label("product"), "商品");
        assert_eq!(action_label("login_fail"), "登录失败");
        assert_eq!(module_label(""), "");
        assert_eq!(module_label("unknownX"), "unknownX");
        assert_eq!(normalize_scope_type("platform"), "admin");
        assert_eq!(normalize_scope_type(""), "legacy");
        assert_eq!(scope_label("platform"), "平台");
        let config = admin_log_config();
        assert!(config.modules.iter().any(|o| o.value == "order"));
        assert!(config.scope_types.iter().any(|o| o.value == "legacy"));
    }

    #[test]
    fn classify_log_info_by_keywords() {
        assert_eq!(classify_log_info("登录后台"), ("login", "login", ""));
        assert_eq!(
            classify_log_info("删除商品[42]"),
            ("product", "delete", "product")
        );
        assert_eq!(classify_log_info("随便一条"), ("", "", ""));
    }

    #[test]
    fn day_bounds_are_inclusive() {
        let start = parse_day_start("2026-12-01").unwrap();
        let end = parse_day_end_exclusive("2026-12-01").unwrap();
        assert_eq!(end - start, 86_400);
        assert_eq!(parse_day_start("2026/12/01"), None);
        assert_eq!(parse_day_start(""), None);
    }

    #[test]
    fn request_log_vo_camel_case_field_names() {
        let v = serde_json::to_value(AdminLogRequestLogVO {
            request_log_id: 9,
            url: "/adminapi/x".into(),
            http_method: "GET".into(),
            class_method: "A.b".into(),
            request_params: Some("{}".into()),
            add_time: Some("2024-10-28 10:57:00".into()),
            admin_username: Some("admin".into()),
            admin_id: Some(1),
            admin_ip: Some("127.0.0.1".into()),
            platform: Some("pc".into()),
        })
        .unwrap();
        assert_eq!(v["requestLogId"], 9);
        assert_eq!(v["httpMethod"], "GET");
        assert_eq!(v["classMethod"], "A.b");
        assert_eq!(v["adminUsername"], "admin");
        assert_eq!(v["adminId"], 1);
        assert_eq!(v["adminIp"], "127.0.0.1");
        // 不应出现 snake_case 键
        assert!(v.get("request_log_id").is_none());
    }
}
