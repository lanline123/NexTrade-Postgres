-- 定金支付时段仅限制新订单，不改变已付定金订单的尾款时间。
ALTER TABLE product_presale ADD COLUMN IF NOT EXISTS deposit_start_time integer;
ALTER TABLE product_presale ADD COLUMN IF NOT EXISTS deposit_end_time integer;
