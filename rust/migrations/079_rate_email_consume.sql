-- 分账费率 + serviceEmail 接消费（R10，用户 2026-12-13 裁定整组接消费）。
-- 迁移编号占位 0XX，合并时顺延重编；部署顺序：先本迁移、后后端。
--
-- 背景：6 个费率字段此前保存落库但后端零消费（record_rate 无人写，
-- 结算服务费恒 0）。种子默认值 storeGeneralServiceFeeRate /
-- storeWithdrawalFeeRate / supplierGeneralServiceFeeRate /
-- supplierWithdrawalFeeRate = '10'（v6 pure/demo 种子同值）。
-- 后端接消费后若不清零，上线即按 10% 扣平台服务费与提现手续费，
-- 属资金突变。故本迁移将 6 个费率统一清零，等值现行资金行为；
-- 平台须在分账设置中按真实费率重新填写，填写后新订单/新提现
-- 申请即按新费率快照扣费（存量订单/提现单不回溯）。
--
-- 注意：若运营此前已在后台填过真实费率（此前不生效），本迁移会
-- 一并清零，部署后需重新填写。部署前请先导出这 6 个 config 值
-- 留档核对。
UPDATE config
SET biz_val = '0'
WHERE is_del = 0 AND biz_code IN (
    'storeGeneralServiceFeeRate',
    'storeWithdrawalFeeRate',
    'storefrontGeneralServiceFeeRate',
    'storefrontWithdrawalFeeRate',
    'supplierGeneralServiceFeeRate',
    'supplierWithdrawalFeeRate'
);
