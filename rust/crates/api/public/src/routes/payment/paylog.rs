//! 商城前台支付路由。
//!
//! 回调路径对齐原 Java `PayController`（`/api/order/pay`）：
//!
//! | 本模块路由 | 原 Java |
//! |-----------|---------|
//! | `POST /api/order/pay/notify/{payType}` | `PayController.notify` |
//! | `POST /api/order/pay/refundNotify/{payType}` | `PayController.refundNotify` |
//! | `POST /api/order/pay/notify/lakala` | `PayController.lakalaNotify` |
//! | `POST /api/order/pay/refundNotify/huifu` | `PayController.refundNotify`（汇付专属形态：RSA 验签 + 纯文本应答） |
//! | `POST /api/pay/prepare` | Rust 版新增（原系统由 `/api/order/pay/create` 承担） |
//! | `GET  /api/pay/refunds` | Rust 版新增（原系统无退款记录查询端点） |
//!
//! **安全说明**：`notify` 系列接口为公开接口，但**必须通过渠道签名校验**
//! 后才落库：微信支付 v3（SHA256-RSA 验签 + AES-256-GCM 解密 `resource`）、
//! 支付宝（RSA2 验签 + `trade_status` 判定）。其它渠道在拿到凭据前返回明确
//! 「待联调」错误，不信任裸 JSON 回调。

use axum::{
    body::Bytes,
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Extension, Json, Router,
};
use rust_decimal::Decimal;
use serde::Deserialize;
use std::collections::BTreeMap;
use nextrade_core::models::payment::paylog::{PayOrderType, PaylogRefundVO, RefundStatus};
use nextrade_security::web::{ok, ApiResult, AppError, AuthUser};
use nextrade_services::payment::paylog::PaylogOrderRef;

use crate::PublicState;

/// 支付域**需登录**路由（外层已套 `require_auth`）。
pub fn authorized_routes() -> Router<PublicState> {
    Router::new()
        .route("/pay/prepare", post(prepare))
        .route("/pay/refunds", get(refunds))
}

/// 支付域**公开**路由（渠道回调，靠签名而非登录态鉴权）。
///
/// 路径参数名沿用原 Java 的 `payType`（camelCase），以便与契约逐字符对齐。
pub fn public_routes() -> Router<PublicState> {
    Router::new()
        // 海外渠道回调路径更具体，需先于 `{payType}` 注册
        .route("/order/pay/notify/stripe", get(stripe_notify).post(stripe_notify))
        .route("/order/pay/notify/xendit", post(xendit_notify))
        .route("/order/pay/notify/antom", post(antom_notify))
        .route("/order/pay/notify/paypal", post(paypal_notify))
        .route("/order/pay/notify/lakala", post(lakala_notify))
        .route("/order/pay/notify/yabandpay", post(yabandpay_notify))
        // 新聚合通道回调（易支付/码支付为 GET+POST，需先于 {payType} 注册）
        .route("/order/pay/notify/epay", get(epay_notify).post(epay_notify))
        .route("/order/pay/notify/codepay", get(codepay_notify).post(codepay_notify))
        .route("/order/pay/notify/{payType}", post(notify))
        .route("/order/pay/refundNotify/wechat", post(wechat_refund_notify))
        // 汇付退款回调为信封形态（resp_data/sign），需先于 {payType} 的 JSON DTO 路由注册
        .route("/order/pay/refundNotify/huifu", post(huifu_refund_notify))
        .route("/order/pay/refundNotify/lakala", post(lakala_notify))
        .route("/order/pay/refundNotify/yabandpay", post(yabandpay_notify))
        .route("/order/pay/refundNotify/{payType}", post(refund_notify))
}

/// 本域已实现路由（用于 `/openapi/coverage` 覆盖率统计）。
///
/// 仅列出与原契约路径一致的端点；`/api/pay/prepare` 与 `/api/pay/refunds`
/// 属 Rust 新增，会被覆盖率报告归入 `extra_routes`。
#[must_use]
pub fn implemented_routes() -> Vec<nextrade_openapi::RouteDoc> {
    [
        ("POST", "/api/order/pay/notify/stripe", "PayController.stripeNotify"),
        ("POST", "/api/order/pay/notify/xendit", "PayController.xenditNotify"),
        ("POST", "/api/order/pay/notify/antom", "PayController.antomNotify"),
        ("POST", "/api/order/pay/notify/lakala", "PayController.lakalaNotify"),
        ("POST", "/api/order/pay/notify/yabandpay", "PayController.yabandpayNotify"),
        ("POST", "/api/order/pay/notify/{payType}", "PayController.notify"),
        ("POST", "/api/order/pay/refundNotify/{payType}", "PayController.refundNotify"),
    ]
    .iter()
    .map(|(m, p, j)| nextrade_openapi::RouteDoc::new(m, p, j))
    .collect()
}

/// 发起支付请求。
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PrepareDTO {
    order_id: i32,
    order_sn: String,
    /// 订单总额
    total_amount: Decimal,
    /// 应付金额；缺省取总额
    unpaid_amount: Option<Decimal>,
    /// 支付方式编码：wechat / alipay / balance ...
    pay_code: String,
    /// 业务类型，缺省为商品订单
    order_type: Option<i32>,
    /// 分账渠道（可选）
    profit_sharing_channel: Option<String>,
    /// 预售类型：2 = 定金预售（不参与支付单复用）
    presale_type: Option<i32>,
}

/// `POST /api/pay/prepare`：发起支付，返回支付单信息。
///
/// 对应 Java `PayService#pay` 的支付单准备阶段：
/// 创建或复用 `paylog`，返回 `paySn` 供前端调起渠道。
/// **渠道支付参数**需各渠道实现接入后填充。
async fn prepare(
    State(state): State<PublicState>,
    Extension(auth): Extension<AuthUser>,
    Json(dto): Json<PrepareDTO>,
) -> ApiResult<serde_json::Value> {
    let order_type = match dto.order_type {
        Some(t) => PayOrderType::try_from(t)
            .map_err(|_| nextrade_core::Error::Validation("业务类型非法（应为 0/1/2）".into()))?,
        None => PayOrderType::Product,
    };

    let order = PaylogOrderRef {
        order_id: dto.order_id,
        order_sn: dto.order_sn.clone(),
        total_amount: dto.total_amount,
        unpaid_amount: dto.unpaid_amount.unwrap_or(dto.total_amount),
        presale_type: dto.presale_type,
    };

    let paylog = state.payment.paylog
        .create_or_reuse(
            None,
            &order,
            &dto.pay_code,
            order_type,
            dto.unpaid_amount,
            dto.profit_sharing_channel.as_deref(),
        )
        .await?;

    tracing::info!(
        "用户 {} 发起支付: pay_sn={} order_sn={} amount={}",
        auth.id,
        paylog.pay_sn,
        dto.order_sn,
        paylog.pay_amount
    );

    ok(serde_json::json!({
        "paySn": paylog.pay_sn,
        "payCode": paylog.pay_code,
        "payAmount": paylog.pay_amount,
        "payStatus": paylog.pay_status,
        // 渠道支付参数由具体渠道实现填充（微信 JSAPI / 支付宝表单 / 跳转 URL）
        "payParams": serde_json::Value::Null,
    }))
}

/// 渠道支付回调（按 `payType` 分发验签）。
///
/// - 微信支付 v3：`Wechatpay-Signature`（SHA256-RSA）+ APIv3 密钥解密 `resource`；
/// - 支付宝：RSA2 验签 + `trade_status`（`TRADE_SUCCESS`/`TRADE_FINISHED`）；
/// - 汇付：SHA256withRSA 对回调 `data` 原文验签 + `trans_stat="S"`（原版口径）；
/// - 其它渠道：明确报「待凭据联调」，不信任未验签回调。
async fn notify(
    State(state): State<PublicState>,
    Path(pay_type): Path<String>,
    axum::extract::OriginalUri(uri): axum::extract::OriginalUri,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Response, AppError> {
    let configs = state.payment.pay.channel_configs().await?;
    let body_str = String::from_utf8_lossy(&body).to_string();
    match pay_type.as_str() {
        // —— 微信支付 v3 ——
        "wechat" | "wechatPartner" | "wechatCombine" | "wechatH5" => {
            let public_key = configs
                .wechat
                .public_key_pem
                .clone()
                .filter(|v| !v.trim().is_empty())
                .ok_or_else(|| AppError(nextrade_core::Error::biz(1001, "微信支付未配置：缺少 wechatPayPublicKey")))?;
            let api_v3_key = configs
                .wechat
                .api_v3_key
                .clone()
                .filter(|v| !v.trim().is_empty())
                .ok_or_else(|| AppError(nextrade_core::Error::biz(1001, "微信支付未配置：缺少 wechatPayKey（APIv3 密钥）")))?;
            let timestamp = header_str(&headers, "wechatpay-timestamp")
                .ok_or_else(|| AppError(nextrade_core::Error::biz(1001, "微信回调缺少 Wechatpay-Timestamp")))?;
            let nonce = header_str(&headers, "wechatpay-nonce")
                .ok_or_else(|| AppError(nextrade_core::Error::biz(1001, "微信回调缺少 Wechatpay-Nonce")))?;
            let signature = header_str(&headers, "wechatpay-signature")
                .ok_or_else(|| AppError(nextrade_core::Error::biz(1001, "微信回调缺少 Wechatpay-Signature")))?;
            let message = nextrade_services::payment::channels::wechat_sign_message(
                "POST",
                uri.path(),
                &timestamp,
                &nonce,
                &body_str,
            );
            nextrade_services::payment::channels::wechat_verify(&public_key, &message, &signature)?;

            let json: serde_json::Value = serde_json::from_str(&body_str)
                .map_err(|e| AppError(nextrade_core::Error::Validation(format!("微信回调报文非法: {e}"))))?;
            let resource = json
                .get("resource")
                .ok_or_else(|| AppError(nextrade_core::Error::Validation("微信回调缺少 resource".into())))?;
            let ciphertext = resource
                .get("ciphertext")
                .and_then(serde_json::Value::as_str)
                .ok_or_else(|| AppError(nextrade_core::Error::Validation("微信回调缺少 ciphertext".into())))?;
            let resource_nonce = resource
                .get("nonce")
                .and_then(serde_json::Value::as_str)
                .ok_or_else(|| AppError(nextrade_core::Error::Validation("微信回调缺少 nonce".into())))?;
            let associated_data = resource
                .get("associated_data")
                .and_then(serde_json::Value::as_str)
                .unwrap_or_default();
            let plain = nextrade_services::payment::channels::wechat_decrypt_resource(
                &api_v3_key,
                associated_data,
                resource_nonce,
                ciphertext,
            )?;
            let data: serde_json::Value = serde_json::from_str(&plain)
                .map_err(|e| AppError(nextrade_core::Error::Validation(format!("微信回调解密报文非法: {e}"))))?;
            let pay_sn = data
                .get("out_trade_no")
                .and_then(serde_json::Value::as_str)
                .filter(|v| !v.trim().is_empty())
                .ok_or_else(|| AppError(nextrade_core::Error::Validation("微信回调缺少 out_trade_no".into())))?;
            let transaction_id = data
                .get("transaction_id")
                .and_then(serde_json::Value::as_str)
                .unwrap_or_default();
            state
                .payment
                .paylog
                .mark_paid_by_pay_sn(pay_sn, transaction_id, &body_str)
                .await?;
            if let Err(e) = state
                .payment
                .paylog
                .settle_claimed(pay_sn, transaction_id)
                .await
            {
                tracing::warn!("支付回调后推进订单状态失败: pay_sn={pay_sn}, err={e}");
            }
            Ok((
                StatusCode::OK,
                Json(serde_json::json!({ "code": "SUCCESS", "message": "成功" })),
            )
                .into_response())
        }
        // —— 支付宝当面付（独立配置 alipayF2f*，不与网站支付串号）——
        "alipayF2f" => {
            let cfg = state.payment.pay.alipay_f2f_config().await?;
            let public_key = cfg
                .public_key
                .clone()
                .filter(|v| !v.trim().is_empty())
                .ok_or_else(|| AppError(nextrade_core::Error::biz(1001, "支付宝当面付未配置：缺少 alipayF2fPublicKey")))?;
            let form: Vec<(String, String)> = serde_urlencoded::from_bytes(&body)
                .map_err(|e| AppError(nextrade_core::Error::Validation(format!("支付宝当面付回调报文非法: {e}"))))?;
            let params: BTreeMap<String, String> = form.into_iter().collect();
            nextrade_services::payment::channels::alipay_verify_notify(&public_key, &params)?;
            // 四项核对：app_id / seller_id（配置了才强校验）/ out_trade_no / total_amount
            if params.get("app_id").map(String::as_str) != Some(cfg.app_id.as_str()) {
                return Ok((StatusCode::OK, "failure").into_response());
            }
            if !cfg.seller_id.trim().is_empty()
                && params.get("seller_id").map(String::as_str) != Some(cfg.seller_id.as_str())
            {
                return Ok((StatusCode::OK, "failure").into_response());
            }
            let trade_status = params
                .get("trade_status")
                .map(String::as_str)
                .unwrap_or_default();
            if !matches!(trade_status, "TRADE_SUCCESS" | "TRADE_FINISHED") {
                return Ok((StatusCode::OK, "failure").into_response());
            }
            let pay_sn = params
                .get("out_trade_no")
                .map(String::as_str)
                .filter(|v| !v.trim().is_empty())
                .ok_or_else(|| AppError(nextrade_core::Error::Validation("支付宝当面付回调缺少 out_trade_no".into())))?;
            let expected = paylog_amount(&state, pay_sn).await;
            let actual = params
                .get("total_amount")
                .and_then(|v| v.parse::<Decimal>().ok());
            if expected.is_none() || actual.is_none() || expected != actual {
                return Ok((StatusCode::OK, "failure").into_response());
            }
            let transaction_id = params.get("trade_no").map(String::as_str).unwrap_or_default();
            state
                .payment
                .paylog
                .mark_paid_by_pay_sn(pay_sn, transaction_id, &body_str)
                .await?;
            if let Err(e) = state
                .payment
                .paylog
                .settle_claimed(pay_sn, transaction_id)
                .await
            {
                tracing::warn!("支付宝当面付回调后推进订单状态失败: pay_sn={pay_sn}, err={e}");
            }
            Ok((StatusCode::OK, "success").into_response())
        }
        // —— 支付宝 ——
        "ali" | "alipay" => {
            let public_key = configs
                .alipay
                .alipay_public_key_pem
                .clone()
                .filter(|v| !v.trim().is_empty())
                .ok_or_else(|| AppError(nextrade_core::Error::biz(1001, "支付宝未配置：缺少 alipayRsaPublicKey")))?;
            let form: Vec<(String, String)> = serde_urlencoded::from_bytes(&body)
                .map_err(|e| AppError(nextrade_core::Error::Validation(format!("支付宝回调报文非法: {e}"))))?;
            let params: BTreeMap<String, String> = form.into_iter().collect();
            nextrade_services::payment::channels::alipay_verify_notify(&public_key, &params)?;
            let trade_status = params
                .get("trade_status")
                .map(String::as_str)
                .unwrap_or_default();
            if !matches!(trade_status, "TRADE_SUCCESS" | "TRADE_FINISHED") {
                return Ok((StatusCode::OK, "failure").into_response());
            }
            let pay_sn = params
                .get("out_trade_no")
                .map(String::as_str)
                .filter(|v| !v.trim().is_empty())
                .ok_or_else(|| AppError(nextrade_core::Error::Validation("支付宝回调缺少 out_trade_no".into())))?;
            let transaction_id = params.get("trade_no").map(String::as_str).unwrap_or_default();
            state
                .payment
                .paylog
                .mark_paid_by_pay_sn(pay_sn, transaction_id, &body_str)
                .await?;
            if let Err(e) = state
                .payment
                .paylog
                .settle_claimed(pay_sn, transaction_id)
                .await
            {
                tracing::warn!("支付回调后推进订单状态失败: pay_sn={pay_sn}, err={e}");
            }
            Ok((StatusCode::OK, "success").into_response())
        }
        // —— 汇付天下（原版 HuifuPayServiceImpl：SHA256withRSA 对 data 原文验签）——
        "huifu" | "huifuWechat" | "huifuAlipay" => {
            let params = nextrade_services::payment::huifu::huifu_notify_params(&body_str);
            let ok = state.payment.huifu.pay_notify(&params).await?;
            if ok {
                Ok((StatusCode::OK, "SUCCESS").into_response())
            } else {
                Ok((StatusCode::OK, "FAIL").into_response())
            }
        }
        // —— PayPal / 其它渠道 ——
        other if matches!(other, "yeepay" | "yunpay") => {
            let secret: Option<String> = sqlx::query_scalar("SELECT biz_val FROM config WHERE biz_code=$1 LIMIT 1")
                .bind("payChannelNotifySecret")
                .fetch_optional(&state.repos.pool)
                .await
                .map_err(|e| AppError(nextrade_core::Error::Database(e.to_string())))?;
            // FIX3-A 对齐：云支付共享密钥未配时回落 EP37/38 规格落库键
            // `yunpaySecretKey`（admin 云支付座位配的商户密钥），仍 fail-closed。
            let secret = match secret.filter(|v| !v.trim().is_empty()) {
                Some(v) => Some(v),
                None if other == "yunpay" => {
                    sqlx::query_scalar("SELECT biz_val FROM config WHERE biz_code=$1 LIMIT 1")
                        .bind("yunpaySecretKey")
                        .fetch_optional(&state.repos.pool)
                        .await
                        .map_err(|e| AppError(nextrade_core::Error::Database(e.to_string())))?
                }
                None => None,
            };
            // PR6-4a fail-closed：共享密钥未配置时不得跳过验签直接入账。
            let Some(secret) = secret.filter(|v| !v.trim().is_empty()) else {
                tracing::warn!("{other} 回调被拒绝：payChannelNotifySecret 未配置（fail-closed）");
                return Ok((StatusCode::BAD_REQUEST, "FAIL").into_response());
            };
            let sig = header_str(&headers, "x-pay-signature").unwrap_or_default();
            if sig != secret {
                return Ok((StatusCode::BAD_REQUEST, "FAIL").into_response());
            }
            let json: serde_json::Value = serde_json::from_str(&body_str)
                .map_err(|e| AppError(nextrade_core::Error::Validation(format!("支付回调报文非法: {e}"))))?;
            let pay_sn = json.get("paySn").or_else(|| json.get("outTradeNo")).and_then(|v| v.as_str()).unwrap_or("");
            let tx = json.get("transactionId").or_else(|| json.get("tradeNo")).and_then(|v| v.as_str()).unwrap_or("");
            // PR6-4a：status 缺失不得默认按成功处理（原 unwrap_or("SUCCESS") 已消除）。
            let Some(status) = json.get("status").and_then(|v| v.as_str()) else {
                return Ok((StatusCode::BAD_REQUEST, "FAIL").into_response());
            };
            if pay_sn.is_empty() || tx.is_empty() || !matches!(status.to_ascii_uppercase().as_str(), "SUCCESS" | "SUCCEEDED" | "PAID") {
                return Ok((StatusCode::OK, "SUCCESS").into_response());
            }
            state.payment.paylog.mark_paid_by_pay_sn(pay_sn, tx, &body_str).await?;
            if let Err(e) = state.payment.paylog.settle_claimed(pay_sn, tx).await {
                tracing::warn!("{other} 回调推进订单失败: pay_sn={pay_sn}, err={e}");
            }
            Ok((StatusCode::OK, "SUCCESS").into_response())
        }
        other => Err(AppError(nextrade_core::Error::biz(
            1001,
            format!("支付渠道 {other} 回调验签待凭据联调（协议骨架已就绪）"),
        ))),
    }
}

/// 按 pay_sn 查 paylog 应付金额（新通道回调金额核对用）。
async fn paylog_amount(state: &PublicState, pay_sn: &str) -> Option<Decimal> {
    sqlx::query_scalar("SELECT pay_amount FROM paylog WHERE pay_sn=$1 ORDER BY paylog_id DESC LIMIT 1")
        .bind(pay_sn)
        .fetch_optional(&state.repos.pool)
        .await
        .ok()
        .flatten()
}

/// 合并 query 与 form body 参数（易支付/码支付回调 GET+POST 双形态）。
fn merged_params(query: &BTreeMap<String, String>, body: &Bytes) -> BTreeMap<String, String> {
    let mut params = query.clone();
    if !body.is_empty() {
        if let Ok(form) = serde_urlencoded::from_bytes::<Vec<(String, String)>>(body) {
            for (k, v) in form {
                params.insert(k, v);
            }
        }
    }
    params
}

/// 验签通过后走统一支付成功链（mark_paid + settle）。
async fn settle_paid(
    state: &PublicState,
    pay_sn: &str,
    transaction_id: &str,
    raw: &str,
) -> Result<(), AppError> {
    state
        .payment
        .paylog
        .mark_paid_by_pay_sn(pay_sn, transaction_id, raw)
        .await?;
    if let Err(e) = state
        .payment
        .paylog
        .settle_claimed(pay_sn, transaction_id)
        .await
    {
        tracing::warn!("聚合支付回调后推进订单状态失败: pay_sn={pay_sn}, err={e}");
    }
    Ok(())
}

/// 易支付异步通知（彩虹易支付 V1：GET 为主，部分网关 POST form）。
///
/// 验签（MD5）+ `trade_status=TRADE_SUCCESS` + 金额核对后置已付，回纯文本 `success`。
async fn epay_notify(
    State(state): State<PublicState>,
    Query(query): Query<BTreeMap<String, String>>,
    body: Bytes,
) -> Result<Response, AppError> {
    use nextrade_services::payment::aggpay;
    let params = merged_params(&query, &body);
    let cfg = aggpay::load_epay_config(&state.repos).await?;
    if !cfg.is_configured() || !aggpay::md5_verify(&params, &cfg.key) {
        return Ok((StatusCode::BAD_REQUEST, "fail").into_response());
    }
    if params.get("trade_status").map(String::as_str) != Some("TRADE_SUCCESS") {
        // 非成功状态通知仅确认收到，不置已付
        return Ok((StatusCode::OK, "success").into_response());
    }
    let pay_sn = params
        .get("out_trade_no")
        .map(String::as_str)
        .filter(|v| !v.trim().is_empty())
        .ok_or_else(|| AppError(nextrade_core::Error::Validation("易支付回调缺少 out_trade_no".into())))?;
    let actual = params.get("money").and_then(|v| v.parse::<Decimal>().ok());
    let expected = paylog_amount(&state, pay_sn).await;
    if expected.is_none() || actual.is_none() || expected != actual {
        return Ok((StatusCode::BAD_REQUEST, "fail").into_response());
    }
    let trade_no = params.get("trade_no").map(String::as_str).unwrap_or_default();
    let raw = serde_json::to_string(&params).unwrap_or_default();
    settle_paid(&state, pay_sn, trade_no, &raw).await?;
    Ok((StatusCode::OK, "success").into_response())
}

/// 码支付异步通知（CodePay：POST form 为主，return 跳转同参数 GET）。
///
/// 验签（MD5）+ `pay_no` 非空 + `price` 与本地金额核对 + `money>0` 后置已付，回 `success`。
async fn codepay_notify(
    State(state): State<PublicState>,
    Query(query): Query<BTreeMap<String, String>>,
    body: Bytes,
) -> Result<Response, AppError> {
    use nextrade_services::payment::aggpay;
    let params = merged_params(&query, &body);
    let cfg = aggpay::load_codepay_config(&state.repos).await?;
    if !cfg.is_configured() || !aggpay::md5_verify(&params, &cfg.key) {
        return Ok((StatusCode::BAD_REQUEST, "fail").into_response());
    }
    let pay_sn = params
        .get("pay_id")
        .map(String::as_str)
        .filter(|v| !v.trim().is_empty())
        .ok_or_else(|| AppError(nextrade_core::Error::Validation("码支付回调缺少 pay_id".into())))?;
    let pay_no = params.get("pay_no").map(String::as_str).unwrap_or_default();
    let price = params.get("price").and_then(|v| v.parse::<Decimal>().ok());
    let money = params.get("money").and_then(|v| v.parse::<Decimal>().ok());
    let expected = paylog_amount(&state, pay_sn).await;
    if pay_no.trim().is_empty()
        || expected.is_none()
        || price.is_none()
        || expected != price
        || money.is_none_or(|m| m <= Decimal::ZERO)
    {
        return Ok((StatusCode::BAD_REQUEST, "fail").into_response());
    }
    let raw = serde_json::to_string(&params).unwrap_or_default();
    settle_paid(&state, pay_sn, pay_no, &raw).await?;
    Ok((StatusCode::OK, "success").into_response())
}

fn header_str(headers: &HeaderMap, name: &str) -> Option<String> {
    headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .map(str::to_string)
}

/// `POST /api/order/pay/notify/stripe`：Stripe Webhook。
///
/// 仅接受 HMAC 验签通过的 `payment_intent.succeeded` / `checkout.session.completed`。
async fn stripe_notify(
    State(state): State<PublicState>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Response, AppError> {
    let secret = state
        .payment
        .pay
        .config_value("stripeWebhookSecret")
        .await?
        .filter(|v| !v.trim().is_empty())
        .ok_or_else(|| AppError(nextrade_core::Error::biz(1001, "Stripe 未配置 Webhook Secret")))?;
    let signature = header_str(&headers, "stripe-signature")
        .ok_or_else(|| AppError(nextrade_core::Error::biz(1001, "Stripe 回调缺少 Stripe-Signature")))?;
    let body_str = String::from_utf8_lossy(&body).to_string();
    nextrade_services::payment::channels::stripe_verify_webhook(&secret, &signature, &body_str)?;
    let event: serde_json::Value = serde_json::from_str(&body_str)
        .map_err(|e| AppError(nextrade_core::Error::Validation(format!("Stripe 回调报文非法: {e}"))))?;
    let event_type = event.get("type").and_then(serde_json::Value::as_str).unwrap_or_default();
    if event_type.starts_with("refund.") {
        let object = event.get("data").and_then(|d| d.get("object")).cloned().unwrap_or(serde_json::Value::Null);
        let refund_sn = object.get("metadata").and_then(|m| m.get("refund_sn")).and_then(serde_json::Value::as_str).unwrap_or("");
        let status = object.get("status").and_then(serde_json::Value::as_str).unwrap_or("");
        if !refund_sn.is_empty() && matches!(status, "succeeded" | "failed" | "canceled") {
            let row: Option<(i32, i32, Decimal)> = sqlx::query_as(
                "SELECT paylog_refund_id, paylog_id, refund_amount FROM paylog_refund WHERE refund_sn=$1 LIMIT 1",
            ).bind(refund_sn).fetch_optional(&state.repos.pool).await
                .map_err(|e| AppError(nextrade_core::Error::Database(e.to_string())))?;
            if let Some((id, _paylog_id, _amount)) = row {
                if status == "succeeded" {
                    state.payment.paylog.update_refund_status(id, RefundStatus::Success).await?;
                } else {
                    state.payment.paylog.update_refund_status(id, RefundStatus::Failed).await?;
                }
            }
        }
        return Ok((StatusCode::OK, "SUCCESS").into_response());
    }
    if !matches!(event_type, "payment_intent.succeeded" | "checkout.session.completed") {
        return Ok((StatusCode::OK, "SUCCESS").into_response());
    }
    let object = event
        .get("data")
        .and_then(|d| d.get("object"))
        .ok_or_else(|| AppError(nextrade_core::Error::Validation("Stripe 回调缺少 data.object".into())))?;
    let pay_sn = object
        .get("metadata")
        .and_then(|m| m.get("pay_sn"))
        .and_then(serde_json::Value::as_str)
        .or_else(|| object.get("client_reference_id").and_then(serde_json::Value::as_str))
        .filter(|v| !v.trim().is_empty())
        .ok_or_else(|| AppError(nextrade_core::Error::Validation("Stripe 回调缺少 pay_sn".into())))?;
    let transaction_id = object.get("id").and_then(serde_json::Value::as_str).unwrap_or_default();
    state
        .payment
        .paylog
        .mark_paid_by_pay_sn(pay_sn, transaction_id, &body_str)
        .await?;
    if let Err(e) = state
        .payment
        .paylog
        .settle_claimed(pay_sn, transaction_id)
        .await
    {
        tracing::warn!("Stripe 回调推进订单失败: pay_sn={pay_sn}, err={e}");
    }
    Ok((StatusCode::OK, "SUCCESS").into_response())
}

/// `POST /api/order/pay/notify/xendit`：Xendit 回调。
async fn xendit_notify(
    State(state): State<PublicState>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Response, AppError> {
    let expected = state
        .payment
        .pay
        .config_value("xenditWebhookToken")
        .await?
        .filter(|v| !v.trim().is_empty())
        .ok_or_else(|| AppError(nextrade_core::Error::biz(1001, "Xendit 未配置 Webhook Token")))?;
    let actual = header_str(&headers, "x-callback-token").unwrap_or_default();
    if !nextrade_services::payment::channels::xendit_verify_token(&expected, &actual) {
        return Ok((StatusCode::BAD_REQUEST, Json(serde_json::json!({"status":"FAILED"}))).into_response());
    }
    let body_str = String::from_utf8_lossy(&body).to_string();
    let payload: serde_json::Value = serde_json::from_str(&body_str)
        .map_err(|e| AppError(nextrade_core::Error::Validation(format!("Xendit 回调报文非法: {e}"))))?;
    if let Some(event) = payload.get("event").and_then(serde_json::Value::as_str) {
        if event.to_ascii_lowercase().starts_with("refund.") {
            let data = payload.get("data").unwrap_or(&payload);
            let is_succeeded = event.eq_ignore_ascii_case("refund.succeeded")
                || data.get("status").and_then(serde_json::Value::as_str).is_some_and(|s| s.eq_ignore_ascii_case("SUCCEEDED"));
            let refund_sn = data.get("reference_id").and_then(serde_json::Value::as_str).unwrap_or("");
            if is_succeeded && !refund_sn.is_empty() {
                let row: Option<(i32, i32, Decimal)> = sqlx::query_as(
                    "SELECT paylog_refund_id, paylog_id, refund_amount FROM paylog_refund WHERE refund_sn=$1 LIMIT 1",
                ).bind(refund_sn).fetch_optional(&state.repos.pool).await
                    .map_err(|e| AppError(nextrade_core::Error::Database(e.to_string())))?;
                if let Some((id, _paylog_id, _amount)) = row {
                    state.payment.paylog.update_refund_status(id, RefundStatus::Success).await?;
                }
                return Ok((StatusCode::OK, Json(serde_json::json!({"status":"OK"}))).into_response());
            }
            return Ok((StatusCode::BAD_REQUEST, Json(serde_json::json!({"status":"FAILED"}))).into_response());
        }
    }
    let status = payload.get("status").and_then(serde_json::Value::as_str).unwrap_or_default();
    if !matches!(status, "PAID" | "SETTLED") {
        return Ok((StatusCode::OK, Json(serde_json::json!({"status":"OK"}))).into_response());
    }
    let pay_sn = payload
        .get("external_id")
        .and_then(serde_json::Value::as_str)
        .filter(|v| !v.trim().is_empty())
        .ok_or_else(|| AppError(nextrade_core::Error::Validation("Xendit 回调缺少 external_id".into())))?;
    let transaction_id = payload.get("id").and_then(serde_json::Value::as_str).unwrap_or_default();
    state
        .payment
        .paylog
        .mark_paid_by_pay_sn(pay_sn, transaction_id, &body_str)
        .await?;
    if let Err(e) = state
        .payment
        .paylog
        .settle_claimed(pay_sn, transaction_id)
        .await
    {
        tracing::warn!("Xendit 回调推进订单失败: pay_sn={pay_sn}, err={e}");
    }
    Ok((StatusCode::OK, Json(serde_json::json!({"status":"OK"}))).into_response())
}

/// `POST /api/order/pay/notify/paypal`：PayPal Webhook（验签 + capture/退款）。
async fn paypal_notify(
    State(state): State<PublicState>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Response, AppError> {
    let configs = state.payment.pay.channel_configs().await?;
    let cfg = &configs.paypal;
    if !cfg.is_configured() {
        return Err(AppError(nextrade_core::Error::biz(1001, "PayPal 未配置")));
    }
    let webhook_id = state.payment.pay.config_value("paypalWebhookId").await?
        .filter(|v| !v.trim().is_empty())
        .ok_or_else(|| AppError(nextrade_core::Error::biz(1001, "PayPal 未配置 webhookId")))?;
    let body_str = String::from_utf8_lossy(&body).to_string();
    let event: serde_json::Value = serde_json::from_str(&body_str)
        .map_err(|e| AppError(nextrade_core::Error::Validation(format!("PayPal 回调报文非法: {e}"))))?;
    let client = reqwest::Client::builder().timeout(std::time::Duration::from_secs(25)).build()
        .map_err(|e| AppError(nextrade_core::Error::Internal(e.to_string())))?;
    let token_resp = client.post(cfg.oauth_token_url())
        .basic_auth(&cfg.client_id, Some(&cfg.client_secret))
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body("grant_type=client_credentials")
        .send().await
        .map_err(|e| AppError(nextrade_core::Error::biz(1001, format!("PayPal 获取 token 异常: {e}"))))?;
    let token_json: serde_json::Value = token_resp.json().await.unwrap_or(serde_json::Value::Null);
    let access = token_json.get("access_token").and_then(|v| v.as_str()).unwrap_or_default();
    if access.is_empty() {
        return Err(AppError(nextrade_core::Error::biz(1001, "PayPal 获取 token 失败")));
    }
    let verify_body = serde_json::json!({
        "auth_algo": header_str(&headers, "paypal-auth-algo").unwrap_or_default(),
        "cert_url": header_str(&headers, "paypal-cert-url").unwrap_or_default(),
        "transmission_id": header_str(&headers, "paypal-transmission-id").unwrap_or_default(),
        "transmission_sig": header_str(&headers, "paypal-transmission-sig").unwrap_or_default(),
        "transmission_time": header_str(&headers, "paypal-transmission-time").unwrap_or_default(),
        "webhook_id": webhook_id,
        "webhook_event": event.clone()
    });
    let verify_resp = client.post(format!("{}/v1/notifications/verify-webhook-signature", cfg.base_url()))
        .bearer_auth(access)
        .header("Content-Type", "application/json")
        .body(verify_body.to_string())
        .send().await
        .map_err(|e| AppError(nextrade_core::Error::biz(1001, format!("PayPal 验签网络异常: {e}"))))?;
    let verify: serde_json::Value = verify_resp.json().await.unwrap_or(serde_json::Value::Null);
    if verify.get("verification_status").and_then(|v| v.as_str()) != Some("SUCCESS") {
        return Ok((StatusCode::BAD_REQUEST, "FAIL").into_response());
    }
    let event_type = event.get("event_type").and_then(|v| v.as_str()).unwrap_or_default();
    let resource = event.get("resource").cloned().unwrap_or(serde_json::Value::Null);
    if event_type == "PAYMENT.CAPTURE.REFUNDED" {
        let refund_sn = resource.get("invoice_id").and_then(|v| v.as_str()).unwrap_or("");
        if !refund_sn.is_empty() {
            let row: Option<(i32, i32, Decimal)> = sqlx::query_as(
                "SELECT paylog_refund_id, paylog_id, refund_amount FROM paylog_refund WHERE refund_sn=$1 LIMIT 1",
            ).bind(refund_sn).fetch_optional(&state.repos.pool).await
                .map_err(|e| AppError(nextrade_core::Error::Database(e.to_string())))?;
            if let Some((id, _paylog_id, _amount)) = row {
                state.payment.paylog.update_refund_status(id, RefundStatus::Success).await?;
            }
            return Ok((StatusCode::OK, "SUCCESS").into_response());
        }
        return Ok((StatusCode::BAD_REQUEST, "FAIL").into_response());
    }
    if event_type != "CHECKOUT.ORDER.APPROVED" {
        return Ok((StatusCode::OK, "SUCCESS").into_response());
    }
    let paypal_order_id = resource.get("id").and_then(|v| v.as_str()).unwrap_or("");
    let row: Option<(String,)> = sqlx::query_as("SELECT pay_sn FROM paylog WHERE transaction_id=$1 LIMIT 1")
        .bind(paypal_order_id)
        .fetch_optional(&state.repos.pool).await
        .map_err(|e| AppError(nextrade_core::Error::Database(e.to_string())))?;
    let Some((pay_sn,)) = row else {
        return Ok((StatusCode::BAD_REQUEST, "FAIL").into_response());
    };
    let capture = client.post(format!("{}/v2/checkout/orders/{paypal_order_id}/capture", cfg.base_url()))
        .bearer_auth(access)
        .header("Content-Type", "application/json")
        .body("{}")
        .send().await
        .map_err(|e| AppError(nextrade_core::Error::biz(1001, format!("PayPal capture 网络异常: {e}"))))?;
    let capture_json: serde_json::Value = capture.json().await.unwrap_or(serde_json::Value::Null);
    let cap = capture_json.get("purchase_units").and_then(|v| v.as_array()).and_then(|a| a.first())
        .and_then(|u| u.get("payments")).and_then(|p| p.get("captures")).and_then(|c| c.as_array())
        .and_then(|a| a.first());
    let (capture_id, capture_status) = cap.map(|c| (
        c.get("id").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        c.get("status").and_then(|v| v.as_str()).unwrap_or("").to_string(),
    )).unwrap_or_default();
    if !capture_id.is_empty() && capture_status.eq_ignore_ascii_case("COMPLETED") {
        state.payment.paylog.mark_paid_by_pay_sn(&pay_sn, &capture_id, &body_str).await?;
        if let Err(e) = state.payment.paylog.settle_claimed(&pay_sn, &capture_id).await {
            tracing::warn!("PayPal 回调推进订单失败: pay_sn={pay_sn}, err={e}");
        }
        return Ok((StatusCode::OK, "SUCCESS").into_response());
    }
    Ok((StatusCode::BAD_REQUEST, "FAIL").into_response())
}

/// `POST /api/order/pay/notify/antom`：Antom 支付/退款回调（SHA256withRSA 验签）。
async fn antom_notify(
    State(state): State<PublicState>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Response, AppError> {
    let public_key = state
        .payment
        .pay
        .config_value("antomPublicKey")
        .await?
        .filter(|v| !v.trim().is_empty())
        .ok_or_else(|| AppError(nextrade_core::Error::biz(1001, "Antom 未配置公钥，无法验签")))?;
    let header = |name: &str| headers.get(name).and_then(|v| v.to_str().ok()).unwrap_or("");
    let client_id = header("client-id");
    let request_time = header("request-time");
    let signature_header = header("signature");
    let raw_sig = signature_header.split("signature=").nth(1).unwrap_or("").trim();
    if raw_sig.is_empty() {
        return Ok(StatusCode::BAD_REQUEST.into_response());
    }
    let body_text = String::from_utf8_lossy(&body);
    let payload = format!("POST /api/order/pay/notify/antom\n{client_id}.{request_time}.{body_text}");
    if !verify_antom_signature(&payload, raw_sig, &public_key).unwrap_or(false) {
        tracing::warn!("Antom 回调验签失败");
        return Ok(StatusCode::OK.into_response());
    }
    let json: serde_json::Value = match serde_json::from_slice(&body) {
        Ok(v) => v,
        Err(_) => return Ok(StatusCode::BAD_REQUEST.into_response()),
    };
    let notify_type = json
        .get("notifyType")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_ascii_uppercase();
    if notify_type.contains("REFUND") {
        let refund_sn = json.get("refundRequestId").and_then(|v| v.as_str()).unwrap_or("");
        let result_status = json
            .get("result")
            .and_then(|r| r.get("resultStatus"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let refund_status = json.get("refundStatus").and_then(|v| v.as_str()).unwrap_or("");
        if refund_sn.is_empty()
            || !(result_status == "S" || refund_status.eq_ignore_ascii_case("SUCCESS"))
        {
            return Ok(StatusCode::OK.into_response());
        }
        let row: Option<(i32,i32,Decimal)> = sqlx::query_as(
            "SELECT paylog_refund_id,paylog_id,refund_amount FROM paylog_refund WHERE refund_sn=$1 LIMIT 1",
        )
        .bind(refund_sn)
        .fetch_optional(&state.repos.pool)
        .await
        .map_err(|e| AppError(nextrade_core::Error::Database(e.to_string())))?;
        if let Some((id,_paylog_id,_amount)) = row {
            state.payment.paylog.update_refund_status(id, RefundStatus::Success).await?;
        }
        return Ok(StatusCode::OK.into_response());
    }
    let result_status = json
        .get("result")
        .and_then(|r| r.get("resultStatus"))
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if result_status != "S" {
        return Ok(StatusCode::OK.into_response());
    }
    let payment_request_id = json.get("paymentRequestId").and_then(|v| v.as_str()).unwrap_or("");
    let pay_sn = payment_request_id.split('-').next().unwrap_or("");
    if pay_sn.is_empty() {
        return Ok(StatusCode::OK.into_response());
    }
    let payment_id = json
        .get("paymentId")
        .and_then(|v| v.as_str())
        .unwrap_or(payment_request_id);
    state
        .payment
        .paylog
        .mark_paid_by_pay_sn(pay_sn, payment_id, &body_text)
        .await?;
    if let Err(e) = state.payment.paylog.settle_claimed(pay_sn, payment_id).await {
        tracing::warn!("Antom 回调推进订单失败: pay_sn={pay_sn}, err={e}");
    }
    Ok(StatusCode::OK.into_response())
}

/// Antom Webhook 验签：SHA256withRSA，`signature` 头 URL 编码。
fn verify_antom_signature(payload: &str, signature: &str, public_key: &str) -> Result<bool, String> {
    use base64::Engine as _;
    use rsa::pkcs1v15::{Signature, VerifyingKey};
    use rsa::pkcs8::DecodePublicKey;
    use rsa::signature::Verifier;
    use sha2::Sha256;
    let decoded = percent_decode(signature);
    let sig = base64::engine::general_purpose::STANDARD
        .decode(decoded.as_bytes())
        .map_err(|e| e.to_string())?;
    let pem: String = public_key.lines().filter(|l| !l.starts_with("-----")).collect();
    let der = base64::engine::general_purpose::STANDARD
        .decode(pem.as_bytes())
        .map_err(|e| e.to_string())?;
    let key = rsa::RsaPublicKey::from_public_key_der(&der).map_err(|e| e.to_string())?;
    let verifying = VerifyingKey::<Sha256>::new(key);
    let sig = Signature::try_from(sig.as_slice()).map_err(|e| e.to_string())?;
    Ok(verifying.verify(payload.as_bytes(), &sig).is_ok())
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b'%' if i + 2 < bytes.len() => {
                let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("00");
                out.push(u8::from_str_radix(hex, 16).unwrap_or(b'?'));
                i += 3;
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).to_string()
}

/// `POST /api/order/pay/refundNotify/wechat`：微信退款回调。
async fn wechat_refund_notify(
    State(state): State<PublicState>,
    axum::extract::OriginalUri(uri): axum::extract::OriginalUri,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Response, AppError> {
    let configs = state.payment.pay.channel_configs().await?;
    let public_key = configs.wechat.public_key_pem.clone()
        .filter(|v| !v.trim().is_empty())
        .ok_or_else(|| AppError(nextrade_core::Error::biz(1001, "微信支付未配置：缺少 wechatPayPublicKey")))?;
    let api_v3_key = configs.wechat.api_v3_key.clone()
        .filter(|v| !v.trim().is_empty())
        .ok_or_else(|| AppError(nextrade_core::Error::biz(1001, "微信支付未配置：缺少 wechatPayKey")))?;
    let body_str = String::from_utf8_lossy(&body).to_string();
    let timestamp = header_str(&headers, "wechatpay-timestamp")
        .ok_or_else(|| AppError(nextrade_core::Error::biz(1001, "微信退款回调缺少 Wechatpay-Timestamp")))?;
    let nonce = header_str(&headers, "wechatpay-nonce")
        .ok_or_else(|| AppError(nextrade_core::Error::biz(1001, "微信退款回调缺少 Wechatpay-Nonce")))?;
    let signature = header_str(&headers, "wechatpay-signature")
        .ok_or_else(|| AppError(nextrade_core::Error::biz(1001, "微信退款回调缺少 Wechatpay-Signature")))?;
    let message = nextrade_services::payment::channels::wechat_sign_message(
        "POST", uri.path(), &timestamp, &nonce, &body_str,
    );
    nextrade_services::payment::channels::wechat_verify(&public_key, &message, &signature)?;
    let json: serde_json::Value = serde_json::from_str(&body_str)
        .map_err(|e| AppError(nextrade_core::Error::Validation(format!("微信退款回调报文非法: {e}"))))?;
    let resource = json.get("resource")
        .ok_or_else(|| AppError(nextrade_core::Error::Validation("微信退款回调缺少 resource".into())))?;
    let ciphertext = resource.get("ciphertext").and_then(|v| v.as_str())
        .ok_or_else(|| AppError(nextrade_core::Error::Validation("微信退款回调缺少 ciphertext".into())))?;
    let resource_nonce = resource.get("nonce").and_then(|v| v.as_str())
        .ok_or_else(|| AppError(nextrade_core::Error::Validation("微信退款回调缺少 nonce".into())))?;
    let associated_data = resource.get("associated_data").and_then(|v| v.as_str()).unwrap_or_default();
    let plain = nextrade_services::payment::channels::wechat_decrypt_resource(
        &api_v3_key, associated_data, resource_nonce, ciphertext,
    )?;
    let data: serde_json::Value = serde_json::from_str(&plain)
        .map_err(|e| AppError(nextrade_core::Error::Validation(format!("微信退款回调解密报文非法: {e}"))))?;
    let refund_sn = data.get("out_refund_no").and_then(|v| v.as_str())
        .filter(|v| !v.trim().is_empty())
        .ok_or_else(|| AppError(nextrade_core::Error::Validation("微信退款回调缺少 out_refund_no".into())))?;
    let refund_status = data.get("refund_status").and_then(|v| v.as_str()).unwrap_or_default();
    let row: Option<(i32, i32, Decimal)> = sqlx::query_as(
        "SELECT paylog_refund_id, paylog_id, refund_amount FROM paylog_refund WHERE refund_sn=$1 LIMIT 1",
    ).bind(refund_sn).fetch_optional(&state.repos.pool).await
        .map_err(|e| AppError(nextrade_core::Error::Database(e.to_string())))?;
    if let Some((refund_id, _paylog_id, _amount)) = row {
        if refund_status == "SUCCESS" {
            state.payment.paylog.update_refund_status(refund_id, RefundStatus::Success).await?;
        } else if matches!(refund_status, "CLOSED" | "ABNORMAL") {
            state.payment.paylog.update_refund_status(refund_id, RefundStatus::Failed).await?;
        }
    }
    Ok((StatusCode::OK, Json(serde_json::json!({"code": "SUCCESS", "message": "成功"}))).into_response())
}

/// `POST /api/order/pay/refundNotify/huifu`：汇付退款回调（原版
/// `HuifuPayServiceImpl.refundNotify`）。与支付回调同验签口径
/// （SHA256withRSA 对 data 原文验签），应答纯文本 `SUCCESS`/`FAIL`。
async fn huifu_refund_notify(
    State(state): State<PublicState>,
    body: Bytes,
) -> Result<Response, AppError> {
    let body_str = String::from_utf8_lossy(&body).to_string();
    let params = nextrade_services::payment::huifu::huifu_notify_params(&body_str);
    let ok = state.payment.huifu.refund_notify(&params).await?;
    if ok {
        Ok((StatusCode::OK, "SUCCESS").into_response())
    } else {
        Ok((StatusCode::OK, "FAIL").into_response())
    }
}

/// 退款回调载荷。
#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct RefundNotifyDTO {
    /// 退款单号（对应 `paylog_refund.refund_sn`）
    refund_sn: Option<String>,
    /// 退款状态：1 成功 2 失败
    status: Option<i32>,
    /// 支付日志ID（若渠道回传）
    paylog_refund_id: Option<i32>,
}

/// `POST /api/pay/refundNotify`：渠道退款回调。
///
/// PR6-4b：与支付回调同标准验签后再更新退款状态——两渠道
/// （yeepay/yunpay）走共享密钥 `payChannelNotifySecret`
/// + `x-pay-signature` 头，未配置密钥即 fail-closed 拒绝；其它 payType
/// 无已落地验签协议，一律拒绝（微信走专属 `wechat_refund_notify`，
/// 汇付走专属 `huifu_refund_notify`，拉卡拉走专属 `lakala_notify`，
/// YabandPay 走专属 `yabandpay_notify`）。
/// `status` 必填，缺失不得默认按退款成功处理（原 `unwrap_or(1)` 已消除）。
async fn refund_notify(
    State(state): State<PublicState>,
    Path(pay_type): Path<String>,
    headers: HeaderMap,
    Json(dto): Json<RefundNotifyDTO>,
) -> ApiResult<serde_json::Value> {
    match pay_type.as_str() {
        "yeepay" | "yunpay" => {
            let secret: Option<String> = sqlx::query_scalar("SELECT biz_val FROM config WHERE biz_code=$1 LIMIT 1")
                .bind("payChannelNotifySecret")
                .fetch_optional(&state.repos.pool)
                .await
                .map_err(|e| nextrade_core::Error::Database(e.to_string()))?;
            // FIX3-A 对齐：同支付回调，云支付回落 `yunpaySecretKey`，仍 fail-closed。
            let secret = match secret.filter(|v| !v.trim().is_empty()) {
                Some(v) => Some(v),
                None if pay_type == "yunpay" => {
                    sqlx::query_scalar("SELECT biz_val FROM config WHERE biz_code=$1 LIMIT 1")
                        .bind("yunpaySecretKey")
                        .fetch_optional(&state.repos.pool)
                        .await
                        .map_err(|e| nextrade_core::Error::Database(e.to_string()))?
                }
                None => None,
            };
            let Some(secret) = secret.filter(|v| !v.trim().is_empty()) else {
                return Err(nextrade_core::Error::biz(
                    1001,
                    "退款回调验签未配置：payChannelNotifySecret 未配置（fail-closed）",
                )
                .into());
            };
            let sig = header_str(&headers, "x-pay-signature").unwrap_or_default();
            if sig != secret {
                return Err(nextrade_core::Error::biz(1001, "退款回调验签失败").into());
            }
        }
        other => {
            return Err(nextrade_core::Error::biz(
                1001,
                format!("支付渠道 {other} 退款回调验签待凭据联调"),
            )
            .into());
        }
    }
    let refund_id = dto
        .paylog_refund_id
        .ok_or_else(|| nextrade_core::Error::Validation("缺少退款日志ID".into()))?;
    let status_raw = dto
        .status
        .ok_or_else(|| nextrade_core::Error::Validation("缺少退款状态".into()))?;
    let status = RefundStatus::try_from(status_raw)
        .map_err(|_| nextrade_core::Error::Validation("退款状态非法（应为 0/1/2）".into()))?;

    state.payment.paylog.update_refund_status(refund_id, status).await?;

    ok(serde_json::json!({
        "refundSn": dto.refund_sn,
        "status": status as i32,
        "reply": "SUCCESS",
    }))
}

/// 退款记录查询参数。
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RefundQuery {
    order_id: i32,
}

/// `GET /api/pay/refunds?orderId=`：订单退款记录。
async fn refunds(
    State(state): State<PublicState>,
    Extension(_auth): Extension<AuthUser>,
    Query(q): Query<RefundQuery>,
) -> ApiResult<Vec<PaylogRefundVO>> {
    ok(state.payment.paylog.refunds_of_order(q.order_id).await?)
}

/// 拉卡拉专属回调（原 Java `PayController.lakalaNotify`）。
///
/// 拉卡拉已按官方协议（LKLAPI-SHA256withRSA）从共享密钥通道拆出：
/// 本端点读**原始 body 字节** + `Authorization` 头以平台证书验签，
/// 支付/退款通知同口（body 含 refund_amount 或 origin_out_trade_no
/// 时按退款处理，同原版分流）。应答为拉卡拉专属形态：成功 HTTP 200
/// `{"code":"SUCCESS","message":"执行成功"}`，失败 HTTP 400
/// `{"code":"FAIL","message":"失败"}`，不回纯文本。
async fn lakala_notify(
    State(state): State<PublicState>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Response, AppError> {
    use nextrade_services::payment::lakala;
    fn fail() -> Response {
        (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "code": "FAIL", "message": "失败" })),
        )
            .into_response()
    }
    fn success() -> Response {
        (
            StatusCode::OK,
            Json(serde_json::json!({ "code": "SUCCESS", "message": "执行成功" })),
        )
            .into_response()
    }
    let cfg = match lakala::load_lakala_config(&state.repos).await {
        Ok(cfg) => cfg,
        Err(e) => {
            tracing::warn!("拉卡拉回调配置加载失败: {e}");
            return Ok(fail());
        }
    };
    let Some(authorization) = header_str(&headers, "authorization") else {
        tracing::warn!("拉卡拉回调缺少 Authorization 头");
        return Ok(fail());
    };
    if let Err(e) = lakala::verify_notify(&cfg, &authorization, &body) {
        tracing::warn!("拉卡拉回调验签失败: {e}");
        return Ok(fail());
    }
    let body_str = String::from_utf8_lossy(&body).to_string();
    let parsed = match lakala::LakalaNotifyData::parse(&body_str) {
        Ok(parsed) => parsed,
        Err(e) => {
            tracing::warn!("拉卡拉回调报文解析失败: {e}");
            return Ok(fail());
        }
    };
    if parsed.is_refund() {
        if !parsed.refund_success() {
            return Ok(fail());
        }
        let Some(refund_sn) = parsed.refund_sn() else {
            return Ok(fail());
        };
        return match lakala::apply_refund_notify(state.repos.clone(), &refund_sn, true).await {
            Ok(true) => Ok(success()),
            Ok(false) => {
                tracing::warn!("拉卡拉退款通知未找到本地退款单: refund_sn={refund_sn}");
                Ok(fail())
            }
            Err(e) => {
                tracing::warn!("拉卡拉退款通知落库失败: refund_sn={refund_sn}, err={e}");
                Ok(fail())
            }
        };
    }
    if !parsed.payment_success() {
        return Ok(fail());
    }
    let Some(pay_sn) = parsed.pay_sn() else {
        return Ok(fail());
    };
    let transaction_id = parsed.trade_no().unwrap_or_default();
    if let Err(e) = state
        .payment
        .paylog
        .mark_paid_by_pay_sn(&pay_sn, &transaction_id, &body_str)
        .await
    {
        tracing::warn!("拉卡拉回调入账失败: pay_sn={pay_sn}, err={e}");
        return Ok(fail());
    }
    if let Err(e) = state
        .payment
        .paylog
        .settle_claimed(&pay_sn, &transaction_id)
        .await
    {
        tracing::warn!("拉卡拉回调推进订单失败: pay_sn={pay_sn}, err={e}");
    }
    Ok(success())
}

/// YabandPay 专属回调（我方新增 · 按官方协议新接入）。
///
/// YabandPay 已按官方协议从共享密钥通道拆出：通知体为 JSON
/// `{sign, data}`，以收银员账号密钥做 HMAC-SHA256 验签（对 data
/// 全部字段拼串），支付/退款通知同口、由 data 的 type 分流，
/// 裁决与落库在服务层 `yabandpay::apply_notify`。应答为官方专属
/// 形态：已受理回 HTTP 200 + 纯文本 `ok`，拒绝回 HTTP 400 +
/// `fail`（渠道据此按 10s/30s/60s… 重试，最多 15 次）。
async fn yabandpay_notify(
    State(state): State<PublicState>,
    body: Bytes,
) -> Result<Response, AppError> {
    let body_str = String::from_utf8_lossy(&body).to_string();
    match nextrade_services::payment::yabandpay::apply_notify(state.repos.clone(), &body_str).await
    {
        Ok(true) => Ok((StatusCode::OK, "ok").into_response()),
        Ok(false) => Ok((StatusCode::BAD_REQUEST, "fail").into_response()),
        Err(e) => {
            tracing::warn!("YabandPay 回调处理异常: {e}");
            Ok((StatusCode::BAD_REQUEST, "fail").into_response())
        }
    }
}
