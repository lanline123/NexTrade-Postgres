//! 阿里云百炼机器翻译客户端【原版有·v6.0.1】。
//!
//! 照 v6 `BailianTranslationClient` 口径：DashScope OpenAI 兼容接口
//! （北京地域固定）、模型默认 `qwen-plus`、配置 `langBailianApiKey` /
//! `langBailianModel`，`langType=2` 时由翻译座位（`content::translate`）
//! 选用。v6 的缓存/调用日志/演示配额不在本线范围（见 REPORT）。
//!
//! 失败（密钥缺失、网络/权限错误、译文条数不符）返回明确业务错误，
//! 不伪造译文；错误信息不回显上游响应体。

use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

const ENDPOINT: &str = "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions";
pub const DEFAULT_MODEL: &str = "qwen-plus";

/// 百炼翻译客户端。
pub struct BailianTranslateClient {
    api_key: String,
    model: String,
}

impl BailianTranslateClient {
    /// 从 `config` 表读取 API Key / 模型；Key 缺失返回可操作错误，
    /// 模型缺失回落 `qwen-plus`（v6 种子默认）。
    pub async fn from_repos(repos: &Repositories) -> Result<Self> {
        let pairs = repos
            .system
            .config_basic
            .find_by_codes(&["langBailianApiKey", "langBailianModel"])
            .await?;
        let map: std::collections::HashMap<String, String> = pairs.into_iter().collect();
        let api_key = map
            .get("langBailianApiKey")
            .map(String::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| {
                Error::biz(
                    1001,
                    "请检查语言翻译服务密钥配置（缺少 langBailianApiKey）",
                )
            })?;
        let model = map
            .get("langBailianModel")
            .map(String::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(DEFAULT_MODEL);
        Ok(Self {
            api_key: api_key.to_string(),
            model: model.to_string(),
        })
    }

    /// 单条文本翻译（与火山客户端同签名，供翻译座位切换）。
    pub async fn translate_text(&self, target_language: &str, text: &str) -> Result<String> {
        let value = self
            .call(request_body(&self.model, target_language, text), text)
            .await?;
        parse_translation(&value)
    }

    /// 单条文本翻译并回传检测到的源语言码（客服消息翻译座位用，
    /// 与火山 `translate_text_with_source` 同签名）。百炼接口本身不回
    /// 源语言，靠同一次请求的 prompt 要求模型在 JSON 里附带
    /// `source_language`（ISO 639-1 码）；模型未给或格式不符时回
    /// `None`，不伪造（调用方按未识别处理）。
    pub async fn translate_text_with_source(
        &self,
        target_language: &str,
        text: &str,
    ) -> Result<(String, Option<String>)> {
        let value = self
            .call(
                request_body_with_source(&self.model, target_language, text),
                text,
            )
            .await?;
        parse_translation_with_source(&value)
    }

    async fn call(&self, body: serde_json::Value, text: &str) -> Result<serde_json::Value> {
        if text.trim().is_empty() {
            return Err(Error::biz(1001, "翻译文本不能为空"));
        }
        if text.chars().count() > 5000 {
            return Err(Error::biz(1001, "翻译文本单条不得超过5000字符"));
        }
        let resp = reqwest::Client::new()
            .post(ENDPOINT)
            .bearer_auth(&self.api_key)
            .header("Content-Type", "application/json")
            .json(&body)
            .timeout(std::time::Duration::from_secs(60))
            .send()
            .await
            .map_err(|_| Error::Internal("百炼翻译请求失败".to_string()))?;
        let status = resp.status();
        let value: serde_json::Value = resp
            .json()
            .await
            .map_err(|_| Error::Internal("百炼翻译响应解析失败".to_string()))?;
        if !status.is_success() {
            let code = value
                .pointer("/error/code")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let suffix = if code.is_empty() {
                String::new()
            } else {
                format!(" {code}")
            };
            return Err(Error::biz(
                1001,
                format!("百炼翻译失败（HTTP {}{suffix}）", status.as_u16()),
            ));
        }
        Ok(value)
    }
}

/// 请求体（照 v6 prompt 口径：保 HTML/URL/占位符、只回 JSON）。
fn request_body(model: &str, target_language: &str, text: &str) -> serde_json::Value {
    let target = language_name(target_language);
    let system = format!(
        "You are a professional e-commerce translator. Translate every string in the \"texts\" array \
         of the user's JSON into {target}. Rules: keep HTML tags, attributes, URLs, e-mail addresses, \
         numbers, units, SKU or model codes and placeholders such as {{name}}, {{{{name}}}}, %s, %d unchanged; \
         keep brand names as they are; if a string is already in {target}, return it unchanged; \
         do not add explanations or quotes. Reply with only a JSON object {{\"translations\": [...]}} \
         containing exactly 1 strings in the same order as the input."
    );
    serde_json::json!({
        "model": model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": serde_json::json!({
                "target_language": target,
                "texts": [text],
            }).to_string()},
        ],
        "temperature": 0.1,
        "response_format": {"type": "json_object"},
    })
}

/// 目标语言英文名（照 v6 `languageName` 主要分支）。
fn language_name(code: &str) -> String {
    let normalized = code.trim().replace('_', "-");
    let lower = normalized.to_ascii_lowercase();
    match lower.as_str() {
        "zh-hant" | "zh-tw" | "zh-hk" | "zh-mo" => {
            format!("Traditional Chinese ({normalized})")
        }
        "zh" | "zh-cn" | "zh-hans" | "zh-sg" => format!("Simplified Chinese ({normalized})"),
        "en" => "English".to_string(),
        "ja" => "Japanese".to_string(),
        "ko" => "Korean".to_string(),
        "fr" => "French".to_string(),
        "de" => "German".to_string(),
        "es" => "Spanish".to_string(),
        "pt" => "Portuguese".to_string(),
        "ru" => "Russian".to_string(),
        "ar" => "Arabic".to_string(),
        _ => normalized,
    }
}

/// 解析 chat completions 响应：`choices[0].message.content` 内的
/// `{"translations":[...]}`，条数须恰好 1。
fn parse_translation(value: &serde_json::Value) -> Result<String> {
    let content = value
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .ok_or_else(|| Error::biz(1001, "百炼翻译未返回译文"))?;
    let inner: serde_json::Value =
        serde_json::from_str(content).map_err(|_| Error::biz(1001, "百炼翻译译文格式不符"))?;
    let list = inner
        .get("translations")
        .and_then(|v| v.as_array())
        .filter(|list| list.len() == 1)
        .ok_or_else(|| Error::biz(1001, "百炼翻译译文条数不符"))?;
    list[0]
        .as_str()
        .map(str::to_string)
        .ok_or_else(|| Error::biz(1001, "百炼翻译译文格式不符"))
}

/// 带源语言检测的请求体：在基础 prompt 上追加 `source_language` 要求。
fn request_body_with_source(model: &str, target_language: &str, text: &str) -> serde_json::Value {
    let mut body = request_body(model, target_language, text);
    if let Some(system) = body["messages"][0]["content"].as_str() {
        let system = format!(
            "{system} Also detect the source language of the input text and include it as              \"source_language\" in the same JSON object, using a lowercase ISO 639-1 code              such as \"en\", \"ja\" or \"zh\"."
        );
        body["messages"][0]["content"] = serde_json::Value::String(system);
    }
    body
}

/// 解析带源语言的响应：译文口径同 [`parse_translation`]，源语言缺失/
/// 格式不符回 `None`（不伪造）。
fn parse_translation_with_source(
    value: &serde_json::Value,
) -> Result<(String, Option<String>)> {
    let translation = parse_translation(value)?;
    let content = value
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .unwrap_or_default();
    let source = serde_json::from_str::<serde_json::Value>(content)
        .ok()
        .and_then(|inner| {
            inner
                .get("source_language")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_ascii_lowercase())
        })
        .filter(|s| is_language_code(s));
    Ok((translation, source))
}

/// 源语言码格式：2-3 字母 + 可选 -/_ 后缀（与客服翻译 is_language 同口径）。
fn is_language_code(value: &str) -> bool {
    let mut parts = value.splitn(2, ['-', '_']);
    let head = parts.next().unwrap_or_default();
    if !(2..=3).contains(&head.len()) || !head.chars().all(|c| c.is_ascii_alphabetic()) {
        return false;
    }
    match parts.next() {
        None => true,
        Some(tail) => {
            (2..=8).contains(&tail.len()) && tail.chars().all(|c| c.is_ascii_alphanumeric())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn request_body_shape() {
        let body = request_body("qwen-plus", "en", "你好");
        assert_eq!(body["model"], "qwen-plus");
        assert_eq!(body["response_format"]["type"], "json_object");
        let user: serde_json::Value =
            serde_json::from_str(body["messages"][1]["content"].as_str().unwrap()).unwrap();
        assert_eq!(user["target_language"], "English");
        assert_eq!(user["texts"][0], "你好");
    }

    #[test]
    fn language_names() {
        assert_eq!(language_name("zh_TW"), "Traditional Chinese (zh-TW)");
        assert_eq!(language_name("zh"), "Simplified Chinese (zh)");
        assert_eq!(language_name("vi"), "vi");
    }

    #[test]
    fn request_body_with_source_asks_for_source_language() {
        let body = request_body_with_source("qwen-plus", "zh", "Hello");
        let system = body["messages"][0]["content"].as_str().unwrap();
        assert!(system.contains("source_language"));
        assert!(system.contains("ISO 639-1"));
        // 基础口径不变：模型/响应格式/目标语言照旧。
        assert_eq!(body["model"], "qwen-plus");
        assert_eq!(body["response_format"]["type"], "json_object");
    }

    #[test]
    fn parse_translation_with_source_ok_missing_and_invalid() {
        let ok = serde_json::json!({
            "choices": [{"message": {"content": "{\"translations\":[\"你好\"],\"source_language\":\"EN\"}"}}]
        });
        let (text, source) = parse_translation_with_source(&ok).unwrap();
        assert_eq!(text, "你好");
        assert_eq!(source.as_deref(), Some("en"));
        // 未给源语言：译文照常，源语言 None 不伪造。
        let missing = serde_json::json!({
            "choices": [{"message": {"content": "{\"translations\":[\"你好\"]}"}}]
        });
        let (_, source) = parse_translation_with_source(&missing).unwrap();
        assert_eq!(source, None);
        // 格式不符（整句语言名）：同样回 None。
        let invalid = serde_json::json!({
            "choices": [{"message": {"content": "{\"translations\":[\"你好\"],\"source_language\":\"English\"}"}}]
        });
        let (_, source) = parse_translation_with_source(&invalid).unwrap();
        assert_eq!(source, None);
    }

    #[test]
    fn parse_translation_ok_and_misaligned() {
        let ok = serde_json::json!({
            "choices": [{"message": {"content": "{\"translations\":[\"Hello\"]}"}}]
        });
        assert_eq!(parse_translation(&ok).unwrap(), "Hello");
        let bad = serde_json::json!({
            "choices": [{"message": {"content": "{\"translations\":[\"a\",\"b\"]}"}}]
        });
        assert!(parse_translation(&bad).is_err());
        assert!(parse_translation(&serde_json::json!({})).is_err());
    }
}
