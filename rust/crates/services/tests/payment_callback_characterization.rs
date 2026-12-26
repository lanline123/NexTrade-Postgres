//! 支付回调特征测试（characterization tests）。
//!
//! 审计 A（#10）§6 P0 / 审计 B（#11）§8 高风险业务最低测试清单之
//! 「支付回调」部分：先锁住当前资金行为，再重构。
//!
//! - 本文件只加测试，不改任何生产代码；测试暴露的可疑行为只登记
//!   在报告里，不顺手修（修法另立线）。
//! - 行为级用例只走 `nextrade-services` 公开 API 与
//!   `nextrade-core`/`nextrade-infrastructure` 的公开类型，不依赖
//!   数据库、不发网络，可在 CI 直接运行。
//! - 路由/仓储层的接线与 SQL 守卫无法从公开 API 触及，
//!   用 `include_str!` 源码断言锁定（与仓内既有
//!   `record_refund_atomic_occupied_guard_wired` 同一 idiom）：
//!   重构移动代码时这些断言会第一时间失败，而不是静默失守。
//! - 需要真实数据库的用例以 `NEXTTRADE_TEST_DATABASE_URL` 为显式
//!   开关：未设置时打印 `[skip]` 后返回（不失败、不污染 CI）；
//!   设置后连接或建单失败会直接报错。切勿把该变量
//!   指向生产库——用例会在库里写入支付流水行。

use std::collections::BTreeMap;
use std::str::FromStr;
use std::sync::Arc;

use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::Engine as _;
use hmac::{Hmac, Mac};
use nextrade_core::models::payment::paylog::PayOrderType;
use nextrade_infrastructure::db::Repositories;
use nextrade_services::payment::aggpay::{
    codepay_sub_type, epay_sub_type, is_new_pay_type, md5_sign, md5_sign_content, md5_verify,
};
use nextrade_services::payment::channels::{
    alipay_gateway_sign_content, alipay_rsa2_sign, alipay_sign_content, alipay_verify_notify,
    stripe_verify_webhook, wechat_authorization, wechat_decrypt_resource, wechat_sign,
    wechat_sign_message, wechat_verify, xendit_verify_token, AlipayConfig, WechatPayV3Config,
};
use nextrade_services::payment::gateway::{
    validate_amount, Channel, PayChannel, PayNotify, PayRequest, PayResponse, PaymentGateway,
};
use nextrade_services::payment::paylog::{PaylogOrderRef, PaylogService};
use rsa::pkcs8::{EncodePrivateKey, EncodePublicKey};
use rsa::{RsaPrivateKey, RsaPublicKey};
use rust_decimal::Decimal;
use sha2::Sha256;

/// 回调路由源码（`api/public/src/routes/payment/paylog.rs`）。
const ROUTE_SRC: &str = include_str!("../../api/public/src/routes/payment/paylog.rs");
/// 支付流水服务源码。
const PAYLOG_SVC_SRC: &str = include_str!("../src/payment/paylog.rs");
/// 支付流水仓储源码。
const PAYLOG_REPO_SRC: &str = include_str!("../../infrastructure/src/db/repo/payment/paylog.rs");

fn dec(s: &str) -> Decimal {
    Decimal::from_str(s).unwrap()
}

fn params(pairs: &[(&str, &str)]) -> BTreeMap<String, String> {
    pairs
        .iter()
        .map(|(k, v)| ((*k).to_string(), (*v).to_string()))
        .collect()
}

/// 截取源码中 `start` 起至 `end` 之前的片段；找不到任一标记即失败。
fn slice_between<'a>(src: &'a str, start: &str, end: &str) -> &'a str {
    let s = src
        .find(start)
        .unwrap_or_else(|| panic!("源码中找不到起始标记: {start}"));
    let tail = &src[s..];
    let e = tail
        .find(end)
        .unwrap_or_else(|| panic!("源码中找不到结束标记: {end}（起始 {start} 之后）"));
    &tail[..e]
}

fn test_key_pair() -> (String, String) {
    let mut rng = rand::thread_rng();
    let private = RsaPrivateKey::new(&mut rng, 1024).expect("生成 RSA 测试密钥");
    let private_pem = private
        .to_pkcs8_pem(rsa::pkcs8::LineEnding::LF)
        .expect("私钥 PEM")
        .to_string();
    let public_pem = RsaPublicKey::from(&private)
        .to_public_key_pem(rsa::pkcs8::LineEnding::LF)
        .expect("公钥 PEM");
    (private_pem, public_pem)
}

/// Stripe webhook 签名头 `t={ts},v1={hex}` 的签名字段。
fn stripe_sig(secret: &str, ts: &str, payload: &str) -> String {
    let mut mac = <Hmac<Sha256> as Mac>::new_from_slice(secret.as_bytes()).unwrap();
    mac.update(format!("{ts}.{payload}").as_bytes());
    hex::encode(mac.finalize().into_bytes())
}

// —————————————————————————————— 微信支付 v3 ——————————————————————————————

#[test]
fn wechat_verify_rejects_forged_signature() {
    let (private_pem, public_pem) = test_key_pair();
    let (other_private, other_public) = test_key_pair();
    let message = wechat_sign_message(
        "POST",
        "/api/order/pay/notify/wechat",
        "1700000000",
        "nonce-1",
        "{}",
    );
    let signature = wechat_sign(&private_pem, &message).expect("签名");
    // 正常回调：验签通过。
    assert!(wechat_verify(&public_pem, &message, &signature).is_ok());
    // 伪造 1：报文被改过（金额/单号等任一字节变化）→ 拒绝。
    assert!(wechat_verify(&public_pem, &format!("{message}x"), &signature).is_err());
    assert!(wechat_verify(&public_pem, "{}", &signature).is_err());
    // 伪造 2：用另一把私钥签的名 → 拒绝。
    let forged = wechat_sign(&other_private, &message).expect("另一把私钥签名");
    assert_ne!(forged, signature);
    assert!(wechat_verify(&public_pem, &message, &forged).is_err());
    // 伪造 3：签名不是合法 base64 / 为空 → 拒绝（不是 panic）。
    assert!(wechat_verify(&public_pem, &message, "!!!not-base64!!!").is_err());
    assert!(wechat_verify(&public_pem, &message, "").is_err());
    // 伪造 4：拿另一把钥匙的公钥验 → 拒绝。
    assert!(wechat_verify(&other_public, &message, &signature).is_err());
    // 伪造 5：公钥本身非法 → 拒绝。
    assert!(wechat_verify("not a pem", &message, &signature).is_err());
}

/// 当前行为：`wechat_verify` 只校验签名本身，不校验时间戳新鲜度——
/// 路由层也只要求 `Wechatpay-Timestamp` 头存在。2001 年的时间戳配
/// 上正确签名同样通过；重放防护缺失见报告登记（SUSPECT-1）。
#[test]
fn wechat_verify_accepts_ancient_timestamp_message() {
    let (private_pem, public_pem) = test_key_pair();
    let message = wechat_sign_message(
        "POST",
        "/api/order/pay/notify/wechat",
        "1000000000",
        "nonce-old",
        "{}",
    );
    let signature = wechat_sign(&private_pem, &message).expect("签名");
    assert!(wechat_verify(&public_pem, &message, &signature).is_ok());
}

#[test]
fn wechat_sign_message_and_authorization_format() {
    assert_eq!(
        wechat_sign_message("POST", "/v3/pay/transactions/jsapi", "1700000000", "nonce", "{}"),
        "POST\n/v3/pay/transactions/jsapi\n1700000000\nnonce\n{}\n"
    );
    let auth = wechat_authorization("1900000001", "serial", "nonce", "1700000000", "sig");
    assert!(auth.starts_with("WECHATPAY2-SHA256-RSA2048 "));
    assert!(auth.contains("mchid=\"1900000001\""));
    assert!(auth.contains("serial_no=\"serial\""));
}

#[test]
fn wechat_decrypt_rejects_wrong_aad_short_key_and_tampered_ciphertext() {
    let key = "0123456789abcdef0123456789abcdef"; // 32 bytes
    let nonce = "abcdef123456"; // 12 bytes
    let plain = r#"{"out_trade_no":"PAY20260101","transaction_id":"4200001"}"#;
    let cipher = Aes256Gcm::new_from_slice(key.as_bytes()).unwrap();
    let ciphertext = cipher
        .encrypt(
            Nonce::from_slice(nonce.as_bytes()),
            Payload {
                msg: plain.as_bytes(),
                aad: b"transaction",
            },
        )
        .expect("加密");
    let b64 = base64::engine::general_purpose::STANDARD.encode(&ciphertext);
    // 正常解密。
    assert_eq!(
        wechat_decrypt_resource(key, "transaction", nonce, &b64).expect("解密"),
        plain
    );
    // AAD（associated_data）不对 → 拒绝：resource 的 event_type 等
    // 一旦被改，解密即失败。
    assert!(wechat_decrypt_resource(key, "refund", nonce, &b64).is_err());
    // 密钥不是 32 字节 → 拒绝。
    assert!(wechat_decrypt_resource("short", "transaction", nonce, &b64).is_err());
    // nonce 不是 12 字节 → 拒绝。
    assert!(wechat_decrypt_resource(key, "transaction", "short", &b64).is_err());
    // 密文被改过一个字节 → 拒绝（GCM tag 校验）。
    let mut tampered = ciphertext.clone();
    let last = tampered.len() - 1;
    tampered[last] ^= 0x01;
    let tampered_b64 = base64::engine::general_purpose::STANDARD.encode(&tampered);
    assert!(wechat_decrypt_resource(key, "transaction", nonce, &tampered_b64).is_err());
    // 密文不是合法 base64 → 拒绝。
    assert!(wechat_decrypt_resource(key, "transaction", nonce, "!!!").is_err());
    // 解密结果不是 UTF-8 → 拒绝。
    let non_utf8 = cipher
        .encrypt(
            Nonce::from_slice(nonce.as_bytes()),
            Payload {
                msg: &[0xff, 0xfe, 0xfd],
                aad: b"transaction",
            },
        )
        .expect("加密非 UTF-8");
    let non_utf8_b64 = base64::engine::general_purpose::STANDARD.encode(&non_utf8);
    assert!(wechat_decrypt_resource(key, "transaction", nonce, &non_utf8_b64).is_err());
}

#[test]
fn wechat_config_missing_lists_all_six_keys() {
    let cfg = WechatPayV3Config::default();
    assert!(!cfg.is_configured());
    assert_eq!(
        cfg.missing(),
        vec![
            "wechatPayMchid",
            "wechatPayAppId",
            "wechatPaySerialNo",
            "wechatPayPrivateKey",
            "wechatPayPublicKey",
            "wechatPayKey",
        ]
    );
}

// —————————————————————————————— 支付宝 RSA2 ——————————————————————————————

#[test]
fn alipay_verify_rejects_tampered_merchant_fields() {
    let (private_pem, public_pem) = test_key_pair();
    let content = "app_id=2021000000&out_trade_no=PAY1&total_amount=0.01";
    let signature = alipay_rsa2_sign(&private_pem, content).expect("签名");
    let mut params = params(&[
        ("app_id", "2021000000"),
        ("out_trade_no", "PAY1"),
        ("total_amount", "0.01"),
    ]);
    params.insert("sign".into(), signature);
    assert!(alipay_verify_notify(&public_pem, &params).is_ok());
    // 商户号被改 → 拒绝。
    let mut tampered = params.clone();
    tampered.insert("app_id".into(), "2021000001".into());
    assert!(alipay_verify_notify(&public_pem, &tampered).is_err());
    // 商户订单号被改 → 拒绝。
    let mut tampered = params.clone();
    tampered.insert("out_trade_no".into(), "PAY2".into());
    assert!(alipay_verify_notify(&public_pem, &tampered).is_err());
    // 金额被改 → 拒绝。
    let mut tampered = params.clone();
    tampered.insert("total_amount".into(), "9.99".into());
    assert!(alipay_verify_notify(&public_pem, &tampered).is_err());
}

#[test]
fn alipay_verify_rejects_missing_sign_and_garbage_key() {
    let (_private_pem, public_pem) = test_key_pair();
    // 缺少 sign → 拒绝。
    let no_sign = params(&[("app_id", "2021000000")]);
    assert!(alipay_verify_notify(&public_pem, &no_sign).is_err());
    // 公钥非法 → 拒绝。
    let mut bad_key = params(&[("app_id", "2021000000"), ("sign", "AAAA")]);
    assert!(alipay_verify_notify("not a pem", &bad_key).is_err());
    // 签名不是合法 base64 → 拒绝。
    bad_key.insert("sign".into(), "!!!".into());
    assert!(alipay_verify_notify(&public_pem, &bad_key).is_err());
}

/// 当前行为：`sign_type` 不进入待签名串，改它不影响验签——即
/// `sign_type` 本身未被签名覆盖（SUSPECT-2，见报告）。
#[test]
fn alipay_sign_type_is_not_covered_by_signature() {
    let (private_pem, public_pem) = test_key_pair();
    let content = "app_id=2021000000&out_trade_no=PAY1&total_amount=0.01";
    let signature = alipay_rsa2_sign(&private_pem, content).expect("签名");
    let mut params = params(&[
        ("app_id", "2021000000"),
        ("out_trade_no", "PAY1"),
        ("total_amount", "0.01"),
        ("sign_type", "RSA2"),
    ]);
    params.insert("sign".into(), signature);
    assert!(alipay_verify_notify(&public_pem, &params).is_ok());
    params.insert("sign_type".into(), "RSA".into());
    assert!(alipay_verify_notify(&public_pem, &params).is_ok());
    params.remove("sign_type");
    assert!(alipay_verify_notify(&public_pem, &params).is_ok());
}

#[test]
fn alipay_rsa2_sign_accepts_bare_base64_private_key() {
    let (private_pem, public_pem) = test_key_pair();
    // 后台可能存裸 Base64 密钥：去掉 PEM 头尾/换行后仍应能签名。
    let bare: String = private_pem
        .lines()
        .filter(|l| !l.starts_with("-----"))
        .collect();
    let content = "app_id=2021000000&total_amount=0.01";
    let signature = alipay_rsa2_sign(&bare, content).expect("裸密钥签名");
    let mut params = params(&[("app_id", "2021000000"), ("total_amount", "0.01")]);
    params.insert("sign".into(), signature);
    assert!(alipay_verify_notify(&public_pem, &params).is_ok());
}

#[test]
fn alipay_sign_content_rules() {
    let p = params(&[
        ("b", "2"),
        ("a", "1"),
        ("sign", "zzz"),
        ("sign_type", "RSA2"),
        ("empty", ""),
        ("blank", "   "),
    ]);
    // 通知验签口径：升序、跳 sign/sign_type/空值（含空白）。
    assert_eq!(alipay_sign_content(&p), "a=1&b=2");
    // 网关请求口径：保留 sign_type（当面付 precreate 实测：剔除会
    // 报 40002 invalid-signature）。
    assert_eq!(
        alipay_gateway_sign_content(&p),
        "a=1&b=2&sign_type=RSA2"
    );
}

#[test]
fn alipay_config_missing_lists_all_three_keys() {
    let cfg = AlipayConfig::default();
    assert!(!cfg.is_configured());
    assert_eq!(
        cfg.missing(),
        vec!["alipayAppid", "alipayRsaPrivateKey", "alipayRsaPublicKey"]
    );
}

// —————————————————————————————— Stripe / Xendit ——————————————————————————————

#[test]
fn stripe_verify_accepts_valid_hmac() {
    let secret = "whsec_test_secret";
    let payload = r#"{"type":"payment_intent.succeeded"}"#;
    let ts = "1700000000";
    let header = format!("t={ts},v1={}", stripe_sig(secret, ts, payload));
    assert!(stripe_verify_webhook(secret, &header, payload).is_ok());
}

#[test]
fn stripe_verify_rejects_forged_signature() {
    let secret = "whsec_test_secret";
    let payload = r#"{"type":"payment_intent.succeeded"}"#;
    let ts = "1700000000";
    let valid = format!("t={ts},v1={}", stripe_sig(secret, ts, payload));
    assert!(stripe_verify_webhook(secret, &valid, payload).is_ok());
    // 密钥不对 → 拒绝。
    assert!(stripe_verify_webhook("whsec_wrong_secret", &valid, payload).is_err());
    // 报文被改（金额/单号/事件类型任一变化）→ 拒绝。
    let tampered_payload = r#"{"type":"payment_intent.succeeded","amount":99999}"#;
    assert!(stripe_verify_webhook(secret, &valid, tampered_payload).is_err());
    // 用另一报文的合法签名冒充 → 拒绝。
    let other = format!(
        "t={ts},v1={}",
        stripe_sig(secret, ts, r#"{"type":"charge.succeeded"}"#)
    );
    assert!(stripe_verify_webhook(secret, &other, payload).is_err());
}

#[test]
fn stripe_verify_rejects_malformed_header() {
    let secret = "whsec_test_secret";
    let payload = "{}";
    // 缺少时间戳 / 缺少 v1 / 空头 / v1 不是十六进制 → 一律拒绝。
    assert!(stripe_verify_webhook(secret, "v1=abcd", payload).is_err());
    assert!(stripe_verify_webhook(secret, "t=1700000000", payload).is_err());
    assert!(stripe_verify_webhook(secret, "", payload).is_err());
    assert!(stripe_verify_webhook(secret, "t=1700000000,v1=zzzz", payload).is_err());
    assert!(stripe_verify_webhook(secret, "t=1700000000,v0=abcd", payload).is_err());
}

#[test]
fn stripe_verify_accepts_second_v1_when_first_is_forged() {
    let secret = "whsec_test_secret";
    let payload = r#"{"type":"payment_intent.succeeded"}"#;
    let ts = "1700000000";
    let header = format!(
        "t={ts},v1=deadbeef,v1={}",
        stripe_sig(secret, ts, payload)
    );
    assert!(stripe_verify_webhook(secret, &header, payload).is_ok());
}

/// 当前行为：Stripe 验签不校验时间戳新鲜度——25 年前的时间戳配
/// 正确 HMAC 同样通过；重放旧 webhook 无时间窗口拦截
/// （SUSPECT-1，见报告；Stripe 官方建议容差 5 分钟）。
#[test]
fn stripe_verify_accepts_ancient_timestamp() {
    let secret = "whsec_test_secret";
    let payload = r#"{"type":"payment_intent.succeeded"}"#;
    let ts = "1000000000";
    let header = format!("t={ts},v1={}", stripe_sig(secret, ts, payload));
    assert!(stripe_verify_webhook(secret, &header, payload).is_ok());
}

#[test]
fn xendit_verify_token_cases() {
    assert!(xendit_verify_token("token-abc", "token-abc"));
    assert!(!xendit_verify_token("token-abc", "token-abd"));
    assert!(!xendit_verify_token("token-abc", "token-ab"));
    assert!(!xendit_verify_token("token-abc", ""));
    assert!(!xendit_verify_token("", "token-abc"));
    // 当前行为：空对空返回 true——路由层靠配置过滤保证 expected
    // 非空才走到这里（见 stripe/xendit 路由的 fail-closed 门），
    // 函数本身不兜底。
    assert!(xendit_verify_token("", ""));
}

// —————————————————————————————— 易支付 / 码支付 MD5 ——————————————————————————————

#[test]
fn md5_verify_rejects_missing_and_tampered_sign() {
    let p = params(&[
        ("pid", "1001"),
        ("type", "alipay"),
        ("out_trade_no", "SN1"),
        ("money", "1.00"),
    ]);
    // 缺少 sign → 拒绝。
    assert!(!md5_verify(&p, "KEY"));
    let mut signed = p.clone();
    signed.insert("sign".into(), md5_sign(&p, "KEY"));
    assert!(md5_verify(&signed, "KEY"));
    // 金额被改 → 拒绝。
    let mut tampered = signed.clone();
    tampered.insert("money".into(), "9.99".into());
    assert!(!md5_verify(&tampered, "KEY"));
    // 密钥不对 → 拒绝。
    assert!(!md5_verify(&signed, "WRONG"));
    // 订单号被改 → 拒绝。
    let mut tampered = signed.clone();
    tampered.insert("out_trade_no".into(), "SN2".into());
    assert!(!md5_verify(&tampered, "KEY"));
}

#[test]
fn md5_verify_accepts_uppercase_hex_and_ignores_sign_fields() {
    let p = params(&[
        ("pid", "1001"),
        ("type", "alipay"),
        ("out_trade_no", "SN1"),
        ("money", "1.00"),
    ]);
    let mut signed = p.clone();
    signed.insert("sign".into(), md5_sign(&p, "KEY").to_ascii_uppercase());
    // 大写十六进制签名同样通过（比较前转小写）。
    assert!(md5_verify(&signed, "KEY"));
    // sign / sign_type 不进入签名串：改 sign_type 不影响验签。
    signed.insert("sign_type".into(), "MD5".into());
    assert!(md5_verify(&signed, "KEY"));
    signed.insert("sign_type".into(), "SHA256".into());
    assert!(md5_verify(&signed, "KEY"));
}

#[test]
fn md5_sign_content_is_sorted_and_order_independent() {
    let a = params(&[
        ("pid", "1001"),
        ("type", "alipay"),
        ("out_trade_no", "SN1"),
        ("money", "1.00"),
        ("sign", "ignored"),
        ("sign_type", "MD5"),
        ("empty", ""),
    ]);
    let b = params(&[
        ("money", "1.00"),
        ("empty", ""),
        ("sign_type", "MD5"),
        ("out_trade_no", "SN1"),
        ("sign", "ignored"),
        ("type", "alipay"),
        ("pid", "1001"),
    ]);
    assert_eq!(md5_sign_content(&a), md5_sign_content(&b));
    assert_eq!(
        md5_sign_content(&a),
        "money=1.00&out_trade_no=SN1&pid=1001&type=alipay"
    );
    assert_eq!(md5_sign(&a, "KEY"), md5_sign(&b, "KEY"));
}

#[test]
fn pay_type_classification_unknown_codes() {
    assert!(is_new_pay_type("epayAlipay"));
    assert!(is_new_pay_type("codepayWechat"));
    assert!(is_new_pay_type("alipayF2f"));
    assert!(!is_new_pay_type("wechat"));
    assert!(!is_new_pay_type("alipay"));
    assert!(!is_new_pay_type("balance"));
    assert!(!is_new_pay_type("unknown_xyz"));
    assert!(!is_new_pay_type(""));
    assert_eq!(epay_sub_type("epayAlipay"), Some("alipay"));
    assert_eq!(epay_sub_type("wechat"), None);
    assert_eq!(epay_sub_type("unknown_xyz"), None);
    assert_eq!(codepay_sub_type("codepayAlipay"), Some("1"));
    assert_eq!(codepay_sub_type("alipay"), None);
    assert_eq!(codepay_sub_type("unknown_xyz"), None);
}

// —————————————————————————————— 支付网关 / 金额校验 ——————————————————————————————

#[test]
fn validate_amount_rejects_zero_and_negative() {
    assert!(validate_amount(Decimal::ZERO).is_err());
    assert!(validate_amount(dec("-0.01")).is_err());
    assert!(validate_amount(dec("0.01")).is_ok());
    assert!(validate_amount(dec("100.00")).is_ok());
}

/// 网关分发：未注册的渠道取不到；注册后可取到、未注册的仍取不到。
/// （以最小 stub 渠道锁定 `PaymentGateway::channel` 的分发表。）
struct StubChannel;

impl PayChannel for StubChannel {
    fn channel(&self) -> Channel {
        Channel::Balance
    }

    fn prepay(
        &self,
        _req: PayRequest,
    ) -> std::pin::Pin<
        Box<dyn std::future::Future<Output = nextrade_core::Result<PayResponse>> + Send + '_>,
    > {
        Box::pin(async move { Err(nextrade_core::Error::Validation("stub".into())) })
    }

    fn verify_notify<'a>(
        &'a self,
        _body: &'a str,
        _headers: &'a [(String, String)],
    ) -> std::pin::Pin<
        Box<dyn std::future::Future<Output = nextrade_core::Result<PayNotify>> + Send + 'a>,
    > {
        Box::pin(async move { Err(nextrade_core::Error::Validation("stub".into())) })
    }

    fn refund(
        &self,
        _out_trade_no: &str,
        _refund_amount: Decimal,
        _reason: &str,
    ) -> std::pin::Pin<
        Box<dyn std::future::Future<Output = nextrade_core::Result<String>> + Send + '_>,
    > {
        Box::pin(async move { Err(nextrade_core::Error::Validation("stub".into())) })
    }
}

#[test]
fn gateway_dispatches_registered_channel_only() {
    let mut gw = PaymentGateway::new();
    assert!(gw.channel(Channel::Wechat).is_err());
    assert!(gw.channel(Channel::Balance).is_err());
    gw.register(Box::new(StubChannel));
    assert!(gw.channel(Channel::Balance).is_ok());
    assert_eq!(gw.channel(Channel::Balance).unwrap().channel(), Channel::Balance);
    assert!(gw.channel(Channel::Wechat).is_err());
}

// —————————————————————————————— 回调路由接线（源码断言） ——————————————————————————————

#[test]
fn notify_arms_call_their_verifiers() {
    let notify = slice_between(ROUTE_SRC, "async fn notify(", "\nasync fn paylog_amount(");
    // 每个已实现渠道臂都必须先调对应的验签函数再入账；只看函数名
    // 不足以证明安全（见支付回调安全审计的提醒），此处锁的是接线
    // 本身——重构拆分路由时若漏接验签，本用例立即失败。
    assert!(notify.contains("wechat_verify("), "微信臂必须调 wechat_verify");
    assert!(
        notify.contains("alipay_verify_notify("),
        "支付宝臂必须调 alipay_verify_notify"
    );
    assert!(
        notify.contains("x-pay-signature"),
        "huifu/lakala 等臂必须核对 x-pay-signature"
    );
    let epay = slice_between(ROUTE_SRC, "async fn epay_notify(", "async fn codepay_notify(");
    assert!(epay.contains("md5_verify("), "易支付回调必须调 md5_verify");
    let codepay = slice_between(ROUTE_SRC, "async fn codepay_notify(", "fn header_str(");
    assert!(codepay.contains("md5_verify("), "码支付回调必须调 md5_verify");
    let stripe = slice_between(ROUTE_SRC, "async fn stripe_notify(", "async fn xendit_notify(");
    assert!(
        stripe.contains("stripe_verify_webhook("),
        "Stripe 回调必须调 stripe_verify_webhook"
    );
    let xendit = slice_between(ROUTE_SRC, "async fn xendit_notify(", "async fn paypal_notify(");
    assert!(
        xendit.contains("xendit_verify_token("),
        "Xendit 回调必须调 xendit_verify_token"
    );
    let antom = slice_between(ROUTE_SRC, "async fn antom_notify(", "fn verify_antom_signature(");
    assert!(
        antom.contains("verify_antom_signature("),
        "Antom 回调必须调 verify_antom_signature"
    );
    let wechat_refund = slice_between(
        ROUTE_SRC,
        "async fn wechat_refund_notify(",
        "/// 退款回调载荷。",
    );
    assert!(
        wechat_refund.contains("wechat_verify("),
        "微信退款回调必须调 wechat_verify"
    );
    // 未知渠道不信任裸回调。
    assert!(notify.contains("待凭据联调"), "未知渠道回调必须明确拒绝");
}

#[test]
fn alipay_f2f_arm_checks_merchant_and_amount() {
    let notify = slice_between(ROUTE_SRC, "async fn notify(", "\nasync fn paylog_amount(");
    let arm = slice_between(notify, "\"alipayF2f\" =>", "\"ali\" | \"alipay\" =>");
    assert!(arm.contains("alipay_verify_notify("), "当面付先验签");
    assert!(arm.contains("app_id"), "当面付核对 app_id");
    assert!(arm.contains("cfg.app_id"), "app_id 对照配置值");
    assert!(arm.contains("seller_id"), "当面付核对 seller_id");
    assert!(arm.contains("TRADE_SUCCESS"), "只认成功交易状态");
    assert!(arm.contains("total_amount"), "当面付核对回调金额");
    assert!(arm.contains("paylog_amount"), "金额对照本地支付单");
}

#[test]
fn epay_and_codepay_arms_check_amount() {
    let epay = slice_between(ROUTE_SRC, "async fn epay_notify(", "async fn codepay_notify(");
    assert!(epay.contains("TRADE_SUCCESS"));
    assert!(epay.contains("paylog_amount"), "易支付金额对照本地支付单");
    assert!(epay.contains("params.get(\"money\")"), "易支付取 money 字段核对");
    let codepay = slice_between(ROUTE_SRC, "async fn codepay_notify(", "fn header_str(");
    assert!(codepay.contains("pay_no"), "码支付要求 pay_no 非空");
    assert!(codepay.contains("paylog_amount"), "码支付 price 对照本地支付单");
    assert!(codepay.contains("money.is_none_or"), "码支付要求 money > 0");
}

/// 当前行为：微信 / 支付宝网站支付 / Stripe / Xendit / Antom /
/// huifu 系回调在验签通过后直接按 pay_sn 置已付，**不核对回调金额**
///（只认渠道事件本身；金额以本地 paylog 的 pay_amount 为准结算）。
/// 伪造金额字段的回调若通过验签，会按本地金额入账——此处锁定该
/// 口径（SUSPECT-3，见报告），改口径时须同步改本用例。
#[test]
fn wechat_alipay_stripe_xendit_antom_arms_do_not_check_amount() {
    let notify = slice_between(ROUTE_SRC, "async fn notify(", "\nasync fn paylog_amount(");
    let wechat = slice_between(notify, "\"wechat\" | \"wechatPartner\"", "\"alipayF2f\" =>");
    assert!(!wechat.contains("paylog_amount"), "微信臂当前不核对金额");
    let ali = slice_between(notify, "\"ali\" | \"alipay\" =>", "// —— PayPal / 其它渠道 ——");
    assert!(!ali.contains("paylog_amount"), "支付宝臂当前不核对金额");
    assert!(!ali.contains("app_id"), "支付宝臂当前不核对 app_id");
    let stripe = slice_between(ROUTE_SRC, "async fn stripe_notify(", "async fn xendit_notify(");
    assert!(!stripe.contains("paylog_amount"), "Stripe 臂当前不核对金额");
    let xendit = slice_between(ROUTE_SRC, "async fn xendit_notify(", "async fn paypal_notify(");
    assert!(!xendit.contains("paylog_amount"), "Xendit 臂当前不核对金额");
    let antom = slice_between(ROUTE_SRC, "async fn antom_notify(", "fn verify_antom_signature(");
    assert!(!antom.contains("paylog_amount"), "Antom 臂当前不核对金额");
}

/// 当前行为：没有任何回调核对币种，也没有任何回调核对渠道回传的
/// 商户号/应用号（解密后的微信 resource 不比对 mchid/appid）。
/// 币种字段即使被渠道事件带回来也不参与判定（SUSPECT-4，见报告）。
#[test]
fn no_callback_verifies_currency_or_merchant_identity() {
    assert!(
        !ROUTE_SRC.contains("currency"),
        "回调路由当前无任何币种核对"
    );
    assert!(
        !ROUTE_SRC.contains("mchid"),
        "回调路由当前不核对微信商户号"
    );
    assert!(
        !ROUTE_SRC.contains("appid"),
        "回调路由当前不核对应用号"
    );
}

#[test]
fn refund_notify_requires_secret_and_status() {
    let arm = slice_between(
        ROUTE_SRC,
        "async fn refund_notify(",
        "/// 退款记录查询参数。",
    );
    assert!(arm.contains("payChannelNotifySecret"), "退款回调查共享密钥");
    assert!(arm.contains("x-pay-signature"), "退款回调核对签名头");
    assert!(arm.contains("fail-closed"), "密钥未配置时 fail-closed");
    assert!(arm.contains("缺少退款状态"), "status 缺失不得默认成功");
    assert!(arm.contains("待凭据联调"), "未知渠道退款回调拒绝");
}

// —————————————————————————————— 回调幂等 SQL 守卫（源码断言） ——————————————————————————————

#[test]
fn mark_paid_by_pay_sn_updates_only_unpaid_rows() {
    let body = slice_between(
        PAYLOG_REPO_SRC,
        "pub async fn mark_paid_by_pay_sn(",
        "/// 累加退款金额",
    );
    // 状态 CAS：只有待支付行能被置已付，重复回调第二遍影响 0 行。
    assert!(
        body.contains("WHERE pay_sn = $4 AND pay_status = $5"),
        "mark_paid_by_pay_sn 必须只更新待支付行"
    );
    // 交易号唯一性：同一渠道交易号不得给两笔支付单入账。
    assert!(body.contains("NOT EXISTS"), "必须保留交易号防串单守卫");
    assert!(
        body.contains("other.transaction_id = $2"),
        "交易号守卫必须按 other.transaction_id 比对"
    );
}

#[test]
fn mark_paid_updates_only_unpaid_rows() {
    let body = slice_between(
        PAYLOG_REPO_SRC,
        "pub async fn mark_paid(",
        "/// 按支付号标记支付成功",
    );
    assert!(
        body.contains("WHERE paylog_id = $5 AND pay_status = $6"),
        "mark_paid 必须只更新待支付行"
    );
}

// —————————————————————————————— 数据库用例（需 NEXTTRADE_TEST_DATABASE_URL） ——————————————————————————————

/// 仅未设置测试库变量时跳过。连接和建单失败必须暴露。
async fn test_pool() -> Option<sqlx::PgPool> {
    let url = std::env::var("NEXTTRADE_TEST_DATABASE_URL").ok()?;
    let conn = tokio::time::timeout(
        std::time::Duration::from_secs(5),
        sqlx::postgres::PgPoolOptions::new()
            .max_connections(2)
            .connect(&url),
    )
    .await
    .expect("连接支付测试库超时")
    .expect("无法连接支付测试库");
    Some(conn)
}

fn unique_sn(prefix: &str) -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!("{prefix}{}-{}", std::process::id(), nanos % 1_000_000_000)
}

fn test_order(order_id: i32) -> PaylogOrderRef {
    PaylogOrderRef {
        order_id,
        order_sn: unique_sn("TEST-ORDER-"),
        total_amount: dec("100.00"),
        unpaid_amount: dec("100.00"),
        presale_type: None,
    }
}

/// 前置校验在碰数据库之前：负金额/空单号/零金额退款/空退款单号
/// 一律先报错。本用例用 lazy 连接池，**不需要真实数据库**即可运行。
#[tokio::test]
async fn pre_db_validation_guards_reject_without_database() {
    // sqlx 0.8 的 connect_lazy 返回 Result（只做 URL 解析、不建
    // 连接）：URL 合法故 expect 不会触发；池本身仍是 lazy，
    // 下面六个前置校验在碰数据库前就返回，不需要真实数据库。
    let pool = sqlx::postgres::PgPoolOptions::new()
        .connect_lazy("postgres://127.0.0.1:1/nextrade_test")
        .expect("lazy 连接池创建：URL 解析不应失败");
    let svc = PaylogService::new(Arc::new(Repositories::new(pool)));
    assert!(svc.mark_paid(1, "TX", dec("-1.00"), "{}").await.is_err());
    assert!(svc.mark_paid_by_pay_sn("", "TX", "{}").await.is_err());
    assert!(svc.mark_paid_by_pay_sn("   ", "TX", "{}").await.is_err());
    assert!(
        svc.record_refund(1, 1, "RF1", dec("0"), "d", 1, None)
            .await
            .is_err()
    );
    assert!(
        svc.record_refund(1, 1, "", dec("1.00"), "d", 1, None)
            .await
            .is_err()
    );
    assert!(
        svc.record_refund(1, 1, "   ", dec("1.00"), "d", 1, None)
            .await
            .is_err()
    );
}

#[tokio::test]
async fn duplicate_callback_second_mark_is_noop() {
    let Some(pool) = test_pool().await else {
        eprintln!("[skip] 未设置 NEXTTRADE_TEST_DATABASE_URL，跳过重复回调幂等 DB 用例");
        return;
    };
    let svc = PaylogService::new(Arc::new(Repositories::new(pool)));
    let pay_sn = unique_sn("CB");
    let tx_id = unique_sn("TX-DUP-1");
    let created = svc
        .create_or_reuse(
            Some(pay_sn.as_str()),
            &test_order(900_001),
            "alipay",
            PayOrderType::Product,
            None,
            None,
        )
        .await.expect("创建测试支付单失败");
    assert_eq!(created.pay_sn, pay_sn);
    let first = svc
        .mark_paid_by_pay_sn(&pay_sn, &tx_id, "{}")
        .await
        .expect("首次标记应成功");
    assert_eq!(first, 1, "首次回调应更新 1 行");
    let second = svc
        .mark_paid_by_pay_sn(&pay_sn, &tx_id, "{}")
        .await
        .expect("重复回调不应报错");
    assert_eq!(second, 0, "重复回调不得再次更新已支付流水");
    // 已支付流水再走按 ID 标记也应返回 false（不再重复入账）。
    let again = svc
        .mark_paid(created.paylog_id, &tx_id, dec("100.00"), "{}")
        .await
        .expect("mark_paid 不应报错");
    assert!(!again, "已支付流水再次 mark_paid 应返回 false");
}

#[tokio::test]
async fn unknown_pay_sn_mark_is_noop() {
    let Some(pool) = test_pool().await else {
        eprintln!("[skip] 未设置 NEXTTRADE_TEST_DATABASE_URL，跳过未知单号 DB 用例");
        return;
    };
    let svc = PaylogService::new(Arc::new(Repositories::new(pool)));
    let affected = svc
        .mark_paid_by_pay_sn(&unique_sn("NOPE"), "TX", "{}")
        .await
        .expect("未知单号标记不应报错");
    assert_eq!(affected, 0, "未知 pay_sn 的回调不得更新任何行");
}

/// 取消订单与支付回调并发的回调侧骨架：两路并发回调同一支付单，
/// 有且仅有一路真正置已付（状态 CAS + 行锁保证）。
///
/// 完整竞态（买家取消 `create_buyer_cancel` 与支付回调同时到达，
/// 一方走 `create_apply_atomic` 事务内复核、另一方走
/// `mark_paid_by_pay_sn` 状态 CAS）需要订单行 + 退款申请种子，
/// 见 `refund_characterization.rs` 的骨架用例与报告。
#[tokio::test]
async fn cancel_vs_payment_race_callback_side_skeleton() {
    let Some(pool) = test_pool().await else {
        eprintln!("[skip] 未设置 NEXTTRADE_TEST_DATABASE_URL，跳过并发骨架 DB 用例");
        return;
    };
    let svc = PaylogService::new(Arc::new(Repositories::new(pool)));
    let pay_sn = unique_sn("RACE");
    let tx_id = unique_sn("TX-RACE-1");
    let created = svc
        .create_or_reuse(
            Some(pay_sn.as_str()),
            &test_order(900_004),
            "alipay",
            PayOrderType::Product,
            None,
            None,
        )
        .await.expect("创建测试支付单失败");
    let (a, b) = tokio::join!(
        svc.mark_paid_by_pay_sn(&pay_sn, &tx_id, "{}"),
        svc.mark_paid_by_pay_sn(&pay_sn, &tx_id, "{}"),
    );
    let a = a.expect("并发回调 A 不应报错");
    let b = b.expect("并发回调 B 不应报错");
    assert_eq!(a + b, 1, "两路并发回调合计只能更新 1 行");
    let _ = created;
}

/// 基线库中状态字段为 smallint。只用单连接临时表，测试结束后自动释放。
#[tokio::test]
async fn pg_cashier_reads_and_isolates_product_recharge_and_deposit() {
    let Ok(url) = std::env::var("NEXTTRADE_TEST_DATABASE_URL") else {
        eprintln!("[skip] NEXTTRADE_TEST_DATABASE_URL 未设置");
        return;
    };
    let pool = sqlx::postgres::PgPoolOptions::new().max_connections(1)
        .connect(&url).await.expect("连接支付测试库");
    for table in ["order", "order_presale", "paylog", "user_recharge_order", "config"] {
        sqlx::query(&format!(r#"CREATE TEMP TABLE "{table}" (LIKE public."{table}" INCLUDING ALL)"#))
            .execute(&pool).await.unwrap();
    }
    sqlx::raw_sql(r#"
        CREATE TEMP TABLE "user" (user_id integer, username text, nickname text, mobile text, balance numeric);
        INSERT INTO "user" VALUES (9, 'buyer', NULL, '', 15);
        CREATE TEMP TABLE offline_payment_claim (claim_id integer, order_id integer);
        INSERT INTO config (biz_code, biz_val, is_del) VALUES
            ('useWechat', '1', 0), ('useAlipay', '1', 0), ('useStripe', '1', 0);
        INSERT INTO "order" (order_id, order_sn, user_id, total_amount, unpaid_amount,
            address, region_ids, region_names, order_extension, is_presale, presale_type)
            VALUES (81, 'P81', 9, 100, 100, '', '[]', '[]', '{}', 1, 2);
        INSERT INTO order_presale (order_id, order_sn, product_id, sale_mode, deposit_amount)
            VALUES (81, 'P81', 1, 2, 20);
        INSERT INTO user_recharge_order (order_id, user_id, amount, status) VALUES (81, 9, 60, 0);
        INSERT INTO paylog (pay_sn, order_id, order_type, order_amount, pay_status, notify_data)
            VALUES ('P81', 81, 0, 20, 0, ''), ('R81', 81, 1, 60, 1, '');
    "#).execute(&pool).await.unwrap();
    let repos = Arc::new(Repositories::new(pool));
    let pay = &repos.payment.pay;
    let logs = &repos.payment.paylog;
    let service = nextrade_services::payment::pay::PayService::new(repos.clone());
    let q = nextrade_core::models::payment::pay::CheckStatusQuery { id: Some(81), paylog_id: None };
    assert_eq!(service.check_status(&q, Some(9)).await.unwrap(), 0);
    assert_eq!(logs.find_latest_by_pay_sn("R81").await.unwrap().unwrap().order_type, 1);
    assert_eq!(repos.payment.recharge_order.find_recharge(81, 9).await.unwrap().unwrap().status, 0);
    use nextrade_core::models::payment::pay::{PayCreateQuery, PayIndexQuery};
    use nextrade_core::models::payment::recharge_order::ClientRechargePayQuery;
    let index = service.index(&PayIndexQuery { id: Some(81) }, Some(9), "pc").await.unwrap();
    let summary = index.order.unwrap();
    assert_eq!(summary.unpaid_amount, dec("20"));
    assert_eq!(summary.balance_amount, dec("15"));
    assert_eq!(summary.presale_info.unwrap()["saleMode"], 2);
    let recharge = nextrade_services::payment::recharge_order::RechargeOrderService::new(repos.clone());
    let rq = ClientRechargePayQuery { user_id: Some(9), order_id: Some(81) };
    let view = recharge.pay(&rq, "miniProgram").await.unwrap();
    assert_eq!(view.payment_list, vec!["wechat", "stripe"]);
    let create = PayCreateQuery { id: Some(81), r#type: Some("applepay".into()), code: None };
    let deposit = service.create_deposit_payment(&create, Some(9), "h5").await.unwrap();
    let info = deposit.pay_info.unwrap();
    let sn = info["applePay"]["paySn"].as_str().unwrap();
    let log = repos.payment.apple_pay.find_paylog_by_pay_sn(sn).await.unwrap().unwrap();
    assert_eq!(log.pay_amount, dec("20"));
    assert_eq!(log.pay_code, "applepay");
    let ps = pay.find_presale_by_order_id(81).await.unwrap().unwrap();
    pay.settle_presale_deposit(81, ps.deposit_amount).await.unwrap();
    let order = pay.find_order_by_id(81).await.unwrap().unwrap();
    assert_eq!((order.paid_amount, order.unpaid_amount), (dec("20"), dec("80")));
    assert_eq!(logs.mark_order_paylogs_paid(81).await.unwrap(), 2);
    assert_eq!(service.check_status(&q, Some(9)).await.unwrap(), 1);
}
