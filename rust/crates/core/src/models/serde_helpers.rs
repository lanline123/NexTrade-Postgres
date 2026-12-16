use serde::{Deserialize, Serialize, Serializer};

/// 后台开关/字段更新组件经常把 `val` 发成 boolean/number；
/// 统一接受并转成字符串，避免 47 个 updateField 接口重复 422。
pub fn deserialize_stringish<'de, D>(deserializer: D) -> Result<String, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let value = serde_json::Value::deserialize(deserializer)?;
    Ok(value_to_string(value))
}

pub fn deserialize_opt_stringish<'de, D>(deserializer: D) -> Result<Option<String>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    Ok(value.map(value_to_string))
}

pub fn deserialize_opt_i32<'de, D>(deserializer: D) -> Result<Option<i32>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let value = Option::<serde_json::Value>::deserialize(deserializer)?;
    Ok(match value {
        Some(serde_json::Value::Number(n)) => n.as_i64().and_then(|v| i32::try_from(v).ok()),
        Some(serde_json::Value::String(s)) => s.trim().parse::<i32>().ok(),
        _ => None,
    })
}

fn value_to_string(value: serde_json::Value) -> String {
    match value {
        serde_json::Value::String(s) => s,
        serde_json::Value::Bool(b) => (if b { "1" } else { "0" }).to_string(),
        serde_json::Value::Number(n) => n.to_string(),
        serde_json::Value::Null => String::new(),
        other => other.to_string(),
    }
}

// ————————————————————— Product 实体 camelCase 键名转换 —————————————————————
//
// 根因修复（字段名全量批 B 组）：外层 VO 已 camelCase，但内嵌裸
// `entities::Product`（无全局 serde rename，刻意不加）序列化为 snake_case，
// H5/PC 按 Java Jackson 口径读 `productId`/`productPrice`/`picThumb` 等全落空。
// 本组共享包装只在序列化边界做顶层键名 snake→camel 转换（先例：
// api/admin supply_chain/common.rs 的 `snake_to_camel`），全字段保留、
// 新增实体字段自动跟随；反序列化 camel→snake 且兼容 snake 原键。
// 价格门控 PRICE_KEYS 已含 camel 变体（productPrice/marketPrice/costPrice/
// promotePrice 等），转换后仍被脱敏覆盖。

/// `product_price` → `productPrice`（与 supply_chain/common.rs 同口径）。
fn snake_to_camel(name: &str) -> String {
    let mut out = String::with_capacity(name.len());
    let mut upper_next = false;
    for ch in name.chars() {
        if ch == '_' {
            upper_next = true;
        } else if upper_next {
            out.extend(ch.to_uppercase());
            upper_next = false;
        } else {
            out.push(ch);
        }
    }
    out
}

/// `productPrice` → `product_price`；已是 snake 的键原样返回。
fn camel_to_snake(name: &str) -> String {
    if name.contains('_') {
        return name.to_string();
    }
    let mut out = String::with_capacity(name.len() + 4);
    for ch in name.chars() {
        if ch.is_ascii_uppercase() {
            out.push('_');
            out.push(ch.to_ascii_lowercase());
        } else {
            out.push(ch);
        }
    }
    out
}

fn product_camel_value(p: &crate::entities::Product) -> serde_json::Value {
    match serde_json::to_value(p) {
        Ok(serde_json::Value::Object(map)) => serde_json::Value::Object(
            map.into_iter()
                .map(|(k, v)| (snake_to_camel(&k), v))
                .collect(),
        ),
        Ok(v) => v,
        Err(_) => serde_json::Value::Null,
    }
}

fn product_from_camel_value(
    v: serde_json::Value,
) -> Result<crate::entities::Product, serde_json::Error> {
    let v = match v {
        serde_json::Value::Object(map) => serde_json::Value::Object(
            map.into_iter()
                .map(|(k, val)| (camel_to_snake(&k), val))
                .collect(),
        ),
        other => other,
    };
    serde_json::from_value(v)
}

/// `Vec<Product>` 槽位：序列化为 camelCase 键名的商品对象数组。
pub fn serialize_product_list_camel<S>(
    list: &[crate::entities::Product],
    serializer: S,
) -> Result<S::Ok, S::Error>
where
    S: Serializer,
{
    list.iter()
        .map(product_camel_value)
        .collect::<Vec<_>>()
        .serialize(serializer)
}

/// [`serialize_product_list_camel`] 的反序列化对应（兼容 camel / snake 双键）。
pub fn deserialize_product_list_camel<'de, D>(
    deserializer: D,
) -> Result<Vec<crate::entities::Product>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let items = Vec::<serde_json::Value>::deserialize(deserializer)?;
    items
        .into_iter()
        .map(|v| product_from_camel_value(v).map_err(serde::de::Error::custom))
        .collect()
}

/// `Option<Vec<Product>>` 槽位：`None` 仍序列化为 `null`。
pub fn serialize_opt_product_list_camel<S>(
    list: &Option<Vec<crate::entities::Product>>,
    serializer: S,
) -> Result<S::Ok, S::Error>
where
    S: Serializer,
{
    match list {
        Some(items) => serialize_product_list_camel(items, serializer),
        None => serializer.serialize_none(),
    }
}

/// [`serialize_opt_product_list_camel`] 的反序列化对应（`null` → `None`）。
pub fn deserialize_opt_product_list_camel<'de, D>(
    deserializer: D,
) -> Result<Option<Vec<crate::entities::Product>>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let items = Option::<Vec<serde_json::Value>>::deserialize(deserializer)?;
    match items {
        None => Ok(None),
        Some(items) => items
            .into_iter()
            .map(|v| product_from_camel_value(v).map_err(serde::de::Error::custom))
            .collect::<Result<Vec<_>, _>>()
            .map(Some),
    }
}

#[cfg(test)]
mod product_camel_tests {
    use super::*;

    #[derive(Debug, Serialize, Deserialize)]
    #[serde(rename_all = "camelCase", default)]
    struct Holder {
        #[serde(
            default,
            serialize_with = "serialize_opt_product_list_camel",
            deserialize_with = "deserialize_opt_product_list_camel"
        )]
        listing_product: Option<Vec<crate::entities::Product>>,
        #[serde(
            default,
            serialize_with = "serialize_product_list_camel",
            deserialize_with = "deserialize_product_list_camel"
        )]
        hot_product: Vec<crate::entities::Product>,
    }

    impl Default for Holder {
        fn default() -> Self {
            Self {
                listing_product: None,
                hot_product: Vec::new(),
            }
        }
    }

    fn sample() -> crate::entities::Product {
        crate::entities::Product {
            product_id: 7,
            product_name: "电池".into(),
            product_price: rust_decimal::Decimal::new(1234, 2),
            pic_thumb: "a.png".into(),
            is_need_re_import_vendor_product: Some(1),
            ..Default::default()
        }
    }

    #[test]
    fn product_keys_serialize_camel_case() {
        let h = Holder {
            listing_product: Some(vec![sample()]),
            hot_product: vec![sample()],
        };
        let v = serde_json::to_value(&h).unwrap();
        for slot in ["listingProduct", "hotProduct"] {
            let item = &v[slot][0];
            assert_eq!(item["productId"], 7, "{slot}");
            assert_eq!(item["productName"], "电池", "{slot}");
            assert_eq!(item["picThumb"], "a.png", "{slot}");
            assert_eq!(item["isNeedReImportVendorProduct"], 1, "{slot}");
            assert!(item.get("productPrice").is_some(), "{slot}");
            assert!(item.get("product_id").is_none(), "{slot}");
            assert!(item.get("product_price").is_none(), "{slot}");
        }
    }

    #[test]
    fn product_camel_roundtrip_and_null_opt() {
        let h = Holder {
            listing_product: None,
            hot_product: vec![sample()],
        };
        let v = serde_json::to_value(&h).unwrap();
        assert!(v["listingProduct"].is_null());
        let back: Holder = serde_json::from_value(v).unwrap();
        assert!(back.listing_product.is_none());
        assert_eq!(back.hot_product[0].product_id, 7);
        assert_eq!(
            back.hot_product[0].product_price,
            rust_decimal::Decimal::new(1234, 2)
        );
        assert_eq!(back.hot_product[0].is_need_re_import_vendor_product, Some(1));
    }
}
