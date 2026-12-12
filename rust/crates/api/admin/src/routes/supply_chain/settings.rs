//! TD-003 拆分：supply_chain 子模块 —— 采购设置。

use axum::{
    extract::{Query, State}, Json,
};
use serde_json::{json, Value};
use nextrade_security::web::{ok, ApiResult};

use crate::AdminState;

use super::common::*;

// ————————————————— setting —————————————————
pub(super) async fn setting_detail(
    State(state): State<AdminState>,
    Query(q): Query<Pg>,
) -> ApiResult<Value> {
    // 按组织解析（组织行优先、平台行兜底，与 load_allow_over_receive /
    // 调度器自动结束同一口径）：历史实现不读入参、无 shop 过滤取全表
    // 最新一行，多组织保存过设置后设置页会串显他组织的值。生效行来自
    // 平台兜底时回 inherited=true（前端设置页契约），并补驼峰别名键。
    let shop_id = q.shop_id.unwrap_or(0);
    for sid in [shop_id, 0] {
        let row = sqlx::query(
            "SELECT * FROM purchase_setting WHERE shop_id=$1 AND is_del=0 ORDER BY id DESC LIMIT 1",
        )
        .bind(sid)
        .fetch_optional(&state.repos.pool)
        .await
        .map_err(db)?;
        if let Some(row) = row {
            let mut v = row_to_json(&row);
            if let Some(obj) = v.as_object_mut() {
                let auto_days = obj
                    .get("auto_finish_days")
                    .cloned()
                    .unwrap_or(Value::Null);
                let over = obj
                    .get("allow_over_receive")
                    .cloned()
                    .unwrap_or(Value::Null);
                obj.insert("autoFinishDays".into(), auto_days);
                obj.insert("allowOverReceive".into(), over);
                obj.insert("inherited".into(), json!(sid != shop_id));
            }
            return ok(v);
        }
    }
    ok(Value::Null)
}
pub(super) async fn setting_save(State(state): State<AdminState>, Json(body): Json<Value>) -> ApiResult<()> {
    let now = nextrade_common::utils::now_seconds() as i64;
    // 字段口径：显式传 null = 清空为「继承」（两列可空、NULL 即继承，
    // 与 load_allow_over_receive / 调度器解析一致；前端继承态正是发
    // null）；字段缺省沿用历史默认 0。历史实现对 null 一律落 0，
    // 「继承」会被静默写成「组织级关闭/0 天」，与解析口径脱节。
    let auto_days: Option<i32> = match body.get("autoFinishDays") {
        Some(Value::Null) => None,
        Some(v) => Some(v.as_i64().unwrap_or(0) as i32),
        None => Some(0),
    };
    let allow_over: Option<i32> = match body.get("allowOverReceive") {
        Some(Value::Null) => None,
        Some(v) => Some(v.as_i64().unwrap_or(0) as i32),
        None => Some(0),
    };
    let shop_id = body.get("shopId").and_then(Value::as_i64).unwrap_or(0) as i32;
    sqlx::query("INSERT INTO purchase_setting(shop_id,auto_finish_days,allow_over_receive,create_time,update_time) VALUES($1,$2,$3,$4,$5) ON CONFLICT (shop_id) DO UPDATE SET auto_finish_days=EXCLUDED.auto_finish_days,allow_over_receive=EXCLUDED.allow_over_receive,update_time=EXCLUDED.update_time")
        .bind(shop_id)
        .bind(auto_days)
        .bind(allow_over)
        .bind(now).bind(now)
        .execute(&state.repos.pool).await.map_err(db)?;
    nextrade_services::identity::admin_log::record_config_save_best_effort(
        &state.repos,
        if shop_id > 0 { "shop" } else { "admin" },
        shop_id,
        "保存采购设置",
        "purchaseSetting",
        &["autoFinishDays".to_string(), "allowOverReceive".to_string()],
    )
    .await;
    ok(())
}
