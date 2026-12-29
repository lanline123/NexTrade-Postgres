//! 游客购物、查单和付款是三种独立权限。会话凭证不签发会员 JWT。
use super::*;
use nextrade_core::{Error, Result as CoreResult};
use nextrade_security::web::client_ip;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use uuid::Uuid;

pub fn routes(state: &PublicState) -> Router<PublicState> {
    let cart = Router::new()
        .route("/cart/cart/list", get(cart_list))
        .route("/cart/cart/addToCart", post(cart_add))
        .route("/cart/cart/updateItem", post(cart_update))
        .route("/cart/cart/updateCheck", post(cart_check))
        .route("/cart/cart/removeItem", post(cart_remove))
        .route("/cart/cart/clear", post(cart_clear))
        .merge(routes::trade::cart_summary::routes(state))
        .merge(routes::trade::check::routes(state))
        .merge(routes::member::user_address_client::routes(state))
        .route("/order/check/submit", post(submit))
        .route(
            "/order/pay/paymentList",
            get(routes::payment::pay::payment_list),
        )
        .route(
            "/o2o/orderPickup/getDeliveryOptions",
            get(routes::o2o_client::delivery_options),
        )
        .layer(middleware::from_fn_with_state(state.clone(), cart_auth));
    let pay = routes::payment::pay::payment_routes()
        .route("/user/order/detail", get(order_detail))
        .layer(middleware::from_fn_with_state(state.clone(), payment_auth));
    Router::new()
        .merge(cart)
        .merge(pay)
        .route("/enabled", get(enabled))
        .route("/session", post(session))
        .route("/orders", post(orders))
        .route(
            "/user/order/offlinePaymentClaim/detail",
            get(offline_detail),
        )
        .route(
            "/user/order/offlinePaymentClaim/submit",
            post(offline_submit),
        )
        .route("/password", post(change_password))
        .route(
            "/claim",
            post(claim).layer(middleware::from_fn_with_state(
                state.jwt.clone(),
                require_auth,
            )),
        )
}

fn db(e: sqlx::Error) -> Error {
    tracing::error!("游客购买存储失败: {}", e);
    Error::biz_msg("游客购买服务暂时不可用")
}

async fn available(s: &PublicState) -> CoreResult<bool> {
    let value = s
        .repos
        .system
        .config_basic
        .find_by_code("isGuestCheckout")
        .await?;
    Ok(
        nextrade_core::models::system::switch_gate::switch_explicitly_on(value.as_deref())
            && nextrade_services::system::price_gate::resolve_price_access(&s.repos, None)
                .await?
                .can_view(),
    )
}

async fn enabled(State(s): State<PublicState>) -> ApiResult<bool> {
    ok(available(&s).await?)
}

fn digest(token: &str) -> Vec<u8> {
    Sha256::digest(token.as_bytes()).to_vec()
}

fn secret() -> String {
    format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}

fn authorization(headers: &HeaderMap) -> CoreResult<Vec<u8>> {
    headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Guest "))
        .filter(|s| s.len() == 64)
        .map(digest)
        .ok_or_else(|| Error::biz_msg("游客凭证已失效"))
}

// 跨实例共用的固定时间窗。限制昂贵的密码派生、游客建档与查询尝试。
async fn limit(s: &PublicState, key: &str, max: i32) -> CoreResult<()> {
    let hits: i32 = sqlx::query_scalar(
        "INSERT INTO guest_request_limit AS l (bucket, reset_at, hits)
         VALUES ($1, extract(epoch from now())::bigint+60,1)
         ON CONFLICT(bucket) DO UPDATE SET
         hits=CASE WHEN l.reset_at<=extract(epoch from now())::bigint THEN 1 ELSE l.hits+1 END,
         reset_at=CASE WHEN l.reset_at<=extract(epoch from now())::bigint THEN excluded.reset_at ELSE l.reset_at END
         RETURNING hits",
    )
    .bind(digest(key))
    .fetch_one(&s.repos.pool)
    .await
    .map_err(db)?;
    if hits > max {
        return Err(Error::biz_msg("操作频繁，请稍后再试"));
    }
    Ok(())
}

async fn session(State(s): State<PublicState>, headers: HeaderMap) -> ApiResult<String> {
    if !available(&s).await? {
        return Err(Error::biz_msg("请先登录").into());
    }
    limit(&s, &format!("cart:{}", client_ip(&headers)), 20).await?;
    let token = secret();
    let mut tx = s.repos.pool.begin().await.map_err(db)?;
    // 为现有购物车、地址和订单仓储分配独立 ID。无登录密码、无手机号或邮箱、禁用登录。
    let uid: i32 = sqlx::query_scalar(
        r#"INSERT INTO "user"
        (username,avatar,mobile,email,nickname,password,reg_time,last_ip,wechat_img,admin_note,status,user_type)
        VALUES ($1,'','','','游客','',extract(epoch from now())::integer,'','','游客购物会话',0,0) RETURNING user_id"#,
    )
    .bind(format!("guest_{}", Uuid::new_v4().simple()))
    .fetch_one(&mut *tx).await.map_err(db)?;
    sqlx::query("INSERT INTO guest_cart_session VALUES ($1,$2,extract(epoch from now())::bigint+7*86400)")
        .bind(digest(&token))
        .bind(uid)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    tx.commit().await.map_err(db)?;
    ok(token)
}

pub(crate) async fn session_owner(s: &PublicState, token: Option<&str>) -> CoreResult<Option<i32>> {
    let Some(token) = token.filter(|v|v.len()==64) else {return Ok(None)};
    sqlx::query_scalar("SELECT user_id FROM guest_cart_session WHERE token_hash=$1 AND expires_at>extract(epoch from now())::bigint")
        .bind(digest(token)).fetch_optional(&s.repos.pool).await.map_err(db)
}

fn guest(uid: i32) -> AuthUser {
    AuthUser::new(uid, "游客".into(), None, Some("guest".into()), None)
}

async fn cart_auth(
    State(s): State<PublicState>,
    mut req: Request,
    next: Next,
) -> Result<Response, AppError> {
    if !available(&s).await? {
        return Err(Error::biz_msg("请先登录").into());
    }
    let uid: i32 = sqlx::query_scalar(
        "SELECT user_id FROM guest_cart_session WHERE token_hash=$1 AND expires_at>extract(epoch from now())::bigint",
    )
    .bind(authorization(req.headers())?)
    .fetch_optional(&s.repos.pool)
    .await
    .map_err(db)?
    .ok_or_else(|| Error::biz(4101, "购物会话已过期，请重新加购"))?;
    req.headers_mut().remove(header::AUTHORIZATION);
    req.headers_mut().remove(header::COOKIE);
    req.extensions_mut().insert(guest(uid));
    req.extensions_mut()
        .insert(routes::payment::pay::OptionalUser(Some(guest(uid))));
    Ok(next.run(req).await)
}

#[derive(Deserialize)]
pub(crate) struct Credentials {
    contact: String,
    password: String,
}

fn normalize(raw: &str) -> CoreResult<String> {
    let value = raw.trim();
    if let Some((local, domain)) = value.split_once('@') {
        if value.len() <= 128
            && !local.is_empty()
            && local.len() <= 64
            && !local.starts_with('.')
            && !local.ends_with('.')
            && !local.contains("..")
            && local
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"._%+-".contains(&b))
            && domain.contains('.')
            && domain.split('.').all(|p| {
                !p.is_empty()
                    && !p.starts_with('-')
                    && !p.ends_with('-')
                    && p.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
            })
        {
            return Ok(value.to_ascii_lowercase());
        }
    } else {
        let digits = value.strip_prefix('+').unwrap_or(value);
        if (7..=15).contains(&digits.len()) && digits.bytes().all(|b| b.is_ascii_digit()) {
            return Ok(value.to_string());
        }
    }
    Err(Error::biz_msg("请输入有效的手机号或邮箱"))
}

async fn derive(contact: String, password: String) -> CoreResult<Vec<u8>> {
    if !(6..=64).contains(&password.chars().count()) || password.trim().is_empty() {
        return Err(Error::biz_msg("查询密码须为 6 至 64 个字符"));
    }
    static SLOTS: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(4);
    let slot = SLOTS
        .try_acquire()
        .map_err(|_| Error::biz_msg("服务繁忙，请稍后再试"))?;
    tokio::task::spawn_blocking(move || {
        let _permit = slot;
        nextrade_security::password::guest_order_hash(&contact, &password).map(|v| v.to_vec())
    })
    .await
    .map_err(|_| Error::biz_msg("查询密码处理失败"))?
}

pub(crate) async fn credentials(
    s: &PublicState,
    headers: &HeaderMap,
    c: Credentials,
) -> CoreResult<(String, Vec<u8>)> {
    let contact = normalize(&c.contact)?;
    limit(s, &format!("ip:{}", client_ip(headers)), 30).await?;
    limit(s, &format!("contact:{contact}"), 12).await?;
    let hash = derive(contact.clone(), c.password).await?;
    Ok((contact, hash))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Submission {
    guest: Credentials,
    #[serde(flatten)]
    order: OrderCreateDTO,
}

async fn submit(
    State(s): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    headers: HeaderMap,
    Json(body): Json<Submission>,
) -> ApiResult<Value> {
    let (contact, hash) = credentials(&s, &headers, body.guest).await?;
    let mut dto = body.order;
    dto.order_source = Some("guest".into());
    dto.pos_user_id = None;
    dto.shipping_method = dto.delivery_type.or(dto.shipping_method);
    if dto.shipping_method == Some(2)
        && (dto
            .pickup_contact_name
            .as_deref()
            .unwrap_or("")
            .trim()
            .is_empty()
            || dto
                .pickup_contact_mobile
                .as_deref()
                .unwrap_or("")
                .trim()
                .is_empty())
    {
        return Err(Error::biz_msg("请填写自提联系人及手机号").into());
    }
    dto.use_balance = None;
    dto.use_points = None;
    dto.use_gift_card_id = None;
    dto.use_gift_card_sn = None;
    dto.use_coupon_ids = None;
    dto.coupon_id = None;
    let vo = s
        .trade
        .order
        .create_with_access(auth.id, &dto, Some((&contact, &hash)))
        .await?;
    // 幂等重放也必须验证本次凭证，不能凭购物会话换取别的订单权限。
    let grant = grant(&s, &contact, &hash, Some(vo.order_id)).await?;
    let mut result = json!(vo);
    result["guestGrant"] = json!(grant);
    ok(result)
}

async fn grant(s: &PublicState, contact: &str, hash: &[u8], id: Option<i32>) -> CoreResult<String> {
    let token = secret();
    let rows = sqlx::query(
        "INSERT INTO guest_order_grant (token_hash,order_id,expires_at)
        SELECT $1,order_id,extract(epoch from now())::bigint+3600 FROM guest_order_access
        WHERE contact=$2 AND password_hash=$3 AND ($4::int IS NULL OR order_id=$4)
        AND claimed_by IS NULL FOR SHARE",
    )
    .bind(digest(&token))
    .bind(contact)
    .bind(hash)
    .bind(id)
    .execute(&s.repos.pool)
    .await
    .map_err(db)?
    .rows_affected();
    if rows == 0 {
        return Err(Error::biz_msg(
            "没有匹配的游客订单，请核对凭证或登录查看已关联订单",
        ));
    }
    Ok(token)
}

#[derive(Deserialize)]
struct Lookup {
    #[serde(flatten)]
    credentials: Credentials,
    before: Option<i32>,
}

async fn orders(
    State(s): State<PublicState>,
    headers: HeaderMap,
    Json(q): Json<Lookup>,
) -> ApiResult<Value> {
    let (contact, hash) = credentials(&s, &headers, q.credentials).await?;
    let token = grant(&s, &contact, &hash, None).await?;
    let rows: Vec<(i32, i32, i32)> = sqlx::query_as(
        r#"SELECT o.order_id,o.user_id,g.order_id
        FROM guest_order_grant g JOIN "order" o ON
        (o.order_id=g.order_id OR o.parent_order_id=g.order_id)
        JOIN guest_order_access a ON a.order_id=g.order_id
        WHERE g.token_hash=$1 AND a.claimed_by IS NULL AND o.is_del=0 AND o.is_valid=1
        AND ($2::int IS NULL OR o.order_id<$2) ORDER BY o.order_id DESC LIMIT 21"#,
    )
    .bind(digest(&token))
    .bind(q.before)
    .fetch_all(&s.repos.pool)
    .await
    .map_err(db)?;
    let more = rows.len() > 20;
    let mut records = Vec::new();
    for (id, uid, root) in rows.into_iter().take(20) {
        let (order, _) = s.trade.order.detail(id, Some(uid)).await?;
        let mut items = order.items;
        if order.pay_status == 2 && matches!(order.order_status, 1 | 2 | 5)
            && order.digital_access.as_ref().is_none_or(|d| d["mode"] == "opened")
            && items.iter().any(|it| matches!(it["productType"].as_i64(), Some(2 | 3))) {
            let rows = s.catalog.upstream_source.delivery_for_order(uid,id).await?;
            for item in &mut items {
                if let Some(row) = rows.iter().find(|r| item["itemId"] == r.order_item_id) {
                    item["upstream"] = json!({"contents":row.items,"resultText":row.result_text,"fulfillUrl":row.fulfill_url});
                }
                for file in item["deliveryFiles"].as_array_mut().into_iter().flatten() {
                    let Some(fid) = file["fileId"].as_i64() else {continue};
                    let dto = nextrade_core::models::catalog::product_delivery::RequestDownloadDTO {
                        order_id: Some(id), file_id: fid as i32, ..Default::default()
                    };
                    if let Ok(grant) = s.catalog.product_delivery.request_download(uid,&dto).await {
                        file["url"] = json!(grant.download_url);
                    }
                }
            }
        }
        records.push(json!({"orderId":id,"rootId":root,"orderSn":order.order_sn,
            "orderStatusName":order.order_status_name,"payStatusName":order.pay_status_name,
            "totalAmount":order.total_amount,"addTime":order.add_time,"items":items,
            "trackingNo":order.tracking_no,"logisticsName":order.logistics_name,
            "digitalAccess":order.digital_access,"giftInfo":order.gift_info,
            "toPay":order.available_actions["toPay"]}));
    }
    ok(json!({"records":records,"more":more,"guestGrant":token}))
}

async fn payment_auth(
    State(s): State<PublicState>,
    mut req: Request,
    next: Next,
) -> Result<Response, AppError> {
    let q = Query::<nextrade_core::models::payment::pay::PayCreateQuery>::try_from_uri(req.uri())
        .map_err(|_| Error::biz_msg("订单参数错误"))?;
    if matches!(q.r#type.as_deref(), Some("balance" | "applepay")) {
        return Err(Error::biz_msg("请选择其他在线支付方式").into());
    }
    let uid = authorized_order(&s, req.headers(), q.id).await?;
    let auth = guest(uid);
    req.extensions_mut()
        .insert(routes::payment::pay::OptionalUser(Some(auth.clone())));
    req.extensions_mut().insert(auth);
    Ok(next.run(req).await)
}

use nextrade_core::models::trade::offline_claim::{
    OfflinePaymentClaimSubmitDTO, OfflinePaymentClaimVO,
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct OfflineQuery {
    order_id: i32,
}

async fn offline_detail(
    State(s): State<PublicState>,
    headers: HeaderMap,
    Query(q): Query<OfflineQuery>,
) -> ApiResult<Option<OfflinePaymentClaimVO>> {
    let uid = authorized_order(&s, &headers, Some(q.order_id)).await?;
    ok(s.trade.order.offline_claim_latest(q.order_id, uid).await?)
}

async fn offline_submit(
    State(s): State<PublicState>,
    headers: HeaderMap,
    Json(q): Json<OfflinePaymentClaimSubmitDTO>,
) -> ApiResult<i32> {
    let uid = authorized_order(&s, &headers, q.order_id).await?;
    ok(s.trade.order.offline_claim_submit(uid, q).await?)
}

pub(crate) async fn authorized_order(
    s: &PublicState,
    headers: &HeaderMap,
    id: Option<i32>,
) -> CoreResult<i32> {
    let uid: i32 = sqlx::query_scalar(
        r#"SELECT o.user_id FROM guest_order_grant g
        JOIN guest_order_access a ON a.order_id=g.order_id
        JOIN "order" o ON o.order_id=g.order_id OR o.parent_order_id=g.order_id
        WHERE g.token_hash=$1 AND g.expires_at>extract(epoch from now())::bigint AND a.claimed_by IS NULL
        AND o.is_del=0 AND o.order_id=$2"#,
    )
    .bind(authorization(headers)?)
    .bind(id)
    .fetch_optional(&s.repos.pool)
    .await
    .map_err(db)?
    .ok_or_else(|| Error::biz_msg("请重新查询游客订单后支付"))?;
    Ok(uid)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Change {
    #[serde(flatten)]
    credentials: Credentials,
    order_id: i32,
    new_password: String,
}

async fn change_password(
    State(s): State<PublicState>,
    headers: HeaderMap,
    Json(q): Json<Change>,
) -> ApiResult<bool> {
    let (contact, hash) = credentials(&s, &headers, q.credentials).await?;
    let new_hash = derive(contact.clone(), q.new_password).await?;
    let mut tx = s.repos.pool.begin().await.map_err(db)?;
    let updated = sqlx::query(
        "UPDATE guest_order_access SET password_hash=$1
        WHERE order_id=$2 AND contact=$3 AND password_hash=$4 AND claimed_by IS NULL",
    )
    .bind(new_hash)
    .bind(q.order_id)
    .bind(contact)
    .bind(hash)
    .execute(&mut *tx)
    .await
    .map_err(db)?;
    if updated.rows_affected() != 1 {
        return Err(Error::biz_msg("没有匹配的游客订单").into());
    }
    sqlx::query("DELETE FROM guest_order_grant WHERE order_id=$1")
        .bind(q.order_id)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    tx.commit().await.map_err(db)?;
    ok(true)
}

#[derive(Deserialize)]
struct Claim {
    token: String,
}

async fn claim(
    State(s): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(q): Json<Claim>,
) -> ApiResult<u64> {
    if auth.admin_type.as_deref() != Some("member") {
        return Err(Error::Forbidden("请使用会员账号关联订单".into()).into());
    }
    let count = claim_verified(&s, auth.id, &q.token).await?;
    if count == 0 {
        return Err(Error::biz_msg("请先验证账号的同一手机号或邮箱，并重新查单").into());
    }
    ok(count)
}

// 持有有效查询结果，且正式账号已验证同一联系方式。关联与撤销游客授权原子执行。
pub(super) async fn claim_verified(s: &PublicState, uid: i32, token: &str) -> CoreResult<u64> {
    let mut tx = s.repos.pool.begin().await.map_err(db)?;
    let roots: Vec<i32> = sqlx::query_scalar(
        r#"UPDATE guest_order_access a SET claimed_by=$1
        FROM guest_order_grant g,"user" u WHERE g.order_id=a.order_id AND u.user_id=$1
        AND g.token_hash=$2 AND g.expires_at>extract(epoch from now())::bigint AND a.claimed_by IS NULL
        AND ((u.mobile_validated=1 AND a.contact=u.mobile) OR
             (u.email_validated=1 AND a.contact=lower(u.email)))
        RETURNING a.order_id"#,
    )
    .bind(uid)
    .bind(digest(token))
    .fetch_all(&mut *tx)
    .await
    .map_err(db)?;
    if roots.is_empty() {
        return Ok(0);
    }
    let ids: Vec<i32> = sqlx::query_scalar(
        r#"UPDATE "order" SET user_id=$1
        WHERE order_id=ANY($2) OR parent_order_id=ANY($2) RETURNING order_id"#,
    )
    .bind(uid)
    .bind(&roots)
    .fetch_all(&mut *tx)
    .await
    .map_err(db)?;
    sqlx::query("UPDATE order_gift SET buyer_user_id=$1 WHERE order_id=ANY($2)")
        .bind(uid).bind(&roots).execute(&mut *tx).await.map_err(db)?;
    sqlx::query("UPDATE order_item SET user_id=$1 WHERE order_id=ANY($2)")
        .bind(uid)
        .bind(&ids)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    sqlx::query("DELETE FROM guest_order_grant WHERE order_id=ANY($1)")
        .bind(&roots)
        .execute(&mut *tx)
        .await
        .map_err(db)?;
    tx.commit().await.map_err(db)?;
    Ok(roots.len() as u64)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn normalizes_contact_only() {
        assert_eq!(normalize(" A+b@Example.COM ").unwrap(), "a+b@example.com");
        assert_eq!(normalize(" 13800138000 ").unwrap(), "13800138000");
        for bad in ["", "abc", "123", "a@@b.com", "a@b", "a@.net", "ab c@x.com"] {
            assert!(normalize(bad).is_err());
        }
    }
    #[test]
    fn guest_submit_requires_credentials_and_preserves_order_fields() {
        assert!(serde_json::from_value::<Submission>(json!({"cartIds":[1]})).is_err());
        let q: Submission = serde_json::from_value(
            json!({"guest":{"contact":"13800138000","password":"000123"},
            "cartIds":[2,4],"addressId":11,"idempotencyKey":"1234567890123456"}),
        )
        .unwrap();
        assert_eq!(q.order.cart_ids, vec![2, 4]);
        assert_eq!(q.order.address_id, Some(11));
        assert_eq!(q.guest.password, "000123");
    }
    #[tokio::test]
    async fn matches_only_same_pair() {
        let key = |contact: &str, pwd: &str| derive(contact.to_string(), pwd.to_string());
        assert!(key("13800138000", "  ").await.is_err());
        let a = key("13800138000", "123456").await.unwrap();
        assert_eq!(a, key("13800138000", "123456").await.unwrap());
        assert_ne!(a, key("13800138000", "888888").await.unwrap());
        assert_ne!(a, key("13800138001", "123456").await.unwrap());
    }
}
