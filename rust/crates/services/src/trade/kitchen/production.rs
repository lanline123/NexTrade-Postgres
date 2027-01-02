use super::{conflict, db_error, KitchenService};
use nextrade_core::{Error, Result};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::{Postgres, Transaction};
use std::collections::{BTreeMap, BTreeSet};

type Tx<'a> = Transaction<'a, Postgres>;
const LINES: &str = include_str!("lines.sql");

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Query {
    pub shop_id: Option<i32>,
    pub product_id: Option<i32>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Recipe {
    pub sku_id: i32,
    pub grams: Option<i32>,
    #[serde(default)]
    pub station: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecipeEdit {
    pub product_id: i32,
    pub rows: Vec<Recipe>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Allocation {
    pub order_id: i32,
    pub item_id: i32,
    pub amount: i32,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Command {
    pub shop_id: i32,
    pub revision: i64,
    pub kind: String,
    #[serde(default)]
    pub lines: Vec<Allocation>,
    #[serde(default)]
    pub item_id: i32,
    #[serde(default)]
    pub amount: i32,
    #[serde(default)]
    pub order_id: i32,
    #[serde(default)]
    pub aftersale_id: i32,
    #[serde(default)]
    pub selected: Vec<i32>,
    #[serde(default)]
    pub keep: bool,
    #[serde(default)]
    pub reason: String,
    #[serde(default)]
    pub settings: Value,
}

pub(super) async fn lock_shop(tx: &mut Tx<'_>, shop: i32) -> Result<()> {
    sqlx::query("INSERT INTO kitchen_workspace(shop_id) VALUES ($1) ON CONFLICT DO NOTHING")
        .bind(shop)
        .execute(&mut **tx)
        .await
        .map_err(db_error)?;
    sqlx::query("SELECT shop_id FROM kitchen_workspace WHERE shop_id=$1 FOR UPDATE")
        .bind(shop)
        .execute(&mut **tx)
        .await
        .map_err(db_error)?;
    Ok(())
}
fn int(v: &Value) -> Result<i32> {
    v.as_i64()
        .and_then(|n| i32::try_from(n).ok())
        .ok_or_else(conflict)
}
fn sources(stock: &Value) -> Vec<i32> {
    stock
        .as_object()
        .into_iter()
        .flat_map(|m| m.values())
        .filter_map(|v| int(&v["itemId"]).ok())
        .collect()
}
fn change(stock: &mut Value, row: &Value, delta: i32, now: i64) -> Result<()> {
    let key = row["dish"].as_str().ok_or_else(conflict)?;
    let n = stock[key]["amount"].as_i64().unwrap_or(0) + i64::from(delta);
    if !(0..=999999).contains(&n) {
        return Err(Error::biz_msg("暂存数量不足或超出上限"));
    }
    if n == 0 {
        stock.as_object_mut().ok_or_else(conflict)?.remove(key);
    } else {
        let at = if delta > 0 {
            now
        } else {
            stock[key]["since"].as_i64().unwrap_or(now)
        };
        stock[key] = json!({"amount":n,"itemId":row["itemId"],"since":at});
    }
    Ok(())
}

impl KitchenService {
    pub async fn recipes(&self, scope: Option<i32>, product: i32) -> Result<Vec<Value>> {
        sqlx::query_scalar("SELECT jsonb_build_object('skuId',r.sku_id,'grams',r.grams,'station',r.station)
 FROM kitchen_recipe r JOIN product p USING(product_id) WHERE product_id=$1 AND ($2::int IS NULL OR p.shop_id=$2)")
 .bind(product).bind(scope).fetch_all(&self.repos.pool).await.map_err(db_error)
    }
    pub async fn save_recipes(&self, scope: Option<i32>, edit: RecipeEdit) -> Result<bool> {
        let mut tx = self.repos.pool.begin().await.map_err(db_error)?;
        let shop: i32 = sqlx::query_scalar(
            "SELECT shop_id FROM product WHERE product_id=$1 AND is_delete=0 FOR UPDATE",
        )
        .bind(edit.product_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db_error)?
        .ok_or_else(conflict)?;
        Self::ensure_shop_scope(scope, shop)?;
        for r in edit.rows {
            if r.grams.is_some_and(|g| !(1..=99999).contains(&g)) || r.station.chars().count() > 64
            {
                return Err(Error::biz_msg("请检查菜品净重或档口名称"));
            }
            let res=sqlx::query("INSERT INTO kitchen_recipe(product_id,sku_id,grams,station)
 SELECT $1,$2,$3,$4 WHERE $2=0 OR EXISTS(SELECT 1 FROM product_sku WHERE product_id=$1 AND sku_id=$2)
 ON CONFLICT(product_id,sku_id) DO UPDATE SET grams=excluded.grams,station=excluded.station")
 .bind(edit.product_id).bind(r.sku_id).bind(r.grams).bind(r.station.trim()).execute(&mut *tx).await.map_err(db_error)?;
            if res.rows_affected() != 1 {
                return Err(conflict());
            }
        }
        tx.commit().await.map_err(db_error)?;
        Ok(true)
    }

    pub async fn workspace(&self, scope: Option<i32>, requested: Option<i32>) -> Result<Value> {
        let mut tx = self.repos.pool.begin().await.map_err(db_error)?;
        sqlx::query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            .execute(&mut *tx)
            .await
            .map_err(db_error)?;
        let shops: Vec<i32> = if let Some(shop) = scope {
            vec![shop]
        } else {
            sqlx::query_scalar("SELECT shop_id FROM kitchen_workspace UNION SELECT shop_id FROM \"order\" o WHERE EXISTS(SELECT 1 FROM order_item i WHERE i.order_id=o.order_id AND i.is_dish) AND order_status=1 AND is_valid=1 AND is_del=0 ORDER BY 1").fetch_all(&mut *tx).await.map_err(db_error)?
        };
        let shop = scope
            .or(requested)
            .or_else(|| shops.first().copied())
            .unwrap_or(0);
        let state: Value =
            sqlx::query_scalar("SELECT to_jsonb(w) FROM kitchen_workspace w WHERE shop_id=$1")
                .bind(shop)
                .fetch_optional(&mut *tx)
                .await
                .map_err(db_error)?
                .unwrap_or_else(|| json!({"revision":0,"settings":{},"inventory":{}}));
        let lines: Vec<Value> = sqlx::query_scalar(LINES)
            .bind(shop)
            .bind(sources(&state["inventory"]))
            .fetch_all(&mut *tx)
            .await
            .map_err(db_error)?;
        let logs:Vec<Value>=sqlx::query_scalar("SELECT jsonb_build_object('text',summary,'worker',worker_name,'time',to_timestamp(created_at),'undoable',previous_state IS NOT NULL AND revision=$2) FROM kitchen_event WHERE shop_id=$1 ORDER BY revision DESC LIMIT 50")
 .bind(shop).bind(state["revision"].as_i64().unwrap_or(0)).fetch_all(&mut *tx).await.map_err(db_error)?;
        tx.commit().await.map_err(db_error)?;
        Ok(
            json!({"shopId":shop,"shops":shops,"lines":lines,"inventory":state["inventory"],"settings":state["settings"],"revision":state["revision"],"logs":logs}),
        )
    }
}
async fn snapshot(tx: &mut Tx<'_>, ids: &[i32], stock: &Value) -> Result<Value> {
    let rows:Vec<Value>=sqlx::query_scalar("SELECT jsonb_build_object('orderId',o.order_id,
 'status',coalesce(k.kitchen_status,0),'start',coalesce(k.start_time,0),'done',coalesce(k.done_time,0),
 'items',coalesce((SELECT jsonb_agg(to_jsonb(t)) FROM order_kitchen_item t WHERE t.order_id=o.order_id),'[]'::jsonb))
 FROM \"order\" o LEFT JOIN order_kitchen k USING(order_id) WHERE o.order_id=ANY($1)")
 .bind(ids).fetch_all(&mut **tx).await.map_err(db_error)?;
    Ok(json!({"orders":rows,"inventory":stock}))
}
async fn restore(tx: &mut Tx<'_>, state: &Value, now: i32) -> Result<()> {
    for o in state["orders"].as_array().ok_or_else(conflict)? {
        let id = int(&o["orderId"])?;
        sqlx::query("UPDATE order_kitchen SET kitchen_status=$2,start_time=$3,done_time=$4,update_time=$5 WHERE order_id=$1")
 .bind(id).bind(int(&o["status"])?).bind(int(&o["start"])?).bind(int(&o["done"])?).bind(now)
 .execute(&mut **tx).await.map_err(db_error)?;
        sqlx::query("DELETE FROM order_kitchen_item WHERE order_id=$1")
            .bind(id)
            .execute(&mut **tx)
            .await
            .map_err(db_error)?;
        sqlx::query("INSERT INTO order_kitchen_item SELECT * FROM jsonb_populate_recordset(NULL::order_kitchen_item,$1)")
 .bind(&o["items"]).execute(&mut **tx).await.map_err(db_error)?;
    }
    Ok(())
}

impl KitchenService {
    pub async fn operate(
        &self,
        scope: Option<i32>,
        uid: i32,
        name: &str,
        c: Command,
    ) -> Result<bool> {
        let shop = c.shop_id;
        Self::ensure_shop_scope(scope, shop)?;
        if shop < 0 || c.lines.len() > 2000 || c.reason.chars().count() > 200 {
            return Err(conflict());
        }
        let now = nextrade_common::utils::now_seconds() as i32;
        let mut tx = self.repos.pool.begin().await.map_err(db_error)?;
        lock_shop(&mut tx, shop).await?;
        let (rev, mut stock, mut settings): (i64, Value, Value) = sqlx::query_as(
            "SELECT revision,inventory,settings FROM kitchen_workspace WHERE shop_id=$1",
        )
        .bind(shop)
        .fetch_one(&mut *tx)
        .await
        .map_err(db_error)?;
        let cancelled = c.kind == "cancelled";
        if rev != c.revision && !cancelled {
            return Err(conflict());
        }
        if cancelled {
            let only_dishes: bool = sqlx::query_scalar(
                "SELECT coalesce(bool_and(is_dish), false) FROM order_item WHERE order_id=$1",
            )
            .bind(c.order_id)
            .fetch_one(&mut *tx)
            .await
            .map_err(db_error)?;
            if !only_dishes {
                return Err(Error::biz_msg("混合订单或非餐饮订单请在订单管理中处理"));
            }
        }
        if cancelled && c.aftersale_id > 0 {
            let pending=sqlx::query("INSERT INTO kitchen_cancel_pending(order_id,aftersale_id,shop_id,keep,worker_id,worker_name,reason)
 SELECT o.order_id,a.aftersale_id,o.shop_id,$4,$5,$6,$7 FROM \"order\" o JOIN aftersales a ON a.order_id=o.order_id
 WHERE o.shop_id=$1 AND o.order_id=$2 AND a.aftersale_id=$3 AND a.status NOT IN(3,7) AND o.order_status=1 AND o.shipping_status=0
 ON CONFLICT DO NOTHING")
 .bind(shop).bind(c.order_id).bind(c.aftersale_id).bind(c.keep).bind(uid).bind(name).bind(&c.reason).execute(&mut *tx).await.map_err(db_error)?;
            if pending.rows_affected() == 1 {
                sqlx::query("UPDATE kitchen_workspace SET revision=revision+1 WHERE shop_id=$1")
                    .bind(shop)
                    .execute(&mut *tx)
                    .await
                    .map_err(db_error)?;
                sqlx::query("INSERT INTO kitchen_event(shop_id,revision,worker_id,worker_name,summary) VALUES($1,$2,$3,$4,$5)")
 .bind(shop).bind(rev+1).bind(uid).bind(name).bind(format!("#{} 取消申请已提交，待退款审核",c.order_id)).execute(&mut *tx).await.map_err(db_error)?;
                tx.commit().await.map_err(db_error)?;
                return Ok(true);
            }
        }
        let mut orders: BTreeSet<i32> = c.lines.iter().map(|l| l.order_id).collect();
        let mut prior = None;
        if c.kind == "undo" {
            if settings["undo"] == false {
                return Err(conflict());
            }
            let saved:Value=sqlx::query_scalar("SELECT previous_state FROM kitchen_event WHERE shop_id=$1 AND revision=$2 AND previous_state IS NOT NULL")
 .bind(shop).bind(rev).fetch_optional(&mut *tx).await.map_err(db_error)?.ok_or_else(conflict)?;
            for o in saved["orders"].as_array().ok_or_else(conflict)? {
                orders.insert(int(&o["orderId"])?);
            }
            prior = Some(saved);
        }
        if c.kind == "back" || cancelled {
            orders.insert(c.order_id);
        }
        let ids: Vec<i32> = orders.into_iter().collect();
        let locked: Vec<i32> = sqlx::query_scalar(
            r#"SELECT order_id FROM "order" WHERE order_id=ANY($1) AND shop_id=$2
 AND EXISTS(SELECT 1 FROM order_item d WHERE d.order_id="order".order_id AND d.is_dish)
 AND order_status=$3 AND ($3=3 OR NOT EXISTS(SELECT 1 FROM kitchen_cancel_pending cp WHERE cp.order_id="order".order_id)) AND shipping_status=0 AND is_del=0 AND (is_valid=1 OR $3=3)
 AND (coalesce(parent_order_id,0)>0 OR coalesce(is_store_splited,0)=0) ORDER BY order_id FOR UPDATE"#,
        )
        .bind(&ids)
        .bind(shop)
        .bind(if cancelled { 3i32 } else { 1 })
        .fetch_all(&mut *tx)
        .await
        .map_err(db_error)?;
        if locked != ids {
            return Err(conflict());
        }
        let mut previous = None;
        let summary;
        if let Some(saved) = prior {
            restore(&mut tx, &saved, now).await?;
            stock = saved["inventory"].clone();
            summary = "撤销上次后厨操作".to_string();
        } else if c.kind == "settings" {
            if !c.settings.is_object()
                || c.settings.to_string().len() > 2048
                || ["match", "ship", "edit", "auto", "confirm", "undo", "stock"]
                    .iter()
                    .any(|k| !c.settings[*k].is_boolean())
                || !matches!(c.settings["policy"].as_i64(), Some(0..=2))
                || !matches!(c.settings["strategy"].as_i64(), Some(0..=4))
                || !c.settings["priority"].as_array().is_some_and(|p| {
                    p.len() == 3 && [0, 1, 2].iter().all(|n| p.contains(&json!(n)))
                })
            {
                return Err(conflict());
            }
            settings = c.settings;
            summary = "更新分配设置".to_string();
        } else {
            let mut refs = sources(&stock);
            if cancelled {
                let inserted=sqlx::query("INSERT INTO kitchen_cancelled(order_id,shop_id) VALUES($1,$2) ON CONFLICT DO NOTHING")
 .bind(c.order_id).bind(shop).execute(&mut *tx).await.map_err(db_error)?;
                if inserted.rows_affected() != 1 {
                    return Err(conflict());
                }
                sqlx::query("DELETE FROM kitchen_cancel_pending WHERE order_id=$1")
                    .bind(c.order_id)
                    .execute(&mut *tx)
                    .await
                    .map_err(db_error)?;
                let cancelled_ids: Vec<i32> =
                    sqlx::query_scalar("SELECT item_id FROM order_item WHERE order_id=$1 AND is_dish")
                        .bind(c.order_id)
                        .fetch_all(&mut *tx)
                        .await
                        .map_err(db_error)?;
                refs.extend(cancelled_ids);
            } else {
                previous = Some(snapshot(&mut tx, &ids, &stock).await?);
            }
            let data: Vec<Value> = sqlx::query_scalar(LINES)
                .bind(shop)
                .bind(refs)
                .fetch_all(&mut *tx)
                .await
                .map_err(db_error)?;
            let mut map = BTreeMap::new();
            for row in &data {
                map.insert(int(&row["itemId"])?, row);
            }
            if c.kind == "back" || cancelled {
                let rows: Vec<_> = data.iter().filter(|v| v["orderId"] == c.order_id).collect();
                let first = rows.first().ok_or_else(conflict)?;
                let status = int(&first["status"])?;
                if status == 0
                    || (!cancelled
                        && status == 2
                        && !rows
                            .iter()
                            .any(|r| c.selected.contains(&int(&r["itemId"]).unwrap_or(0))))
                {
                    return Err(conflict());
                }
                let mut returned = 0;
                for row in rows {
                    let item = int(&row["itemId"])?;
                    let reset = cancelled || status == 1 || c.selected.contains(&item);
                    let completed = int(&row["completed"])?;
                    if c.keep && row["batch"] == true && reset && completed > 0 {
                        change(&mut stock, row, completed, i64::from(now))?;
                        returned += completed;
                    }
                    if cancelled {
                        continue;
                    }
                    if status == 1 {
                        sqlx::query(
                            "DELETE FROM order_kitchen_item WHERE order_id=$1 AND item_id=$2",
                        )
                        .bind(c.order_id)
                        .bind(item)
                        .execute(&mut *tx)
                        .await
                        .map_err(db_error)?;
                    } else {
                        sqlx::query("INSERT INTO order_kitchen_item(order_id,item_id,worker_id,worker_name,completed) VALUES($1,$2,$3,$4,$5)
 ON CONFLICT(order_id,item_id) DO UPDATE SET completed=excluded.completed,previous_completed=excluded.completed,revision=order_kitchen_item.revision+1")
 .bind(c.order_id).bind(item).bind(uid).bind(name).bind(if reset{0}else{completed}).execute(&mut *tx).await.map_err(db_error)?;
                    }
                }
                if !cancelled {
                    sqlx::query("UPDATE order_kitchen SET kitchen_status=$2::int,done_time=0,start_time=CASE WHEN $2::int=0 THEN 0 ELSE start_time END,update_time=$3 WHERE order_id=$1")
 .bind(c.order_id).bind(status-1).bind(now).execute(&mut *tx).await.map_err(db_error)?;
                }
                summary = format!(
                    "#{} {} · 转存 {} 份 {}",
                    c.order_id,
                    if cancelled {
                        "已取消"
                    } else if status == 2 {
                        "退回制作中"
                    } else {
                        "退回待制作"
                    },
                    returned,
                    c.reason
                );
            } else {
                let source = map.get(&c.item_id).ok_or_else(conflict)?;
                // Single-order dishes may only report their own remaining quantity.
                if source["batch"] != true && !(c.kind == "batch" && c.lines.len() == 1
                    && c.lines[0].item_id == c.item_id && c.lines[0].amount == c.amount) {
                    return Err(conflict());
                }
                let mut seen = BTreeSet::new();
                let mut used = 0i32;
                for l in &c.lines {
                    let row = map.get(&l.item_id).ok_or_else(conflict)?;
                    if !seen.insert(l.item_id)
                        || row["orderId"] != l.order_id
                        || row["active"] != true
                        || (row["batch"] != true && l.item_id != c.item_id)
                        || row["dish"] != source["dish"]
                        || row["status"] == 2
                        || l.amount < 1
                        || l.amount > int(&row["quantity"])? - int(&row["completed"])?
                    {
                        return Err(conflict());
                    }
                    used = used.checked_add(l.amount).ok_or_else(conflict)?;
                    sqlx::query("INSERT INTO order_kitchen_item(order_id,item_id,worker_id,worker_name,completed,previous_completed)
 VALUES($1,$2,$3,$4,$5,$5) ON CONFLICT(order_id,item_id) DO UPDATE SET completed=order_kitchen_item.completed+$5,
 previous_completed=order_kitchen_item.completed+$5,revision=order_kitchen_item.revision+1")
 .bind(l.order_id).bind(l.item_id).bind(uid).bind(name).bind(l.amount).execute(&mut *tx).await.map_err(db_error)?;
                }
                let delta = match c.kind.as_str() {
                    "batch" if (1..=99999).contains(&c.amount) && used <= c.amount => {
                        c.amount - used
                    }
                    "reserve" if used > 0 => -used,
                    "adjust"
                        if used == 0 && c.amount != 0 && (-999999..=99999).contains(&c.amount) =>
                    {
                        c.amount
                    }
                    _ => return Err(conflict()),
                };
                if delta > 0 && settings["stock"] == false {
                    return Err(Error::biz_msg("成品暂存已关闭"));
                }
                if delta != 0 {
                    change(&mut stock, source, delta, i64::from(now))?;
                }
                for id in &ids {
                    sqlx::query("INSERT INTO order_kitchen(order_id,shop_id,kitchen_status,start_time,add_time,update_time)
 VALUES ($1,$2,1,$3,$3,$3) ON CONFLICT(order_id) DO UPDATE SET kitchen_status=1,
 start_time=coalesce(nullif(order_kitchen.start_time,0),$3),update_time=$3")
 .bind(id).bind(shop).bind(now).execute(&mut *tx).await.map_err(db_error)?;
                    if settings["ship"] == true {
                        sqlx::query("UPDATE order_kitchen SET kitchen_status=2,done_time=$2 WHERE order_id=$1 AND NOT EXISTS
 (SELECT 1 FROM order_item i LEFT JOIN order_kitchen_item k USING(order_id,item_id) WHERE i.order_id=$1 AND i.is_dish AND coalesce(k.completed,0)<i.quantity)")
 .bind(id).bind(now).execute(&mut *tx).await.map_err(db_error)?;
                    }
                }
                summary = format!(
                    "{} · 分配 {} 份 · 暂存 {:+} 份 {}",
                    source["name"].as_str().unwrap_or("菜品"),
                    used,
                    delta,
                    ids.iter()
                        .map(|n| format!("#{n}"))
                        .collect::<Vec<_>>()
                        .join(" ")
                );
            }
        }
        sqlx::query("UPDATE kitchen_workspace SET inventory=$2,settings=$3,revision=revision+1 WHERE shop_id=$1")
 .bind(shop).bind(stock).bind(settings).execute(&mut *tx).await.map_err(db_error)?;
        sqlx::query("UPDATE kitchen_event SET previous_state=NULL WHERE shop_id=$1 AND previous_state IS NOT NULL").bind(shop).execute(&mut *tx).await.map_err(db_error)?;
        sqlx::query("INSERT INTO kitchen_event(shop_id,revision,worker_id,worker_name,summary,previous_state) VALUES($1,$2,$3,$4,$5,$6)")
 .bind(shop).bind(rev+1).bind(uid).bind(name).bind(summary).bind(previous).execute(&mut *tx).await.map_err(db_error)?;
        tx.commit().await.map_err(db_error)?;
        Ok(true)
    }
}

// Match only new, unclaimed orders. Explicitly retained surplus is not immediately
// assigned back to the same orders after a manual allocation or rollback.
impl KitchenService {
    pub async fn match_stock(&self) -> Result<()> {
        sqlx::query("DELETE FROM kitchen_cancel_pending p USING aftersales a WHERE p.aftersale_id=a.aftersale_id AND a.status IN(3,7)")
 .execute(&self.repos.pool).await.map_err(db_error)?;
        let pending:Vec<(i32,i32,bool,i32,String,String)>=sqlx::query_as("SELECT p.order_id,p.shop_id,p.keep,p.worker_id,p.worker_name,p.reason FROM kitchen_cancel_pending p JOIN \"order\" o USING(order_id) WHERE o.order_status=3")
 .fetch_all(&self.repos.pool).await.map_err(db_error)?;
        for (order_id, shop, keep, uid, worker, reason) in pending {
            if let Err(e) = self
                .operate(
                    Some(shop),
                    uid,
                    &worker,
                    Command {
                        shop_id: shop,
                        order_id,
                        kind: "cancelled".into(),
                        keep,
                        reason,
                        ..Default::default()
                    },
                )
                .await
            {
                tracing::warn!(order_id, "后厨取消结算失败: {e}");
            }
        }
        let shops: Vec<i32> = sqlx::query_scalar(
            "SELECT shop_id FROM kitchen_workspace
          WHERE inventory <> '{}'::jsonb AND settings->'match' IS DISTINCT FROM 'false'::jsonb",
        )
        .fetch_all(&self.repos.pool)
        .await
        .map_err(db_error)?;
        for shop in shops {
            if let Err(e) = self.match_shop(shop).await {
                tracing::warn!(shop, "匹配后厨暂存失败: {e}");
            }
        }
        Ok(())
    }

    async fn match_shop(&self, shop: i32) -> Result<()> {
        let (mut revision, stock): (i64, Value) =
            sqlx::query_as("SELECT revision,inventory FROM kitchen_workspace WHERE shop_id=$1")
                .bind(shop)
                .fetch_one(&self.repos.pool)
                .await
                .map_err(db_error)?;
        let rows: Vec<Value> = sqlx::query_scalar(LINES)
            .bind(shop)
            .bind(Vec::<i32>::new())
            .fetch_all(&self.repos.pool)
            .await
            .map_err(db_error)?;
        for (key, entry) in stock.as_object().ok_or_else(conflict)? {
            let mut available = int(&entry["amount"])?;
            let mut lines = Vec::new();
            for row in &rows {
                if row["batch"] != true || row["dish"] != *key
                    || row["status"] != 0
                    || int(&row["paid"])? <= int(&entry["since"])?
                {
                    continue;
                }
                let amount = available.min(int(&row["quantity"])?);
                if amount <= 0 {
                    continue;
                }
                lines.push(Allocation {
                    order_id: int(&row["orderId"])?,
                    item_id: int(&row["itemId"])?,
                    amount,
                });
                available -= amount;
                if available == 0 || lines.len() == 2000 {
                    break;
                }
            }
            if lines.is_empty() {
                continue;
            }
            self.operate(
                Some(shop),
                0,
                "自动匹配",
                Command {
                    shop_id: shop,
                    revision,
                    kind: "reserve".into(),
                    item_id: int(&entry["itemId"])?,
                    lines,
                    ..Default::default()
                },
            )
            .await?;
            revision += 1;
        }
        Ok(())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn balance_cannot_be_overdrawn_or_mixed() {
        let rice = json!({"dish":"rice","itemId":18});
        let tea = json!({"dish":"tea","itemId":19});
        let mut inventory = json!({});
        change(&mut inventory, &rice, 3, 111).unwrap();
        assert!(change(&mut inventory, &tea, -1, 120).is_err());
        assert!(change(&mut inventory, &rice, -4, 120).is_err());
        change(&mut inventory, &rice, -1, 120).unwrap();
        assert_eq!(inventory["rice"]["amount"], 2);
        assert_eq!(inventory["rice"]["since"], 111);
        change(&mut inventory, &rice, -2, 121).unwrap();
        assert_eq!(inventory, json!({}));
    }
}
