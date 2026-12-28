use super::ECardRepository;
use crate::db::repo::catalog::{
    e_card_group::{ECardGroupInsert, ECardGroupRepository},
    upstream_source::UpstreamSourceRepository,
};
use nextrade_core::models::catalog::upstream_source::UpstreamOrderLog;
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};

#[tokio::test]
#[ignore = "requires ECARD_TEST_URL pointing to a disposable PostgreSQL database"]
async fn link_delivery_and_history() {
    let schema = format!("ecard_test_{}", std::process::id());
    let options: PgConnectOptions = std::env::var("ECARD_TEST_URL").unwrap().parse().unwrap();
    let pool = PgPoolOptions::new()
        .connect_with(options.options([("search_path", &schema)]))
        .await
        .unwrap();
    sqlx::query(&format!("CREATE SCHEMA {schema}"))
        .execute(&pool)
        .await
        .unwrap();
    sqlx::raw_sql("
        CREATE TABLE e_card_group(group_id serial primary key, shop_id int, group_name text,
            is_use int, remark text, add_time int, up_time int);
        CREATE TABLE e_card(card_id int primary key, group_id int, is_use int, card_number text,
            card_pwd text, order_id int, order_item_id int, up_time int);
        CREATE TABLE order_item(item_id int primary key, order_id int, shop_id int, product_type int);
        CREATE TABLE upstream_order_log(id int, status text, update_time bigint);
        INSERT INTO order_item SELECT n,n,7,3 FROM generate_series(1,6) n;
        INSERT INTO upstream_order_log VALUES (2,'purchasing');
    ").execute(&pool).await.unwrap();
    let migration = include_str!("../../../../../../../migrations/098_ecard_fixed_link.sql");
    for _ in 0..2 {
        sqlx::raw_sql(migration).execute(&pool).await.unwrap();
    }

    let groups = ECardGroupRepository::new(pool.clone());
    let cards = ECardRepository::new(pool.clone());
    let sources = UpstreamSourceRepository::new(pool.clone());
    let a = "https://example.org/a";
    let b = "https://example.org/b";
    let c = "https://example.org/c";
    let group = ECardGroupInsert {
        shop_id: 7,
        group_name: "link".into(),
        is_use: 1,
        link_url: Some(a.into()),
        ..Default::default()
    };
    let id = groups.insert(&group).await.unwrap();
    assert!(groups.require_code_group(id).await.is_err());
    let other = groups
        .insert(&ECardGroupInsert {
            group_name: "other".into(),
            ..group.clone()
        })
        .await
        .unwrap();
    let codes = groups
        .insert(&ECardGroupInsert {
            link_url: None,
            group_name: "codes".into(),
            ..group
        })
        .await
        .unwrap();
    let first = cards
        .allocate_cards_to_order_item(id, 1, 1, 3)
        .await
        .unwrap();
    assert_eq!(first.len(), 1);
    assert_eq!(serde_json::json!(first)[0]["linkUrl"], a);
    groups
        .update(id, "link", None, 1, Some(b), false)
        .await
        .unwrap();
    let retry = cards
        .allocate_cards_to_order_item(id, 1, 1, 3)
        .await
        .unwrap();
    assert_eq!(retry[0].link_url.as_deref(), Some(a));
    let log = UpstreamOrderLog {
        id: 2,
        local_order_id: 2,
        order_item_id: 2,
        quantity: 2,
        ..Default::default()
    };
    assert!(sources.deliver_local(&log, id, 10).await.unwrap());
    assert_eq!(
        cards.find_by_order_item_id(2).await.unwrap()[0]
            .link_url
            .as_deref(),
        Some(b)
    );
    cards
        .allocate_cards_to_order_item(other, 3, 3, 1)
        .await
        .unwrap();
    // 发货事务尚未提交时开始换链，提交后同步必须包括这笔订单。
    let mut tx = pool.begin().await.unwrap();
    ECardRepository::allocate_in_tx(&mut tx, id, 4, 4, 1)
        .await
        .unwrap()
        .unwrap();
    let sync = groups.update(id, "link", None, 2, Some(c), true);
    let commit = async {
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        tx.commit().await.unwrap();
    };
    let (result, _) = tokio::join!(sync, commit);
    result.unwrap();
    for item in [1, 2, 4] {
        let rows = cards.find_by_order_item_id(item).await.unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].link_url.as_deref(), Some(c));
    }
    assert_eq!(
        cards.find_by_order_item_id(3).await.unwrap()[0]
            .link_url
            .as_deref(),
        Some(a)
    );
    let stock: i64 = sqlx::query_scalar("SELECT stock FROM e_card_group_stock WHERE group_id=$1")
        .bind(id)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(stock, 999_999);

    sqlx::query("INSERT INTO e_card VALUES(1,$1,0,'number','pwd',0,0,0)")
        .bind(codes)
        .execute(&pool)
        .await
        .unwrap();
    assert!(groups
        .update(codes, "codes", None, 3, Some(b), true)
        .await
        .is_err());
    assert!(cards
        .allocate_cards_to_order_item(codes, 5, 5, 2)
        .await
        .is_err());
    let row = cards
        .allocate_cards_to_order_item(codes, 5, 5, 1)
        .await
        .unwrap();
    assert_eq!(serde_json::json!(row)[0]["cardPwd"], "pwd");
    assert!(serde_json::json!(row)[0].get("linkUrl").is_none());
    // 履约日志已结束时，不应留下未提交的链接。
    let stale = UpstreamOrderLog {
        local_order_id: 6,
        order_item_id: 6,
        ..log
    };
    assert!(sources.deliver_local(&stale, id, 12).await.is_err());
    assert!(cards.find_by_order_item_id(6).await.unwrap().is_empty());
    sqlx::query(&format!("DROP SCHEMA {schema} CASCADE"))
        .execute(&pool)
        .await
        .unwrap();
}
