//! 跨境六家第三方登录 provider（Apple / Microsoft / TikTok / Amazon /
//! PayPal / Instagram）【原版有·v5.8.66，v6.0.1 沿用】。
//!
//! v6 包内只有开关+凭据配置键与 AuthorizeType 104–109，provider 后端不在
//! 可见源码（审计 line3 #20 已注明），本模块按各家公开 OAuth2/OIDC 协议
//! 自研，配置键名与 v6 种子逐字一致（见迁移 048）。
//!
//! 口径：
//! - 默认关：`{provider}LoginOn != 1` 时 render/callback 一律拒绝；
//! - 凭据只从 `config` 表读，不入仓、不入日志，错误信息不回显上游响应体；
//! - 同邮箱冲突（合并口径，见 [`merge_decision`]）：provider 邮箱已验证且
//!   站内同邮箱账号已验证邮箱 → 绑定到该账号登录（合并）；provider 邮箱
//!   已验证但站内同邮箱未验证 → 拒绝并提示先登录验证（防抢注接管）；
//!   邮箱未验证/无邮箱 → 不按邮箱合并，新建独立账号（与既有 Google/
//!   Facebook/Twitter 建号口径一致）。

use std::collections::HashMap;

use nextrade_core::{Error, Result};
use serde::Deserialize;
use serde_json::Value;

const SERVICE_DATA_ERROR: i32 = 1001;

/// 第三方账号资料（统一形态）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OverseasProfile {
    pub open_id: String,
    pub nickname: String,
    pub avatar: String,
    pub email: Option<String>,
    pub email_verified: bool,
}

/// 同邮箱冲突处置。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MergeDecision {
    /// 绑定到站内同邮箱账号并登录。
    BindExisting,
    /// 拒绝：站内同邮箱账号未验证邮箱，先登录验证后再绑定。
    RejectUnverifiedExisting,
    /// 不合并：新建独立账号。
    CreateNew,
}

/// 合并口径纯函数：`existing` 为站内同邮箱账号的邮箱验证状态
/// （`None` = 无同邮箱账号）。
#[must_use]
pub fn merge_decision(profile: &OverseasProfile, existing: Option<bool>) -> MergeDecision {
    match (profile.email.as_deref(), profile.email_verified, existing) {
        (Some(_), true, Some(true)) => MergeDecision::BindExisting,
        (Some(_), true, Some(false)) => MergeDecision::RejectUnverifiedExisting,
        _ => MergeDecision::CreateNew,
    }
}

/// provider → `user_authorize.authorize_type`（v6 AuthorizeTypeEnum 104–109）。
#[must_use]
pub fn authorize_type(source: &str) -> Option<i32> {
    match source {
        "apple" => Some(104),
        "microsoft" => Some(105),
        "tiktok" => Some(106),
        "amazon" => Some(107),
        "paypal" => Some(108),
        "instagram" => Some(109),
        _ => None,
    }
}

/// provider 所需的全部 config 键（开关在首位，与 v6 种子一致）。
#[must_use]
pub fn config_codes(source: &str) -> Option<&'static [&'static str]> {
    match source {
        "apple" => Some(&[
            "appleLoginOn",
            "appleClientId",
            "appleTeamId",
            "appleKeyId",
            "applePrivateKey",
            "appleRedirectUri",
        ]),
        "microsoft" => Some(&[
            "microsoftLoginOn",
            "microsoftClientId",
            "microsoftClientSecret",
            "microsoftTenantId",
        ]),
        "tiktok" => Some(&["tiktokLoginOn", "tiktokClientKey", "tiktokClientSecret"]),
        "amazon" => Some(&["amazonLoginOn", "amazonClientId", "amazonClientSecret"]),
        "paypal" => Some(&[
            "paypalLoginOn",
            "paypalLoginClientId",
            "paypalLoginClientSecret",
            "paypalLoginSandbox",
        ]),
        "instagram" => Some(&[
            "instagramLoginOn",
            "instagramClientId",
            "instagramClientSecret",
        ]),
        _ => None,
    }
}

fn cfg<'a>(map: &'a HashMap<String, String>, code: &str) -> Result<&'a str> {
    map.get(code)
        .map(String::as_str)
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .ok_or_else(|| Error::biz(SERVICE_DATA_ERROR, format!("{code} 未配置")))
}

fn cfg_opt<'a>(map: &'a HashMap<String, String>, code: &str) -> Option<&'a str> {
    map.get(code)
        .map(String::as_str)
        .map(str::trim)
        .filter(|v| !v.is_empty())
}

/// 开关校验：默认关，`{provider}LoginOn == 1` 才放行。
pub fn require_enabled(source: &str, map: &HashMap<String, String>) -> Result<()> {
    let codes = config_codes(source)
        .ok_or_else(|| Error::biz(SERVICE_DATA_ERROR, "不支持的第三方登录平台"))?;
    let on = cfg_opt(map, codes[0]).unwrap_or("0");
    if on != "1" {
        return Err(Error::biz(SERVICE_DATA_ERROR, "该第三方登录方式未开启"));
    }
    Ok(())
}

fn pct(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for b in value.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => {
                out.push(b as char);
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

/// Apple 实际回调地址：后台配了 `appleRedirectUri` 用它（须与 Apple
/// 控制台注册值一致），否则用站点回调页。
#[must_use]
pub fn effective_redirect_uri(
    source: &str,
    map: &HashMap<String, String>,
    site_redirect_uri: &str,
) -> String {
    if source == "apple" {
        if let Some(uri) = cfg_opt(map, "appleRedirectUri") {
            return uri.to_string();
        }
    }
    site_redirect_uri.to_string()
}

/// 生成授权地址。`redirect_uri` 须为 [`effective_redirect_uri`] 的结果，
/// 回调换 token 时传同一值。
pub fn build_authorize_url(
    source: &str,
    map: &HashMap<String, String>,
    redirect_uri: &str,
    state: &str,
) -> Result<String> {
    require_enabled(source, map)?;
    let redirect = pct(redirect_uri);
    let state = pct(state);
    let url = match source {
        // scope 留空走 query 回调（带 name/email scope 时 Apple 强制
        // form_post，现有回调页接不住）；sub/email 仍在 id_token 里，
        // 昵称取邮箱前缀。取舍见 REPORT。
        "apple" => format!(
            "https://appleid.apple.com/auth/authorize?client_id={}&redirect_uri={redirect}&response_type=code&state={state}",
            pct(cfg(map, "appleClientId")?)
        ),
        "microsoft" => {
            let tenant = cfg_opt(map, "microsoftTenantId").unwrap_or("common");
            format!(
                "https://login.microsoftonline.com/{}/oauth2/v2.0/authorize?client_id={}&response_type=code&redirect_uri={redirect}&response_mode=query&scope={}&state={state}",
                pct(tenant),
                pct(cfg(map, "microsoftClientId")?),
                pct("openid email profile User.Read")
            )
        }
        "tiktok" => format!(
            "https://www.tiktok.com/v2/auth/authorize/?client_key={}&scope=user.info.basic&response_type=code&redirect_uri={redirect}&state={state}",
            pct(cfg(map, "tiktokClientKey")?)
        ),
        "amazon" => format!(
            "https://www.amazon.com/ap/oa?client_id={}&scope=profile&response_type=code&redirect_uri={redirect}&state={state}",
            pct(cfg(map, "amazonClientId")?)
        ),
        "paypal" => {
            let host = if cfg_opt(map, "paypalLoginSandbox") == Some("1") {
                "www.sandbox.paypal.com"
            } else {
                "www.paypal.com"
            };
            format!(
                "https://{host}/signin/authorize?client_id={}&response_type=code&scope={}&redirect_uri={redirect}&state={state}",
                pct(cfg(map, "paypalLoginClientId")?),
                pct("openid profile email")
            )
        }
        "instagram" => format!(
            "https://www.instagram.com/oauth/authorize?client_id={}&redirect_uri={redirect}&response_type=code&scope=instagram_business_basic&state={state}",
            pct(cfg(map, "instagramClientId")?)
        ),
        _ => return Err(Error::biz(SERVICE_DATA_ERROR, "不支持的第三方登录平台")),
    };
    Ok(url)
}

async fn post_form(url: &str, form: &[(&str, &str)], basic: Option<(&str, &str)>) -> Result<Value> {
    let mut req = reqwest::Client::new().post(url).form(form);
    if let Some((user, pass)) = basic {
        req = req.basic_auth(user, Some(pass));
    }
    let resp = req
        .timeout(std::time::Duration::from_secs(20))
        .send()
        .await
        .map_err(|_| Error::biz(SERVICE_DATA_ERROR, "第三方登录请求失败，请稍后重试"))?;
    let status = resp.status();
    let value: Value = resp
        .json()
        .await
        .map_err(|_| Error::biz(SERVICE_DATA_ERROR, "第三方登录响应解析失败"))?;
    if !status.is_success() {
        // 不回显上游响应体（可能含请求回显），只报状态。
        return Err(Error::biz(
            SERVICE_DATA_ERROR,
            format!("第三方登录失败（HTTP {}）", status.as_u16()),
        ));
    }
    Ok(value)
}

async fn get_json(url: &str, bearer: &str) -> Result<Value> {
    let resp = reqwest::Client::new()
        .get(url)
        .bearer_auth(bearer)
        .timeout(std::time::Duration::from_secs(20))
        .send()
        .await
        .map_err(|_| Error::biz(SERVICE_DATA_ERROR, "第三方登录请求失败，请稍后重试"))?;
    let status = resp.status();
    let value: Value = resp
        .json()
        .await
        .map_err(|_| Error::biz(SERVICE_DATA_ERROR, "第三方登录响应解析失败"))?;
    if !status.is_success() {
        return Err(Error::biz(
            SERVICE_DATA_ERROR,
            format!("第三方登录失败（HTTP {}）", status.as_u16()),
        ));
    }
    Ok(value)
}

fn access_token_of(source: &str, token: &Value) -> Result<String> {
    token
        .get("access_token")
        .and_then(Value::as_str)
        .filter(|v| !v.is_empty())
        .map(str::to_string)
        .ok_or_else(|| Error::biz(SERVICE_DATA_ERROR, format!("{source} 未返回 access_token")))
}

/// 回调换资料：code → token → userinfo/id_token。
pub async fn fetch_profile(
    source: &str,
    map: &HashMap<String, String>,
    code: &str,
    redirect_uri: &str,
) -> Result<OverseasProfile> {
    require_enabled(source, map)?;
    match source {
        "apple" => apple_profile(map, code, redirect_uri).await,
        "microsoft" => {
            let tenant = cfg_opt(map, "microsoftTenantId").unwrap_or("common");
            let token = post_form(
                &format!("https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token"),
                &[
                    ("client_id", cfg(map, "microsoftClientId")?),
                    ("client_secret", cfg(map, "microsoftClientSecret")?),
                    ("code", code),
                    ("redirect_uri", redirect_uri),
                    ("grant_type", "authorization_code"),
                ],
                None,
            )
            .await?;
            let info = get_json(
                "https://graph.microsoft.com/v1.0/me",
                &access_token_of(source, &token)?,
            )
            .await?;
            parse_profile(source, &info)
        }
        "tiktok" => {
            let token = post_form(
                "https://open.tiktokapis.com/v2/oauth/token/",
                &[
                    ("client_key", cfg(map, "tiktokClientKey")?),
                    ("client_secret", cfg(map, "tiktokClientSecret")?),
                    ("code", code),
                    ("grant_type", "authorization_code"),
                    ("redirect_uri", redirect_uri),
                ],
                None,
            )
            .await?;
            let info = get_json(
                "https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url",
                &access_token_of(source, &token)?,
            )
            .await?;
            parse_profile(source, &info)
        }
        "amazon" => {
            let token = post_form(
                "https://api.amazon.com/auth/o2/token",
                &[
                    ("grant_type", "authorization_code"),
                    ("code", code),
                    ("redirect_uri", redirect_uri),
                    ("client_id", cfg(map, "amazonClientId")?),
                    ("client_secret", cfg(map, "amazonClientSecret")?),
                ],
                None,
            )
            .await?;
            let info = get_json(
                "https://api.amazon.com/user/profile",
                &access_token_of(source, &token)?,
            )
            .await?;
            parse_profile(source, &info)
        }
        "paypal" => {
            let sandbox = cfg_opt(map, "paypalLoginSandbox") == Some("1");
            let api = if sandbox {
                "https://api-m.sandbox.paypal.com"
            } else {
                "https://api-m.paypal.com"
            };
            let client_id = cfg(map, "paypalLoginClientId")?;
            let client_secret = cfg(map, "paypalLoginClientSecret")?;
            let token = post_form(
                &format!("{api}/v1/oauth2/token"),
                &[
                    ("grant_type", "authorization_code"),
                    ("code", code),
                    ("redirect_uri", redirect_uri),
                ],
                Some((client_id, client_secret)),
            )
            .await?;
            let info = get_json(
                &format!("{api}/v1/identity/openidconnect/userinfo?schema=openid"),
                &access_token_of(source, &token)?,
            )
            .await?;
            parse_profile(source, &info)
        }
        "instagram" => {
            let token = post_form(
                "https://api.instagram.com/oauth/access_token",
                &[
                    ("client_id", cfg(map, "instagramClientId")?),
                    ("client_secret", cfg(map, "instagramClientSecret")?),
                    ("grant_type", "authorization_code"),
                    ("redirect_uri", redirect_uri),
                    ("code", code),
                ],
                None,
            )
            .await?;
            let access = access_token_of(source, &token)?;
            let info = get_json(
                &format!(
                    "https://graph.instagram.com/me?fields=id,username&access_token={}",
                    pct(&access)
                ),
                &access,
            )
            .await?;
            // token 响应自带 user_id，/me 失败时仍可兜底建号。
            parse_profile(source, &info).or_else(|_| parse_profile(source, &token))
        }
        _ => Err(Error::biz(SERVICE_DATA_ERROR, "不支持的第三方登录平台")),
    }
}

fn str_field<'a>(value: &'a Value, keys: &[&str]) -> Option<&'a str> {
    keys.iter()
        .find_map(|k| value.get(k).and_then(Value::as_str))
        .map(str::trim)
        .filter(|v| !v.is_empty())
}

fn truncate_avatar(url: &str) -> String {
    if url.chars().count() <= 255 {
        url.to_string()
    } else {
        String::new()
    }
}

/// userinfo 响应 → 统一资料（纯函数，单测覆盖各家形态）。
pub fn parse_profile(source: &str, info: &Value) -> Result<OverseasProfile> {
    let profile = match source {
        "microsoft" => {
            let email = str_field(info, &["mail", "userPrincipalName"]);
            // Graph /me 不给邮箱验证标记，mail 可能未验证 → 不按邮箱合并。
            OverseasProfile {
                open_id: str_field(info, &["id"]).unwrap_or_default().to_string(),
                nickname: str_field(info, &["displayName"])
                    .or(email)
                    .unwrap_or("Microsoft用户")
                    .to_string(),
                avatar: String::new(),
                email: email.map(str::to_string),
                email_verified: false,
            }
        }
        "tiktok" => {
            let user = info.pointer("/data/user").unwrap_or(info);
            OverseasProfile {
                open_id: str_field(user, &["open_id"]).unwrap_or_default().to_string(),
                nickname: str_field(user, &["display_name"])
                    .unwrap_or("TikTok用户")
                    .to_string(),
                avatar: truncate_avatar(str_field(user, &["avatar_url"]).unwrap_or_default()),
                email: None,
                email_verified: false,
            }
        }
        "amazon" => {
            let email = str_field(info, &["email"]);
            OverseasProfile {
                open_id: str_field(info, &["user_id"]).unwrap_or_default().to_string(),
                nickname: str_field(info, &["name"])
                    .or(email)
                    .unwrap_or("Amazon用户")
                    .to_string(),
                avatar: String::new(),
                email: email.map(str::to_string),
                // Login with Amazon profile 邮箱为账号邮箱，视为已验证。
                email_verified: email.is_some(),
            }
        }
        "paypal" => {
            let email = str_field(info, &["email"]);
            let verified = info
                .get("email_verified")
                .and_then(|v| v.as_bool().or_else(|| v.as_str().map(|s| s == "true")))
                .unwrap_or(false);
            OverseasProfile {
                open_id: str_field(info, &["user_id", "sub"])
                    .unwrap_or_default()
                    .to_string(),
                nickname: str_field(info, &["name"])
                    .or(email)
                    .unwrap_or("PayPal用户")
                    .to_string(),
                avatar: String::new(),
                email: email.map(str::to_string),
                email_verified: verified && email.is_some(),
            }
        }
        "instagram" => {
            let open_id = str_field(info, &["id"]).map(str::to_string).or_else(|| {
                info.get("user_id").and_then(|v| {
                    v.as_str()
                        .map(str::to_string)
                        .or_else(|| v.as_i64().map(|n| n.to_string()))
                })
            });
            OverseasProfile {
                open_id: open_id.unwrap_or_default(),
                nickname: str_field(info, &["username"])
                    .unwrap_or("Instagram用户")
                    .to_string(),
                avatar: String::new(),
                email: None,
                email_verified: false,
            }
        }
        _ => return Err(Error::biz(SERVICE_DATA_ERROR, "不支持的第三方登录平台")),
    };
    if profile.open_id.is_empty() {
        return Err(Error::biz(
            SERVICE_DATA_ERROR,
            format!("{source} 未返回用户 ID"),
        ));
    }
    Ok(profile)
}

// ————————————————————— Apple（ES256 client_secret + id_token 验签） —————————————————————

#[derive(Debug, Deserialize)]
struct AppleClaims {
    sub: String,
    email: Option<String>,
    #[serde(default, deserialize_with = "de_bool_or_str")]
    email_verified: bool,
}

fn de_bool_or_str<'de, D>(deserializer: D) -> std::result::Result<bool, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let value = Value::deserialize(deserializer)?;
    Ok(value
        .as_bool()
        .or_else(|| value.as_str().map(|s| s == "true"))
        .unwrap_or(false))
}

/// Apple client_secret：ES256 JWT（kid=KeyId，iss=TeamId，sub=ClientId）。
fn apple_client_secret(map: &HashMap<String, String>) -> Result<String> {
    let client_id = cfg(map, "appleClientId")?;
    let team_id = cfg(map, "appleTeamId")?;
    let key_id = cfg(map, "appleKeyId")?;
    let private_key = cfg(map, "applePrivateKey")?;
    // 后台文本框常把 .p8 换行存成字面 \n，归一后再解析。
    let pem = private_key.replace("\\n", "\n");
    let encoding = jsonwebtoken::EncodingKey::from_ec_pem(pem.as_bytes()).map_err(|_| {
        Error::biz(
            SERVICE_DATA_ERROR,
            "applePrivateKey 不是有效的 EC 私钥（.p8 PEM）",
        )
    })?;
    let now = chrono::Utc::now().timestamp();
    let claims = serde_json::json!({
        "iss": team_id,
        "iat": now,
        "exp": now + 30 * 24 * 3600,
        "aud": "https://appleid.apple.com",
        "sub": client_id,
    });
    let mut header = jsonwebtoken::Header::new(jsonwebtoken::Algorithm::ES256);
    header.kid = Some(key_id.to_string());
    jsonwebtoken::encode(&header, &claims, &encoding)
        .map_err(|_| Error::biz(SERVICE_DATA_ERROR, "Apple client_secret 签名失败"))
}

async fn apple_profile(
    map: &HashMap<String, String>,
    code: &str,
    redirect_uri: &str,
) -> Result<OverseasProfile> {
    let client_id = cfg(map, "appleClientId")?.to_string();
    let client_secret = apple_client_secret(map)?;
    let token = post_form(
        "https://appleid.apple.com/auth/token",
        &[
            ("client_id", client_id.as_str()),
            ("client_secret", client_secret.as_str()),
            ("code", code),
            ("grant_type", "authorization_code"),
            ("redirect_uri", redirect_uri),
        ],
        None,
    )
    .await?;
    let id_token = token
        .get("id_token")
        .and_then(Value::as_str)
        .ok_or_else(|| Error::biz(SERVICE_DATA_ERROR, "Apple 未返回 id_token"))?;
    let claims = verify_apple_id_token(id_token, &client_id).await?;
    let nickname = claims
        .email
        .as_deref()
        .and_then(|e| e.split('@').next())
        .filter(|v| !v.is_empty())
        .unwrap_or("Apple用户")
        .to_string();
    Ok(OverseasProfile {
        open_id: claims.sub,
        nickname,
        avatar: String::new(),
        email_verified: claims.email_verified && claims.email.is_some(),
        email: claims.email,
    })
}

/// 按 Apple JWKS 验 id_token 签名 + iss/aud/exp。
async fn verify_apple_id_token(id_token: &str, client_id: &str) -> Result<AppleClaims> {
    let header = jsonwebtoken::decode_header(id_token)
        .map_err(|_| Error::biz(SERVICE_DATA_ERROR, "Apple id_token 格式错误"))?;
    let kid = header
        .kid
        .ok_or_else(|| Error::biz(SERVICE_DATA_ERROR, "Apple id_token 缺少 kid"))?;
    let jwks = get_json("https://appleid.apple.com/auth/keys", "").await?;
    let jwk = jwks
        .get("keys")
        .and_then(Value::as_array)
        .and_then(|keys| {
            keys.iter()
                .find(|k| k.get("kid").and_then(Value::as_str) == Some(kid.as_str()))
        })
        .ok_or_else(|| Error::biz(SERVICE_DATA_ERROR, "Apple JWKS 无匹配公钥"))?;
    let (x, y) = (
        jwk.get("x").and_then(Value::as_str).unwrap_or_default(),
        jwk.get("y").and_then(Value::as_str).unwrap_or_default(),
    );
    let decoding = jsonwebtoken::DecodingKey::from_ec_components(x, y)
        .map_err(|_| Error::biz(SERVICE_DATA_ERROR, "Apple 公钥解析失败"))?;
    let mut validation = jsonwebtoken::Validation::new(jsonwebtoken::Algorithm::ES256);
    validation.set_audience(&[client_id]);
    validation.set_issuer(&["https://appleid.apple.com"]);
    let data = jsonwebtoken::decode::<AppleClaims>(id_token, &decoding, &validation)
        .map_err(|_| Error::biz(SERVICE_DATA_ERROR, "Apple id_token 验签失败"))?;
    Ok(data.claims)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn map(pairs: &[(&str, &str)]) -> HashMap<String, String> {
        pairs
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect()
    }

    #[test]
    fn authorize_types_match_v6_104_to_109() {
        assert_eq!(authorize_type("apple"), Some(104));
        assert_eq!(authorize_type("microsoft"), Some(105));
        assert_eq!(authorize_type("tiktok"), Some(106));
        assert_eq!(authorize_type("amazon"), Some(107));
        assert_eq!(authorize_type("paypal"), Some(108));
        assert_eq!(authorize_type("instagram"), Some(109));
        assert_eq!(authorize_type("google"), None);
    }

    #[test]
    fn default_off_rejects_render() {
        let m = map(&[("appleClientId", "com.example.app")]);
        assert!(build_authorize_url("apple", &m, "https://x/cb", "s").is_err());
        let m = map(&[("appleLoginOn", "0"), ("appleClientId", "com.example.app")]);
        assert!(require_enabled("apple", &m).is_err());
    }

    #[test]
    fn authorize_urls_carry_client_and_state() {
        let m = map(&[
            ("microsoftLoginOn", "1"),
            ("microsoftClientId", "cid"),
            ("microsoftTenantId", "common"),
        ]);
        let url = build_authorize_url(
            "microsoft",
            &m,
            "https://shop.example/oauth/callback",
            "microsoft:abc",
        )
        .unwrap();
        assert!(url.starts_with("https://login.microsoftonline.com/common/oauth2/v2.0/authorize?"));
        assert!(url.contains("client_id=cid"));
        assert!(url.contains("state=microsoft%3Aabc"));

        let m = map(&[
            ("paypalLoginOn", "1"),
            ("paypalLoginClientId", "cid"),
            ("paypalLoginSandbox", "1"),
        ]);
        let url = build_authorize_url("paypal", &m, "https://x/cb", "s").unwrap();
        assert!(url.starts_with("https://www.sandbox.paypal.com/signin/authorize?"));
    }

    #[test]
    fn apple_redirect_uri_override() {
        let m = map(&[("appleRedirectUri", "https://api.example/apple/cb")]);
        assert_eq!(
            effective_redirect_uri("apple", &m, "https://shop.example/oauth/callback"),
            "https://api.example/apple/cb"
        );
        assert_eq!(
            effective_redirect_uri("amazon", &m, "https://shop.example/oauth/callback"),
            "https://shop.example/oauth/callback"
        );
    }

    #[test]
    fn parse_profiles_per_provider() {
        let p = parse_profile(
            "microsoft",
            &serde_json::json!({"id":"m1","displayName":"Ann","mail":"ann@example.com"}),
        )
        .unwrap();
        assert_eq!(p.open_id, "m1");
        assert!(!p.email_verified);

        let p = parse_profile(
            "tiktok",
            &serde_json::json!({"data":{"user":{"open_id":"t1","display_name":"Tik","avatar_url":"https://x/a.png"}}}),
        )
        .unwrap();
        assert_eq!(p.nickname, "Tik");
        assert_eq!(p.email, None);

        let p = parse_profile(
            "amazon",
            &serde_json::json!({"user_id":"amzn1","name":"Bob","email":"bob@example.com"}),
        )
        .unwrap();
        assert!(p.email_verified);

        let p = parse_profile(
            "paypal",
            &serde_json::json!({"user_id":"pp1","name":"Cat","email":"cat@example.com","email_verified":"true"}),
        )
        .unwrap();
        assert!(p.email_verified);

        let p = parse_profile(
            "instagram",
            &serde_json::json!({"id":"ig1","username":"ig_user"}),
        )
        .unwrap();
        assert_eq!(p.nickname, "ig_user");

        assert!(parse_profile("amazon", &serde_json::json!({"name":"x"})).is_err());
    }

    #[test]
    fn merge_decision_matrix() {
        let verified = OverseasProfile {
            open_id: "1".into(),
            nickname: "n".into(),
            avatar: String::new(),
            email: Some("a@example.com".into()),
            email_verified: true,
        };
        assert_eq!(
            merge_decision(&verified, Some(true)),
            MergeDecision::BindExisting
        );
        assert_eq!(
            merge_decision(&verified, Some(false)),
            MergeDecision::RejectUnverifiedExisting
        );
        assert_eq!(merge_decision(&verified, None), MergeDecision::CreateNew);
        let unverified = OverseasProfile {
            email_verified: false,
            ..verified.clone()
        };
        assert_eq!(
            merge_decision(&unverified, Some(true)),
            MergeDecision::CreateNew
        );
        let no_email = OverseasProfile {
            email: None,
            email_verified: false,
            ..verified
        };
        assert_eq!(merge_decision(&no_email, Some(true)), MergeDecision::CreateNew);
    }
}
