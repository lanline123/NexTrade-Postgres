-- 按订单所属店铺/门店发商家短信（原版有·v5.8.67，v6 迁移
-- V20261202_1138__v5_8_67_shop_sms_mobile 对位）。
--
-- 迁移 053（能力批 C2 合并统一编号）。
-- 幂等：全部 IF NOT EXISTS / 条件更新，可重复执行。
-- 部署顺序：先执行本 SQL 再发后端（Shop 实体 SELECT * 含新列）。

BEGIN;

-- 店铺/门店商家短信号码（门店不回退所属店铺，空则不接收）。
ALTER TABLE shop ADD COLUMN IF NOT EXISTS sms_mobile_area_code varchar(8) NOT NULL DEFAULT '';
COMMENT ON COLUMN shop.sms_mobile_area_code IS '商家短信号码区号（不带+，空或86为国内）';
ALTER TABLE shop ADD COLUMN IF NOT EXISTS sms_mobile varchar(32) NOT NULL DEFAULT '';
COMMENT ON COLUMN shop.sms_mobile IS '商家短信号码，空则不接收';

-- 会员支付完成商家短信模板编号更新（v6 同迁移：旧 SMS_129764381 →
-- SMS_512800048；仅当仍为旧值时更新，不覆盖后台已改的模板）。
UPDATE message_template SET template_id = 'SMS_512800048'
WHERE message_id = 6 AND type = 3 AND template_id = 'SMS_129764381';

-- 消息类型 5/6 与短信模板种子兜底（正常库已由 pure 种子带入；
-- 缺失时补齐，is_msg 默认 0 关闭，须后台「消息类型」开启后才发送）。
INSERT INTO message_type (message_id, name, describe, send_type, is_wechat, is_mini_program, is_message, is_msg, is_app, is_ding, add_time, is_wx_work, is_mail)
VALUES
    (5, '会员下单商家信息', '会员下单商家信息内容', 2, -1, -1, -1, 0, -1, 1, 0, 1, -1),
    (6, '会员支付完成商家信息', '会员支付完成商家信息内容', 2, -1, -1, -1, 0, -1, 1, 0, 1, -1)
ON CONFLICT (message_id) DO NOTHING;

INSERT INTO message_template (message_id, type, template_name, to_userid, template_id, template_num, content, content_oversea)
SELECT 5, 3, '会员下单商家短信', '', 'SMS_129764380', '', '有新的会员购物提醒，订单号${order}，订单额${fee}，请及时关注 ', NULL
WHERE NOT EXISTS (SELECT 1 FROM message_template WHERE message_id = 5 AND type = 3);

INSERT INTO message_template (message_id, type, template_name, to_userid, template_id, template_num, content, content_oversea)
SELECT 6, 3, '会员支付完成商家短信', '', 'SMS_512800048', '', '支付提醒，订单号${order}已经付款，订单额${fee}，提醒你及时发货 ', NULL
WHERE NOT EXISTS (SELECT 1 FROM message_template WHERE message_id = 6 AND type = 3);

-- 短信发送记录表兜底（正常库已存在；商家短信结果落此表可查）。
CREATE TABLE IF NOT EXISTS sms_log (
    sms_id        serial PRIMARY KEY,
    user_id       integer      NOT NULL DEFAULT 0,
    mobile        varchar(32)  NOT NULL DEFAULT '',
    send_time     integer      NOT NULL DEFAULT 0,
    content       text         NOT NULL DEFAULT '',
    status        smallint     NOT NULL DEFAULT 0,
    batch_mobile  text         NOT NULL DEFAULT '',
    error_content varchar(255) NOT NULL DEFAULT ''
);

COMMIT;
