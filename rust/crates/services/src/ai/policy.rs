//! 平台客服策略。按请求读取，未配置时沿用各业务原有开关。
use nextrade_infrastructure::db::Repositories;
use serde::{Deserialize, Serialize};

pub const FEATURES: &str = "aiKefuFeatures";
pub const SAFETY: &str = "aiContentSafety";

#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Features {
    pub reply: bool,
    pub suggest: bool,
    pub summary: bool,
    pub similar: bool,
}
impl Default for Features {
    fn default() -> Self {
        Self {
            reply: true,
            suggest: true,
            summary: true,
            similar: true,
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Safety {
    pub sensitive_word_check: bool,
    pub boilerplate_phrases: Vec<String>,
    pub fallback_reply: String,
}

impl Default for Safety {
    fn default() -> Self {
        Self {
            sensitive_word_check: true,
            boilerplate_phrases: [
                "作为一个 AI 语言模型",
                "我无法访问实时信息",
                "根据我的训练数据",
            ]
            .map(String::from)
            .to_vec(),
            fallback_reply: "抱歉，这个问题我暂时答不上，已为您转接人工客服。".into(),
        }
    }
}

impl Safety {
    pub fn validate(&mut self) -> Result<(), &'static str> {
        self.fallback_reply = self.fallback_reply.trim().to_owned();
        if !(1..=100).contains(&self.fallback_reply.chars().count()) {
            return Err("兜底回复需填写 1 至 100 个字");
        }
        if self.boilerplate_phrases.len() > 100 {
            return Err("套话最多 100 条");
        }
        for phrase in &mut self.boilerplate_phrases {
            *phrase = phrase.trim().to_owned();
            if !(1..=30).contains(&phrase.chars().count()) {
                return Err("每条套话需填写 1 至 30 个字");
            }
        }
        Ok(())
    }
}

#[derive(Default)]
pub struct Policy {
    pub features: Features,
    pub safety: Safety,
    words: Vec<String>,
}

impl Policy {
    pub async fn load(repos: &Repositories) -> Result<Self, String> {
        let rows = repos
            .system
            .config_client
            .find_config_values(&[FEATURES, SAFETY, "msgHackWord"])
            .await
            .map_err(|e| e.to_string())?;
        let mut policy = Self::default();
        for row in rows {
            let Some(raw) = row.biz_val.as_deref().filter(|v| !v.trim().is_empty()) else {
                continue;
            };
            match row.biz_code.as_str() {
                FEATURES => {
                    policy.features = serde_json::from_str(raw).map_err(|e| e.to_string())?
                }
                SAFETY => policy.safety = serde_json::from_str(raw).map_err(|e| e.to_string())?,
                "msgHackWord" => {
                    policy.words = raw
                        .split([',', '，', '|', '\n', ';', '；'])
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .map(str::to_owned)
                        .collect()
                }
                _ => {}
            }
        }
        Ok(policy)
    }

    pub fn sensitive(&self, text: &str) -> bool {
        self.safety.sensitive_word_check && self.words.iter().any(|word| text.contains(word))
    }

    pub fn blocked(&self, answer: &str) -> bool {
        self.sensitive(answer)
            || self
                .safety
                .boilerplate_phrases
                .iter()
                .any(|s| answer.contains(s))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn safety_switch_only_controls_dictionary() {
        let mut p = Policy {
            words: vec!["屏蔽词".into()],
            ..Default::default()
        };
        assert!(p.blocked("包含屏蔽词"));
        p.safety.sensitive_word_check = false;
        assert!(!p.blocked("包含屏蔽词"));
        assert!(p.blocked("根据我的训练数据，无法回答"));
        p.safety.fallback_reply = " ".into();
        assert!(p.safety.validate().is_err());
    }
}
