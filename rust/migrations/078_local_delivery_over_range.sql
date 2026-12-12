-- 同城配送半径下单硬拦截开关（我方新增，用户 2026-12-13
-- 裁定收紧；v6 下单不拦截半径、仅展示与距离溢价）。
-- 迁移占位 0XX：合并时顺延 FIX/R 波次之后统一重编。
-- 口径：allow_over_range_delivery 默认 0 = 超半径下单拦截
-- （存量店铺即刻按已配半径拦截可证超距单）；商家在同城配送
-- 设置开「超距也接」置 1 后超距放行。无定位/无半径配置
-- 不拦截（后端判定口径，见 local_delivery::radius_guard_rejects）。
-- 部署顺序：本迁移必须先于新二进制执行（新版读写新列）。
-- 注意：迁移执行器按分号逐条执行且会剥离注释行，语句内勿写分号。

ALTER TABLE shop_local_delivery_config ADD COLUMN IF NOT EXISTS allow_over_range_delivery INT NOT NULL DEFAULT 0;

COMMENT ON COLUMN shop_local_delivery_config.allow_over_range_delivery IS
    '超距也接开关（我方新增）：0=超配送半径下单拦截（默认），1=超距放行';
