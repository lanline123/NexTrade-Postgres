//! 平台商品活动说明。仅用于展示，独立于订单促销计算。
use nextrade_core::{Error, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;

pub const CODE: &str = "productActivityNotes";

#[derive(Deserialize, Serialize, Debug)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Note {
    id: String,
    label: String,
    title: String,
    description: String,
    color: String,
    link: String,
    scope: String,
    ids: Vec<i32>,
    enabled: bool,
    sort: u16,
    start: i64,
    end: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    promotion_id: Option<i32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    banner: Option<Banner>,
}

#[derive(Deserialize, Serialize, Debug)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Banner {
    enabled: bool,
    image: String,
    badge: String,
    subtitle: String,
    button: String,
    background: String,
}

fn valid_color(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|c| c.is_ascii_hexdigit())
}

impl Banner {
    fn valid(&self) -> bool {
        self.badge.chars().count() <= 12
            && self.subtitle.chars().count() <= 80
            && self.button.chars().count() <= 10
            && valid_color(&self.background)
            && self.image.len() <= 1024
            && !self.image.contains(['\\', '\n', '\r', '\t'])
            && !self.image.trim().starts_with("//")
            && (!self.image.contains(':')
                || (self.image.starts_with("https://") && valid_link(&self.image)))
    }
}

fn valid_link(link: &str) -> bool {
    link.is_empty()
        || (!link.contains(['\\', '\n', '\r', '\t', ' '])
            && (link.starts_with("/pages/")
                || (link.starts_with("https://")
                    && reqwest::Url::parse(link).is_ok_and(|u| {
                        u.has_host() && u.username().is_empty() && u.password().is_none()
                    }))))
}

fn parse(value: Value) -> Result<Vec<Note>> {
    let mut notes: Vec<Note> =
        serde_json::from_value(value).map_err(|_| Error::Validation("活动说明格式错误".into()))?;
    if notes.len() > 200 {
        return Err(Error::Validation("最多设置200条活动说明".into()));
    }
    let mut keys = HashSet::new();
    for n in &notes {
        if n.id.is_empty()
            || n.id.len() > 64
            || !keys.insert(&n.id)
            || n.label.trim().is_empty()
            || n.label.chars().count() > 12
            || n.title.trim().is_empty()
            || n.title.chars().count() > 80
            || n.description.chars().count() > 1500
            || n.link.len() > 1024
            || !valid_link(&n.link)
            || (n.link.is_empty() && n.description.trim().is_empty())
            || !valid_color(&n.color)
            || n.promotion_id.is_some_and(|id| id <= 0)
            || n.banner.as_ref().is_some_and(|b| !b.valid())
            || n.start < 0
            || n.end < 0
            || (n.end != 0 && n.end <= n.start)
            || n.ids.len() > 200
            || n.ids.iter().any(|id| *id <= 0)
            || !match n.scope.as_str() {
                "all" => n.ids.is_empty(),
                "product" | "category" => !n.ids.is_empty(),
                _ => false,
            }
        {
            return Err(Error::Validation(
                "请检查活动说明的内容、颜色、链接、范围和起止时间".into(),
            ));
        }
    }
    notes.sort_by_key(|n| n.sort);
    Ok(notes)
}

pub fn normalize(value: Value) -> Result<Value> {
    Ok(json!(parse(value)?))
}

pub fn matching(raw: &str, product: i32, category: i32, now: i64) -> Vec<Value> {
    let Ok(notes) = parse(serde_json::from_str(raw).unwrap_or_default()) else {
        return vec![];
    };
    notes.into_iter().filter(|n| n.enabled && n.start <= now && (n.end == 0 || now < n.end)
        && match n.scope.as_str() {
            "all" => true,
            "product" => n.ids.contains(&product),
            "category" => n.ids.contains(&category),
            _ => false,
        })
        .map(|n| {
            let mut item = json!({"id":n.id,"label":n.label,"title":n.title,"description":n.description,"color":n.color,"link":n.link});
            if let Some(id) = n.promotion_id {
                item["promotionId"] = json!(id);
            }
            if let Some(banner) = n.banner.filter(|b| b.enabled) {
                item["banner"] = json!(banner);
            }
            item
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    fn note(id: &str, scope: &str, ids: Vec<i32>, sort: u16) -> Value {
        json!({"id":id,"label":"须知","title":"签收提示","description":"请验货","color":"#eb6d31",
        "link":"","scope":scope,"ids":ids,"enabled":true,"sort":sort,"start":10,"end":20})
    }
    #[test]
    fn banner_projection_and_validation() {
        let mut n = note("a", "product", vec![9], 1);
        let legacy = json!([n.clone()]);
        assert_eq!(normalize(legacy.clone()).unwrap(), legacy);
        n["promotionId"] = json!(42);
        n["banner"] = json!({"enabled":true,"badge":"限时","image":"","subtitle":"副标题","button":"查看","background":"#fffafa"});
        let project = |note: &Value| matching(&json!([note]).to_string(), 9, 2, 11);
        assert_eq!(project(&n)[0]["banner"]["badge"], "限时");
        assert_eq!(project(&n)[0]["promotionId"], 42);
        n["banner"]["enabled"] = json!(false);
        assert!(project(&n)[0].get("banner").is_none());
        n["banner"]["image"] = json!("javascript:alert(1)");
        assert!(normalize(json!([n])).is_err());
    }
    #[test]
    fn scope_time_order_and_projection() {
        let mut off = note("off", "all", vec![], 0);
        off["enabled"] = json!(false);
        let raw = json!([
            note("a", "all", vec![], 3),
            note("p", "product", vec![1], 1),
            note("c", "category", vec![2], 2),
            off
        ])
        .to_string();
        let items = matching(&raw, 1, 2, 10);
        assert_eq!(
            items
                .iter()
                .map(|i| i["id"].as_str().unwrap())
                .collect::<Vec<_>>(),
            ["p", "c", "a"]
        );
        assert!(items[0].get("ids").is_none());
        assert_eq!(matching(&raw, 2, 1, 19).len(), 1);
        assert!(matching(&raw, 1, 2, 20).is_empty());
        assert!(matching(&raw, 1, 2, 9).is_empty());
    }
    #[test]
    fn reject_bad_rules() {
        assert!(normalize(json!([note("p", "product", vec![], 1)])).is_err());
        assert!(!valid_link("javascript:alert(1)"));
        assert!(!valid_link("//example.com"));
        assert!(valid_link("/pages/product/index?id=1"));
        assert!(valid_link("https://example.org/offer"));
    }

    #[tokio::test]
    #[ignore = "requires ACTIVITY_NOTES_TEST_DATABASE_URL pointing to an isolated PostgreSQL database"]
    async fn postgres_save_read_and_reject_stale_edits() {
        use crate::system::config_basic::ConfigBasicService;
        use nextrade_infrastructure::db::Repositories;
        use std::sync::Arc;

        let url = std::env::var("ACTIVITY_NOTES_TEST_DATABASE_URL").unwrap();
        let pool = sqlx::postgres::PgPoolOptions::new()
            .max_connections(1)
            .connect(&url)
            .await
            .unwrap();
        sqlx::query("CREATE TEMP TABLE config (
            biz_code varchar(64), biz_val text, is_del smallint, create_time bigint, create_by_id bigint,
            create_by_name text, update_time bigint, update_by_id bigint, update_by_name text
        )").execute(&pool).await.unwrap();
        let service = ConfigBasicService::new(Arc::new(Repositories::new(pool)));
        assert_eq!(service.activity_notes().await.unwrap(), json!([]));
        let request = json!({"previous": [], "items": [
            note("a", "all", vec![], 10), note("b", "category", vec![7], 1)
        ]});
        let saved = service.save_activity_notes(request.clone()).await.unwrap();
        assert_eq!(saved[0]["id"], "b");
        assert!(service.save_activity_notes(request).await.is_err());
        let current = service.activity_notes().await.unwrap();
        assert_eq!(current, saved);
        assert_eq!(matching(&current.to_string(), 1, 7, 15).len(), 2);
        assert_eq!(matching(&current.to_string(), 1, 8, 15).len(), 1);
        service
            .save_activity_notes(json!({"previous": current, "items": []}))
            .await
            .unwrap();
        assert_eq!(service.activity_notes().await.unwrap(), json!([]));
    }
}
