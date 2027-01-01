use super::*;
use crate::catalog::product_manage_extra::ProductManageExtraService;
use nextrade_core::models::catalog::product_manage_extra::ProductBatchOperationDTO;

#[tokio::test]
#[ignore = "requires ECARD_TEST_URL pointing to disposable PostgreSQL"]
async fn fixed_content_binding() {
    use sqlx::postgres::PgPoolOptions;
    let pool = PgPoolOptions::new()
        .max_connections(1)
        .connect(&std::env::var("ECARD_TEST_URL").unwrap())
        .await
        .unwrap();
    sqlx::raw_sql("CREATE TEMP TABLE init_session(id int); SET search_path TO pg_temp;")
        .execute(&pool)
        .await
        .unwrap();
    let baseline =
        include_str!("../../../../../deploy/pg-baseline/baseline.sql").replace("\r\n", "\n");
    for table in [
        "product",
        "product_sku",
        "e_card_group",
        "e_card",
        "product_source_binding",
    ] {
        let key = if table == "product_source_binding" {
            table.to_owned()
        } else {
            format!("\"{table}\"")
        };
        let prefix = format!("CREATE TABLE IF NOT EXISTS {key} (");
        let columns = baseline
            .split_once(&prefix)
            .unwrap()
            .1
            .split_once("\n);")
            .unwrap()
            .0;
        sqlx::raw_sql(&format!("{prefix}{columns}\n);"))
            .execute(&pool)
            .await
            .unwrap();
    }
    sqlx::raw_sql(include_str!(
        "../../../../../migrations/092_upstream_source_tables.sql"
    ))
    .execute(&pool)
    .await
    .unwrap();
    sqlx::raw_sql(include_str!(
        "../../../../../migrations/098_ecard_fixed_link.sql"
    ))
    .execute(&pool)
    .await
    .unwrap();
    sqlx::raw_sql("INSERT INTO product(product_id, product_type, shop_id, product_status) VALUES (2194,3,7,0),(2195,3,7,0);
        INSERT INTO product_sku(product_id, sku_id, sku_value) VALUES (2194,12,'1个月');
        INSERT INTO e_card_group(group_id, group_name, shop_id, is_use, link_url)
            VALUES (23,'会员',7,1,'兑换说明'), (24,'其他店铺',8,1,'其他内容');").execute(&pool).await.unwrap();
    let service = UpstreamSourceService::new(Arc::new(Repositories::new(pool.clone())));
    let mut dto = BindingSaveDTO {
        product_id: 2194,
        sku_id: Some(12),
        scope: Some("sku".into()),
        local_group_id: Some(23),
        display_name: "1个月".into(),
        enabled: Some(true),
        sale_price: Decimal::ONE,
        fulfillment_type: FULFILL_STOCK.into(),
        ..Default::default()
    };
    let id = service.save_binding(&dto).await.unwrap();
    assert!(service
        .save_binding(&dto)
        .await
        .unwrap_err()
        .to_string()
        .contains("该规格已添加此来源"));
    dto.id = Some(id);
    dto.sale_price = Decimal::from(2);
    assert_eq!(service.save_binding(&dto).await.unwrap(), id);
    let bindings = service.list_bindings(2194).await.unwrap();
    assert_eq!(bindings.len(), 1);
    assert_eq!(bindings[0].local_group_id, Some(23));
    assert_eq!(bindings[0].sale_price, dto.sale_price);
    let stock: (i32, i32) = sqlx::query_as(
        "SELECT p.product_stock,s.sku_stock FROM product p
        JOIN product_sku s USING(product_id) WHERE s.sku_id=12",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(stock, (999999, 999999));
    assert_eq!(service.effective_card_group(2194, 12).await.unwrap(), 0);
    let admin = ProductManageExtraService::new(service.repos.clone());
    admin
        .batch(&ProductBatchOperationDTO {
            ids: vec![2194],
            type_: "up".into(),
        })
        .await
        .unwrap();
    let status: i16 =
        sqlx::query_scalar("SELECT product_status FROM product WHERE product_id=2194")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(status, 1);
    use nextrade_core::models::catalog::product_manage_extra::ProductUpdateFieldDTO;
    for (input, expected) in [(serde_json::json!(0), 0_i16), (serde_json::json!("1"), 1)] {
        admin.update_field(&ProductUpdateFieldDTO {
            id: 2194, field: "productStatus".into(), val: input,
        }).await.unwrap();
        let actual: i16 = sqlx::query_scalar("SELECT product_status FROM product WHERE product_id=2194")
            .fetch_one(&pool).await.unwrap();
        assert_eq!(actual, expected);
    }
    assert!(admin.update_field(&ProductUpdateFieldDTO {
        id: 2194, field: "productStatus".into(), val: serde_json::json!(2),
    }).await.is_err());
    admin.batch(&ProductBatchOperationDTO {ids: vec![2194], type_: "down".into()}).await.unwrap();
    let down: i16 = sqlx::query_scalar("SELECT product_status FROM product WHERE product_id=2194")
        .fetch_one(&pool).await.unwrap();
    assert_eq!(down, 0);

    let mut default_source = BindingSaveDTO {
        id: None,
        product_id: 2195,
        sku_id: None,
        scope: Some("product".into()),
        local_group_id: Some(24),
        ..dto.clone()
    };
    assert!(service
        .save_binding(&default_source)
        .await
        .unwrap_err()
        .to_string()
        .contains("卡券组不可用"));
    default_source.local_group_id = Some(23);
    service.save_binding(&default_source).await.unwrap();
    assert_eq!(service.list_bindings(2195).await.unwrap()[0].sku_id, 0);
    sqlx::raw_sql(
        "ALTER TABLE product_source_binding ALTER COLUMN add_time TYPE bigint,
        ALTER COLUMN update_time TYPE bigint;
        UPDATE product SET card_group_id=9 WHERE product_id=2194;",
    )
    .execute(&pool)
    .await
    .unwrap();
    assert_eq!(service.list_bindings(2194).await.unwrap().len(), 1);
    assert!(service
        .save_binding(&dto)
        .await
        .unwrap_err()
        .to_string()
        .contains(MSG_CARD_BINDING_CONFLICT_SKU));
}
