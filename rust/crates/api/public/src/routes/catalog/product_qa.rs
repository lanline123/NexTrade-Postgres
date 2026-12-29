//! Public discussions are separate from private member feedback.
use crate::PublicState;
use axum::{
    extract::{Query, State},
    routing::{get, post},
    Extension, Json, Router,
};
use nextrade_core::{
    models::member::user_feedback_client::contains_sensitive,
    types::{PageQuery, PageResult},
    Error,
};
use nextrade_infrastructure::db::repo::member::mini_shop_scope::MiniShopScope;
use nextrade_security::web::{ok, ApiResult, AppError, AuthUser};
use serde::{Deserialize, Serialize};

pub fn public_routes() -> Router<PublicState> {
    Router::new().route("/product/qa/list", get(list))
}

// Mounted by merge_authorized, behind the normal member authentication middleware.
pub fn authorized_routes() -> Router<PublicState> {
    Router::new().route("/product/qa/publish", post(publish))
}

pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    vec![
        nextrade_openapi::RouteDoc::new("GET", "/api/product/qa/list", "ProductQA.list"),
        nextrade_openapi::RouteDoc::new("POST", "/api/product/qa/publish", "ProductQA.publish"),
    ]
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct QueryParams {
    product_id: i32,
    question_id: Option<i32>,
    page: Option<u64>,
    size: Option<u64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Publication {
    product_id: i32,
    question_id: Option<i32>,
    content: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    id: i32,
    content: String,
    add_time: String,
    answer_count: i64,
    latest_answer: Option<String>,
}

fn invalid(message: &str) -> AppError {
    AppError(Error::biz(1001, message.to_owned()))
}
fn database(e: sqlx::Error) -> AppError {
    AppError(Error::Database(e.to_string()))
}

const LIST: &str = r#"
WITH eligible AS (
    SELECT q.id, q.content, q.created_at, count(*) OVER () AS total
    FROM product_qa q JOIN product p ON p.product_id=q.product_id
    WHERE p.product_id=$1 AND p.is_delete=0 AND p.product_status=1
      AND ($2::int IS NULL OR p.shop_id=$2)
      AND q.visible AND q.question_id IS NOT DISTINCT FROM $3::int
      AND ($3 IS NULL OR EXISTS (
        SELECT 1 FROM product_qa root WHERE root.id=$3 AND root.product_id=$1
          AND root.visible AND root.question_id IS NULL))
    ORDER BY q.id DESC LIMIT $4 OFFSET $5
)
SELECT e.id,e.content,to_char(to_timestamp(e.created_at) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD HH24:MI'),
       e.total,a.answer_count,a.latest
FROM eligible e LEFT JOIN LATERAL (
    SELECT count(*) OVER () AS answer_count, r.content AS latest
    FROM product_qa r WHERE r.question_id=e.id AND r.product_id=$1 AND r.visible
    ORDER BY r.id DESC LIMIT 1
) a ON true ORDER BY e.id DESC"#;

async fn list(
    State(state): State<PublicState>,
    Query(q): Query<QueryParams>,
) -> ApiResult<PageResult<Entry>> {
    let page = PageQuery {
        page: q.page.unwrap_or(1).clamp(1, 1_000_000),
        page_size: q.size.unwrap_or(10).clamp(1, 30),
    };
    let (limit, offset) = page.limit_offset();
    let rows = sqlx::query_as::<_, (i32, String, String, i64, Option<i64>, Option<String>)>(LIST)
        .bind(q.product_id)
        .bind(MiniShopScope::current().shop_id())
        .bind(q.question_id)
        .bind(limit)
        .bind(offset)
        .fetch_all(&state.repos.pool)
        .await
        .map_err(database)?;
    let total = rows.first().map_or(0, |row| row.3 as u64);
    let records = rows
        .into_iter()
        .map(|(id, content, add_time, _, count, latest_answer)| Entry {
            id,
            content,
            add_time,
            answer_count: count.unwrap_or_default(),
            latest_answer,
        })
        .collect();
    ok(PageResult::new(total, records, &page))
}

const PUBLISH: &str = r#"
INSERT INTO product_qa(product_id,author_id,question_id,content)
SELECT p.product_id,$2,$3,$4 FROM product p
WHERE p.product_id=$1 AND p.is_delete=0 AND p.product_status=1
  AND ($5::int IS NULL OR p.shop_id=$5)
  AND ($3::int IS NULL OR EXISTS (
      SELECT 1 FROM product_qa root WHERE root.id=$3 AND root.product_id=$1
        AND root.visible AND root.question_id IS NULL))
RETURNING id"#;

fn validate(content: &str, words: Option<&str>) -> Result<(), AppError> {
    if !(1..=200).contains(&content.trim().chars().count()) || content.contains('\0') {
        return Err(invalid("请输入 1 到 200 字的内容"));
    }
    if contains_sensitive(content, words) {
        return Err(invalid("内容包含敏感词，请修改后发布"));
    }
    Ok(())
}

async fn publish(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<Publication>,
) -> ApiResult<i32> {
    let content = dto.content.trim();
    let words = sqlx::query_scalar::<_, Option<String>>(
        "SELECT biz_val FROM config WHERE biz_code='msgHackWord' AND COALESCE(is_del,0)=0 LIMIT 1",
    )
    .fetch_optional(&state.repos.pool)
    .await
    .map_err(database)?
    .flatten();
    validate(content, words.as_deref())?;
    let id = sqlx::query_scalar::<_, i32>(PUBLISH)
        .bind(dto.product_id)
        .bind(auth.id)
        .bind(dto.question_id)
        .bind(content)
        .bind(MiniShopScope::current().shop_id())
        .fetch_optional(&state.repos.pool)
        .await
        .map_err(database)?
        .ok_or_else(|| invalid("商品或问题已不可用"))?;
    ok(id)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn public_posts_are_bounded_and_filtered() {
        assert!(validate("  ", None).is_err());
        assert!(validate(&"问".repeat(200), None).is_ok());
        assert!(validate(&"问".repeat(201), None).is_err());
        assert!(validate("测试敏感词", Some("示例,敏感词")).is_err());
    }
    #[test]
    fn public_response_omits_member_identity() {
        let row = Entry {
            id: 1,
            content: "问题".into(),
            add_time: String::new(),
            answer_count: 1,
            latest_answer: Some("回答".into()),
        };
        let json = serde_json::to_value(row).unwrap();
        assert_eq!(json["answerCount"], 1);
        assert_eq!(json["latestAnswer"], "回答");
        assert_eq!(json.as_object().unwrap().len(), 5);
    }
}
