//! 金财（JCSK 税务智眸）自动开票渠道客户端。
//!
//! 传输协议按 v6 包内官方 SDK（`com.jcsk:saas-openapi-sdk`）还原：
//! 请求体 JSON 明文经 SM4-CBC（ZeroPadding，key=appSecret 的 UTF-8 字节，
//! 须 16 字节；IV 随机 16 字节）加密后 base64，报文
//! `{appKey, version, encryptStr, iv(base64), timestamp(ms), sign}`，
//! `sign = md5(appKey + appSecret + encryptStr + timestamp + iv)`；
//! 响应 `{code,msg,success,data}` 的 data 为同 SM4/IV 加密的内层
//! `{code,msg,success,data}`。登录令牌走 `access-token` 头。
//!
//! 凭据只经配置座位传入，禁止落日志/回显；错误文案统一脱敏。
//! 未配置完整时上层应关闭自动开票（手动兜底），本模块不做假成功。

use base64::{engine::general_purpose::STANDARD, Engine as _};
use md5::{Digest as _, Md5};
use rand::RngCore as _;
use serde_json::{json, Value};

/// 金财渠道配置（配置座位注入；Debug 手写脱敏）。
#[derive(Clone)]
pub struct JcskConfig {
pub base_url: String,
pub username: String,
pub password: String,
pub app_key: String,
pub app_secret: String,
pub api_version: String,
pub digital_account_id: String,
}

impl std::fmt::Debug for JcskConfig {
fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
f.debug_struct("JcskConfig")
.field("base_url", &self.base_url)
.field("configured", &self.is_complete())
.finish()
}
}

impl JcskConfig {
/// 配置是否完整（任一缺失 → 自动开票关闭，走手动）。
#[must_use]
pub fn is_complete(&self) -> bool {
!self.base_url.trim().is_empty()
&&!self.username.trim().is_empty()
&&!self.password.is_empty()
&&!self.app_key.trim().is_empty()
&& self.app_secret.as_bytes().len() == 16
&&!self.digital_account_id.trim().is_empty()
}
}

/// 开票结果（渠道已出票）。
#[derive(Debug, Clone, Default)]
pub struct JcskIssueResult {
pub invoice_no: String,
pub pdf_url: String,
pub ofd_url: String,
pub xml_url: String,
}


/// 红冲确认单状态（v6 ChannelRedConfirm 同构子集）。
#[derive(Debug, Clone, Default)]
pub struct JcskRedConfirm {
    pub confirm_id: String,
    pub red_status: String,
    pub red_invoice_flag: bool,
    pub red_invoice_id: String,
    pub full_red_flag: i64,
    pub source_digital_inv_no: String,
    pub total_amount: String,
}

const LOGIN_PATH: &str = "/admin/api/v1/auth/login";
const ISSUE_PATH: &str = "/invoice-hub/api/v1/openApiInvoiceIssuance/issue";
const RED_PATH: &str = "/invoice-hub/api/v1/openApiRedBill/";
const REQUEST_FAILED: &str = "渠道请求失败，请检查接入配置或网络";

/// 金财客户端（无状态；每次开票先登录取令牌，避免令牌缓存失效面）。
pub struct JcskClient {
cfg: JcskConfig,
http: reqwest::Client,
}

impl JcskClient {
#[must_use]
pub fn new(cfg: JcskConfig) -> Self {
Self {
cfg,
http: reqwest::Client::new(),
}
}

/// 登录并开具一张发票。`body` 为 v6 issueBody 同构 JSON（bill_no 幂等）。
/// 失败返回脱敏原因；「已开具」由上层按 bill_no 查询查证，本层如实透传标记。
pub async fn issue(&self, body: &Value) -> Result<JcskIssueResult, String> {
let token = self.login().await?;
let resp = self
.post(ISSUE_PATH, body, Some(&token), 15_000)
.await?;
if!resp_ok(&resp) {
let msg = resp
.get("msg")
.and_then(Value::as_str)
.unwrap_or("渠道业务请求失败");
return Err(sanitize(msg, &self.cfg));
}
let data = resp.get("data").cloned().unwrap_or(Value::Null);
let invoice_no = data
.get("fphm")
.and_then(Value::as_str)
.unwrap_or_default()
.to_string();
if invoice_no.is_empty() {
return Err("渠道未返回发票号码".into());
}
Ok(JcskIssueResult {
invoice_no,
pdf_url: str_field(&data, "pdfUrl"),
ofd_url: str_field(&data, "ofdUrl"),
xml_url: str_field(&data, "xmlUrl"),
})
}

    /// 红冲申请提交（v6 redSubmit）：返回确认单 id。
    /// 失败分两类由上层区分：业务拒绝（Err 文案）与结果不确定同走 Err，
    /// 上层以确认单查询/人工核实收口，不盲目重提。
    pub async fn red_submit(&self, body: &Value) -> Result<String, String> {
        let token = self.login().await?;
        let resp = self.post(&format!("{RED_PATH}submit"), body, Some(&token), 15_000).await?;
        if !resp_ok(&resp) {
            let msg = resp.get("msg").and_then(Value::as_str).unwrap_or("渠道红冲申请失败");
            return Err(sanitize(msg, &self.cfg));
        }
        let id = resp.get("data").and_then(|d| d.get("id")).and_then(Value::as_str).unwrap_or_default().to_string();
        if id.is_empty() {
            return Err("渠道未返回红冲确认单 id".into());
        }
        Ok(id)
    }

    /// 红冲确认单详情（v6 redConfirm）。
    pub async fn red_confirm(&self, confirm_id: &str) -> Result<JcskRedConfirm, String> {
        let token = self.login().await?;
        let resp = self.post(&format!("{RED_PATH}detail"), &json!({"id": confirm_id}), Some(&token), 15_000).await?;
        if !resp_ok(&resp) {
            let msg = resp.get("msg").and_then(Value::as_str).unwrap_or("渠道红冲确认单查询失败");
            return Err(sanitize(msg, &self.cfg));
        }
        let data = resp.get("data").cloned().unwrap_or(Value::Null);
        Ok(JcskRedConfirm {
            confirm_id: str_field(&data, "id"),
            red_status: str_field(&data, "redStatus"),
            red_invoice_flag: data.get("redInvoiceFlag").and_then(Value::as_str) == Some("Y"),
            red_invoice_id: str_field(&data, "redInvoiceId"),
            full_red_flag: data.get("fullRedFlag").and_then(Value::as_i64).unwrap_or(0),
            source_digital_inv_no: str_field(&data, "sourceDigitalInvNo"),
            total_amount: data.get("totalAmount").map(|v| v.to_string()).unwrap_or_default(),
        })
    }

    /// 红冲开具（v6 redIssue）：确认单审核通过后开红票。
    pub async fn red_issue(&self, confirm_id: &str, inv_type: &str) -> Result<(), String> {
        let token = self.login().await?;
        let body = json!({"id": confirm_id, "account_id": self.cfg.digital_account_id, "inv_type": inv_type});
        let resp = self.post(&format!("{RED_PATH}issue"), &body, Some(&token), 15_000).await?;
        if !resp_ok(&resp) {
            let msg = resp.get("msg").and_then(Value::as_str).unwrap_or("渠道红冲开具失败");
            return Err(sanitize(msg, &self.cfg));
        }
        Ok(())
    }

async fn login(&self) -> Result<String, String> {
let params = json!({
"loginName": self.cfg.username,
"password": self.cfg.password,
"grantType": "password",
"scope": "all",
"type": "account",
});
let resp = self.post(LOGIN_PATH, &params, None, 10_000).await?;
if!resp_ok(&resp) {
return Err("渠道登录失败，请检查接入配置".into());
}
let token = resp
.get("data")
.and_then(|d| d.get("token"))
.and_then(Value::as_str)
.unwrap_or_default()
.to_string();
if token.is_empty() {
return Err("渠道未返回登录令牌".into());
}
Ok(token)
}

async fn post(
&self,
path: &str,
params: &Value,
token: Option<&str>,
timeout_ms: u64,
) -> Result<Value, String> {
let plain = serde_json::to_string(params).map_err(|_| REQUEST_FAILED.to_string())?;
let mut iv = [0u8; 16];
rand::thread_rng().fill_bytes(&mut iv);
let key: [u8; 16] = self
.cfg
.app_secret
.as_bytes()
.try_into()
.map_err(|_| "渠道配置不完整".to_string())?;
let encrypt_str = STANDARD.encode(sm4_cbc_encrypt(&key, &iv, plain.as_bytes()));
let iv_b64 = STANDARD.encode(iv);
let timestamp = std::time::SystemTime::now()
.duration_since(std::time::UNIX_EPOCH)
.map(|d| d.as_millis())
.unwrap_or(0);
let sign = md5_hex(&format!(
"{}{}{}{}{}",
self.cfg.app_key, self.cfg.app_secret, encrypt_str, timestamp, iv_b64
));
let envelope = json!({
"appKey": self.cfg.app_key,
"version": self.cfg.api_version,
"encryptStr": encrypt_str,
"iv": iv_b64,
"timestamp": timestamp.to_string(),
"sign": sign,
});
let url = format!(
"{}/{}",
self.cfg.base_url.trim_end_matches('/'),
path.trim_start_matches('/')
);
let mut req = self
.http
.post(&url)
.timeout(std::time::Duration::from_millis(timeout_ms))
.json(&envelope);
if let Some(token) = token {
req = req.header("access-token", token);
}
let text = req
.send()
.await
.map_err(|_| REQUEST_FAILED.to_string())?
.text()
.await
.map_err(|_| REQUEST_FAILED.to_string())?;
decode_response(&text, &key, &iv)
}
}

fn resp_ok(resp: &Value) -> bool {
resp.get("success").and_then(Value::as_bool).unwrap_or(false)
}

fn str_field(v: &Value, key: &str) -> String {
v.get(key)
.and_then(Value::as_str)
.unwrap_or_default()
.to_string()
}

/// 渠道文案脱敏：剔除凭据子串并限长后才可落库/展示。
fn sanitize(msg: &str, cfg: &JcskConfig) -> String {
let mut out = msg.to_string();
for secret in [&cfg.password, &cfg.app_secret, &cfg.app_key, &cfg.username] {
if secret.len() >= 4 {
out = out.replace(secret.as_str(), "***");
}
}
out.chars().take(200).collect()
}

fn md5_hex(s: &str) -> String {
let digest = Md5::digest(s.as_bytes());
digest.iter().map(|b| format!("{b:02x}")).collect()
}

/// 解响应信封：外层 success 为假时直接回外层（网关层错误）；否则解密 data。
fn decode_response(text: &str, key: &[u8; 16], iv: &[u8; 16]) -> Result<Value, String> {
let outer: Value = serde_json::from_str(text).map_err(|_| REQUEST_FAILED.to_string())?;
if!resp_ok(&outer) {
return Ok(json!({
"success": false,
"msg": outer.get("msg").and_then(Value::as_str).unwrap_or("渠道业务请求失败"),
}));
}
let data = outer
.get("data")
.and_then(Value::as_str)
.filter(|s|!s.is_empty())
.ok_or_else(|| "渠道未返回数据".to_string())?;
let cipher = STANDARD
.decode(data)
.map_err(|_| REQUEST_FAILED.to_string())?;
let plain = sm4_cbc_decrypt(key, iv, &cipher).ok_or_else(|| REQUEST_FAILED.to_string())?;
let trimmed: Vec<u8> = plain.into_iter().take_while(|b| *b!= 0).collect();
serde_json::from_slice(&trimmed).map_err(|_| REQUEST_FAILED.to_string())
}

// ————————————————— SM4（GB/T 32907）自研实现 —————————————————
// 仓内无 SM4 依赖；标准算法 + 官方测试向量单测锁定（见 tests）。

const SBOX: [u8; 256] = [
0xd6, 0x90, 0xe9, 0xfe, 0xcc, 0xe1, 0x3d, 0xb7, 0x16, 0xb6, 0x14, 0xc2, 0x28, 0xfb, 0x2c, 0x05,
0x2b, 0x67, 0x9a, 0x76, 0x2a, 0xbe, 0x04, 0xc3, 0xaa, 0x44, 0x13, 0x26, 0x49, 0x86, 0x06, 0x99,
0x9c, 0x42, 0x50, 0xf4, 0x91, 0xef, 0x98, 0x7a, 0x33, 0x54, 0x0b, 0x43, 0xed, 0xcf, 0xac, 0x62,
0xe4, 0xb3, 0x1c, 0xa9, 0xc9, 0x08, 0xe8, 0x95, 0x80, 0xdf, 0x94, 0xfa, 0x75, 0x8f, 0x3f, 0xa6,
0x47, 0x07, 0xa7, 0xfc, 0xf3, 0x73, 0x17, 0xba, 0x83, 0x59, 0x3c, 0x19, 0xe6, 0x85, 0x4f, 0xa8,
0x68, 0x6b, 0x81, 0xb2, 0x71, 0x64, 0xda, 0x8b, 0xf8, 0xeb, 0x0f, 0x4b, 0x70, 0x56, 0x9d, 0x35,
0x1e, 0x24, 0x0e, 0x5e, 0x63, 0x58, 0xd1, 0xa2, 0x25, 0x22, 0x7c, 0x3b, 0x01, 0x21, 0x78, 0x87,
0xd4, 0x00, 0x46, 0x57, 0x9f, 0xd3, 0x27, 0x52, 0x4c, 0x36, 0x02, 0xe7, 0xa0, 0xc4, 0xc8, 0x9e,
0xea, 0xbf, 0x8a, 0xd2, 0x40, 0xc7, 0x38, 0xb5, 0xa3, 0xf7, 0xf2, 0xce, 0xf9, 0x61, 0x15, 0xa1,
0xe0, 0xae, 0x5d, 0xa4, 0x9b, 0x34, 0x1a, 0x55, 0xad, 0x93, 0x32, 0x30, 0xf5, 0x8c, 0xb1, 0xe3,
0x1d, 0xf6, 0xe2, 0x2e, 0x82, 0x66, 0xca, 0x60, 0xc0, 0x29, 0x23, 0xab, 0x0d, 0x53, 0x4e, 0x6f,
0xd5, 0xdb, 0x37, 0x45, 0xde, 0xfd, 0x8e, 0x2f, 0x03, 0xff, 0x6a, 0x72, 0x6d, 0x6c, 0x5b, 0x51,
0x8d, 0x1b, 0xaf, 0x92, 0xbb, 0xdd, 0xbc, 0x7f, 0x11, 0xd9, 0x5c, 0x41, 0x1f, 0x10, 0x5a, 0xd8,
0x0a, 0xc1, 0x31, 0x88, 0xa5, 0xcd, 0x7b, 0xbd, 0x2d, 0x74, 0xd0, 0x12, 0xb8, 0xe5, 0xb4, 0xb0,
0x89, 0x69, 0x97, 0x4a, 0x0c, 0x96, 0x77, 0x7e, 0x65, 0xb9, 0xf1, 0x09, 0xc5, 0x6e, 0xc6, 0x84,
0x18, 0xf0, 0x7d, 0xec, 0x3a, 0xdc, 0x4d, 0x20, 0x79, 0xee, 0x5f, 0x3e, 0xd7, 0xcb, 0x39, 0x48,
];

const FK: [u32; 4] = [0xa3b1_bac6, 0x56aa_3350, 0x677d_9197, 0xb270_22dc];

const CK: [u32; 32] = [
0x0007_0e15, 0x1c23_2a31, 0x383f_464d, 0x545b_6269, 0x7077_7e85, 0x8c93_9aa1, 0xa8af_b6bd,
0xc4cb_d2d9, 0xe0e7_eef5, 0xfc03_0a11, 0x181f_262d, 0x343b_4249, 0x5057_5e65, 0x6c73_7a81,
0x888f_969d, 0xa4ab_b2b9, 0xc0c7_ced5, 0xdce3_eaf1, 0xf8ff_060d, 0x141b_2229, 0x3037_3e45,
0x4c53_5a61, 0x686f_767d, 0x848b_9299, 0xa0a7_aeb5, 0xbcc3_cad1, 0xd8dfe6ed, 0xf4fb_0209,
0x1017_1e25, 0x2c33_3a41, 0x484f_565d, 0x646b_7279,
];

fn tau(a: u32) -> u32 {
let b = a.to_be_bytes();
u32::from_be_bytes([
SBOX[b[0] as usize],
SBOX[b[1] as usize],
SBOX[b[2] as usize],
SBOX[b[3] as usize],
])
}

fn l_enc(b: u32) -> u32 {
b ^ b.rotate_left(2) ^ b.rotate_left(10) ^ b.rotate_left(18) ^ b.rotate_left(24)
}

fn l_key(b: u32) -> u32 {
b ^ b.rotate_left(13) ^ b.rotate_left(23)
}

fn round_keys(key: &[u8; 16]) -> [u32; 32] {
let mut k = [0u32; 36];
for i in 0..4 {
k[i] = u32::from_be_bytes([key[i * 4], key[i * 4 + 1], key[i * 4 + 2], key[i * 4 + 3]])
^ FK[i];
}
let mut rk = [0u32; 32];
for i in 0..32 {
k[i + 4] = k[i] ^ l_key(tau(k[i + 1] ^ k[i + 2] ^ k[i + 3] ^ CK[i]));
rk[i] = k[i + 4];
}
rk
}

fn sm4_block(key: &[u8; 16], block: &[u8; 16], decrypt: bool) -> [u8; 16] {
let rk = round_keys(key);
let mut x = [0u32; 36];
for i in 0..4 {
x[i] = u32::from_be_bytes([
block[i * 4],
block[i * 4 + 1],
block[i * 4 + 2],
block[i * 4 + 3],
]);
}
for i in 0..32 {
let k = if decrypt { rk[31 - i]} else { rk[i]};
x[i + 4] = x[i] ^ l_enc(tau(x[i + 1] ^ x[i + 2] ^ x[i + 3] ^ k));
}
let mut out = [0u8; 16];
for i in 0..4 {
out[i * 4..i * 4 + 4].copy_from_slice(&x[35 - i].to_be_bytes());
}
out
}

/// SM4-CBC 加密，ZeroPadding（明文补零至 16 倍数；恰整块不补，与 Hutool 一致）。
fn sm4_cbc_encrypt(key: &[u8; 16], iv: &[u8; 16], plain: &[u8]) -> Vec<u8> {
let padded_len = plain.len().div_ceil(16).max(1) * 16;
let mut out = Vec::with_capacity(padded_len);
let mut prev = *iv;
for chunk_start in (0..padded_len).step_by(16) {
let mut block = [0u8; 16];
for (i, b) in block.iter_mut().enumerate() {
let p = plain.get(chunk_start + i).copied().unwrap_or(0);
*b = p ^ prev[i];
}
prev = sm4_block(key, &block, false);
out.extend_from_slice(&prev);
}
out
}

fn sm4_cbc_decrypt(key: &[u8; 16], iv: &[u8; 16], cipher: &[u8]) -> Option<Vec<u8>> {
if cipher.is_empty() || cipher.len() % 16!= 0 {
return None;
}
let mut out = Vec::with_capacity(cipher.len());
let mut prev = *iv;
for chunk in cipher.chunks_exact(16) {
let block: [u8; 16] = chunk.try_into().ok()?;
let dec = sm4_block(key, &block, true);
for i in 0..16 {
out.push(dec[i] ^ prev[i]);
}
prev = block;
}
Some(out)
}

#[cfg(test)]
mod tests {
use super::*;

fn hex_bytes(s: &str) -> Vec<u8> {
(0..s.len())
.step_by(2)
.map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap())
.collect()
}

#[test]
fn sm4_official_test_vector() {
// GB/T 32907 示例：key=0123456789abcdeffedcba9876543210，
// 明文同值 → 密文 681edf34d206965e86b3e94f536e4246（openssl sm4-ecb 复核）。
let key: [u8; 16] = hex_bytes("0123456789abcdeffedcba9876543210")
.try_into()
.unwrap();
let plain: [u8; 16] = key;
let cipher = sm4_block(&key, &plain, false);
assert_eq!(
cipher,
<[u8; 16]>::try_from(hex_bytes("681edf34d206965e86b3e94f536e4246").as_slice())
.unwrap()
);
assert_eq!(sm4_block(&key, &cipher, true), plain);
}

#[test]
fn sm4_cbc_zero_padding_round_trip() {
let key = *b"0123456789abcdef";
let iv = *b"fedcba9876543210";
let plain = br#"{"bill_no":"INV1","total_amount":"10.00"}"#;
let cipher = sm4_cbc_encrypt(&key, &iv, plain);
assert_eq!(cipher.len() % 16, 0);
let back = sm4_cbc_decrypt(&key, &iv, &cipher).unwrap();
assert_eq!(&back[..plain.len()], plain);
assert!(back[plain.len()..].iter().all(|b| *b == 0));
assert!(sm4_cbc_decrypt(&key, &iv, &[1, 2, 3]).is_none());
}

#[test]
fn config_completeness_and_sanitize() {
let mut cfg = JcskConfig {
base_url: "https://example.invalid".into(),
username: "user1".into(),
password: "secretpw".into(),
app_key: "appkey1".into(),
app_secret: "0123456789abcdef".into(),
api_version: "1.0".into(),
digital_account_id: "acc1".into(),
};
assert!(cfg.is_complete());
cfg.app_secret = "short".into();
assert!(!cfg.is_complete());
let msg = sanitize("fail secretpw appkey1", &cfg);
assert!(!msg.contains("secretpw"));
assert!(!msg.contains("appkey1"));
}

#[test]
fn decode_response_envelope() {
let key = *b"0123456789abcdef";
let iv = *b"fedcba9876543210";
let inner = br#"{"code":0,"msg":"ok","success":true,"data":{"fphm":"123"}}"#;
let data = STANDARD.encode(sm4_cbc_encrypt(&key, &iv, inner));
let outer = json!({"code":0,"msg":"ok","success":true,"data":data}).to_string();
let resp = decode_response(&outer, &key, &iv).unwrap();
assert!(resp_ok(&resp));
assert_eq!(resp["data"]["fphm"], "123");
let outer_fail = json!({"code":1,"msg":"bad sign","success":false,"data":""}).to_string();
let resp = decode_response(&outer_fail, &key, &iv).unwrap();
assert!(!resp_ok(&resp));
}
}
