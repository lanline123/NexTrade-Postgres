# deploy/pg 归档清单（2026-12-12 冻结）

本目录是双轨时代的日期增量轨道。**自 2026-12-12 起冻结：不再新增文件**，
新结构变更只走 `rust/migrations/` 编号单轨（规矩见该目录 README）。
存量 38 份文件保留原样作历史证据，不改名、不改内容（登记 sha 以文件名为键）；
其结构语句已全部拼入 `rust/deploy/pg-baseline/baseline.sql`，
种子/订正语句拼入 `seed.sql`，逐文件计数见 `pg-baseline/manifest.json`。

## 登记统一

- 执行事实源统一为 `sys_schema_migration`（文件名 + sha256 + applied_at 秒）。
- 本目录文件此前是否登记无强制机制；服务器恢复后逐份核对：
  已执行未登记的补登记（applied_by 注明补登依据，如文件头执行记录/对账 diff），
  未执行的排部署执行后登记，**不许把未执行登记成已执行**。
- `tools/hot-update/baseline_applied.txt` 中本目录文件目前全为注释候选，
  核对通过一份取消注释一份并注明核验日期/人。

## 存量分类（按文件头证据，2026-12-12 盘点）

### 已执行实证（文件头明示）
- `2026-11-09_schema_align.sql`（197 条，单事务；其中 24 条指向仓内未建表/列，
  拼装进基线附录，见 pg-baseline README 偏差 1/2）
- `2026-11-10_unique_keys.sql`（88 唯一键重建；7 条指向仓内未建表，进附录）

### 文件头标注「未执行」（7 份，部署清单必须带上）
- `2026-11-21_ai_guide.sql`、`2026-11-21_proxy_order_split.sql`、
  `2026-11-21_salesman_shop.sql`、`2026-11-21_shop_label.sql`、
  `2026-11-21_shop_mini_program.sql`、`2026-11-21_wholesale_shop_switch.sql`、
  `2026-12-10_refund_sn_unique.sql`（未执行则退款幂等兜底缺失）
- 注：标注时点之后可能已随部署执行，状态以对账 + 登记核对为准，不以本清单为准。

### 只读探针（不拼装、不登记）
- `2026-11-19_gallery_pic_thumb_probe.sql`、`2026-11-19_product_pic_large_probe.sql`

### 数据导入/订正（结构语句已拼入基线，数据语句在 seed.sql）
- 地区导入：`2026-11-21_region_country_import.sql`、`2026-11-21_region_state_import_1/2.sql`、
  `2026-11-21_region_level_fix.sql`、`2026-11-18_cross_border_us_ca_region.sql`
  （与 migrations 同名文件重复，种子拼装两份都在，靠 standard_code 判重幂等）
- 图片归一：`2026-11-19_gallery_pic_thumb_normalize.sql`、`2026-11-19_product_pic_large_normalize.sql`
  （存量订正，新装跳过）
- `2026-11-21_wallet_split.sql`（无结构变更，历史流水回标订正）

### 其余结构增量（执行状态未登记，待对账销账）
`2026-11-09_time_json_align`、`2026-11-10_ai_mcp`、`2026-11-10_p2_time_and_gin`、
`2026-11-10_shop_deposit_unique`、`2026-11-15_inquiry_flags`、
`2026-11-18_ad_campaign`、`2026-11-18_gift_card_issue`、`2026-11-18_product_clone`、
`2026-11-18_product_feed`、`2026-11-18_sku_default`、`2026-11-19_ai_assistant`、
`2026-11-20_hub_federation`、`2026-11-20_rider_mvp`、
`2026-11-21_hub_credential_access_key_dir`、`2026-11-21_recharge_gift`、
`2026-11-21_shop_membership`、`2026-12-09_sku_card_group`、
`2026-12-09_upstream_source`、`2026-12-10_pay_outbox_event`（均 .sql）。

其中 `2026-11-18_product_feed.sql` 与 `2026-11-20_hub_federation.sql`
在 migrations 有同批表重复定义（列集一致），拼装以本目录版先到为准；
去重不删文件（历史证据 + 登记键），新迁移不得再双写。
