use nextrade_core::models::catalog::e_card_group::ECardGroupListQuery;
use nextrade_infrastructure::db::repo::catalog::e_card_group::ECardGroupRepository;

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL (PostgreSQL)"]
async fn inventory_is_scoped_deduplicated_and_counted_before_paging() {
    let pool = sqlx::postgres::PgPoolOptions::new()
        .max_connections(1)
        .connect(&std::env::var("TEST_DATABASE_URL").unwrap())
        .await
        .unwrap();
    sqlx::raw_sql(
        "CREATE TEMP TABLE e_card_group(group_id int, group_name text, is_use int, remark text,
             add_time bigint, up_time int, link_url text, shop_id int);
         CREATE TEMP TABLE product(product_id int, product_name text, card_group_id int,
             shop_id int, is_delete int, product_type int);
         CREATE TEMP TABLE product_sku(product_id int, card_group_id int);
         CREATE TEMP TABLE product_source_binding(product_id int, upstream_product_id int, enabled int);
         CREATE TEMP TABLE e_card(group_id int, is_use int);
         CREATE TEMP TABLE e_card_link_delivery(group_id int);
         INSERT INTO e_card_group VALUES
             (5,'annual',1,NULL,0,0,NULL,0), (4,'monthly',1,NULL,0,0,NULL,0),
             (3,'guide',1,NULL,0,0,'secret',0), (2,'unused',1,NULL,0,0,NULL,0),
             (1,'other',1,NULL,0,0,NULL,1);
         INSERT INTO product VALUES
             (15,'VIP',5,0,0,3), (16,'family',0,0,0,3), (17,'coffee',0,0,0,3),
             (18,'other',5,1,0,3), (19,'deleted',5,0,1,3);
         INSERT INTO product_sku VALUES (15,5),(16,5),(16,5);
         INSERT INTO product_source_binding VALUES (17,-4,1),(15,-5,1),(16,-2,0);
         INSERT INTO e_card VALUES (5,1),(4,1),(4,0),(4,0);
         INSERT INTO e_card_link_delivery VALUES (3),(3);",
    )
    .execute(&pool)
    .await
    .unwrap();
    let repo = ECardGroupRepository::new(pool.clone());
    let mut q = ECardGroupListQuery {
        stock_filter: Some("empty".into()),
        size: Some(1),
        ..Default::default()
    };
    let page = repo.inventory(&q, 0).await.unwrap();
    assert_eq!(page["total"], 2);
    assert_eq!(page["records"].as_array().unwrap().len(), 1);
    assert_eq!(page["records"][0]["products"].as_array().unwrap().len(), 2);
    assert_eq!(page["summary"], serde_json::json!({
        "all": 4, "available": 1, "empty": 2, "unbound": 2, "fixed": 1, "affected": 2
    }));
    q.stock_filter = Some("fixed".into());
    let fixed = repo.inventory(&q, 0).await.unwrap();
    assert_eq!(fixed["records"][0]["used"], 2);
    assert!(fixed["records"][0]["remaining"].is_null());
    assert!(!fixed.to_string().contains("secret"));
    sqlx::query("INSERT INTO e_card VALUES (5,0)").execute(&pool).await.unwrap();
    q.stock_filter = Some("available".into());
    q.keyword = Some("family".into());
    let stocked = repo.inventory(&q, 0).await.unwrap();
    assert_eq!(stocked["records"][0]["remaining"], 1);
    assert_eq!(stocked["records"][0]["cardTotal"], 2);
    assert_eq!(stocked["summary"]["empty"], 0);
}
