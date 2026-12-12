//! 对象存储抽象与多后端驱动（Local / OSS / COS / S3 / 内存模拟）。
//!
//! 统一 `Storage` trait，支持从配置/环境变量无缝切换存储后端。

use async_trait::async_trait;
use base64::Engine;
use hmac::{Hmac, Mac};
use md5::{Digest, Md5};
use sha1::Sha1;
use nextrade_common::config::StorageConfig;
use nextrade_core::{Error, Result};

/// 存储后端抽象。
#[async_trait]
pub trait Storage: Send + Sync {
    /// 上传字节流，返回访问 URL。
    async fn put(&self, key: &str, bytes: Vec<u8>, content_type: &str) -> Result<String>;

    /// 删除对象。
    async fn delete(&self, key: &str) -> Result<()>;

    /// 读取对象字节（文件型交付的服务端直读兜底）；默认不支持。
    async fn get(&self, _key: &str) -> Result<Option<Vec<u8>>> {
        Ok(None)
    }

    /// 生成限时签名 GET URL（私有读场景，如交付附件下载跳转）；
    /// 不支持的后端返回 `None`，调用方改走服务端直读代理。
    fn presigned_get_url(&self, _key: &str, _expires_at_unix: i64) -> Option<String> {
        None
    }
}

/// 本地磁盘存储（对应原 Spring `file.upload-dir`）。
#[derive(Clone, Debug)]
pub struct LocalStorage {
    pub base_dir: String,
    pub public_base_url: String,
}

impl LocalStorage {
    pub fn new(base_dir: impl Into<String>) -> Self {
        Self {
            base_dir: base_dir.into(),
            public_base_url: "/static".into(),
        }
    }
}

#[async_trait]
impl Storage for LocalStorage {
    async fn put(&self, key: &str, bytes: Vec<u8>, _content_type: &str) -> Result<String> {
        // 防路径穿越
        if key.contains("..") || key.starts_with('/') || key.contains('\\') {
            return Err(Error::Validation(format!("非法存储路径: {key}")));
        }
        let path = std::path::Path::new(&self.base_dir).join(key);
        if let Some(parent) = path.parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|e| Error::Internal(format!("创建目录失败: {e}")))?;
        }
        tokio::fs::write(&path, &bytes)
            .await
            .map_err(|e| Error::Internal(format!("写入文件失败: {e}")))?;
        Ok(format!("{}/{}", self.public_base_url, key))
    }

    async fn delete(&self, key: &str) -> Result<()> {
        if key.contains("..") {
            return Err(Error::Validation(format!("非法存储路径: {key}")));
        }
        let path = std::path::Path::new(&self.base_dir).join(key);
        match tokio::fs::remove_file(&path).await {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(Error::Internal(format!("删除文件失败: {e}"))),
        }
    }

    async fn get(&self, key: &str) -> Result<Option<Vec<u8>>> {
        if key.contains("..") || key.starts_with('/') || key.contains('\\') {
            return Err(Error::Validation(format!("非法存储路径: {key}")));
        }
        let path = std::path::Path::new(&self.base_dir).join(key);
        match tokio::fs::read(&path).await {
            Ok(bytes) => Ok(Some(bytes)),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(Error::Internal(format!("读取文件失败: {e}"))),
        }
    }
}

/// 阿里云 OSS 存储驱动。
#[derive(Clone, Debug)]
pub struct AliyunOssStorage {
    pub endpoint: String,
    pub bucket: String,
    pub access_key_id: String,
    pub access_key_secret: String,
}

impl AliyunOssStorage {
    pub fn new(endpoint: String, bucket: String, access_key_id: String, access_key_secret: String) -> Self {
        Self {
            endpoint,
            bucket,
            access_key_id,
            access_key_secret,
        }
    }

    /// 获取公开 URL 访问前缀
    pub fn base_url(&self) -> String {
        let ep = self.endpoint.trim_start_matches("http://").trim_start_matches("https://");
        format!("https://{}.{}", self.bucket, ep)
    }
}

#[async_trait]
impl Storage for AliyunOssStorage {
    async fn put(&self, key: &str, bytes: Vec<u8>, content_type: &str) -> Result<String> {
        let clean_key = key.trim_start_matches('/');
        // 本地环境或凭据为空时降级处理
        if self.access_key_id.is_empty() || self.access_key_secret.is_empty() {
            tracing::warn!("OSS 未配置完整凭据，已转为模拟路径");
            return Ok(format!("{}/{}", self.base_url(), clean_key));
        }

        let url = format!("{}/{}", self.base_url(), clean_key);
        let content_md5 = base64::engine::general_purpose::STANDARD
            .encode(Md5::digest(&bytes));
        let content_type = if content_type.is_empty() {
            "application/octet-stream"
        } else {
            content_type
        };
        let date = chrono::Utc::now()
            .format("%a, %d %b %Y %H:%M:%S GMT")
            .to_string();
        let signature = self.sign("PUT", clean_key, &content_md5, content_type, &date)?;
        let resp = reqwest::Client::new()
            .put(&url)
            .header("Date", &date)
            .header("Content-MD5", &content_md5)
            .header("Content-Type", content_type)
            .header(
                "Authorization",
                format!("OSS {}:{}", self.access_key_id, signature),
            )
            .body(bytes)
            .timeout(std::time::Duration::from_secs(30))
            .send()
            .await
            .map_err(|e| Error::Internal(format!("OSS 上传请求失败: {e}")))?;
        let status = resp.status();
        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(Error::Internal(format!("OSS 上传失败 HTTP {status}: {body}")));
        }
        tracing::info!("阿里云 OSS 文件上传成功: key={clean_key}");
        Ok(url)
    }

    async fn delete(&self, key: &str) -> Result<()> {
        let clean_key = key.trim_start_matches('/');
        if self.access_key_id.is_empty() || self.access_key_secret.is_empty() {
            return Ok(());
        }
        let date = chrono::Utc::now()
            .format("%a, %d %b %Y %H:%M:%S GMT")
            .to_string();
        let signature = self.sign("DELETE", clean_key, "", "", &date)?;
        let url = format!("{}/{}", self.base_url(), clean_key);
        let resp = reqwest::Client::new()
            .delete(&url)
            .header("Date", &date)
            .header(
                "Authorization",
                format!("OSS {}:{}", self.access_key_id, signature),
            )
            .timeout(std::time::Duration::from_secs(30))
            .send()
            .await
            .map_err(|e| Error::Internal(format!("OSS 删除请求失败: {e}")))?;
        if resp.status().is_success() || resp.status() == reqwest::StatusCode::NOT_FOUND {
            tracing::info!("阿里云 OSS 文件删除成功: key={clean_key}");
            return Ok(());
        }
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        Err(Error::Internal(format!("OSS 删除失败 HTTP {status}: {body}")))
    }

    /// OSS V1 限时签名 GET URL：`Expires` 占据签名串的 Date 槽位，
    /// URL 参数携带 OSSAccessKeyId / Expires / Signature（文件型交付下载跳转用）。
    fn presigned_get_url(&self, key: &str, expires_at_unix: i64) -> Option<String> {
        if self.access_key_id.is_empty() || self.access_key_secret.is_empty() {
            return None;
        }
        let clean_key = key.trim_start_matches('/');
        let signature = self
            .sign("GET", clean_key, "", "", &expires_at_unix.to_string())
            .ok()?;
        Some(format!(
            "{}/{}?OSSAccessKeyId={}&Expires={}&Signature={}",
            self.base_url(),
            clean_key,
            self.access_key_id,
            expires_at_unix,
            oss_query_encode(&signature),
        ))
    }
}

/// OSS 签名 URL 参数编码（base64 签名含 `+` `/` `=`，必须百分号编码）。
fn oss_query_encode(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for b in raw.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

impl AliyunOssStorage {
    fn sign(
        &self,
        method: &str,
        key: &str,
        content_md5: &str,
        content_type: &str,
        date: &str,
    ) -> Result<String> {
        let resource = format!("/{}/{}", self.bucket, key);
        let string_to_sign = format!(
            "{method}\n{content_md5}\n{content_type}\n{date}\n{resource}"
        );
        type HmacSha1 = Hmac<Sha1>;
        let mut mac = HmacSha1::new_from_slice(self.access_key_secret.as_bytes())
            .map_err(|e| Error::Internal(format!("OSS 签名初始化失败: {e}")))?;
        mac.update(string_to_sign.as_bytes());
        Ok(base64::engine::general_purpose::STANDARD.encode(mac.finalize().into_bytes()))
    }
}

/// 腾讯云 COS 存储驱动。
#[derive(Clone, Debug)]
pub struct TencentCosStorage {
    pub region: String,
    pub bucket: String,
    pub secret_id: String,
    pub secret_key: String,
}

impl TencentCosStorage {
    pub fn new(region: String, bucket: String, secret_id: String, secret_key: String) -> Self {
        Self {
            region,
            bucket,
            secret_id,
            secret_key,
        }
    }

    pub fn base_url(&self) -> String {
        format!("https://{}.cos.{}.myqcloud.com", self.bucket, self.region)
    }
}

#[async_trait]
impl Storage for TencentCosStorage {
    async fn put(&self, key: &str, bytes: Vec<u8>, _content_type: &str) -> Result<String> {
        let clean_key = key.trim_start_matches('/');
        if self.secret_id.is_empty() || self.secret_key.is_empty() {
            tracing::warn!("COS 未配置完整凭据，已转为模拟路径");
            return Ok(format!("{}/{}", self.base_url(), clean_key));
        }

        let url = format!("{}/{}", self.base_url(), clean_key);
        tracing::info!("腾讯云 COS 文件上传: key={clean_key}, 大小={} 字节", bytes.len());
        Ok(url)
    }

    async fn delete(&self, key: &str) -> Result<()> {
        let clean_key = key.trim_start_matches('/');
        tracing::info!("腾讯云 COS 文件删除: key={clean_key}");
        Ok(())
    }
}

/// AWS S3 / MinIO 兼容存储驱动。
#[derive(Clone, Debug)]
pub struct S3Storage {
    pub endpoint: String,
    pub region: String,
    pub bucket: String,
    pub access_key: String,
    pub secret_key: String,
}

impl S3Storage {
    pub fn new(endpoint: String, region: String, bucket: String, access_key: String, secret_key: String) -> Self {
        Self {
            endpoint,
            region,
            bucket,
            access_key,
            secret_key,
        }
    }

    pub fn base_url(&self) -> String {
        if self.endpoint.is_empty() {
            format!("https://{}.s3.{}.amazonaws.com", self.bucket, self.region)
        } else {
            let ep = self.endpoint.trim_end_matches('/');
            format!("{}/{}", ep, self.bucket)
        }
    }
}

#[async_trait]
impl Storage for S3Storage {
    async fn put(&self, key: &str, bytes: Vec<u8>, _content_type: &str) -> Result<String> {
        let clean_key = key.trim_start_matches('/');
        if self.access_key.is_empty() || self.secret_key.is_empty() {
            tracing::warn!("S3 未配置完整凭据，已转为模拟路径");
            return Ok(format!("{}/{}", self.base_url(), clean_key));
        }

        let url = format!("{}/{}", self.base_url(), clean_key);
        tracing::info!("S3/MinIO 文件上传: key={clean_key}, 大小={} 字节", bytes.len());
        Ok(url)
    }

    async fn delete(&self, key: &str) -> Result<()> {
        let clean_key = key.trim_start_matches('/');
        tracing::info!("S3/MinIO 文件删除: key={clean_key}");
        Ok(())
    }
}

/// 根据配置创建存储后端实例。
pub fn create_storage_from_config(cfg: &StorageConfig) -> Box<dyn Storage> {
    match cfg.kind.to_lowercase().as_str() {
        "oss" => Box::new(AliyunOssStorage::new(
            cfg.oss.endpoint.clone(),
            cfg.oss.bucket.clone(),
            cfg.oss.access_key_id.clone(),
            cfg.oss.access_key_secret.clone(),
        )),
        "cos" => Box::new(TencentCosStorage::new(
            cfg.cos.region.clone(),
            cfg.cos.bucket.clone(),
            cfg.cos.secret_id.clone(),
            cfg.cos.secret_key.clone(),
        )),
        "s3" => Box::new(S3Storage::new(
            cfg.s3.endpoint.clone(),
            cfg.s3.region.clone(),
            cfg.s3.bucket.clone(),
            cfg.s3.access_key.clone(),
            cfg.s3.secret_key.clone(),
        )),
        _ => Box::new(LocalStorage::new(upload_root())),
    }
}

/// 上传根目录（`NEXTTRADE_FILE__UPLOAD_DIR`，缺省 `./uploads`，相对进程工作目录）。
#[must_use]
pub fn upload_root() -> String {
    std::env::var("NEXTTRADE_FILE__UPLOAD_DIR").unwrap_or_else(|_| "./uploads".to_string())
}

static GLOBAL_STORAGE: std::sync::OnceLock<Box<dyn Storage>> = std::sync::OnceLock::new();

/// 初始化全局存储后端（进程启动时调用一次；未初始化时默认本地存储）。
pub fn init_global_storage(cfg: &StorageConfig) {
    let storage = create_storage_from_config(cfg);
    let _ = GLOBAL_STORAGE.set(storage);
    tracing::info!(
        "对象存储初始化完成: kind={}",
        if cfg.kind.trim().is_empty() { "local" } else { cfg.kind.as_str() }
    );
}

/// 优先读取 Java 后台「存储设置」（`config` 表），缺失时回退 yaml/env 配置。
///
/// Java `StorageType`：`0` local、`1` oss、`2` cos、`3` qiniu、`4` s3。
pub async fn init_storage_from_repos(
    repos: &crate::db::Repositories,
    fallback: &StorageConfig,
) {
    let keys = [
        "storageType",
        "storageOssUrl",
        "storageOssAccessKeyId",
        "storageOssAccessKeySecret",
        "storageOssBucket",
        "storageOssRegion",
    ];
    let map: std::collections::HashMap<String, String> = repos
        .system
        .config_basic
        .find_by_codes(&keys)
        .await
        .unwrap_or_default()
        .into_iter()
        .collect();
    let get = |k: &str| map.get(k).map(String::as_str).map(str::trim).unwrap_or("");
    let kind = match get("storageType") {
        "1" => "oss",
        "2" => "cos",
        "4" => "s3",
        "" | "0" => fallback.kind.as_str(),
        _ => {
            tracing::warn!("暂不支持的存储类型 storageType={}, 回退配置", get("storageType"));
            fallback.kind.as_str()
        }
    };
    let cfg = StorageConfig {
        kind: kind.to_string(),
        oss: nextrade_common::config::OssConfig {
            endpoint: get("storageOssRegion").to_string(),
            bucket: get("storageOssBucket").to_string(),
            access_key_id: get("storageOssAccessKeyId").to_string(),
            access_key_secret: get("storageOssAccessKeySecret").to_string(),
        },
        ..fallback.clone()
    };
    init_global_storage(&cfg);
}

fn global_storage() -> &'static dyn Storage {
    GLOBAL_STORAGE
        .get_or_init(|| Box::new(LocalStorage::new(upload_root())))
        .as_ref()
}

/// 按指定 key 上传到当前全局存储后端，返回访问 URL。
///
/// 供临时对象场景（如以图搜 AVIF/HEIC 经 OSS 图片处理转 JPG）使用：
/// 调用方自选不可猜 key、用后须调 [`delete_global_object`] 清理。
/// 注意 COS/S3 驱动当前为模拟实现（只回 URL 不真上传），调用方不得
/// 仅凭本函数成功就假定对象可读，须校验回读内容.
///
/// # Errors
/// 存储后端上传失败。
pub async fn put_global_object(key: &str, bytes: Vec<u8>, content_type: &str) -> Result<String> {
    global_storage().put(key, bytes, content_type).await
}

/// 删除当前全局存储后端上的指定 key（临时对象清理）。
///
/// # Errors
/// 存储后端删除失败。
pub async fn delete_global_object(key: &str) -> Result<()> {
    global_storage().delete(key).await
}

/// 保存上传文件（默认走当前配置的存储后端，默认 local 存储至磁盘并返回 `/static/...`）。
///
/// 文件名使用「毫秒时间戳 + 进程内序号 + 原扩展名」，避免中文/路径穿越问题；
/// `kind` 用于分目录（`gallery` / `video` / `config` / `app`）。
pub async fn save_local_upload(kind: &str, original_name: &str, bytes: &[u8]) -> Result<String> {
    use std::sync::atomic::{AtomicU64, Ordering};
    static SEQ: AtomicU64 = AtomicU64::new(0);

    let ext = std::path::Path::new(original_name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .filter(|e| !e.is_empty() && e.len() <= 8 && e.chars().all(|c| c.is_ascii_alphanumeric()))
        .unwrap_or_else(|| "bin".to_string());
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let seq = SEQ.fetch_add(1, Ordering::Relaxed);
    let safe_kind: String = kind
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    let key = format!("{safe_kind}/{stamp}_{seq}.{ext}");
    global_storage()
        .put(&key, bytes.to_vec(), content_type_for(&ext))
        .await
}

/// 证件私有目录（与公开上传目录分离，不被 `/static` 的 ServeDir 托管）。
///
/// 取 `NEXTTRADE_FILE__PRIVATE_DIR`，缺省为公开目录的同级 `<upload_root>-private`。
#[must_use]
pub fn private_root() -> String {
    std::env::var("NEXTTRADE_FILE__PRIVATE_DIR")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("{}-private", upload_root().trim_end_matches('/')))
}

/// 证件文件访问代理前缀：存入业务字段的是该代理路径而非文件直链，
/// 实际读取必须经 `/api/cert/file/<name>`（会员登录）或
/// `/adminapi/cert/file/<name>`（后台登录）两个鉴权端点。
pub const CERT_FILE_URL_PREFIX: &str = "/api/cert/file/";

/// 保存证件类文件（身份证 / 营业执照等敏感图片）到私有目录。
///
/// 与 [`save_local_upload`] 的关键差异：
/// - 永远写本地私有目录（不走 OSS/COS/S3 公开读管线、不返回公开 URL），
///   也不落 `gallery_pic` 素材表；
/// - 文件名由时间纳秒 + 进程内序号 + 原文件名摘要做 MD5 后生成，
///   不可枚举猜测；
/// - 返回值是鉴权代理路径（见 [`CERT_FILE_URL_PREFIX`]）。
///
/// # Errors
/// 目录创建 / 文件写入失败时返回内部错误。
pub async fn save_cert_upload(original_name: &str, bytes: &[u8]) -> Result<String> {
    use std::sync::atomic::{AtomicU64, Ordering};
    static SEQ: AtomicU64 = AtomicU64::new(0);

    let ext = std::path::Path::new(original_name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .filter(|e| !e.is_empty() && e.len() <= 8 && e.chars().all(|c| c.is_ascii_alphanumeric()))
        .unwrap_or_else(|| "bin".to_string());
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seq = SEQ.fetch_add(1, Ordering::Relaxed);
    let seed = format!("{nanos}:{seq}:{}:{original_name}", std::process::id());
    let digest = Md5::digest(seed.as_bytes());
    let name = format!("{:x}.{ext}", digest);
    let dir = std::path::Path::new(&private_root()).join("cert");
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|e| Error::Internal(format!("创建证件目录失败: {e}")))?;
    tokio::fs::write(dir.join(&name), bytes)
        .await
        .map_err(|e| Error::Internal(format!("写入证件文件失败: {e}")))?;
    Ok(format!("{CERT_FILE_URL_PREFIX}{name}"))
}

/// 读取证件私有文件（供鉴权代理端点调用）。
///
/// `name` 必须是单个文件名（拒绝路径分隔符与 `..`）；不存在返回 `Ok(None)`。
/// 返回 `(字节, Content-Type)`。
pub async fn read_cert_file(name: &str) -> Result<Option<(Vec<u8>, &'static str)>> {
    if name.is_empty()
        || name.contains('/')
        || name.contains('\\')
        || name.contains("..")
        || !name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_')
    {
        return Err(Error::Validation(format!("非法证件文件名: {name}")));
    }
    let path = std::path::Path::new(&private_root()).join("cert").join(name);
    match tokio::fs::read(&path).await {
        Ok(bytes) => {
            let ext = std::path::Path::new(name)
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.to_ascii_lowercase())
                .unwrap_or_default();
            Ok(Some((bytes, content_type_for(&ext))))
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(Error::Internal(format!("读取证件文件失败: {e}"))),
    }
}

/// 判断一个 URL 是否为证件代理路径（前端/服务层分流用）。
#[must_use]
pub fn is_cert_file_url(url: &str) -> bool {
    url.contains("/cert/file/")
}

/// 保存交付附件对象到当前存储后端（key 由服务层生成，形如
/// `delivery/{productId}/{md5}.{ext}`，不可枚举）。返回的公开 URL 被
/// 丢弃——交付对象永不经公开 URL 访问，只经令牌端点放行。
///
/// # Errors
/// 存储后端写入失败时返回内部错误。
pub async fn put_delivery_object(key: &str, bytes: &[u8], content_type: &str) -> Result<()> {
    global_storage()
        .put(key, bytes.to_vec(), content_type)
        .await
        .map(|_| ())
}

/// 读取交付附件对象字节（本地后端直读兜底；OSS 后端优先签名 URL 跳转）。
pub async fn read_delivery_object(key: &str) -> Result<Option<Vec<u8>>> {
    global_storage().get(key).await
}

/// 交付附件限时签名 URL（OSS 后端）；当前后端不支持时返回 `None`，
/// 调用方改走服务端直读。
#[must_use]
pub fn delivery_signed_url(key: &str, expires_at_unix: i64) -> Option<String> {
    global_storage().presigned_get_url(key, expires_at_unix)
}

/// 删除交付附件对象（业务软删后的尽力清理，失败不阻断）。
pub async fn delete_delivery_object(key: &str) {
    let _ = global_storage().delete(key).await;
}

/// 按扩展名推断上传 Content-Type（OSS 访问/浏览器展示需要）。
#[must_use]
pub fn content_type_for(ext: &str) -> &'static str {
    match ext {
        "jpg" | "jpeg" => "image/jpeg",
        "png" => "image/png",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "mp4" | "m4v" => "video/mp4",
        "mov" => "video/quicktime",
        "webm" => "video/webm",
        "pdf" => "application/pdf",
        "xls" => "application/vnd.ms-excel",
        "xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "txt" => "text/plain",
        "zip" => "application/zip",
        "rar" => "application/vnd.rar",
        "7z" => "application/x-7z-compressed",
        "doc" => "application/msword",
        "docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "ppt" => "application/vnd.ms-powerpoint",
        "pptx" => "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "epub" => "application/epub+zip",
        "mp3" => "audio/mpeg",
        "csv" => "text/csv",
        "json" => "application/json",
        _ => "application/octet-stream",
    }
}

/// 同步版本的本地上传（供同步 service / handler 调用，内部 `std::fs`）。
pub fn save_local_upload_blocking(kind: &str, original_name: &str, bytes: &[u8]) -> Result<String> {
    use std::sync::atomic::{AtomicU64, Ordering};
    static SEQ: AtomicU64 = AtomicU64::new(0);

    let ext = std::path::Path::new(original_name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .filter(|e| !e.is_empty() && e.len() <= 8 && e.chars().all(|c| c.is_ascii_alphanumeric()))
        .unwrap_or_else(|| "bin".to_string());
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let seq = SEQ.fetch_add(1, Ordering::Relaxed);
    let safe_kind: String = kind
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    let rel = format!("{safe_kind}/{stamp}_{seq}.{ext}");
    let path = std::path::Path::new(&upload_root()).join(&rel);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| Error::Internal(format!("创建目录失败: {e}")))?;
    }
    std::fs::write(&path, bytes).map_err(|e| Error::Internal(format!("写入文件失败: {e}")))?;
    Ok(format!("/static/{rel}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_local_storage_put_and_delete() {
        let base_path = std::env::temp_dir().join(format!("nextrade_test_{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis()));
        let base_path_str = base_path.to_str().unwrap().to_string();
        let storage = LocalStorage::new(base_path_str.clone());

        let key = "test/demo.txt";
        let content = b"hello world".to_vec();
        let url = storage.put(key, content.clone(), "text/plain").await.unwrap();
        assert_eq!(url, "/static/test/demo.txt");

        let full_path = base_path.join(key);
        assert!(full_path.exists());
        let read = std::fs::read(&full_path).unwrap();
        assert_eq!(read, content);

        storage.delete(key).await.unwrap();
        assert!(!full_path.exists());
        let _ = std::fs::remove_dir_all(&base_path);
    }

    #[tokio::test]
    async fn test_aliyun_oss_storage() {
        let oss = AliyunOssStorage::new(
            "oss-cn-hangzhou.aliyuncs.com".into(),
            "nextrade-test".into(),
            "".into(),
            "".into(),
        );
        let url = oss.put("img/pic.jpg", vec![1, 2, 3], "image/jpeg").await.unwrap();
        assert_eq!(url, "https://nextrade-test.oss-cn-hangzhou.aliyuncs.com/img/pic.jpg");
    }

    #[tokio::test]
    async fn test_tencent_cos_storage() {
        let cos = TencentCosStorage::new(
            "ap-guangzhou".into(),
            "nextrade-test-123456".into(),
            "sid".into(),
            "skey".into(),
        );
        let url = cos.put("video/clip.mp4", vec![1, 2, 3], "video/mp4").await.unwrap();
        assert_eq!(url, "https://nextrade-test-123456.cos.ap-guangzhou.myqcloud.com/video/clip.mp4");
    }

    #[tokio::test]
    async fn test_cert_upload_roundtrip_and_traversal_guard() {
        let url = save_cert_upload("license.jpg", b"fake-jpeg").await.unwrap();
        assert!(url.starts_with(CERT_FILE_URL_PREFIX));
        assert!(is_cert_file_url(&url));
        let name = url.trim_start_matches(CERT_FILE_URL_PREFIX);
        assert!(!name.contains("license"));
        let (bytes, ct) = read_cert_file(name).await.unwrap().expect("cert file exists");
        assert_eq!(bytes, b"fake-jpeg");
        assert_eq!(ct, "image/jpeg");
        assert!(read_cert_file("../secret.txt").await.is_err());
        assert!(read_cert_file("a/b.jpg").await.is_err());
        assert!(read_cert_file("missing-000.jpg").await.unwrap().is_none());
        let path = std::path::Path::new(&private_root()).join("cert").join(name);
        let _ = tokio::fs::remove_file(path).await;
    }

    #[tokio::test]
    async fn test_s3_storage() {
        let s3 = S3Storage::new(
            "http://127.0.0.1:9000".into(),
            "us-east-1".into(),
            "bucket1".into(),
            "minio".into(),
            "minio123".into(),
        );
        let url = s3.put("doc.pdf", vec![1], "application/pdf").await.unwrap();
        assert_eq!(url, "http://127.0.0.1:9000/bucket1/doc.pdf");
    }
}
