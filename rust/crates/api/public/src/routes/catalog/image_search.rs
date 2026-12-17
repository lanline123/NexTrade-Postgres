//! 消费者图片搜索（v5.8.61 `/api/search/image`）。
//!
//! 启用且配置阿里云图库时，使用阿里云 ImageSearch RPC `SearchImageByPic`；
//! 未启用/未配置/云请求失败返回明确业务错误。

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

use axum::{
    extract::{Multipart, State},
    routing::{get, post},
    Json, Router,
};
use base64::Engine;
use chrono::Utc;
use hmac::{Hmac, Mac};
use reqwest::multipart::{Form, Part};
use serde::Deserialize;
use serde_json::{json, Value};
use sha1::Sha1;
use nextrade_core::Error;
use nextrade_openapi::RouteDoc;
use nextrade_security::web::{ok, ApiResult, AppError};

use crate::PublicState;

type HmacSha1 = Hmac<Sha1>;

// ————————————————————— D5 限频（2026-11-21 补） —————————————————————
//
// 每次图搜 = 阿里云 2 次云调用（AuthorizeFileUpload + SearchImageByPic），
// 实例规格仅 1 QPS；此前匿名连发 12/12 全通、无任何节流（2026-11-20 P1
// 实证，缺陷 D5），刷量可挤占正常用户。口径与联邦限流同构（进程内固定
// 窗口计数，见 services/hub/federation.rs）：IP 与登录账号双维度，
// 10 分钟窗口各 20 次，任一超限返回 429。capabilities/results 不调
// 云端，不限频。进程内计数与现行单实例部署一致；多实例需改 Redis 计数。

/// 限频窗口长度（秒）。
const SEARCH_RATE_WINDOW_SECS: i64 = 600;
/// 单窗口单维度最大搜索次数。
const SEARCH_RATE_LIMIT: u32 = 20;

fn search_rate_windows() -> &'static Mutex<HashMap<String, (i64, u32)>> {
    static WINDOWS: OnceLock<Mutex<HashMap<String, (i64, u32)>>> = OnceLock::new();
    WINDOWS.get_or_init(|| Mutex::new(HashMap::new()))
}

/// 记一次搜索并返回是否放行（固定窗口：窗口过期即重置计数）。
fn search_rate_allow(key: &str, now: i64) -> bool {
    let mut windows = search_rate_windows()
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    // 键随 IP 增长，超量时顺带清理过期窗口，防内存膨胀。
    if windows.len() > 10_000 {
        windows.retain(|_, (start, _)| now - *start < SEARCH_RATE_WINDOW_SECS);
    }
    let entry = windows.entry(key.to_string()).or_insert((now, 0));
    if now - entry.0 >= SEARCH_RATE_WINDOW_SECS {
        *entry = (now, 0);
    }
    entry.1 += 1;
    entry.1 <= SEARCH_RATE_LIMIT
}

const KEYS: [&str; 16] = [
    "imageSearchEnabled",
    "imageSearchH5Enabled",
    "imageSearchPcEnabled",
    "imageSearchAppEnabled",
    "imageSearchShopEnabled",
    "imageSearchProvider",
    "imageSearchIndexName",
    "imageSearchSimilarityPercent",
    "imageSearchMaxResults",
    "imageSearchAliyunRegionId",
    "imageSearchAliyunAccessKeyId",
    "imageSearchAliyunAccessKeySecret",
    "imageSearchAliyunSecurityToken",
    "imageSearchAliyunConnectTimeoutMillis",
    "imageSearchAliyunReadTimeoutMillis",
    // AVIF/HEIC 转码判定：1=OSS 才有 x-oss-process 转 JPG 能力（见嗅探段）
    "storageType",
];

pub fn routes(state: &PublicState) -> Router<PublicState> {
    let _ = state;
    Router::new()
        .route("/search/image/capabilities", get(capabilities))
        .route("/search/image/search", post(search))
        .route("/search/image/results", post(results))
}

#[must_use]
pub fn implemented_routes() -> Vec<RouteDoc> {
    [
        ("GET", "/api/search/image/capabilities", "ImageSearchController.capabilities"),
        ("POST", "/api/search/image/search", "ImageSearchController.search"),
        ("POST", "/api/search/image/results", "ImageSearchController.results"),
    ]
    .iter()
    .map(|(m, p, h)| RouteDoc::new(m, p, h))
    .collect()
}

async fn rows(state: &PublicState) -> Result<Vec<(String, String)>, AppError> {
    state
        .system
        .config_basic
        .repo()
        .find_by_codes(&KEYS)
        .await
        .map_err(AppError)
}

fn cfg<'a>(rows: &'a [(String, String)], key: &str) -> &'a str {
    rows.iter().find(|(k, _)| k == key).map(|(_, v)| v.as_str()).unwrap_or("")
}

fn on(rows: &[(String, String)], key: &str) -> bool {
    cfg(rows, key) == "1"
}

// ————————————————— AVIF/HEIC 嗅探与转码（v5.8.62 修复6 移植） —————————————————
//
// 【原版有·v6修复移植】v6 `ImageSearchImageProcessor`：嗅探 ISO-BMFF
// ftyp brand 识别 AVIF（avif/avis）与 HEIC/HEIF（heic/heix/hevc/hevx/
// heim/heis/hevm/hevs/mif1/msf1），按当前存储服务商能力转 JPG 兜底
// （OSS `x-oss-process=image/format,jpg`、COS `imageMogr2/format/jpg`、
// 七牛 `imageView2/0/format/jpg`），不支持转码时明确提示
// 「当前存储不支持自动转码，请上传 JPG/PNG/WebP 商品图」，绝不把原字节
// 送图搜厂商。
//
// NexTrade 落地口径：仓内 `image` crate（0.25）无 HEIC 解码、AVIF 仅
// 编码侧，本地转码须引入 dav1d/libheif 等重原生依赖，未经评估不引入；
// 存储侧仅 OSS 驱动是真上传（COS/S3 驱动为模拟回 URL、七牛未接），
// 故只在 storageType=1（OSS）时走「临时对象上传 → x-oss-process 回读
// JPG → 删临时对象」，回读须校验 JPEG 文件头，任一步失败/非 OSS
// 一律返回上述明确文案。私有桶回读 403 同样落该文案（不静默送原图）。

/// 不能转码时的统一提示（v6 原文案，前端原样透传展示）。
const MSG_NO_TRANSCODE: &str = "当前存储不支持自动转码，请上传 JPG/PNG/WebP 商品图";

/// 文件头嗅探结果：仅区分图搜厂商不接受、须转码的 AVIF / HEIC-HEIF。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SniffedFormat {
    Avif,
    Heic,
    /// 非 AVIF/HEIC（含无法识别）：沿现行链路原样送厂商，不在本线拦截。
    Other,
}

/// 嗅探 ISO-BMFF ftyp brand 列表（照 v6 `unrecognizedFormat`：有界扫描
/// major + compatible brands，跳过 minor_version 槽；不看后缀/MIME）。
/// box size 支持 32 位、1=64 位 largesize、0=延伸到文件尾；越界/截断
/// 一律判 Other（不误拦正常图，厂商侧仍有自己的格式校验）。
fn sniff_format(bytes: &[u8]) -> SniffedFormat {
    if bytes.len() < 16 || &bytes[4..8] != b"ftyp" {
        return SniffedFormat::Other;
    }
    let size32 = u32::from_be_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]);
    let (box_size, major_offset) = match size32 {
        1 => {
            if bytes.len() < 24 {
                return SniffedFormat::Other;
            }
            let mut raw = [0u8; 8];
            raw.copy_from_slice(&bytes[8..16]);
            (u64::from_be_bytes(raw), 16usize)
        }
        0 => (bytes.len() as u64, 8usize),
        n => (u64::from(n), 8usize),
    };
    if box_size < (major_offset + 8) as u64 || box_size > bytes.len() as u64 {
        return SniffedFormat::Other;
    }
    let end = (box_size as usize).min(bytes.len());
    let mut heif = false;
    let mut offset = major_offset;
    while offset + 4 <= end {
        // major_brand 后一槽是 minor_version，不是 brand，跳过（v6 同口径）
        if offset != major_offset + 4 {
            let brand = &bytes[offset..offset + 4];
            if brand == b"avif" || brand == b"avis" {
                return SniffedFormat::Avif;
            }
            if matches!(
                brand,
                b"heic" | b"heix" | b"hevc" | b"hevx" | b"heim" | b"heis" | b"hevm" | b"hevs"
                    | b"mif1" | b"msf1"
            ) {
                heif = true;
            }
        }
        offset += 4;
    }
    if heif {
        SniffedFormat::Heic
    } else {
        SniffedFormat::Other
    }
}

/// AVIF/HEIC 经当前存储转 JPG；不能转码返回明确文案，绝不回原字节。
async fn transcode_to_jpeg(
    rows: &[(String, String)],
    bytes: &[u8],
    format: SniffedFormat,
) -> Result<Vec<u8>, AppError> {
    let no_transcode = || AppError(Error::biz(400, MSG_NO_TRANSCODE));
    // 仅 OSS（storageType=1）有真上传 + x-oss-process 转码；本地/COS/
    // 七牛/S3 在本站均无可用转码（COS/S3 驱动为模拟、七牛未接）。
    if cfg(rows, "storageType").trim() != "1" {
        return Err(no_transcode());
    }
    let ext = match format {
        SniffedFormat::Avif => "avif",
        SniffedFormat::Heic => "heic",
        SniffedFormat::Other => return Err(no_transcode()),
    };
    let key = format!("image-search-tmp/{}.{ext}", uuid::Uuid::new_v4().simple());
    let url = nextrade_infrastructure::storage::put_global_object(
        &key,
        bytes.to_vec(),
        "application/octet-stream",
    )
    .await
    .map_err(|_| no_transcode())?;
    // 无论回读成败都清理临时对象（用户搜索图不落持久存储）。
    let fetched = fetch_transcoded_jpeg(&url).await;
    if let Err(e) = nextrade_infrastructure::storage::delete_global_object(&key).await {
        tracing::warn!("以图搜转码临时对象清理失败: key={key}, err={e}");
    }
    fetched.ok_or_else(no_transcode)
}

/// 回读 OSS 图片处理转 JPG 结果；须 200 且 JPEG 文件头才采信。
async fn fetch_transcoded_jpeg(object_url: &str) -> Option<Vec<u8>> {
    if !object_url.starts_with("https://") && !object_url.starts_with("http://") {
        return None;
    }
    let sep = if object_url.contains('?') { '&' } else { '?' };
    let url = format!("{object_url}{sep}x-oss-process=image/format,jpg");
    let client = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(5))
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .ok()?;
    let resp = client.get(url).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let body = resp.bytes().await.ok()?.to_vec();
    // 转码结果上限同上传上限；JPEG SOI 校验防把错误页/原图当 JPG 送厂商
    if body.len() > 4 * 1024 * 1024 || !body.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return None;
    }
    Some(body)
}

async fn capabilities(State(state): State<PublicState>) -> ApiResult<Value> {
    let rows = rows(&state).await?;
    let enabled = on(&rows, "imageSearchEnabled");
    ok(json!({
        "enabled": enabled,
        "h5Enabled": enabled && on(&rows, "imageSearchH5Enabled"),
        "pcEnabled": enabled && on(&rows, "imageSearchPcEnabled"),
        "appEnabled": enabled && on(&rows, "imageSearchAppEnabled"),
        "shopEnabled": enabled && on(&rows, "imageSearchShopEnabled"),
        // AVIF/HEIC 放行到服务端：OSS 存储转 JPG 兜底，不能转码时明确报错
        // （与 PC ImageSearchClient / 移动 imageSearchPick 校验口径一致）
        "formats": ["JPEG", "PNG", "WEBP", "BMP", "GIF", "TIFF", "AVIF", "HEIC"]
    }))
}

async fn search(
    State(state): State<PublicState>,
    headers: axum::http::HeaderMap,
    mut multipart: Multipart,
) -> ApiResult<Value> {
    let rows = rows(&state).await?;
    if !on(&rows, "imageSearchEnabled") {
        return Err(AppError(Error::biz(400, "图像搜索未启用")));
    }
    let provider = cfg(&rows, "imageSearchProvider").trim().to_lowercase();
    if provider != "aliyun" {
        return Err(AppError(Error::biz(400, "图搜厂商尚未接入")));
    }
    let key_id = cfg(&rows, "imageSearchAliyunAccessKeyId").trim();
    let key_secret = cfg(&rows, "imageSearchAliyunAccessKeySecret").trim();
    let index = cfg(&rows, "imageSearchIndexName").trim();
    let region = cfg(&rows, "imageSearchAliyunRegionId").trim();
    if key_id.is_empty() || key_secret.is_empty() || index.is_empty() || region.is_empty() {
        return Err(AppError(Error::biz(400, "图像搜索服务未配置")));
    }

    // D5 限频：IP + 登录账号双维度（见上方限频段说明）。置于配置校验
    // 之后、读上传体之前，超限请求既不落云端调用也不耗上传带宽。
    let now = nextrade_common::utils::now_seconds();
    let ip = nextrade_security::web::client_ip(&headers);
    if !search_rate_allow(&format!("ip:{ip}"), now) {
        return Err(AppError(Error::biz(429, "图片搜索过于频繁，请稍后再试")));
    }
    if let Some(uid) = crate::optional_user_id(&state, &headers) {
        if !search_rate_allow(&format!("user:{uid}"), now) {
            return Err(AppError(Error::biz(429, "图片搜索过于频繁，请稍后再试")));
        }
    }

    let mut file: Option<Vec<u8>> = None;
    while let Ok(Some(field)) = multipart.next_field().await {
        if field.name().map(|n| n == "file").unwrap_or(false) {
            file = Some(field.bytes().await.map_err(|_| AppError(Error::biz(400, "无法读取上传图片")))?.to_vec());
        }
    }
    let Some(bytes) = file.filter(|b| !b.is_empty()) else {
        return Err(AppError(Error::biz(400, "图片为空")));
    };
    if bytes.len() > 4 * 1024 * 1024 {
        return Err(AppError(Error::biz(400, "图片不能超过4MB")));
    }
    // AVIF/HEIC 嗅探（v6 修复6）：能转 JPG 则转，不能转明确报错，
    // 原字节绝不送阿里云（此前直达厂商只回服务商原始错误）。
    let bytes = match sniff_format(&bytes) {
        SniffedFormat::Other => bytes,
        format => transcode_to_jpeg(&rows, &bytes, format).await?,
    };
    let max_results: i32 = cfg(&rows, "imageSearchMaxResults").parse().unwrap_or(20).clamp(1, 100);
    let similarity: i32 = cfg(&rows, "imageSearchSimilarityPercent").parse().unwrap_or(0);
    let score_threshold = format!("{:.2}", similarity as f64 / 100.0);
    let client = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(5))
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| AppError(Error::Internal(e.to_string())))?;
    // 阿里云 SearchImageByPic 只接受 OSS URL；先走 AuthorizeFileUpload 上传。
    let pic_url = upload_transfer(&client, key_id, key_secret, region, &bytes).await?;

    let nonce = uuid::Uuid::new_v4().to_string();
    let timestamp = Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string();
    let params = vec![
        ("Action".to_string(), "SearchImageByPic".to_string()),
        ("InstanceName".to_string(), index.to_string()),
        ("PicContent".to_string(), pic_url),
        ("Num".to_string(), max_results.to_string()),
        ("Start".to_string(), "0".to_string()),
        ("ScoreThreshold".to_string(), score_threshold),
        ("Crop".to_string(), "true".to_string()),
        ("SignatureNonce".to_string(), nonce),
        ("Timestamp".to_string(), timestamp),
    ];
    let body = sign("POST", key_id, key_secret, region, &params);
    let url = format!("https://imagesearch.{region}.aliyuncs.com/");
    let response = client
        .post(url)
        .header(reqwest::header::CONTENT_TYPE, "application/x-www-form-urlencoded")
        .body(body)
        .send()
        .await
        .map_err(|e| AppError(Error::biz(400, format!("图像搜索服务暂不可用：{e}"))))?;
    let status = response.status();
    let text = response.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(AppError(Error::biz(400, format!("图像搜索服务返回 {status}"))));
    }
    let data: Value = serde_json::from_str(&text)
        .map_err(|_| AppError(Error::biz(400, "图像搜索响应无法解析")))?;
    if data.get("Success").and_then(Value::as_bool) == Some(false) {
        let msg = data.get("Message").and_then(Value::as_str).unwrap_or("图像搜索失败");
        return Err(AppError(Error::biz(400, msg.to_string())));
    }
    let auctions = data
        .get("Auctions")
        .and_then(Value::as_array)
        .or_else(|| data.get("Data").and_then(|d| d.get("Auctions")).and_then(Value::as_array))
        .cloned()
        .unwrap_or_default();
    let product_ids: Vec<i64> = auctions
        .iter()
        .filter_map(|a| a.get("ProductId").and_then(Value::as_str).and_then(|s| s.parse::<i64>().ok()))
        .collect();
    let mut records = products(&state, &product_ids).await?;
    // 价格门控（第 2 期补漏）：结果行是 product 原始行（含 productPrice/marketPrice），
    // 此前零接入；无看价权时逐项脱敏 + 打标记，与商品列表同一口径。
    let access = state
        .system
        .config_client
        .price_access(crate::optional_user_id(&state, &headers))
        .await?;
    for item in records.iter_mut() {
        if !access.can_view() {
            nextrade_services::system::price_gate::mask_price_keys(item);
        }
        nextrade_services::system::price_gate::stamp_price_gate(item, access);
    }
    ok(json!({
        "searchToken": "",
        "nextCursor": 0,
        "hasMore": false,
        "records": records,
        "candidateInfo": null
    }))
}

async fn products(state: &PublicState, ids: &[i64]) -> Result<Vec<Value>, AppError> {
    if ids.is_empty() {
        return Ok(Vec::new());
    }
    let mut uniq = ids.to_vec();
    uniq.sort_unstable();
    uniq.dedup();
    let placeholders = vec!["?"; uniq.len()].join(",");
    let sale = nextrade_infrastructure::db::repo::catalog::product_sale::ProductSaleRepository::sale_condition();
    let sql = nextrade_infrastructure::db::to_pg_placeholders(&format!(
        "SELECT json_build_object('productId',product_id,'productName',product_name,'productSn',product_sn,'picThumb',pic_thumb,'productPrice',product_price,'marketPrice',market_price,'seoIdentification',seo_identification,'seoLink',CASE WHEN seo_identification IS NOT NULL AND seo_identification <> '' THEN CONCAT('/product/',seo_identification,'.',product_sn) ELSE CONCAT('/product/',product_sn) END) FROM product WHERE product_id IN ({placeholders}) AND product_status=1 AND is_delete=0 {sale} ORDER BY array_position(ARRAY[{}], product_id)",
        uniq.iter().map(|v| v.to_string()).collect::<Vec<_>>().join(",")
    ));
    let mut q = sqlx::query_as::<_, (Value,)>(&sql);
    for id in &uniq {
        q = q.bind(*id);
    }
    let rows = q
        .fetch_all(&state.repos.pool)
        .await
        .map_err(|e| AppError(Error::Database(e.to_string())))?;
    Ok(rows.into_iter().map(|(v,)| v).collect())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ResultsQuery {
    search_token: Option<String>,
    cursor: Option<i32>,
    size: Option<i32>,
}

async fn results(
    State(state): State<PublicState>,
    Json(_q): Json<ResultsQuery>,
) -> ApiResult<Value> {
    let rows = rows(&state).await?;
    if !on(&rows, "imageSearchEnabled") {
        return Err(AppError(Error::biz(400, "图像搜索未启用")));
    }
    // 当前每次搜索直接返回有限结果；无跨请求会话。
    ok(json!({"searchToken":"","nextCursor":0,"hasMore":false,"records":[],"candidateInfo":null}))
}

fn percent_encode(input: &str) -> String {
    let mut out = String::new();
    for byte in input.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(byte as char),
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

fn sign(method: &str, key_id: &str, secret: &str, region: &str, params: &[(String, String)]) -> String {
    sign_version(method, key_id, secret, region, "2020-12-14", params)
}

fn sign_version(
    method: &str,
    key_id: &str,
    secret: &str,
    region: &str,
    version: &str,
    params: &[(String, String)],
) -> String {
    let mut all = params.to_vec();
    all.push(("AccessKeyId".into(), key_id.into()));
    all.push(("Format".into(), "JSON".into()));
    all.push(("RegionId".into(), region.into()));
    all.push(("SignatureMethod".into(), "HMAC-SHA1".into()));
    all.push(("SignatureVersion".into(), "1.0".into()));
    all.push(("Version".into(), version.into()));
    all.sort_by(|a, b| a.0.cmp(&b.0));
    let canonical = all
        .iter()
        .map(|(k, v)| format!("{}={}", percent_encode(k), percent_encode(v)))
        .collect::<Vec<_>>()
        .join("&");
    let string_to_sign = format!("{}&%2F&{}", method, percent_encode(&canonical));
    let mut mac = HmacSha1::new_from_slice(format!("{secret}&").as_bytes()).expect("HMAC key");
    mac.update(string_to_sign.as_bytes());
    let signature = base64::engine::general_purpose::STANDARD.encode(mac.finalize().into_bytes());
    format!("{canonical}&Signature={}", percent_encode(&signature))
}

/// 把上传图片写入阿里云图搜授权 OSS，返回可供 PicContent 使用的 URL。
async fn upload_transfer(
    client: &reqwest::Client,
    key_id: &str,
    secret: &str,
    region: &str,
    bytes: &[u8],
) -> Result<String, AppError> {
    let auth_params = vec![
        ("Action".to_string(), "AuthorizeFileUpload".to_string()),
        ("Product".to_string(), "ImageSearch".to_string()),
        ("SignatureNonce".to_string(), uuid::Uuid::new_v4().to_string()),
        ("Timestamp".to_string(), Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string()),
    ];
    let auth_query = sign_version("GET", key_id, secret, region, "2019-12-19", &auth_params);
    let auth: Value = client
        .get(format!("https://openplatform.aliyuncs.com/?{auth_query}"))
        .send()
        .await
        .map_err(|e| AppError(Error::biz(400, format!("图像上传授权失败：{e}"))))?
        .json()
        .await
        .map_err(|e| AppError(Error::biz(400, format!("图像上传授权响应异常：{e}"))))?;
    let s = |k: &str| auth.get(k).and_then(Value::as_str).unwrap_or_default().to_string();
    let bucket = s("Bucket");
    let endpoint = s("Endpoint");
    let object_key = s("ObjectKey");
    if bucket.is_empty() || endpoint.is_empty() || object_key.is_empty() {
        return Err(AppError(Error::biz(400, "图像上传授权信息不完整")));
    }
    let part = Part::bytes(bytes.to_vec())
        .file_name(object_key.clone())
        .mime_str("application/octet-stream")
        .map_err(|e| AppError(Error::Internal(e.to_string())))?;
    let form = Form::new()
        .text("OSSAccessKeyId", s("AccessKeyId"))
        .text("policy", s("EncodedPolicy"))
        .text("Signature", s("Signature"))
        .text("key", object_key.clone())
        .text("success_action_status", "201")
        .part("file", part);
    let upload = client
        .post(format!("https://{bucket}.{endpoint}/"))
        .multipart(form)
        .send()
        .await
        .map_err(|e| AppError(Error::biz(400, format!("图像上传失败：{e}"))))?;
    if !upload.status().is_success() {
        let status = upload.status();
        return Err(AppError(Error::biz(400, format!("图像上传失败：{status}"))));
    }
    Ok(format!("https://{bucket}.{endpoint}/{object_key}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn percent_encoding_matches_aliyun_rules() {
        assert_eq!(percent_encode("a b+c/中"), "a%20b%2Bc%2F%E4%B8%AD");
    }

    #[test]
    fn search_rate_limit_blocks_after_limit_and_resets_next_window() {
        let key = "ip:test-rate-limit-window";
        let now = 1_700_000_000;
        for _ in 0..SEARCH_RATE_LIMIT {
            assert!(search_rate_allow(key, now));
        }
        assert!(!search_rate_allow(key, now));
        // 下一窗口重新放行。
        assert!(search_rate_allow(key, now + SEARCH_RATE_WINDOW_SECS));
    }

    #[test]
    fn search_rate_limit_dimensions_are_independent() {
        let now = 1_700_100_000;
        assert!(search_rate_allow("ip:test-independent-a", now));
        assert!(search_rate_allow("user:test-independent-b", now));
    }

    /// 构造 ISO-BMFF ftyp 头：size + "ftyp" + major + minor + compatible…
    fn ftyp(major: &[u8; 4], compatible: &[&[u8; 4]]) -> Vec<u8> {
        let size = (16 + compatible.len() * 4) as u32;
        let mut v = size.to_be_bytes().to_vec();
        v.extend_from_slice(b"ftyp");
        v.extend_from_slice(major);
        v.extend_from_slice(&[0, 0, 0, 0]); // minor_version
        for brand in compatible {
            v.extend_from_slice(*brand);
        }
        v.extend_from_slice(&[0u8; 32]); // 模拟后续 box 内容
        v
    }

    #[test]
    fn sniff_avif_and_heic_brands() {
        assert_eq!(sniff_format(&ftyp(b"avif", &[b"mif1"])), SniffedFormat::Avif);
        assert_eq!(sniff_format(&ftyp(b"avis", &[])), SniffedFormat::Avif);
        // major 非 avif、compatible 含 avif 也判 AVIF（v6 全 brand 扫描）
        assert_eq!(sniff_format(&ftyp(b"mif1", &[b"avif"])), SniffedFormat::Avif);
        for brand in [b"heic", b"heix", b"hevc", b"hevx", b"heim", b"heis", b"hevm", b"hevs", b"mif1", b"msf1"] {
            assert_eq!(sniff_format(&ftyp(brand, &[])), SniffedFormat::Heic, "{brand:?}");
        }
        // iPhone 常见：major heic + compatible mif1
        assert_eq!(sniff_format(&ftyp(b"heic", &[b"mif1", b"heic"])), SniffedFormat::Heic);
    }

    #[test]
    fn sniff_other_formats_and_malformed_headers() {
        // JPEG / PNG 文件头不误拦
        assert_eq!(sniff_format(&[0xFF, 0xD8, 0xFF, 0xE0, 0, 16]), SniffedFormat::Other);
        assert_eq!(
            sniff_format(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]),
            SniffedFormat::Other
        );
        // MP4 brand 不判图搜转码
        assert_eq!(sniff_format(&ftyp(b"isom", &[b"iso2", b"mp41"])), SniffedFormat::Other);
        // 截断 / size 越界 / 非 ftyp 一律 Other，不 panic
        assert_eq!(sniff_format(&[]), SniffedFormat::Other);
        assert_eq!(sniff_format(&[0, 0, 0, 24, b'f', b't', b'y', b'p', b'a', b'v', b'i', b'f']), SniffedFormat::Other);
        let mut bad = ftyp(b"avif", &[]);
        bad[3] = 0xFF; // box size 超出文件长度
        assert_eq!(sniff_format(&bad), SniffedFormat::Other);
        // minor_version 槽恰为 avif 字节也不误判（该槽不是 brand）
        let mut minor = ftyp(b"isom", &[]);
        minor[12..16].copy_from_slice(b"avif");
        assert_eq!(sniff_format(&minor), SniffedFormat::Other);
    }

    #[test]
    fn sniff_largesize_ftyp() {
        // size=1 + 64 位 largesize 的 ftyp（v6 同口径支持）
        let mut v = 1u32.to_be_bytes().to_vec();
        v.extend_from_slice(b"ftyp");
        v.extend_from_slice(&32u64.to_be_bytes());
        v.extend_from_slice(b"heic");
        v.extend_from_slice(&[0, 0, 0, 0]);
        v.extend_from_slice(b"mif1");
        v.extend_from_slice(&[0u8; 16]);
        assert_eq!(sniff_format(&v), SniffedFormat::Heic);
    }

    #[test]
    fn signature_is_deterministic_and_sorted() {
        let params = vec![
            ("Action".to_string(), "SearchImageByPic".to_string()),
            ("InstanceName".to_string(), "idx".to_string()),
            ("SignatureNonce".to_string(), "n".to_string()),
            ("Timestamp".to_string(), "t".to_string()),
        ];
        let a = sign("POST", "kid", "secret", "cn-shanghai", &params);
        let b = sign("POST", "kid", "secret", "cn-shanghai", &params);
        assert_eq!(a, b);
        assert!(a.contains("Signature="));
        assert!(a.starts_with("AccessKeyId=kid&"));
        assert!(a.contains("Action=SearchImageByPic"));
    }
}
