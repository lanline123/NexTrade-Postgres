-- 微信小程序发货信息录入上报账本（R4，用户 2026-12-13 令解决；
-- 原版有·v6.0.1 OrderWechatShippingReport 对位）。
-- 迁移编号 072 为占位，合并时按队列重编（FIX 波次 072 起，须顺延）。
-- 部署顺序：先执行本 SQL 再发后端（上报链读写本表；表不存在时
-- 上报失败只记日志不阻塞发货，但补偿任务会退避转死信）。
-- 幂等：IF NOT EXISTS，可重复执行。
BEGIN;

CREATE TABLE IF NOT EXISTS order_wechat_shipping_report (
    id                bigserial PRIMARY KEY,
    pay_sn            varchar(64)  NOT NULL DEFAULT '',  -- 支付单号（上报单位）
    status            integer      NOT NULL DEFAULT 0,   -- 0待上报 1已上报 2明确失败 3第二次待核对 4第二次发送中 5首次发送中 6首次待核对
    upload_count      integer      NOT NULL DEFAULT 0,   -- 成功上报次数（上限 2）
    claim_token       varchar(64)  NOT NULL DEFAULT '',  -- 发送认领令牌
    claim_expire      bigint       NOT NULL DEFAULT 0,   -- 认领过期时间（epoch 秒）
    last_request_hash varchar(64)  NOT NULL DEFAULT '',  -- 最近发送计划摘要（发送前记录，超时核对/幂等判定）
    last_error        varchar(500) NOT NULL DEFAULT '',  -- 最近失败原因
    add_time          bigint       NOT NULL DEFAULT 0,
    update_time       bigint       NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_wechat_shipping_report_pay_sn
    ON order_wechat_shipping_report (pay_sn);

COMMIT;
