//! 开票设置与交易设置共用配置行。专用接口只公开开票字段，凭据只返回配置状态。
use super::config_basic::ConfigBasicService;
use nextrade_core::models::system::config_basic::find_endpoint;
use nextrade_core::models::trade::order_invoice_client::InvoiceApplyConfig;
use nextrade_core::{Error, Result};
use serde_json::{Map, Value};
use std::collections::HashMap;

const FLAGS: &[&str] = &["canInvoice", "invoiceAdded", "invoiceAutoEnabled"];
const TEXT: &[&str] = &[
    "invoiceJcskBaseUrl",
    "invoiceJcskUsername",
    "invoiceJcskPassword",
    "invoiceJcskAppKey",
    "invoiceJcskAppSecret",
    "invoiceJcskApiVersion",
    "invoiceJcskDigitalAccountId",
    "invoiceSellerName",
    "invoiceSellerTaxNo",
    "invoiceTaxCode",
    "invoiceTaxName",
    "invoiceTaxRate",
    "invoiceMaker",
];
const SECRETS: &[&str] = &[
    "invoiceJcskPassword",
    "invoiceJcskAppKey",
    "invoiceJcskAppSecret",
];
const NODE: &str = "invoiceApplyNode";
const DAYS: &str = "invoiceApplyDeadlineDays";

fn settings(rows: &HashMap<String, String>) -> Map<String, Value> {
    let mut data = Map::new();
    let get = |key: &str| rows.get(key).map(String::as_str);
    let rules =
        InvoiceApplyConfig::from_raw(get("canInvoice"), get("invoiceAdded"), get(NODE), get(DAYS));
    data.insert(
        "canInvoice".into(),
        Value::from(i32::from(rules.can_invoice != Some(0))),
    );
    data.insert(
        "invoiceAdded".into(),
        Value::from(i32::from(rules.invoice_added != Some(0))),
    );
    data.insert(
        "invoiceAutoEnabled".into(),
        Value::from(i32::from(get("invoiceAutoEnabled") == Some("1"))),
    );
    data.insert(NODE.into(), Value::from(rules.apply_node));
    data.insert(DAYS.into(), Value::from(rules.deadline_days));
    for &key in TEXT {
        let default = match key {
            "invoiceJcskApiVersion" => "1.0",
            "invoiceTaxRate" => "0.13",
            _ => "",
        };
        let value = rows
            .get(key)
            .map(String::as_str)
            .filter(|v| !v.is_empty())
            .unwrap_or(default);
        data.insert(key.into(), Value::from(value));
    }
    data
}

fn public_settings(mut data: Map<String, Value>) -> Value {
    for &key in SECRETS {
        let configured = data
            .remove(key)
            .and_then(|v| {
                v.as_str().map(|s| {
                    if key == "invoiceJcskAppSecret" {
                        s.len() == 16
                    } else {
                        !s.trim().is_empty()
                    }
                })
            })
            .unwrap_or(false);
        data.insert(format!("{key}Configured"), Value::Bool(configured));
    }
    Value::Object(data)
}

fn apply_changes(data: &mut Map<String, Value>, changes: &Map<String, Value>) -> Result<()> {
    for (key, value) in changes {
        let valid = match key.as_str() {
            k if FLAGS.contains(&k) => matches!(value.as_i64(), Some(0 | 1)),
            NODE => matches!(value.as_i64(), Some(0..=3)),
            DAYS => value
                .as_i64()
                .is_some_and(|n| (0..=i64::from(i32::MAX)).contains(&n)),
            k if TEXT.contains(&k) => value.is_string(),
            _ => false,
        };
        if !valid {
            return Err(Error::Validation("开票设置包含无效字段或数值".into()));
        }
        data.insert(key.to_owned(), value.clone());
    }
    if data["invoiceAutoEnabled"] == 1 {
        let get = |k: &str| data[k].as_str().unwrap_or_default();
        for &key in TEXT {
            if !matches!(key, "invoiceMaker" | "invoiceTaxName") && get(key).trim().is_empty() {
                return Err(Error::Validation("请补全金财渠道和销售方信息".into()));
            }
        }
        if get("invoiceJcskAppSecret").len() != 16 {
            return Err(Error::Validation("金财密钥必须为 16 字节".into()));
        }
        let valid_url = reqwest::Url::parse(get("invoiceJcskBaseUrl")).is_ok_and(|url| {
            matches!(url.scheme(), "https" | "http")
                && url.has_host()
                && url.username().is_empty()
                && url.password().is_none()
                && url.query().is_none()
                && url.fragment().is_none()
        });
        if !valid_url {
            return Err(Error::Validation("接口地址格式不正确".into()));
        }
        let rate = get("invoiceTaxRate").parse::<rust_decimal::Decimal>();
        if !rate
            .is_ok_and(|r| (rust_decimal::Decimal::ZERO..=rust_decimal::Decimal::ONE).contains(&r))
        {
            return Err(Error::Validation("税率应在 0 到 1 之间".into()));
        }
    }
    Ok(())
}

impl ConfigBasicService {
    async fn invoice_values(&self) -> Result<Map<String, Value>> {
        let keys = [FLAGS, &[NODE, DAYS], TEXT].concat();
        let rows = self.repo().find_by_codes(&keys).await?;
        Ok(settings(&rows.into_iter().collect()))
    }

    pub async fn invoice_settings(&self) -> Result<Value> {
        Ok(public_settings(self.invoice_values().await?))
    }

    pub async fn save_invoice_settings(&self, changes: &Map<String, Value>) -> Result<Value> {
        let mut data = self.invoice_values().await?;
        apply_changes(&mut data, changes)?;
        // 复用交易设置的事务写入、配置缓存和审计，未提交的凭据保持原值。
        let ep = find_endpoint("/setting/config/saveShopping")
            .ok_or_else(|| Error::Internal("缺少交易设置规格".into()))?;
        self.save(ep, changes).await?;
        Ok(public_settings(data))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn invoice_projection_hides_credentials_and_other_settings() {
        let rows = HashMap::from([
            ("invoiceJcskPassword".into(), "private".into()),
            ("invoiceJcskAppSecret".into(), "1234567890123456".into()),
            ("returnMobile".into(), "private".into()),
        ]);
        let view = public_settings(settings(&rows));
        assert_eq!(view[NODE], 3);
        assert_eq!(view[DAYS], 0);
        assert_eq!(view["canInvoice"], 1);
        assert_eq!(view["invoiceJcskPasswordConfigured"], true);
        assert_eq!(view["invoiceJcskAppSecretConfigured"], true);
        assert!(view.get("returnMobile").is_none());
        for &key in SECRETS {
            assert!(view.get(key).is_none());
        }
    }

    #[test]
    fn automatic_invoice_reuses_stored_credentials() {
        let mut data = settings(&HashMap::new());
        for &key in TEXT {
            data.insert(key.into(), Value::from("sample"));
        }
        data.insert("invoiceJcskBaseUrl".into(), json!("https://example.com"));
        data.insert("invoiceTaxRate".into(), json!("0"));
        data.insert("invoiceJcskAppSecret".into(), json!("1234567890123456"));
        apply_changes(
            &mut data,
            json!({"invoiceAutoEnabled":1}).as_object().unwrap(),
        )
        .unwrap();
        for invalid in [
            json!({"invoiceJcskAppSecret":"short"}),
            json!({"invoiceTaxRate":"13"}),
            json!({"invoiceJcskBaseUrl":"https://example.com/?token=x"}),
        ] {
            assert!(apply_changes(&mut data.clone(), invalid.as_object().unwrap()).is_err());
        }
        assert_eq!(
            public_settings(data)["invoiceJcskAppSecretConfigured"],
            true
        );
    }

    #[test]
    fn invoice_changes_are_scoped_and_validated() {
        let mut data = settings(&HashMap::new());
        for invalid in [
            json!({"returnMobile":"x"}),
            json!({"invoiceApplyNode":4}),
            json!({"invoiceApplyDeadlineDays":-1}),
            json!({"invoiceAutoEnabled":1}),
        ] {
            assert!(apply_changes(&mut data.clone(), invalid.as_object().unwrap()).is_err());
        }
        apply_changes(
            &mut data,
            json!({"invoiceAdded":0,"invoiceApplyNode":0})
                .as_object()
                .unwrap(),
        )
        .unwrap();
        assert_eq!(data["invoiceAdded"], 0);
        assert_eq!(data[NODE], 0);
        let ep = find_endpoint("/setting/config/saveShopping").unwrap();
        for key in data.keys() {
            assert!(ep.fields.iter().any(|field| field.field == key));
        }
    }
}
