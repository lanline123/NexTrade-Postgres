-- 顺丰同城配送呼叫骑手（carrier_type=3）渠道座位。
-- 来源：原版有 v5.8.67（v6 迁移 V20261202_1139__v5_8_67_sf_delivery 对位移植，
-- 字段照原迁移；类型按本仓约定适配：shop_id/时间戳 integer、开关 smallint→integer）。
-- 057（合并时统一编号，055-062 顺延）。
-- 可重复执行（IF NOT EXISTS / 种子 NOT EXISTS 守卫）。

CREATE TABLE IF NOT EXISTS shop_sf_delivery_config (
  shop_sf_delivery_config_id BIGSERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 0,
  sf_shop_id VARCHAR(64),
  sf_shop_name VARCHAR(128),
  sf_shop_type INTEGER,
  product_type INTEGER,
  bind_status INTEGER NOT NULL DEFAULT 0,
  bind_remark VARCHAR(255),
  bind_time BIGINT,
  out_shop_id VARCHAR(64),
  submitted_shop_name VARCHAR(128),
  submitted_city_name VARCHAR(32),
  submitted_address VARCHAR(255),
  submitted_longitude VARCHAR(32),
  submitted_latitude VARCHAR(32),
  submitted_contact_name VARCHAR(64),
  submitted_contact_phone VARCHAR(32),
  change_status INTEGER NOT NULL DEFAULT 0,
  change_time BIGINT,
  change_payload VARCHAR(1024),
  create_time BIGINT NOT NULL DEFAULT 0,
  update_time BIGINT NOT NULL DEFAULT 0,
  is_delete INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS shop_sf_delivery_config_uk_shop_id
  ON shop_sf_delivery_config (shop_id) WHERE is_delete = 0;
CREATE INDEX IF NOT EXISTS shop_sf_delivery_config_idx_sf_shop_id
  ON shop_sf_delivery_config (sf_shop_id);
CREATE INDEX IF NOT EXISTS shop_sf_delivery_config_idx_out_shop_id
  ON shop_sf_delivery_config (out_shop_id);
COMMENT ON TABLE shop_sf_delivery_config IS '门店顺丰同城配送配置';
COMMENT ON COLUMN shop_sf_delivery_config.enabled IS '是否启用顺丰运力';
COMMENT ON COLUMN shop_sf_delivery_config.sf_shop_type IS '1普通型 2平台型';
COMMENT ON COLUMN shop_sf_delivery_config.bind_status IS '0未开通 1已开通 2不可用 3审核中 4提交中';
COMMENT ON COLUMN shop_sf_delivery_config.change_status IS '0无 1变更审核中 2变更提交中';
COMMENT ON COLUMN shop_sf_delivery_config.change_payload IS '待生效的变更资料JSON';

ALTER TABLE delivery_order ADD COLUMN IF NOT EXISTS sf_order_id VARCHAR(64);
COMMENT ON COLUMN delivery_order.sf_order_id IS '顺丰同城订单号';
ALTER TABLE delivery_order ADD COLUMN IF NOT EXISTS sf_bill_id VARCHAR(32);
COMMENT ON COLUMN delivery_order.sf_bill_id IS '顺丰总部运单号';
ALTER TABLE delivery_order ADD COLUMN IF NOT EXISTS sf_status INTEGER;
COMMENT ON COLUMN delivery_order.sf_status IS '顺丰订单状态（原始码）';
ALTER TABLE delivery_order ADD COLUMN IF NOT EXISTS sf_cancel_code INTEGER;
COMMENT ON COLUMN delivery_order.sf_cancel_code IS '顺丰取消原因码';
ALTER TABLE delivery_order ADD COLUMN IF NOT EXISTS sf_cancel_reason VARCHAR(255);
COMMENT ON COLUMN delivery_order.sf_cancel_reason IS '顺丰取消原因';
ALTER TABLE delivery_order ADD COLUMN IF NOT EXISTS sf_ex_id INTEGER;
COMMENT ON COLUMN delivery_order.sf_ex_id IS '顺丰骑士异常码';
ALTER TABLE delivery_order ADD COLUMN IF NOT EXISTS sf_ex_content VARCHAR(255);
COMMENT ON COLUMN delivery_order.sf_ex_content IS '顺丰骑士异常详情';
ALTER TABLE delivery_order ADD COLUMN IF NOT EXISTS sf_fee NUMERIC(10,2);
COMMENT ON COLUMN delivery_order.sf_fee IS '顺丰实际配送费（元）';
ALTER TABLE delivery_order ADD COLUMN IF NOT EXISTS sf_distance INTEGER;
COMMENT ON COLUMN delivery_order.sf_distance IS '顺丰配送距离（米）';
ALTER TABLE delivery_order ADD COLUMN IF NOT EXISTS sf_order_ver INTEGER;
COMMENT ON COLUMN delivery_order.sf_order_ver IS '顺丰订单版本号';
ALTER TABLE delivery_order ADD COLUMN IF NOT EXISTS sf_push_time BIGINT;
COMMENT ON COLUMN delivery_order.sf_push_time IS '最后一次已应用的非终态回调时间（幂等守卫）';
ALTER TABLE delivery_order ADD COLUMN IF NOT EXISTS sf_call_state INTEGER;
COMMENT ON COLUMN delivery_order.sf_call_state IS '本地呼叫状态 0无 1发单中 2已受理 3已取消';
ALTER TABLE delivery_order ADD COLUMN IF NOT EXISTS sf_call_time BIGINT;
COMMENT ON COLUMN delivery_order.sf_call_time IS '发单预留时间，同步发货完成后清空';
ALTER TABLE delivery_order ADD COLUMN IF NOT EXISTS sf_attempt_shop_id VARCHAR(64);
COMMENT ON COLUMN delivery_order.sf_attempt_shop_id IS '当前发单尝试的顺丰店铺ID';
CREATE INDEX IF NOT EXISTS delivery_order_idx_sf_order_id ON delivery_order (sf_order_id);
COMMENT ON COLUMN delivery_order.carrier_type IS '运力类型 1自建配送 2美团配送 3顺丰同城';

-- 平台配置键（照 v6 迁移种子；默认关闭、凭据为空，呼叫走明确关闭提示）。
INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'sfDeliveryEnabled', '0', 1796054400, 1, 'admin', 1796054400, 1, 'admin', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'sfDeliveryEnabled' AND is_del = 0);
INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'sfDeliveryDevId', '', 1796054400, 1, 'admin', 1796054400, 1, 'admin', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'sfDeliveryDevId' AND is_del = 0);
INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'sfDeliveryDevKey', '', 1796054400, 1, 'admin', 1796054400, 1, 'admin', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'sfDeliveryDevKey' AND is_del = 0);
INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'sfDeliveryApiUrl', '', 1796054400, 1, 'admin', 1796054400, 1, 'admin', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'sfDeliveryApiUrl' AND is_del = 0);
INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'sfDeliveryRemark', '', 1796054400, 1, 'admin', 1796054400, 1, 'admin', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'sfDeliveryRemark' AND is_del = 0);
INSERT INTO config (biz_code, biz_val, create_time, create_by_id, create_by_name,
                    update_time, update_by_id, update_by_name, is_del)
SELECT 'sfDeliverySupplierId', '', 1796054400, 1, 'admin', 1796054400, 1, 'admin', 0
WHERE NOT EXISTS (SELECT 1 FROM config WHERE biz_code = 'sfDeliverySupplierId' AND is_del = 0);
