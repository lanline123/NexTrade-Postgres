# DB4 金额与时间口径盘点

## 金额列（基线 decimal(*,2) 且精度<=10）

- 共 213 列：{'decimal(10,2) unsigned': 45, 'decimal(8,2) unsigned': 9, 'decimal(10,2)': 152, 'decimal(5,2)': 2, 'decimal(4,2)': 1, 'decimal(8,2)': 4}；本批扩容资金列 198 列 -> numeric(15,2)。
- 排除费率/折扣类 15 列（*_rate 等，精度语义不同，逐列核后再议）：category_service_fee_rule.service_fee_rate, order.discount_change_price, order.tax_rate_amount, product_wholesale_price.discount, profit_sharing_order.service_fee_rate, recharge_setting.discount_money, shop.fee_rate, shop.service_fee_rate, shop_withdraw.handling_rate, sub_merchant.max_split_ratio, user_recharge_order.discount_money, vendor.fee_rate, vendor.service_fee_rate, vendor_product_sku.sku_weight, vendor_withdraw.handling_rate
- 排除小精度 0 列（(5,2)/(4,2)，疑费率/折扣）：
- 代码侧：entities 全 Decimal（rust_decimal），扩容无类型改动；风险在分转整数处（services 内 to_i32 3 处/to_i64 4 处）与前端 JS number 精度（>2^53 分才爆，(15,2) 上限内元值 1e13 仍在 JS 安全整数内，展示层 toFixed 口径不变）。
- 分批执行：先主账（user/shop/vendor/order/paylog）后长尾；逐表 lock_timeout=3s，失败重试不阻塞业务；执行前预检核现类型。

## 时间列盘点

- 时间命名列共 477 个：{'int': 258, 'bigint': 167, 'datetime': 32, 'varchar(255)': 2, 'varchar(10)': 6, 'date': 4, 'varchar(64)': 1, 'varchar(12)': 2, 'varchar(32)': 2, 'varchar(100)': 1, 'varchar(20)': 2}（int/bigint epoch、datetime、varchar 日期混存，无 timestamptz）。
- 新规矩（进施工纪律）：新表新列时间统一 timestamptz（DEFAULT now()）或 bigint epoch 秒二选一并在列注释写明单位；禁 int epoch（2038）、禁 varchar 存日期、禁无时区 timestamp 新列；update_time 新表用触发器或代码统一写并在报告声明。
- 存量转换方案（只出方案不施工，待裁定）：① 先盘单位（秒/毫秒逐列核代码写入面）；② 双写期加 timestamptz 影子列+触发器同步；③ 读面切换后停旧列。风险：477 列全链读写面、哨兵 0 语义、时区口径（跨境展示）未定，估为独立项目，不与本批混做。

### varchar/datetime 时间列清单（优先核）
| 表 | 列 | 类型 |
|---|---|---|
| category_service_fee_rule | create_time | datetime |
| category_service_fee_rule | modify_time | datetime |
| category_service_fee_rule_category | create_time | datetime |
| category_service_fee_rule_category | modify_time | datetime |
| category_service_fee_rule_target | create_time | datetime |
| category_service_fee_rule_target | modify_time | datetime |
| gallery_pic | add_time | varchar(255) |
| lottery_user_stat | today_date | varchar(10) |
| merchant_application | audit_time | datetime |
| merchant_application | create_time | datetime |
| merchant_application | modify_time | datetime |
| merchant_application_media | create_time | datetime |
| merchant_application_media | expire_time | datetime |
| merchant_application_media | modify_time | datetime |
| merchant_application_media | next_retry_time | datetime |
| order | delivery_date | date |
| order_cycle | next_delivery_date | date |
| order_cycle_card_redeem | delivery_date | date |
| order_cycle_delivery | delivery_date | date |
| order_pickup_item | expect_pickup_time | varchar(64) |
| order_reservations | end_time | varchar(10) |
| order_reservations | reservation_date | varchar(12) |
| order_reservations | start_time | varchar(10) |
| product_cycle | order_cutoff_time | varchar(10) |
| product_cycle | validity_end_date | datetime |
| product_cycle | validity_start_date | datetime |
| product_reservation_stock | stock_date | varchar(12) |
| product_reservation_time | end_time | varchar(10) |
| product_reservation_time | start_time | varchar(10) |
| profit_sharing_order | create_time | datetime |
| profit_sharing_order | finish_time | datetime |
| profit_sharing_order | modify_time | datetime |
| profit_sharing_return_order | create_time | datetime |
| profit_sharing_return_order | modify_time | datetime |
| request_log | add_time | varchar(32) |
| shipping_tpl | shipping_time | varchar(255) |
| shop_kefu_config | kefu_time | varchar(100) |
| shop_meituan_delivery_config | establish_date | varchar(20) |
| shop_meituan_delivery_config | license_approval_date | varchar(20) |
| short_url | add_time | varchar(32) |
| sub_merchant | create_time | datetime |
| sub_merchant | modify_time | datetime |
| wechat_keyword_rule | created_at | datetime |
| wechat_keyword_rule | updated_at | datetime |
| wechat_live | create_time | datetime |
| wechat_live_goods | create_time | datetime |
| wechat_live_goods | update_time | datetime |
| wechat_live_room_goods | create_time | datetime |
| wechat_live_room_goods | update_time | datetime |
| wechat_menu | created_at | datetime |
| wechat_menu | published_at | datetime |
| wechat_menu | updated_at | datetime |
