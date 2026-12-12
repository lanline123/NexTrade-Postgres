-- 同城起送价计算口径配置种子（原版 v5.8.63
-- intraCityMinOrderAmountBasis，我方补齐）。
-- 1=券后金额 2=商品原价（原版两档）；我方增 3=活动价、优惠券
-- 抵扣前（补齐前现行固定口径）并以 3 为种子默认值，存量下单
-- 门槛不变。代码侧配置缺失/非法同样回落 3，本种子仅为后台
-- 可见性与原版逐字段存储口径对齐，非功能前置。
-- 幂等：已存在同 biz_code 行（含管理员已改值）不覆盖。
INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name, update_time, update_by_id, update_by_name, is_del)
SELECT 'intraCityMinOrderAmountBasis', '3', CAST(EXTRACT(EPOCH FROM now()) * 1000 AS bigint), 0, 'system', CAST(EXTRACT(EPOCH FROM now()) * 1000 AS bigint), 0, 'system', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'intraCityMinOrderAmountBasis' AND is_del = 0);
