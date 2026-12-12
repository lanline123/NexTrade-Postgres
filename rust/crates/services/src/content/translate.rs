//! 接口翻译座位：按 `langType` 在火山（1）/阿里云百炼（2）间切换
//! 【原版有·v6.0.1】。
//!
//! 口径：`langType=2` 走百炼，其余（含缺失/1/非法值）走火山——存量站
//! 未配 `langType` 时行为与接入前逐字一致，不因新通道上线被切换。
//! 无配置时 [`translate_configured`] 返回 `false`（前端隐藏入口），
//! [`translate_text`] 返回明确业务错误，由调用方决定降级。

use nextrade_core::Result;
use nextrade_infrastructure::db::Repositories;

use super::bailian_translate::BailianTranslateClient;
use super::volcengine_translate::VolcengineTranslateClient;

/// 翻译通道。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TranslateProvider {
    Volcengine,
    Bailian,
}

/// `langType` 配置值 → 通道（纯函数）。
#[must_use]
pub fn provider_for_lang_type(value: Option<&str>) -> TranslateProvider {
    match value.map(str::trim) {
        Some("2") => TranslateProvider::Bailian,
        _ => TranslateProvider::Volcengine,
    }
}

async fn provider(repos: &Repositories) -> Result<TranslateProvider> {
    let pairs = repos
        .system
        .config_basic
        .find_by_codes(&["langType"])
        .await?;
    let value = pairs
        .into_iter()
        .find(|(code, _)| code == "langType")
        .map(|(_, v)| v);
    Ok(provider_for_lang_type(value.as_deref()))
}

/// 当前通道凭据是否已配置（无配置不报错，返回 `false`）。
pub async fn translate_configured(repos: &Repositories) -> bool {
    match provider(repos).await {
        Ok(TranslateProvider::Bailian) => BailianTranslateClient::from_repos(repos).await.is_ok(),
        Ok(TranslateProvider::Volcengine) => {
            VolcengineTranslateClient::from_repos(repos).await.is_ok()
        }
        Err(_) => false,
    }
}

/// 单条机器翻译（按 `langType` 选通道）。
pub async fn translate_text(
    repos: &Repositories,
    target_language: &str,
    text: &str,
) -> Result<String> {
    match provider(repos).await? {
        TranslateProvider::Bailian => {
            BailianTranslateClient::from_repos(repos)
                .await?
                .translate_text(target_language, text)
                .await
        }
        TranslateProvider::Volcengine => {
            VolcengineTranslateClient::from_repos(repos)
                .await?
                .translate_text(target_language, text)
                .await
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lang_type_switch() {
        assert_eq!(provider_for_lang_type(Some("2")), TranslateProvider::Bailian);
        assert_eq!(
            provider_for_lang_type(Some(" 2 ")),
            TranslateProvider::Bailian
        );
        assert_eq!(
            provider_for_lang_type(Some("1")),
            TranslateProvider::Volcengine
        );
        assert_eq!(provider_for_lang_type(None), TranslateProvider::Volcengine);
        assert_eq!(
            provider_for_lang_type(Some("")),
            TranslateProvider::Volcengine
        );
    }
}
