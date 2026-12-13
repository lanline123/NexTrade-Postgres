-- ============================================================
-- 064_business_unique.sql  (DB3 业务唯一补齐)
-- 审计依据 db-structure-nexrade.md 1.3 节 + db-structure-v6-compare.md
-- lower() 项。全部为部分唯一索引: 空值/软删行不占用唯一键。
-- 执行前必须先跑 precheck_business_unique.sql (staging 根目录,
-- 不入仓) 并处置全部重复, 否则建索引失败整批回滚 (fail-closed,
-- 这是有意设计, 不自动合并/改名任何存量账号)。
-- 迁移执行器按分号逐条执行且剥离注释行, 语句内勿写分号。
-- 部署顺序: 先本迁移, 后带冲突文案映射的二进制 (反序亦安全,
-- 旧二进制只会收到唯一冲突错误, 文案为通用提示)。
-- ============================================================

-- 1) 账号 lower() 唯一 (照 v6): MySQL ci 排序下 Alice/alice 本就
--    同名, PG 转换后变大小写敏感, 此索引恢复原语义。
--    user 无软删列, status 禁用仍占用登录名。
CREATE UNIQUE INDEX IF NOT EXISTS uk_user_username_lower ON "user" (lower(username)) WHERE username <> '';

-- admin_user 含平台/店铺/供应商三类登录账号, 登录名全局唯一,
-- 软删行 (is_deleted=1) 释放占用。
CREATE UNIQUE INDEX IF NOT EXISTS uk_admin_user_username_lower ON admin_user (lower(username)) WHERE username <> '' AND is_deleted = 0;

-- admin_user_shop/vendor/pos 的 username 是员工名称非登录名
-- (登录身份在 admin_user), 不做名称唯一, 只补成员关系唯一,
-- 与 admin_user_pos 既有 uk_adminId_shopId 同口径。
CREATE UNIQUE INDEX IF NOT EXISTS uk_admin_user_shop_member ON admin_user_shop (admin_id, shop_id) WHERE admin_id > 0;

CREATE UNIQUE INDEX IF NOT EXISTS uk_admin_user_vendor_member ON admin_user_vendor (admin_id, vendor_id) WHERE admin_id > 0;

-- 2) user/admin_user 手机与邮箱: 空串不占用, 邮箱大小写不敏感,
--    手机按原文 (区号口径由应用层归一, 结构层不猜)。
CREATE UNIQUE INDEX IF NOT EXISTS uk_user_mobile ON "user" (mobile) WHERE mobile <> '';

CREATE UNIQUE INDEX IF NOT EXISTS uk_user_email_lower ON "user" (lower(email)) WHERE email <> '';

CREATE UNIQUE INDEX IF NOT EXISTS uk_admin_user_mobile ON admin_user (mobile) WHERE mobile IS NOT NULL AND mobile <> '' AND is_deleted = 0;

CREATE UNIQUE INDEX IF NOT EXISTS uk_admin_user_email_lower ON admin_user (lower(email)) WHERE email <> '' AND is_deleted = 0;

-- 3) 第三方绑定: openid 按 (平台类型, app_id) 作用域唯一,
--    与代码 find_authorize_by_open_scoped 查询口径一致,
--    C2-C 六家 (authorize_type 104-109) 同表同口径。
CREATE UNIQUE INDEX IF NOT EXISTS uk_user_authorize_open ON user_authorize (authorize_type, app_id, open_id) WHERE open_id <> '';

-- unionid 是同一开放平台主体跨应用的唯一标识, 按平台类型唯一,
-- 空值不占用 (无 unionid 的 provider 不受影响)。
CREATE UNIQUE INDEX IF NOT EXISTS uk_user_authorize_unionid ON user_authorize (authorize_type, unionid) WHERE unionid IS NOT NULL AND unionid <> '';

-- 同一会员在同一 (平台类型, app_id) 只绑一行,
-- 与 find_authorize_by_user_scoped 口径一致。
CREATE UNIQUE INDEX IF NOT EXISTS uk_user_authorize_user ON user_authorize (user_id, authorize_type, app_id) WHERE user_id > 0;

-- 4) EAV 配置: 同 biz_code 活动行只许一行, 软删行释放,
--    读配置不再有读哪行不确定的问题。biz_code 为代码常量
--    精确匹配, 不做 lower (大小写变体由预检清单人工核)。
CREATE UNIQUE INDEX IF NOT EXISTS uk_config_biz_code ON config (biz_code) WHERE is_del = 0;

-- 5) 业务单号: 非空唯一, 历史空单号行不占用。
CREATE UNIQUE INDEX IF NOT EXISTS uk_aftersales_sn ON aftersales (aftersales_sn) WHERE aftersales_sn IS NOT NULL AND aftersales_sn <> '';

CREATE UNIQUE INDEX IF NOT EXISTS uk_user_coupon_sn ON user_coupon (coupon_sn) WHERE coupon_sn <> '';

CREATE UNIQUE INDEX IF NOT EXISTS uk_vendor_withdraw_sn ON vendor_withdraw (withdraw_sn) WHERE withdraw_sn IS NOT NULL AND withdraw_sn <> '';

-- statement 表为只读历史账, record_sn 语义本就可复用
-- (同一订单号多类入账), 不加唯一, 见 REPORT。
-- statement_output 按代码幂等判定口径 (record_type, record_id,
-- record_sn) 唯一, 把结算出账的先查后插升级为结构兜底。
CREATE UNIQUE INDEX IF NOT EXISTS uk_statement_output_record ON statement_output (record_type, record_id, record_sn) WHERE record_id IS NOT NULL AND record_sn IS NOT NULL AND record_sn <> '';

-- 商品货号: 店铺内唯一 (供应商商品 shop_id 可能为 0,
-- 故带 vendor_id 维度), 软删释放, 空货号不占用。
-- 不做全局唯一: 多商户同货号是正常业务。
CREATE UNIQUE INDEX IF NOT EXISTS uk_product_sn_shop ON product (shop_id, COALESCE(vendor_id, 0), product_sn) WHERE is_delete = 0 AND product_sn <> '';

-- SKU 编码: 商品内唯一 (复制商品/导入同编码跨商品正常),
-- 空编码不占用。
CREATE UNIQUE INDEX IF NOT EXISTS uk_product_sku_sn ON product_sku (product_id, sku_sn) WHERE sku_sn IS NOT NULL AND sku_sn <> '';

-- 权限编号按面板唯一: 平台/商家/门店/自提点四面板共用同一套
-- 编号 (panel/orderManagement 等跨 admin_type 重名是设计, 种子
-- 迁移 049/059/072 判重均为 authority_sn + admin_type), 故复合
-- 唯一 (admin_type, authority_sn), 空值不占用。
CREATE UNIQUE INDEX IF NOT EXISTS uk_authority_sn ON authority (admin_type, authority_sn) WHERE authority_sn <> '';

-- order.out_trade_no 不加唯一: Rust 侧无写入 (渠道单号走
-- paylog.pay_sn, 归 DB 整改 P0 线), 列为历史残留, 见 REPORT。
