//! 管理端 SEO 设置路由（content::seo）。
//!
//! 对应原 Java `com.nextrade.adminapi.controller.setting.SeoController`
//! （`@RequestMapping("/adminapi/setting/seo")`，3 个端点）。
//!
//! ## 原 Java 路径对照表
//!
//! | 本模块路由（挂载于 `/adminapi`） | 原 Java 完整路径 | 原 Java 方法 | 权限 |
//! |----------------------------------|------------------|--------------|------|
//! | `GET  /setting/seo/translateToSeoIdentification` | `GET /adminapi/setting/seo/translateToSeoIdentification` | `SeoController.translateToEnglish` | 登录（jwt） |
//! | `POST /setting/seo/batchUpdateCategoryLink` | `POST /adminapi/setting/seo/batchUpdateCategoryLink` | `SeoController.batchUpdateCategoryLink` | 登录（jwt） |
//! | `POST /setting/seo/batchUpdateProductLink` | `POST /adminapi/setting/seo/batchUpdateProductLink` | `SeoController.batchUpdateProductLink` | 登录（jwt） |
//!
//! > **路径说明**：本域**没有**「控制器名重复一次」的形式
//! > （类注解 `/adminapi/setting/seo` + 方法级 `@GetMapping("translateToSeoIdentification")`）。
//! > `routes()` 内写的是去掉 `/adminapi` 前缀后的形式。
//! >
//! > **权限说明**：Java 该控制器**没有** `@PreAuthorize`（契约 `permissions` 为空），
//! > 仅由 Spring Security 登录过滤器拦截；Rust 侧依赖 `/adminapi` 内层统一的
//! > `require_auth`（`crates/api/admin/src/lib.rs`），不追加额外权限校验。
//! >
//! > **SEO-6 接线（原版有）**：三端点接翻译座位（langType 火山/百炼）；
//! > 批量同步执行返回汇总（total/updated/skipped/failed），逐条失败不中断、
//! > 标识去重、仅空回写，口径见服务层模块头。

use axum::{
    extract::{Json, Query, State},
    routing::{get, post},
    Json, Router,
};
use nextrade_core::models::content::seo::{
    SeoIndexingCheckVO, SeoIndexingVO, SeoIssueQuery, SeoIssueVO, SeoPreviewParam,
    SeoPreviewVO, SeoSaveTemplatesParam, SeoTemplateSettingsVO, TranslateSeoQuery,
    ObjectSeoQuery, ObjectSeoVO, SaveObjectSeoDTO, SeoIndexingCheckVO, SeoIndexingVO,
    SeoIssueQuery, SeoIssueVO, SeoRecheckVO, TranslateSeoQuery,
};
use nextrade_core::types::PageResult;
use nextrade_security::web::{ok, ApiResult};

use crate::AdminState;

/// SEO 设置域路由（挂载于 `/adminapi` 下）。
pub fn routes(state: &AdminState) -> Router<AdminState> {
    let _ = state;
    Router::new()
        .route(
            "/setting/seo/translateToSeoIdentification",
            get(translate_to_seo_identification),
        )
        .route(
            "/setting/seo/batchUpdateCategoryLink",
            post(batch_update_category_link),
        )
        .route(
            "/setting/seo/batchUpdateProductLink",
            post(batch_update_product_link),
        )
        // 收录检查 / 内容排查（原版有 · v6.0.1）：v6 需 seoSettingManage，
        // NexTrade 对位 platform_only（检查会按 pcDomain 出站请求店面，
        // 内容排查为全站目录口径，均不应下放店铺账号）
        .merge(
            Router::new()
                .route("/setting/seo/indexing", get(indexing))
                .route("/setting/seo/indexing/check", post(indexing_check))
                .route("/setting/seo/issues", get(issues))
                // TDK 模板域（原版有 · v6.0.1）：读/存/预览，平台口径
                .route("/setting/seo/templates", get(template_settings))
                .route("/setting/seo/templates/save", post(save_template_settings))
                .route("/setting/seo/preview", post(preview_template))
                .route("/setting/seo/issues/recheck", post(issues_recheck))
                .route("/setting/seo/objectSeo", get(object_seo))
                .route("/setting/seo/saveObjectSeo", post(save_object_seo))
                .layer(axum::middleware::from_fn(
                    crate::support::tenant::platform_only,
                )),
        )
}

/// 本域已实现路由（用于 `/openapi/coverage` 覆盖率统计）。
#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    [
        (
            "GET",
            "/adminapi/setting/seo/translateToSeoIdentification",
            "SeoController.translateToEnglish",
        ),
        (
            "POST",
            "/adminapi/setting/seo/batchUpdateCategoryLink",
            "SeoController.batchUpdateCategoryLink",
        ),
        (
            "POST",
            "/adminapi/setting/seo/batchUpdateProductLink",
            "SeoController.batchUpdateProductLink",
        ),
        ("GET", "/adminapi/setting/seo/indexing", "SeoController.indexing"),
        (
            "POST",
            "/adminapi/setting/seo/indexing/check",
            "SeoController.indexingCheck",
        ),
        ("GET", "/adminapi/setting/seo/issues", "SeoController.issues"),
        ("GET", "/adminapi/setting/seo/templates", "SeoController.templates"),
        ("POST", "/adminapi/setting/seo/templates/save", "SeoController.saveTemplates"),
        ("POST", "/adminapi/setting/seo/preview", "SeoController.preview"),
        (
            "POST",
            "/adminapi/setting/seo/issues/recheck",
            "SeoController.issuesRecheck",
        ),
        ("GET", "/adminapi/setting/seo/objectSeo", "SeoController.objectSeo"),
        (
            "POST",
            "/adminapi/setting/seo/saveObjectSeo",
            "SeoController.saveObjectSeo",
        ),
    ]
    .iter()
    .map(|(m, p, j)| nextrade_openapi::RouteDoc::new(m, p, j))
    .collect()
}

/// `GET /adminapi/setting/seo/translateToSeoIdentification?chineseText=`：
/// 中文转英文并格式化。
///
/// 对应 Java `SeoController.translateToEnglish(@RequestParam("chineseText"))` →
/// `TranslationsService#getTranslations("en", chineseText)` +
/// `SeoIdentificationUtil#formatEnglishText`。
///
/// 接翻译座位（langType 火山/百炼）；无 CJK 名称直接格式化。
/// Java 返回裸 `String`，经 `GlobalResponseAdvice` 包成 `AjaxResult`，
/// 故 Rust 侧返回 `ApiResult<String>`（`data` 为格式化后的英文）。
async fn translate_to_seo_identification(
    State(state): State<AdminState>,
    Query(q): Query<TranslateSeoQuery>,
) -> ApiResult<String> {
    ok(state
        .content
        .seo
        .translate_to_seo_identification(q.chinese_text.as_deref())
        .await?)
}

/// `POST /adminapi/setting/seo/batchUpdateCategoryLink`：商品类目链接批量更新。
///
/// 对应 Java `SeoController.batchUpdateCategoryLink()`（Java `@Async`
/// 静默；我方同步返回汇总，见服务层口径）。
async fn batch_update_category_link(
    State(state): State<AdminState>,
) -> ApiResult<nextrade_services::content::seo::SeoBatchResult> {
    ok(state.content.seo.batch_update_category_link().await?)
}

/// `POST /adminapi/setting/seo/batchUpdateProductLink`：商品链接批量更新。
///
/// 对应 Java `SeoController.batchUpdateProductLink()`（同步汇总，同分类）。
async fn batch_update_product_link(
    State(state): State<AdminState>,
) -> ApiResult<nextrade_services::content::seo::SeoBatchResult> {
    ok(state.content.seo.batch_update_product_link().await?)
}


/// `GET /adminapi/setting/seo/indexing`：收录概览（sitemap/robots 地址 +
/// 可索引计数 + 内容问题对象数）。对应 v6 `SeoController.indexing`。
async fn indexing(State(state): State<AdminState>) -> ApiResult<SeoIndexingVO> {
    ok(state.content.seo.indexing().await?)
}

/// `POST /adminapi/setting/seo/indexing/check`：收录检查（同步六项，
/// 单项超时 5 秒，按 pcDomain 请求店面）。对应 v6 `SeoController.indexingCheck`。
async fn indexing_check(State(state): State<AdminState>) -> ApiResult<SeoIndexingCheckVO> {
    ok(state.content.seo.indexing_check().await?)
}

/// `GET /adminapi/setting/seo/issues`：内容排查列表（objectType /
/// issueType / keyword / page / size）。对应 v6 `SeoController.issues`。
async fn issues(
    State(state): State<AdminState>,
    Query(q): Query<SeoIssueQuery>,
) -> ApiResult<PageResult<SeoIssueVO>> {
    ok(state.content.seo.issues(&q).await?)
}

/// `GET /adminapi/setting/seo/templates`：TDK 模板设置读（siteName/
/// shareImage/五类模板）。对应 v6 `SeoController.getSettings` 子集。
async fn template_settings(State(state): State<AdminState>) -> ApiResult<SeoTemplateSettingsVO> {
    ok(state.content.seo.template_settings().await?)
}

/// `POST /adminapi/setting/seo/templates/save`：模板设置保存。
async fn save_template_settings(
    State(state): State<AdminState>,
    Json(param): Json<SeoSaveTemplatesParam>,
) -> ApiResult<SeoTemplateSettingsVO> {
    ok(state.content.seo.save_template_settings(&param).await?)
}

/// `POST /adminapi/setting/seo/preview`：编辑中模板预览（后端渲染）。
async fn preview_template(
    State(state): State<AdminState>,
    Json(param): Json<SeoPreviewParam>,
) -> ApiResult<SeoPreviewVO> {
    ok(state.content.seo.preview_template(&param).await?)
}

/// `POST /adminapi/setting/seo/issues/recheck`：内容检查全量重算落表
/// （同步，幂等）。对应 v6 `SeoController.issuesRecheck`（v6 异步+进度）。
async fn issues_recheck(State(state): State<AdminState>) -> ApiResult<SeoRecheckVO> {
    ok(state.content.seo.issues_recheck().await?)
}

/// `GET /adminapi/setting/seo/objectSeo?objectType=&objectId=`：对象级
/// SEO 字段（内容排查抽屉取数）。对应 v6 `SeoController.objectSeo`。
async fn object_seo(
    State(state): State<AdminState>,
    Query(q): Query<ObjectSeoQuery>,
) -> ApiResult<ObjectSeoVO> {
    ok(state.content.seo.object_seo(&q).await?)
}

/// `POST /adminapi/setting/seo/saveObjectSeo`：保存对象 SEO 标题/描述/
/// 标识并刷新该对象问题标记。对应 v6 `SeoController.saveObjectSeo`。
async fn save_object_seo(
    State(state): State<AdminState>,
    Json(dto): Json<SaveObjectSeoDTO>,
) -> ApiResult<ObjectSeoVO> {
    ok(state.content.seo.save_object_seo(&dto).await?)
}
