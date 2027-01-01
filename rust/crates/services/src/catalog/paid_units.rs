//! A missing audience on a legacy block means product-wide access.
//! A scoped unit never falls back to all buyers when its SKU is missing.
use nextrade_core::{Error, Result};
use serde_json::{json, Value};
use sqlx::PgPool;

pub(crate) async fn orders(
    pool: &PgPool,
    user: i32,
    product: i32,
    order: Option<i32>,
) -> Result<Vec<(i32, i32)>> {
    sqlx::query_as(
        r#"SELECT DISTINCT o.order_id, i.sku_id FROM "order" o
        JOIN order_item i ON i.order_id=o.order_id
        WHERE o.user_id=$1 AND i.product_id=$2 AND o.pay_status=2 AND o.is_del=0
        AND o.order_status NOT IN (3,4,40,50) AND ($3::int IS NULL OR o.order_id=$3)
        ORDER BY o.order_id DESC"#,
    )
    .bind(user)
    .bind(product)
    .bind(order)
    .fetch_all(pool)
    .await
    .map_err(|e| Error::Database(e.to_string()))
}
fn permits(unit: &Value, sku: i32) -> bool {
    if unit.get("type").and_then(Value::as_str) != Some("unit") {
        return true;
    }
    match unit.get("scope") {
        Some(Value::Null) => true,
        Some(Value::Array(keys)) => {
            sku > 0
                && keys
                    .iter()
                    .any(|k| k.as_str() == Some(&format!("sku-{sku}")))
        }
        _ => false,
    }
}
pub(crate) fn filter(mut data: Value, orders: &[(i32, i32)]) -> Value {
    if orders.is_empty() {
        return Value::Null;
    }
    if let Some(items) = data.as_array_mut() {
        items.retain_mut(|unit| {
            if unit["type"] != "unit" {
                return true;
            }
            let mut ids: Vec<i32> = orders
                .iter()
                .map(|x| x.1)
                .filter(|id| permits(unit, *id))
                .collect();
            ids.sort_unstable();
            ids.dedup();
            if ids.is_empty() {
                return false;
            }
            unit["ownedSkuIds"] = json!(ids);
            if !unit["scope"].is_null() {
                unit["scope"] = json!(unit["ownedSkuIds"]);
            }
            unit.as_object_mut().unwrap().remove("savedScope");
            true
        });
    }
    data
}
pub(crate) fn file_ref(key: &str) -> Option<&str> {
    key.rsplit('/')
        .next()?
        .strip_prefix("unit-")?
        .split('-')
        .next()
}
pub(crate) fn file_refs(unit: &Value) -> impl Iterator<Item = &str> {
    std::iter::once(unit)
        .filter(|u| u["k"] == 2)
        .chain(unit["parts"].as_array().into_iter().flatten().filter(|p| p["kind"] == "file"))
        .filter(|_| unit["type"] == "unit")
        .filter_map(|p| p["fileRef"].as_str())
}
pub(crate) fn file_allowed(raw: Option<&str>, key: &str, sku: i32) -> bool {
    let Some(tag) = file_ref(key) else {
        return true;
    };
    let Ok(Value::Array(items)) = serde_json::from_str::<Value>(raw.unwrap_or("")) else {
        return false;
    };
    items
        .iter()
        .any(|u| file_refs(u).any(|t| t == tag) && permits(u, sku))
}
pub(crate) fn bind_new(raw: &str, ids: &[i32]) -> Result<Option<String>> {
    if !raw.contains("pending:") {
        return Ok(None);
    }
    let Ok(Value::Array(mut units)) = serde_json::from_str::<Value>(raw) else {
        return Ok(None);
    };
    let mut changed = false;
    for u in &mut units {
        if u["type"] != "unit" {
            continue;
        }
        for field in ["scope", "savedScope"] {
            for key in u
                .get_mut(field)
                .and_then(Value::as_array_mut)
                .into_iter()
                .flatten()
            {
                if let Some(s) = key.as_str().and_then(|k| k.strip_prefix("pending:")) {
                    let id = s
                        .parse::<usize>()
                        .ok()
                        .and_then(|i| ids.get(i))
                        .filter(|n| **n > 0)
                        .ok_or_else(|| Error::Validation("付费内容关联的规格不存在".into()))?;
                    *key = json!(format!("sku-{id}"));
                    changed = true;
                }
            }
        }
    }
    Ok(changed.then(|| json!(units).to_string()))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn inline_attachments_follow_parent() {
        let raw = json!([{"type":"unit","k":0,"scope":["sku-22"],"parts":[{"kind":"link","fileRef":"x"},{"kind":"file","fileRef":"a"},{"kind":"file","fileRef":"b"}]}]).to_string();
        assert!(file_allowed(Some(&raw), "unit-b-file.zip", 22));
        assert!(!file_allowed(Some(&raw), "unit-a-file.zip", 11));
        assert!(!file_allowed(Some(&raw), "unit-x-file.zip", 22));
    }
    #[test]
    fn sku_entitlements() {
        let data = json!([{"type":"unit","scope":null},{"type":"unit","scope":["pending:1"],"fileRef":"abc","k":2},{"type":"unit","scope":[]},{"type":"unit"}]);
        let raw = bind_new(&data.to_string(), &[11, 22]).unwrap().unwrap();
        let data: Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(filter(data.clone(), &[]), Value::Null);
        assert_eq!(
            filter(data.clone(), &[(1, 11)]).as_array().unwrap().len(),
            1
        );
        assert_eq!(
            filter(data, &[(1, 11), (2, 22)]).as_array().unwrap().len(),
            2
        );
        assert!(file_allowed(Some(&raw), "delivery/1/unit-abc-file.zip", 22));
        assert!(!file_allowed(
            Some(&raw),
            "delivery/1/unit-abc-file.zip",
            11
        ));
        assert!(!file_allowed(None, "delivery/1/unit-abc-file.zip", 22));
        assert!(file_allowed(None, "delivery/1/legacy.zip", 11));
    }
}
