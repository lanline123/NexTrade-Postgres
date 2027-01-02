//! 订单服务：下单、状态流转、取消（回滚库存）、支付回调。
//! 对应原 Java `OrderServiceImpl`。

use std::sync::Arc;

use rust_decimal::Decimal;
use nextrade_common::utils;
use nextrade_core::entities::{OfflinePaymentClaim, Order, OrderItem};
use nextrade_core::models::payment::refund_apply::RefundInitiator;
use nextrade_core::models::trade::offline_claim::{
    pay_method_name, source_name, status_name, stage_name, validate_register,
    OfflinePaymentClaimAuditDTO, OfflinePaymentClaimSubmitDTO, OfflinePaymentClaimVO,
    OfflineClaimScope, OfflinePaymentRegisterDTO, OfflinePaymentRegisterPreviewVO,
};
use nextrade_core::models::catalog::product_delivery::delivery_access;
use nextrade_core::models::marketing::gift_card::{scoped_deduct_base, GiftCardScope};
use nextrade_core::models::trade::order_admin::join_status;
use nextrade_core::models::trade::order::{normalize_idempotency_key, IDEMPOTENCY_WINDOW_SECONDS};
use nextrade_core::models::{OrderCreateDTO, OrderCreateVO, OrderVO};
use nextrade_core::types::{PageQuery, PageResult};
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::Repositories;

use crate::trade::cart::CartService;
use crate::catalog::product::ProductService;

/// 订单状态常量（严格对齐 `java/database/pure.sql` 中 `order.order_status`
/// 的列注释：`0 待确认/待支付 1 已确定/待发货 2 处理中/已发货 3 已取消
/// 4 无效 5 已完成`）。
///
/// ⚠️ 历史缺陷提示：本模块曾使用 `10/20/30/40/50` 一套自造状态值，与真实库
/// 口径不符——`mark_paid` 会把 `order_status` 写成 `10`，管理端与前台
/// 按 `1`（待发货）过滤时**永远查不到该订单**。已于本次修正为库口径；
/// 任何新增代码请勿再引入非 `0..=5` 的订单状态字面量。
pub mod status {
    /// 待确认 / 待支付
    pub const UNPAID: i32 = 0;
    /// 已确定 / 待发货（已付款）
    pub const PAID: i32 = 1;
    /// 处理中 / 已发货
    pub const SHIPPED: i32 = 2;
    /// 已取消
    pub const CANCELED: i32 = 3;
    /// 无效
    pub const INVALID: i32 = 4;
    /// 已完成
    pub const FINISHED: i32 = 5;
}

#[derive(Clone)]
pub struct OrderService {
    repos: Arc<Repositories>,
    product: ProductService,
    cart: CartService,
}

/// 评价状态过滤归一（Java `OrderListPageQuery.commentStatus`）：
/// `-1` / `None` → 不过滤；`0` → 待评价（仓储按 Java 语义追加 order_status=5）；
/// `n > 0` → 已评价等值。
#[must_use]
pub fn normalize_comment_status(value: Option<i32>) -> Option<i32> {
    value.filter(|v| *v != -1)
}

/// 关键词归一：去首尾空白，空串视为不过滤（Java `StrUtil.isBlank`）。
#[must_use]
pub fn normalize_keyword(keyword: Option<&str>) -> Option<&str> {
    keyword.map(str::trim).filter(|s| !s.is_empty())
}

/// 待晒单过滤归一（Java `OrderListPageQuery.isShowed`）：`-1` / `None` → 不过滤；
/// `0` → 待晒单；`1` → 已晒单。
#[must_use]
pub fn normalize_is_showed(value: Option<i32>) -> Option<i32> {
    value.filter(|v| *v > -1)
}

/// 订单头店铺归属（原版 `OrderCheckServiceImpl` 结算建单口径，我方补齐）：
/// 全部明细同属一家店铺时，订单头 `shop_id` = 该店铺（单店铺分组时
/// Java 在建单时即把头置为该组店铺，见 `OrderCheckServiceImpl` 的
/// `cartList.size() == 1` 分支）；纯平台自营明细时为 0。
/// 跨店混合时原版保持头为 0 并在提交时按店拆子单承载归属——我方拆单
/// 模型尚未裁定，跨店单头暂维持 0，不臆测首店/主店口径。
#[must_use]
pub fn header_shop_id(items: &[OrderItem]) -> i32 {
    let mut iter = items.iter().map(|it| it.shop_id);
    let Some(first) = iter.next() else {
        return 0;
    };
    if iter.all(|shop_id| shop_id == first) {
        first
    } else {
        0
    }
}

/// 订单头配送类型快照（原版 `OrderCheckServiceImpl` 结算建单口径，我方补齐）：
/// Java 在建单时即把结算入参 `deliveryType` 写入订单头
/// `shipping_type_id`（`OrderDeliveryTypeEnum`：1 物流 / 2 自提 / 3 同城），
/// `shipping_type_name` 取枚举描述（单店物流分支若买家选了具体配送方式
/// 取该方式名——我方建单 DTO 无此入参，统一取枚举描述，即 Java 的
/// 兜底分支 `getDesc(deliveryType)`；未知值描述为空串，同 `getDesc`）。
///
/// 此前我方只把 deliveryType 落入 `shipping_method`，`shipping_type_id`
/// 从不写入（INSERT 未含该列、库默认 0），导致同城配送订单头恒 0，
/// 派送单生产者（`on_order_paid` 判 `shipping_type_id == 3`）永不触发。
#[must_use]
pub fn shipping_type_snapshot(delivery_type: i32) -> (i32, &'static str) {
    match delivery_type {
        1 => (1, "物流配送"),
        2 => (2, "到店自提"),
        3 => (3, "同城配送"),
        other => (other, ""),
    }
}

/// 唯一约束冲突判定（仓内既有惯用法，见 repo/pos/device.rs）：
/// 下单幂等登记行主键冲突时 sqlx 以 Database 错误上抛，据此
/// 区分「同键并发双发」与真实 DB 故障。
fn is_unique_violation(e: &sqlx::Error) -> bool {
    matches!(e, sqlx::Error::Database(db) if db.kind() == sqlx::error::ErrorKind::UniqueViolation)
}

/// 从订单地址快照解析自提点 ID（建单文案 `门店自提 (自提点ID: N)`，
/// 见 `create` 的自提地址快照分支）。无标记 / ID 非法时返回 None。
fn parse_pickup_shop_id(address: &str) -> Option<i32> {
    let marker = "自提点ID:";
    let start = address.find(marker)? + marker.len();
    let digits: String = address[start..]
        .chars()
        .skip_while(|c| *c == ' ')
        .take_while(|c| c.is_ascii_digit())
        .collect();
    digits.parse::<i32>().ok().filter(|id| *id > 0)
}

/// 下单优惠券 id 去重（保序、剔除非正 id）。
///
/// 【原版有·v6修复移植】此前入参重复传同一 id 可叠加抵扣（审计 B1）。
#[must_use]
pub fn dedupe_coupon_ids(ids: &[i32]) -> Vec<i32> {
    let mut seen = std::collections::HashSet::new();
    ids.iter()
        .copied()
        .filter(|id| *id > 0 && seen.insert(*id))
        .collect()
}

/// 解析 `coupon.send_range_data`（Java `List.toString()` 形态 `[1, 2]`，
/// 亦兼容 JSON 数组）：非数字片段忽略，空白/空数组 → 空集合。
#[must_use]
pub fn parse_send_range_data(raw: &str) -> Vec<i32> {
    raw.split(|c: char| !(c.is_ascii_digit() || c == '-'))
        .filter(|s| !s.is_empty() && *s != "-")
        .filter_map(|s| s.parse::<i32>().ok())
        .collect()
}

/// 优惠券适用范围内的抵扣基数（店铺范围 × 商品范围双重过滤）。
///
/// `lines` 为 `(product_id, brand_id, shop_id, subtotal)`；
/// `coupon_shop_id = 0` 为平台券（不限店铺），否则只计该店行。
/// `send_range` 口径：0 全部商品；1 指定商品（NexTrade 后台写入值）；
/// 2 指定品牌（v6 SelectGoodsRange）；3 以下商品（v6 写入值，与 1 同义）；
/// 4 不含以下商品。未知取值返回 `None`（调用方拒绝下单，不静默放行）。
#[must_use]
pub fn coupon_eligible_base(
    send_range: i32,
    range_data: &[i32],
    coupon_shop_id: i32,
    lines: &[(i32, i32, i32, Decimal)],
) -> Option<Decimal> {
    let mut base = Decimal::ZERO;
    for (product_id, brand_id, shop_id, subtotal) in lines {
        if coupon_shop_id > 0 && *shop_id != coupon_shop_id {
            continue;
        }
        let in_range = match send_range {
            0 => true,
            1 | 3 => range_data.contains(product_id),
            2 => range_data.contains(brand_id),
            4 => !range_data.contains(product_id),
            _ => return None,
        };
        if in_range {
            base += *subtotal;
        }
    }
    Some(base)
}

/// 是否积分兑换单：购物车行含兑换类型（`cart.type = 3`，
/// `CART_TYPE_EXCHANGE`，积分商城加购时写入）即兑换单。
///
/// 【我方修复】此前建单从不写 `is_exchange_order`（结构体走
/// `..Default::default()`、建单 INSERT 亦无此列），兑换单恒落
/// NULL/0：取消返还（W1-B `should_return_points`）与退款积分
/// 返还（W1-A 按 `exchange_integral×数量`）的兑换分支永不命中，
/// 已付兑换单取消/退款不返兑换积分。判定以服务端购物车行为准，
/// 不信前端 `flowType`（可伪造把普通单标成兑换单套积分返还）；
/// 混合车（含兑换行 + 普通行）整单标 1，退款侧逐行查兑换配置、
/// 无配置行返 0，不多返。
#[must_use]
pub fn is_exchange_cart(cart_types: &[i32]) -> bool {
    cart_types
        .iter()
        .any(|t| *t == nextrade_core::models::catalog::exchange::CART_TYPE_EXCHANGE)
}

impl OrderService {
    pub fn new(repos: Arc<Repositories>, product: ProductService, cart: CartService) -> Self {
        Self { repos, product, cart }
    }

    pub fn from_repos(repos: Arc<Repositories>) -> Self {
        let product = ProductService::new(repos.clone(), None);
        let cart = CartService::new(repos.clone(), product.clone());
        Self { repos, product, cart }
    }

    /// 创建订单：
    /// 1. 读取勾选购物车行
    /// 2. 校验并扣减库存（不足则整体失败）
    /// 3. 生成订单号并写入 order + order_item
    /// 4. 清理已下单的购物车行
    pub async fn create(&self, user_id: i32, dto: &OrderCreateDTO) -> Result<OrderCreateVO> {
        self.create_with_access(user_id, dto, None).await
    }

    /// 仅游客路由传入服务端派生的凭证，禁止普通建单 DTO 注入。
    pub async fn create_with_access(
        &self, user_id: i32, dto: &OrderCreateDTO, guest: Option<(&str, &[u8])>,
    ) -> Result<OrderCreateVO> {
        // 下单幂等（我方新增）：带合法幂等键且窗口内已有同键登记时，
        // 直接返回原单结果，不再走读车/算价/扣库存/建单全链——顺序
        // 重试（响应丢失后重提）与重复点击在此收口；并发双发的竞态
        // 由建单事务内的登记行唯一约束仲裁（见下方事务段）。
        // 未传键/键非法时 idem_key 为 None，全链行为逐字不变。
        let idem_key = normalize_idempotency_key(dto.idempotency_key.as_deref());
        if let Some(key) = idem_key.as_deref() {
            if let Some(vo) = self.idempotent_replay(user_id, key).await? {
                return Ok(vo);
            }
        }
        let lines = self.cart.checked_lines(user_id, &dto.cart_ids).await?;
        if lines.is_empty() {
            return Err(Error::Validation("未选择任何商品".into()));
        }
        // POS 收银：价格以购物车行（POS 改价后）为准，不叠加线上营销活动。
        let pos_mode = dto.order_source.as_deref() == Some("pos");
        // 送礼物模式（我方新增，论坛帖 197742）：POS 收银不适用；
        // 礼物订单不填收货地址、付款后待好友领取，细则见校验段与
        // crate::trade::gift_order。
        let gift_mode = !pos_mode && dto.is_gift_order.unwrap_or(false);
        // 价格门控购买拦截（第 2 期，用户决策 3）：未认证用户不能下单
        // （含门控开启前已留在购物车的行）。POS 收银是商家侧当面交易，
        // 不走前台看价门控口径，豁免。
        if !pos_mode {
            crate::system::price_gate::ensure_purchase_allowed(&self.repos, user_id).await?;
            // 关闭下单开关 closeOrder（FIX3-B 后端门）：显式 1 时拒绝
            // 线上建单（前端购物车已守卫，防直调）；POS 收银豁免，
            // 缺行/0 保持现行行为（种子 0）。
            let close_raw = self
                .repos
                .system
                .config_basic
                .find_by_code("closeOrder")
                .await
                .ok()
                .flatten();
            if nextrade_core::models::system::switch_gate::switch_explicitly_on(
                close_raw.as_deref(),
            ) {
                return Err(Error::biz_msg("商城已关闭下单"));
            }
        }

        // 金额计算
        let mut product_amount = Decimal::ZERO;
        let mut items: Vec<OrderItem> = Vec::with_capacity(lines.len());
        let mut order_sn = utils::generate_order_sn();
        // 礼品卡兑换流：购物车行 extra_data 的 giftCardsId 标记（useCard 写入）
        let mut gift_exchange_card_id: Option<i32> = None;
        // 礼品卡适用范围（我方新增）：主循环逐行收集 (商品id, 品类id, 行小计)，
        // 储值卡抵扣时按范围内金额限定基数（赠品行金额为 0 不入列）
        let mut gift_scope_lines: Vec<(i32, i32, Decimal)> = Vec::new();

        // 订单号防重
        let mut retries = 0;
        while self.repos.trade.order.sn_exists(&order_sn).await? && retries < 5 {
            order_sn = utils::generate_order_sn();
            retries += 1;
        }

        // 加载商品与规格，按同一口径计算购物车、结算和提交订单金额。
        let product_ids: Vec<i32> = lines.iter().map(|l| l.product_id).collect();
        let products = crate::trade::check::load_products(&self.repos, &product_ids).await?;

        // 店铺小程序作用域（我方新增）：整单复检——任一行商品不属于
        // 本店即整单拒绝（购物车跨端共享，历史行可能含他店商品；
        // POS 收银是商家侧当面交易且无小程序作用域，天然不命中）。
        if let Some(bound_shop_id) =
            nextrade_infrastructure::db::repo::member::mini_shop_scope::MiniShopScope::current()
                .shop_id()
        {
            let foreign = lines.iter().any(|l| {
                products
                    .get(&l.product_id)
                    .is_some_and(|p| p.shop_id != bound_shop_id)
            });
            if foreign {
                return Err(Error::biz(
                    1001,
                    "订单中包含不属于当前店铺的商品，请移除后再提交",
                ));
            }
        }

        // 客户黑名单（下单限制）：checked_lines 后、算价前整单复检（§4.3），
        // 任一行命中即整单拒绝，文案点名命中店铺（blacklist-design §7）。
        {
            let pairs: Vec<(i32, i32)> = lines
                .iter()
                .map(|l| {
                    (
                        l.product_id,
                        products.get(&l.product_id).map_or(l.shop_id, |p| p.shop_id),
                    )
                })
                .collect();
            let blacklist =
                crate::member::user_blacklist::UserBlacklistService::new(self.repos.clone());
            let hits = blacklist.find_order_restrictions(user_id, &pairs).await?;
            if !hits.is_empty() {
                let mut shop_ids: Vec<i32> = Vec::new();
                for hit in &hits {
                    if !shop_ids.contains(&hit.shop_id) {
                        shop_ids.push(hit.shop_id);
                    }
                }
                let titles = blacklist.shop_titles(&shop_ids).await?;
                let names = shop_ids
                    .iter()
                    .map(|id| {
                        if *id == 0 {
                            "平台自营".to_string()
                        } else {
                            titles
                                .get(id)
                                .cloned()
                                .unwrap_or_else(|| format!("店铺{id}"))
                        }
                    })
                    .collect::<Vec<_>>()
                    .join("、");
                return Err(Error::biz(
                    1001,
                    format!(
                        "订单中包含暂时无法购买的商品（{names}），请移除后再提交；如有疑问请联系客服"
                    ),
                ));
            }
        }
        // 渠道可见性整单复检（我方新增，论坛帖 507800）：线上单含「仅 POS
        // 线下」商品、POS 单含「仅线上」商品即整单拒绝。列表/搜索/详情/
        // 加购已按渠道隐藏或拦截，此为下单接口兜底（防历史购物车行与
        // 直调接口绕过前台口径）。
        for line in &lines {
            if let Some(p) = products.get(&line.product_id) {
                if crate::catalog::product::channel_blocks_order(pos_mode, p.sale_channel) {
                    return Err(Error::biz(
                        1001,
                        format!(
                            "商品「{}」不在当前渠道销售，请移除后再提交",
                            p.product_name
                        ),
                    ));
                }
            }
        }
        let skus = super::cart::load_cart_skus(&self.repos, &lines).await?;
        let mut store_amounts: std::collections::BTreeMap<i32, Decimal> =
            std::collections::BTreeMap::new();
        // 商品原价口径基数（同城起送价口径 2 用，与结算页同源：
        // 商品/SKU 基础价 + 附加属性价，不含活动价）。
        let mut store_original_amounts: std::collections::BTreeMap<i32, Decimal> =
            std::collections::BTreeMap::new();

        // 秒杀活动价（与结算页同一映射）
        let now_activity = utils::now_seconds() as i32;
        let seckill = if pos_mode {
            std::collections::HashMap::new()
        } else {
            crate::trade::check::load_seckill_prices(&self.repos, &lines, now_activity).await?
        };
        // 拼团活动价（购物车 extra_data 携带 grouponData）
        let groupon_prices = if pos_mode {
            std::collections::HashMap::new()
        } else {
            crate::trade::check::load_groupon_prices(&self.repos, &lines, i64::from(now_activity))
                .await?
        };
        // 起售量整单复检（合并同商品行后判定）：同一商品跨 SKU/跨行
        // 合计数量须 >= 起售量；礼品卡兑换行与拼团行不计入（非普通购买）。
        {
            let mut totals: std::collections::HashMap<i32, i32> =
                std::collections::HashMap::new();
            for line in &lines {
                let is_gift_exchange = line.extra_data.as_deref().is_some_and(|raw| {
                    raw.contains("giftCardsId")
                });
                if is_gift_exchange || groupon_prices.contains_key(&line.cart_id) {
                    continue;
                }
                *totals.entry(line.product_id).or_default() += line.quantity.max(1);
            }
            for (pid, total) in &totals {
                if let Some(p) = products.get(pid) {
                    crate::catalog::product::ensure_min_buy_count(
                        &p.product_name,
                        p.min_buy_count,
                        *total,
                    )?;
                }
            }
        }
        let mut seckill_discount = Decimal::ZERO;
        // (rec_id, 数量, 商品ID, 活动开始, 活动结束, 活动ID)
        let mut seckill_lines: Vec<(i32, i32, i32, i32, i32, i32)> = Vec::new();
        // 拼团明细：(商品名, 拼团价信息)
        let mut groupon_lines: Vec<(String, crate::trade::check::GrouponPrice)> = Vec::new();

        // 代客跨店履约行价（我方新增）：cart_id → 履约门店单价。
        // 覆盖行为最终价，不叠加秒杀/拼团/限时折扣/满减（见 proxy_order_ext）。
        let empty_line_overrides: std::collections::HashMap<i32, Decimal> =
            std::collections::HashMap::new();
        let line_overrides: &std::collections::HashMap<i32, Decimal> = dto
            .line_price_overrides
            .as_ref()
            .unwrap_or(&empty_line_overrides);

        // 会员折扣（原版有 · v6 MemberBenefitService.resolveDiscount，
        // 与结算页 price_cart_activities 同口径；POS/批发/兑换线不套）
        let member_discount = if pos_mode {
            None
        } else {
            let rank_id = self
                .repos
                .member
                .user
                .find_by_id(user_id)
                .await?
                .map(|u| u.rank_id);
            match rank_id {
                Some(rid) => {
                    crate::member::member_benefit::MemberBenefitService::new(self.repos.clone())
                        .resolve_discount(user_id, rid)
                        .await?
                }
                None => None,
            }
        };
        // 预计算活动单价（秒杀/拼团），再应用满减/满折得到最终结算价
        let mut line_prices: std::collections::HashMap<i32, Decimal> =
            std::collections::HashMap::new();
        for line in &lines {
            if let Some(override_price) = line_overrides.get(&line.cart_id) {
                line_prices.insert(line.cart_id, *override_price);
                continue;
            }
            let pid = line.product_id;
            let sku_id = line.sku_id.unwrap_or(0);
            let raw_base_price = if pos_mode {
                line.original_price
            } else {
                super::cart::cart_base_price(
                    products.get(&pid), super::cart::cart_line_sku(&skus, line), line,
                )
            };
            let base_price = if pos_mode
                || line.is_wholesale_line == 1
                || line.r#type
                    == nextrade_core::models::catalog::exchange::CART_TYPE_EXCHANGE
            {
                raw_base_price
            } else {
                nextrade_core::models::member::member_benefit::apply_discount(
                    raw_base_price,
                    member_discount,
                )
            };
            let mut price = if pos_mode {
                base_price
            } else if let Some(g) = groupon_prices.get(&line.cart_id) {
                g.price.min(base_price)
            } else {
                seckill
                    .get(&(pid, sku_id))
                    .or_else(|| seckill.get(&(pid, 0)))
                    .and_then(|item| item.seckill_price)
                    .map(|p| p.min(base_price))
                    .unwrap_or(base_price)
            };
            if !pos_mode {
                // 限时折扣：在秒杀/拼团价基础上取更低者
                let time_service =
                    crate::marketing::time_discount::TimeDiscountService::new(self.repos.clone());
                if let Some(time_price) = time_service
                    .current_discount_price(pid, line.sku_id, price)
                    .await?
                {
                    price = time_price.min(price);
                }
            }
            line_prices.insert(line.cart_id, price);
        }
        let user_rank_id = self
            .repos
            .member
            .user
            .find_by_id(user_id)
            .await?
            .map(|u| u.rank_id);
        // 跨店履约行不参与满减/满赠：满减入参剔除覆盖行（无覆盖时原样）。
        let fr_lines: Vec<nextrade_core::entities::Cart>;
        let fr_input: &[nextrade_core::entities::Cart] = if line_overrides.is_empty() {
            &lines
        } else {
            fr_lines = lines
                .iter()
                .filter(|l| !line_overrides.contains_key(&l.cart_id))
                .cloned()
                .collect();
            &fr_lines
        };
        let applied_gifts = if pos_mode {
            Vec::new()
        } else {
            crate::trade::check::apply_full_reductions(
                &self.repos,
                fr_input,
                &products,
                &mut line_prices,
                now_activity,
                user_rank_id,
            )
            .await?
            .2
        };

        for line in &lines {
            let pid = line.product_id;
            let sku_id = line.sku_id.unwrap_or(0);
            let qty = line.quantity.max(1);
            let base_price = if pos_mode {
                line.original_price
            } else {
                super::cart::cart_base_price(
                    products.get(&pid), super::cart::cart_line_sku(&skus, line), line,
                )
            };
            // 跨店履约行（我方新增）：不挂秒杀/拼团活动语义。
            let is_override_line = line_overrides.contains_key(&line.cart_id);
            let seckill_item = if is_override_line {
                None
            } else {
                seckill
                    .get(&(pid, sku_id))
                    .or_else(|| seckill.get(&(pid, 0)))
            };
            let groupon_line = if is_override_line {
                None
            } else {
                groupon_prices.get(&line.cart_id)
            };
            let (activity_price, is_pin) = if let Some(g) = groupon_line {
                (g.price.min(base_price), true)
            } else {
                (
                    seckill_item
                        .and_then(|item| item.seckill_price)
                        .map(|p| p.min(base_price))
                        .unwrap_or(base_price),
                    false,
                )
            };
            // 满减/满折后的最终单价
            let merchandise_price = line_prices
                .get(&line.cart_id)
                .copied()
                .unwrap_or(activity_price);
            let price = merchandise_price + if pos_mode { Decimal::ZERO } else { super::cart::cart_extra_price(line) };
            let subtotal = price * Decimal::from(qty);
            product_amount += subtotal;
            gift_scope_lines.push((
                pid,
                products.get(&pid).map(|p| p.category_id).unwrap_or(0),
                subtotal,
            ));
            // 跨店履约行与基准价的差额不是活动优惠，不计入 seckill_discount。
            if !is_override_line {
                seckill_discount +=
                    (base_price - merchandise_price).max(Decimal::ZERO) * Decimal::from(qty);
            }
            *store_amounts.entry(line.shop_id).or_default() += subtotal;
            let original_price = base_price
                + if pos_mode {
                    Decimal::ZERO
                } else {
                    super::cart::cart_extra_price(line)
                };
            *store_original_amounts.entry(line.shop_id).or_default() +=
                original_price * Decimal::from(qty);
            if let Some(g) = groupon_line {
                groupon_lines.push((
                    products
                        .get(&pid)
                        .map(|p| p.product_name.clone())
                        .unwrap_or_default(),
                    g.clone(),
                ));
            } else if let Some(item) = seckill_item {
                if activity_price < base_price {
                    if let (Some(rec_id), Some(start), Some(end)) =
                        (Some(item.rec_id), item.seckill_start_time, item.seckill_end_time)
                    {
                        seckill_lines.push((
                            rec_id,
                            qty,
                            pid,
                            start,
                            end,
                            item.seckill_id.unwrap_or(0),
                        ));
                    }
                }
            }

            let promotion_data = groupon_line
                .and_then(|g| serde_json::to_string(&g.data).ok());
            let product = products.get(&pid);
            // 礼品卡兑换行：关联 order_item.gift_card_id（原版兑换订单口径）
            let line_gift_card_id = line
                .extra_data
                .as_deref()
                .and_then(|raw| serde_json::from_str::<serde_json::Value>(raw).ok())
                .and_then(|v| v.get("giftCardsId").and_then(serde_json::Value::as_i64))
                .and_then(|v| i32::try_from(v).ok());
            if line_gift_card_id.is_some() && gift_exchange_card_id.is_none() {
                gift_exchange_card_id = line_gift_card_id;
            }
            items.push(OrderItem {
                order_sn: order_sn.clone(),
                user_id,
                price,
                quantity: qty,
                product_id: pid,
                product_name: product
                    .map(|p| p.product_name.clone())
                    .unwrap_or_default(),
                product_sn: product.map(|p| p.product_sn.clone()).unwrap_or_default(),
                pic_thumb: product.map(|p| p.pic_thumb.clone()).unwrap_or_default(),
                product_type: product.and_then(|p| p.product_type).unwrap_or(1),
                sku_id,
                sku_data: line.sku_data.clone().unwrap_or_default(),
                origin_price: Some(base_price),
                shop_id: line.shop_id,
                vendor_id: product.and_then(|p| p.vendor_id),
                is_pin: i32::from(is_pin),
                promotion_data,
                gift_card_id: line_gift_card_id,
                // 成本价快照（v6.0.1 fillCostPriceSnapshot）：下单时点冻结，
                // SKU 成本价优先、无 SKU 取商品成本价；供应商行供货价在
                // 拆单/结算侧已有快照，本行 cost_price 同口径取成本字段。
                cost_price: super::cart::cart_line_sku(&skus, line)
                    .and_then(|sku| sku.cost_price)
                    .or_else(|| product.and_then(|p| p.cost_price)),
                ..Default::default()
            });
        }

        // 满赠赠品行（价格 0，isGift=1；库存扣减在事务内单独处理）
        for gift in &applied_gifts {
            let product = products.get(&gift.product_id);
            items.push(OrderItem {
                order_sn: order_sn.clone(),
                user_id,
                price: Decimal::ZERO,
                quantity: gift.num,
                product_id: gift.product_id,
                product_name: product
                    .map(|p| p.product_name.clone())
                    .unwrap_or_default(),
                product_sn: product.map(|p| p.product_sn.clone()).unwrap_or_default(),
                pic_thumb: product.map(|p| p.pic_thumb.clone()).unwrap_or_default(),
                product_type: product.and_then(|p| p.product_type).unwrap_or(1),
                sku_id: gift.sku_id,
                sku_data: String::new(),
                origin_price: Some(Decimal::ZERO),
                shop_id: gift.shop_id,
                vendor_id: product.and_then(|p| p.vendor_id),
                is_gift: 1,
                cost_price: product.and_then(|p| p.cost_price),
                promotion_data: Some(
                    serde_json::json!({
                        "giftId": gift.gift_id,
                        "promotionId": gift.promotion_id,
                        "type": 4,
                    })
                    .to_string(),
                ),
                ..Default::default()
            });
        }

        // 秒杀限购校验（按活动窗口内该用户已购数量）
        for (_, qty, pid, start, end, seckill_id) in &seckill_lines {
            if *seckill_id <= 0 {
                continue;
            }
            if let Some(record) = self.repos.marketing.seckill.find_by_id(*seckill_id).await? {
                if record.seckill_limit_num.unwrap_or(0) > 0 {
                    let bought = self
                        .repos
                        .marketing
                        .seckill
                        .count_user_purchases(user_id, *pid, *start, *end)
                        .await?;
                    if bought + i64::from(*qty) > i64::from(record.seckill_limit_num.unwrap_or(0)) {
                        return Err(Error::biz(1001, "超过秒杀商品限购数量".to_string()));
                    }
                }
            }
        }

        // —— 收货地址快照（同时取地区用于运费模板匹配）——
        // 送礼物模式刻意不取买家地址：订单先落空快照，领取时由领取人
        // 地址覆盖（运费按无地区口径计算，与未选地址的普通单一致）。
        let effective_shipping_method = dto.shipping_method.or(dto.delivery_type).unwrap_or(1);
        let digital = !items.is_empty() && items.iter().all(|it| matches!(it.product_type, 2 | 3));
        let addr = match if gift_mode || digital {
            None
        } else {
            dto.address_id.filter(|id| *id > 0)
        } {
            Some(address_id) => {
                self.repos
                    .member
                    .user_address_client
                    .find_by_id(address_id)
                    .await?
            }
            None => None,
        };
        if guest.is_some() && !gift_mode && !digital && effective_shipping_method != 2 && addr.is_none()
            && lines.iter().any(|line| !super::check::CheckService::guest_no_shipping(products.get(&line.product_id)))
        {
            return Err(Error::biz_msg("请选择收货地址"));
        }
        let (consignee, mobile, email, address, region_ids, region_names, region_id_list) =
            match addr {
                Some(a) if guest.is_some() && a.user_id != user_id => {
                    return Err(Error::biz_msg("请选择自己的收货地址"));
                }
                Some(a) => {
                    let ids: Vec<i32> =
                        serde_json::from_str(&a.region_ids).unwrap_or_default();
                    (
                        a.consignee,
                        a.mobile,
                        a.email.unwrap_or_default(),
                        a.address,
                        a.region_ids,
                        a.region_names,
                        ids,
                    )
                }
                None => {
                    if effective_shipping_method == 2 {
                        let contact_name = dto
                            .pickup_contact_name
                            .as_deref()
                            .unwrap_or("自提客户")
                            .to_string();
                        let contact_mobile = dto
                            .pickup_contact_mobile
                            .as_deref()
                            .unwrap_or_default()
                            .to_string();
                        let pickup_addr =
                            format!("门店自提 (自提点ID: {})", dto.pickup_id.unwrap_or(0));
                        (
                            contact_name,
                            contact_mobile,
                            String::new(),
                            pickup_addr,
                            "[]".to_string(),
                            "[]".to_string(),
                            Vec::new(),
                        )
                    } else {
                        (
                            String::new(),
                            String::new(),
                            String::new(),
                            String::new(),
                            "[]".to_string(),
                            "[]".to_string(),
                            Vec::new(),
                        )
                    }
                }
            };

        // —— 优惠券抵扣（持有/状态/范围/门槛校验，与结算页同口径）——
        // 前端结算表单提交 `useCouponIds`，语义为**用户券 id**
        // （user_coupon.id，结算页 valid_selected 与 DTO 注释同口径）；
        // 兼容旧字段 `couponId`（同为用户券 id）。
        //
        // 【原版有·v6修复移植】此前把入参当优惠券定义 id 算抵扣，
        // 不验持有/已用/过期/适用范围、重复 id 可叠加，核销又在
        // 事务外 best-effort——任意买家传任意 coupon_id 即可反复
        // 抵扣（审计 B1）。现改为：去重 → 按用户券 id 查持有 →
        // 验未用/未占用/有效期 → 按定义验店铺与商品适用范围算
        // 基数 → 建单事务内原子核销，核销失败整单回滚。
        let coupon_used: Vec<i32> = dedupe_coupon_ids(
            &dto.use_coupon_ids
                .clone()
                .filter(|ids| !ids.is_empty())
                .or_else(|| dto.coupon_id.filter(|id| *id > 0).map(|id| vec![id]))
                .unwrap_or_default(),
        );
        let mut coupon_amount = Decimal::ZERO;
        // 已校验通过的用户券 id（建单事务内核销对象）。
        let mut valid_coupons: Vec<i32> = Vec::new();
        // 逐券明细（coupon 定义 id, 券归属店铺, 本券抵扣额）：下单后落
        // order_coupon_detail / order_amount_detail，作拆单金额明细数据源。
        let mut coupon_details: Vec<(i32, i32, Decimal)> = Vec::new();
        if !coupon_used.is_empty() {
            let now_coupon = utils::now_seconds();
            let user_coupons = self
                .repos
                .marketing
                .coupon
                .find_user_coupons_by_ids(user_id, &coupon_used)
                .await?;
            if user_coupons.len() != coupon_used.len() {
                return Err(Error::biz(
                    1001,
                    "优惠券不存在或不属于当前用户".to_string(),
                ));
            }
            let uc_by_id: std::collections::HashMap<i32, nextrade_core::entities::UserCoupon> =
                user_coupons.into_iter().map(|uc| (uc.id, uc)).collect();
            let definition_ids: Vec<i32> =
                uc_by_id.values().map(|uc| uc.coupon_id).collect();
            let definitions: std::collections::HashMap<i32, nextrade_core::entities::Coupon> =
                self.repos
                    .marketing
                    .coupon
                    .find_by_ids(&definition_ids)
                    .await?
                    .into_iter()
                    .map(|c| (c.coupon_id, c))
                    .collect();
            // 适用范围基数行：(product_id, brand_id, shop_id, 行小计)
            let scope_lines: Vec<(i32, i32, i32, Decimal)> = items
                .iter()
                .map(|it| {
                    (
                        it.product_id,
                        products.get(&it.product_id).map(|p| p.brand_id).unwrap_or(0),
                        it.shop_id,
                        it.price * Decimal::from(it.quantity),
                    )
                })
                .collect();
            for user_coupon_id in &coupon_used {
                let uc = uc_by_id.get(user_coupon_id).ok_or_else(|| {
                    Error::biz(1001, "优惠券不存在或不属于当前用户".to_string())
                })?;
                if uc.used_time != 0 || uc.order_id != 0 {
                    return Err(Error::biz(1001, "优惠券已使用".to_string()));
                }
                if i64::from(uc.start_date) > now_coupon {
                    return Err(Error::biz(1001, "优惠券未生效".to_string()));
                }
                if i64::from(uc.end_date) < now_coupon {
                    return Err(Error::biz(1001, "优惠券已过期".to_string()));
                }
                let coupon = definitions.get(&uc.coupon_id).ok_or_else(|| {
                    Error::biz(1001, format!("优惠券不存在: {}", uc.coupon_id))
                })?;
                if coupon.is_delete == Some(1) {
                    return Err(Error::biz(1001, "优惠券已失效".to_string()));
                }
                let shop_id = coupon.shop_id.unwrap_or(0);
                let range_data = parse_send_range_data(&coupon.send_range_data);
                let base = coupon_eligible_base(
                    coupon.send_range,
                    &range_data,
                    shop_id,
                    &scope_lines,
                )
                .ok_or_else(|| Error::biz(1001, "优惠券适用范围不支持".to_string()))?;
                if base <= Decimal::ZERO {
                    return Err(Error::biz(1001, "优惠券不适用于当前店铺商品".to_string()));
                }
                if base < coupon.min_order_amount {
                    return Err(Error::biz(1001, "优惠券未达到使用门槛".to_string()));
                }
                let this_discount = nextrade_core::models::trade::check::coupon_rule_discount(
                    coupon.coupon_type,
                    coupon.coupon_money,
                    coupon.coupon_discount,
                    coupon.max_order_amount,
                    base,
                );
                coupon_amount += this_discount;
                coupon_details.push((uc.coupon_id, shop_id, this_discount));
                valid_coupons.push(*user_coupon_id);
            }
        }

        // —— 运费模板（与结算页同一函数；会员包邮整单免运费，原版有）——
        let member_free_shipping = {
            let rank_id = self
                .repos
                .member
                .user
                .find_by_id(user_id)
                .await?
                .map(|u| u.rank_id);
            match rank_id {
                Some(rid) => {
                    crate::member::member_benefit::MemberBenefitService::new(self.repos.clone())
                        .resolve_free_shipping(user_id, rid)
                        .await?
                }
                None => false,
            }
        };
        let mut shipping = crate::trade::check::calculate_shipping(
            &self.repos,
            &lines,
            &products,
            &region_id_list,
            if effective_shipping_method == 2 {
                Some(2)
            } else {
                None
            },
            member_free_shipping,
        )
        .await?;

        // —— 同城配送配置接线（我方新增，与结算页同一口径）——
        // 仅同城配送（method = 3）且非 POS、非送礼物时消费门店
        // 同城配置：基础运费 > 0 的店铺以配置口径改写运费（见
        // trade::check::apply_local_delivery_fees）；配置同时供
        // 下方起送价校验复用。POS 收银恒为自提（method = 2）不
        // 触发；送礼物单配送由领取环节定址，运费不按门店同城
        // 配置改写（与送达时段豁免同口径）。
        let local_cfgs = if effective_shipping_method == 3 && !pos_mode && !gift_mode {
            let shop_ids: Vec<i32> = store_amounts.keys().copied().collect();
            let cfgs = crate::trade::check::load_local_delivery_cfgs(&self.repos, &shop_ids)
                .await?;
            // 会员包邮时不改写（包邮优先；local_cfgs 仍供起送价校验）
            if !member_free_shipping {
                crate::trade::check::apply_local_delivery_fees(
                    &self.repos,
                    &cfgs,
                    &mut shipping,
                    &lines,
                    &products,
                    dto.address_id,
                )
                .await?;
            }
            cfgs
        } else {
            std::collections::HashMap::new()
        };
        // —— 同城配送半径硬拦截（我方新增，用户 2026-12-13 裁定）——
        // 仅同城配送（method = 3）且非 POS、非送礼物时逐店校验：
        // 距离可证超门店半径且商家未开「超距也接」则拒单；无定位/
        // 无半径配置放行不误拦。自提（2）/快递（1）不拦。距离与
        // 距离溢价共用同一计算（check::local_delivery_distance_meters）。
        if nextrade_core::models::trade::local_delivery::radius_guard_applies(
            effective_shipping_method,
            pos_mode,
            gift_mode,
        ) {
            let shop_ids: Vec<i32> = store_amounts.keys().copied().collect();
            crate::trade::check::validate_local_delivery_radius(
                &self.repos,
                &local_cfgs,
                &shop_ids,
                dto.address_id,
            )
            .await?;
        }
        let shipping_fee = shipping.total;

        // —— 积分抵扣（与结算页同一函数）——
        let user = self
            .repos
            .member
            .user
            .find_by_id(user_id)
            .await?
            .ok_or_else(|| Error::biz_msg("用户不存在"))?;
        let cfg = self
            .repos
            .trade
            .check
            .find_config_values(&[
                "integralScale",
                "integralPercent",
                "integralPercentBaseAmount",
                "usePoints",
                nextrade_core::models::trade::local_delivery::CONFIG_INTRA_CITY_MIN_ORDER_AMOUNT_BASIS,
            ])
            .await?;
        let config_enabled = |key: &str| {
            cfg.get(key).map(|v| v.trim() == "1").unwrap_or(false)
        };
        let decimal_cfg = |key: &str, default: Decimal| {
            cfg.get(key)
                .and_then(|v| v.trim().parse::<Decimal>().ok())
                .unwrap_or(default)
        };
        let points = if config_enabled("usePoints") {
            nextrade_core::models::trade::check::calc_points(
                dto.use_points.unwrap_or(0),
                user.points,
                (product_amount - coupon_amount).max(Decimal::ZERO),
                decimal_cfg("integralScale", Decimal::ZERO),
                decimal_cfg("integralPercent", Decimal::ZERO),
                decimal_cfg("integralPercentBaseAmount", Decimal::ONE_HUNDRED),
            )
        } else {
            Default::default()
        };
        let points_amount = points.points_amount;

        // —— 地区税率（与结算页同一函数）——
        let (tax_rate, _) =
            crate::trade::check::resolve_tax_rate(&self.repos, &region_id_list).await;
        let taxable_base = (product_amount - coupon_amount - seckill_discount).max(Decimal::ZERO);
        let tax_rate_amount = crate::trade::check::calc_tax_amount(taxable_base, tax_rate);

        // 应付金额 = 商品 - 优惠券 + 运费 + 税额 - 积分抵扣（与结算页 totalAmount 一致）
        let total = (product_amount - coupon_amount + shipping_fee + tax_rate_amount - points_amount)
            .max(Decimal::ZERO);

        if lines.len() != 1 && products.values().any(|product| product.sale_mode == 2) {
            return Err(Error::biz(400, "定金预售商品请单独下单"));
        }
        // —— 定金预售：单商品 + product_presale.sale_mode = 2 ——
        let now_ts = utils::now_seconds() as i32;
        let mut presale_row: Option<nextrade_core::entities::OrderPresale> = None;
        let mut deposit_now = total;
        if lines.len() == 1 {
            let product_id = lines[0].product_id;
            if let Some(product) = products.get(&product_id) {
                if product.sale_mode == 2 {
                    if let Some(ps) = self
                        .repos
                        .catalog
                        .product_manage
                        .find_presale(product_id)
                        .await?
                    {
                        if !ps.accepts_deposit(i64::from(now_ts)) {
                            return Err(Error::biz(400, "当前不在定金支付时段内"));
                        }
                        let deposit = nextrade_core::models::trade::check::calc_deposit(
                            total,
                            ps.deposit_type,
                            ps.deposit_ratio,
                            ps.deposit_fixed_amount,
                            ps.is_round_down,
                        );
                        if deposit <= Decimal::ZERO || deposit >= total {
                            return Err(Error::biz(400, "请检查预售定金与商品金额"));
                        }
                        deposit_now = deposit;
                        presale_row = Some(nextrade_core::entities::OrderPresale {
                            presale_order_id: 0,
                            order_id: 0,
                            order_sn: order_sn.clone(),
                            product_id,
                            sale_mode: 2,
                            deposit_amount: deposit,
                            final_payment_amount: (total - deposit).max(Decimal::ZERO),
                            deposit_paid_time: None,
                            final_payment_start_time: None,
                            final_payment_paid_time: None,
                            presale_status: 0,
                            delivery_days: if ps.delivery_type == 1 {
                                Some(ps.delivery_relative_days.unwrap_or(0))
                            } else {
                                None
                            },
                            delivery_date: if ps.delivery_type == 2 {
                                ps.delivery_date
                            } else {
                                None
                            },
                            create_time: now_ts,
                            update_time: now_ts,
                        });
                    } else {
                        return Err(Error::biz(400, "商品缺少定金预售配置"));
                    }
                }
            }
        }

        // 自购与下单送礼使用相同的转赠资格，避免绕过活动限制。
        let digital_eligible = digital && !products.values().any(|p| p.product_type==Some(3) && p.sale_mode!=0)
            && (gift_mode || dto.upstream_forms.is_empty()) && !pos_mode && gift_exchange_card_id.is_none()
            && groupon_lines.is_empty() && seckill_lines.is_empty() && presale_row.is_none()
            && !items.iter().any(|it| it.is_gift == 1) && effective_shipping_method == 1;
        let gift_message: String = dto
            .gift_message
            .as_deref()
            .map(str::trim)
            .unwrap_or_default()
            .to_string();
        if gift_mode {
            if gift_message.chars().count() > 200 {
                return Err(Error::Validation("赠言不能超过200字".into()));
            }
            if effective_shipping_method == 2 {
                return Err(Error::biz(
                    400,
                    "送礼物订单需由好友填写收货地址，不支持到店自提".to_string(),
                ));
            }
            if gift_exchange_card_id.is_some() {
                return Err(Error::biz(
                    400,
                    "礼品卡兑换订单不能使用送礼物模式".to_string(),
                ));
            }
            if !groupon_lines.is_empty() {
                return Err(Error::biz(
                    400,
                    "拼团订单不能使用送礼物模式".to_string(),
                ));
            }
            if !seckill_lines.is_empty() {
                return Err(Error::biz(
                    400,
                    "秒杀订单不能使用送礼物模式".to_string(),
                ));
            }
            if presale_row.is_some() {
                return Err(Error::biz(
                    400,
                    "预售订单不能使用送礼物模式".to_string(),
                ));
            }
            if items.iter().any(|it| it.is_gift == 1) {
                return Err(Error::biz(
                    400,
                    "含活动赠品的订单不能使用送礼物模式".to_string(),
                ));
            }
            if !digital_eligible && items.iter().any(|it| it.product_type != 1) {
                return Err(Error::biz(
                    400,
                    "虚拟礼物需单独下单，不能与实物或其他类型商品混送".to_string(),
                ));
            }
        }

        // —— 同城配送送达时段校验（我方新增，论坛帖 467744）——
        // 仅同城配送（method = 3）且非 POS、非送礼物时生效：涉单店铺
        // 开启时段选择则必选并逐店校验（日期/时段/截单/容量），通过
        // 后落 order_delivery_slot（与订单同事务，见下方写入点）。
        // 未开启的店铺不要求选择，存量行为不变。
        let delivery_slot = if effective_shipping_method == 3 && !pos_mode && !gift_mode {
            let shop_ids: Vec<i32> = store_amounts.keys().copied().collect();
            crate::trade::delivery_slot::DeliverySlotService::new(self.repos.clone())
                .validate_for_order(&shop_ids, dto.delivery_time_slot.as_ref())
                .await?
        } else {
            None
        };
        // 预约接线（我方新增，论坛帖 497863+377834）：结算提交了预约
        // 选择（时段+日期成对）且单内含预约商品时生成预约计划——活动
        // 价照常作用于预约单（上方价格解析不分商品类型），时段名额在
        // 下单事务内守卫占用、与活动库存同事务校验（不超卖铁律），
        // 细则见 crate::trade::reservation 模块头注。POS 不走预约接线。
        let reservation_plan = if pos_mode {
            None
        } else {
            crate::trade::reservation::build_plan(&self.repos, dto, &items).await?
        };

        // —— 同城配送起送价校验（我方新增接线，口径可配置）——
        // 与时段校验同门（同城 + 非 POS + 非送礼物）：逐店按平台
        // 配置 intraCityMinOrderAmountBasis（原版 v5.8.63；默认
        // 档 3 = 现行活动价券前口径）取基数——1 券后（活动价
        // 店铺金额扣逐店券分摊：店铺券归店、平台券按店铺商品
        // 金额比例分摊，与结算试算 calc_coupons 同分摊函数）/
        // 2 商品原价 / 3 活动价券前——比对门店同城配置的起送价
        // （金额来源不变，只变基数），未达明确报错（店铺、起送
        // 价、差额），不静默放行。结算页已下发同口径差额并禁用
        // 提交，此处为提交兜底。
        if effective_shipping_method == 3 && !pos_mode && !gift_mode {
            use nextrade_core::models::trade::local_delivery::{
                min_order_basis_amount, min_order_shortfall, parse_min_order_amount_basis,
                CONFIG_INTRA_CITY_MIN_ORDER_AMOUNT_BASIS,
            };
            let min_order_basis = parse_min_order_amount_basis(
                cfg.get(CONFIG_INTRA_CITY_MIN_ORDER_AMOUNT_BASIS)
                    .map(String::as_str),
            );
            // 逐店券分摊（仅券后口径需要，其余口径不算）
            let coupon_per_store: std::collections::HashMap<i32, Decimal> =
                if min_order_basis
                    == nextrade_core::models::trade::local_delivery::MIN_ORDER_BASIS_AFTER_COUPON
                {
                    let mut per_store: std::collections::HashMap<i32, Decimal> =
                        std::collections::HashMap::new();
                    let mut platform_total = Decimal::ZERO;
                    for (_, coupon_shop_id, discount) in &coupon_details {
                        if *coupon_shop_id > 0 {
                            *per_store.entry(*coupon_shop_id).or_default() += *discount;
                        } else {
                            platform_total += *discount;
                        }
                    }
                    for (sid, share) in nextrade_core::models::trade::check::allocate_discount(
                        platform_total,
                        &store_amounts,
                    ) {
                        *per_store.entry(sid).or_default() += share;
                    }
                    per_store
                } else {
                    std::collections::HashMap::new()
                };
            for (shop_id, amount) in &store_amounts {
                let Some(cfg) = local_cfgs.get(shop_id) else {
                    continue;
                };
                if cfg.enabled != 1 {
                    continue;
                }
                let basis_amount = min_order_basis_amount(
                    min_order_basis,
                    *amount,
                    store_original_amounts
                        .get(shop_id)
                        .copied()
                        .unwrap_or_default(),
                    coupon_per_store.get(shop_id).copied().unwrap_or_default(),
                );
                if let Some(diff) = min_order_shortfall(basis_amount, cfg.min_order_amount) {
                    return Err(Error::biz(
                        1001,
                        format!(
                            "店铺 {shop_id} 同城配送未达到起送价 ¥{}，还差 ¥{diff} 才能下单",
                            cfg.min_order_amount
                        ),
                    ));
                }
            }
        }

        let order = Order {
            is_presale: if presale_row.is_some() { 1 } else { 0 },
            presale_type: presale_row.as_ref().map(|_| 2),
            // 订单类型：礼品卡兑换 12（原版 orderType=12）> 拼团 2 >
            // 预约 9/10 > 普通 0（拼团预约单保拼团型，预约信息落
            // order_reservations 行、与订单类型解耦）
            order_type: if gift_exchange_card_id.is_some() {
                Some(12)
            } else if !groupon_lines.is_empty() {
                Some(2)
            } else if let Some(plan) = &reservation_plan {
                Some(plan.order_type)
            } else {
                Some(0)
            },
            order_sn: order_sn.clone(),
            user_id,
            order_status: status::UNPAID,
            shipping_status: 0,
            pay_status: 0, // 0=未支付（1=支付中/2=已支付，PaymentStatus 口径）
            add_time: utils::now_seconds() as i32,
            buyer_note: dto.buyer_note.clone().unwrap_or_default(),
            shipping_method: effective_shipping_method,
            // 原版建单口径：配送类型同步写入订单头 shipping_type_id/name
            // （同城=3 是派送单生产者的触发条件，见 shipping_type_snapshot）。
            shipping_type_id: shipping_type_snapshot(effective_shipping_method).0,
            shipping_type_name: shipping_type_snapshot(effective_shipping_method)
                .1
                .to_string(),
            pay_type_id: dto.pay_type_id.unwrap_or(0),
            consignee,
            mobile,
            email,
            address,
            region_ids,
            region_names,
            use_points: points.used_points,
            // 积分兑换单标记（我方修复）：以购物车行 type=3 为准落库，
            // 取消/退款积分返还钩子据此走兑换口径；普通单显式写 0。
            is_exchange_order: Some(
                i32::from(is_exchange_cart(
                    &lines.iter().map(|l| l.r#type).collect::<Vec<_>>(),
                )),
            ),
            points_amount,
            shop_id: header_shop_id(&items),
            vendor_id: crate::trade::order_split::header_vendor_id(&items),
            is_valid: 1,
            is_del: 0,
            total_amount: total,
            paid_amount: Decimal::ZERO,
            unpaid_amount: deposit_now,
            product_amount,
            coupon_amount,
            shipping_fee,
            discount_amount: seckill_discount,
            tax_rate: Some(tax_rate),
            tax_rate_amount: Some(tax_rate_amount),
            order_source: dto.order_source.clone().unwrap_or_else(|| "web".into()),
            pos_user_id: dto.pos_user_id,
            ..Default::default()
        };

        // 卡密预售只允许独立购买，避免混合拆单或赠品绕过交付队列。
        let mut card_presale = None;
        for product in products.values().filter(|p| p.product_type == Some(3) && p.sale_mode != 0) {
            if items.len()!=1 || gift_mode || pos_mode || !groupon_lines.is_empty() || !seckill_lines.is_empty() {
                return Err(Error::biz(400,"卡密预售请单独下单，不支持送礼或活动合购"));
            }
            let rule = self.repos.catalog.product_manage.find_presale(product.product_id).await?
                .filter(|r| r.status == 1 && r.sale_mode == product.sale_mode)
                .ok_or_else(|| Error::biz(400,"卡密预售规则不可用"))?;
            card_presale = Some((product.sale_mode, rule.delivery_type == 3));
        }
        // 上游货源规格校验（Shop Bot 货源对接，我方新增）：命中绑定的
        // 订单行做填单表单合法性 + stock 型实时库存（付款前实时查的上游
        // 口径在结算提交时执行）；绑定经统一解析（SKU 级优先、商品级
        // 兜底，2026-12-09 双层改造），无绑定行逐行跳过、行为不变。
        {
            let upstream_svc =
                crate::catalog::upstream_source::UpstreamSourceService::new(self.repos.clone());
            let pairs: Vec<(i32, i32, i32)> = items
                .iter()
                .map(|i| (i.product_id, i.sku_id, i.quantity))
                .collect();
            upstream_svc.validate_order_items(&pairs, card_presale, digital && gift_mode, &dto.upstream_forms).await?;
        }

        // 「扣库存 + 写订单」同一事务：任一行库存不足或订单写入失败，
        // 事务整体回滚，不残留已扣库存（原 Java 由 @Transactional 保证）。
        let mut groupon_record_id: Option<i64> = None;
        // 送礼物领取 token 明文（事务内生成，仅随建单响应返回一次）
        let mut gift_token: Option<String> = None;

        // 幂等并发冲突标记：建单事务内登记键已被先行事务占用时置位，
        // 本事务回滚后据此返回原单而非报错（见事务块后处理）。
        let mut idem_conflict = false;
        let order_id = {
            let mut tx = self
                .repos.trade.order
                .begin()
                .await
                .map_err(|e| Error::Database(e.to_string()))?;

            let mut deducted: Vec<(i32, Option<i32>, i32)> = Vec::with_capacity(items.len());
            let mut result: Result<i32> = Ok(0);

            // 幂等登记（与建单同事务，先占键再扣库存/建单）：同键并发
            // 双发时，后到事务的登记 INSERT 会阻塞至先行事务提交，
            // 随后主键唯一约束冲突 → 本事务整体回滚（已扣库存随回滚
            // 撤销，不会双扣），出事务后按登记行返回原单。登记行随
            // 本事务回滚一并消失，建单失败（库存不足等）不留占键，
            // 同键修正后重试可正常建单。
            if let Some(key) = idem_key.as_deref() {
                match sqlx::query(
                    "INSERT INTO order_idempotency \
                     (user_id, idem_key, order_id, order_sn, response_json, add_time) \
                     VALUES ($1, $2, NULL, $3, '', $4)",
                )
                .bind(user_id)
                .bind(key)
                .bind(&order_sn)
                .bind(utils::now_seconds() as i32)
                .execute(&mut *tx)
                .await
                {
                    Ok(_) => {}
                    Err(e) if is_unique_violation(&e) => {
                        idem_conflict = true;
                        result = Err(Error::biz(1001, "重复提交".to_string()));
                    }
                    Err(e) => {
                        result = Err(Error::Database(e.to_string()));
                    }
                }
            }

            for (idx, item) in items.iter().enumerate() {
                let pid = item.product_id;
                let qty = item.quantity;
                if item.is_gift == 1 {
                    let gift_id = item
                        .promotion_data
                        .as_deref()
                        .and_then(|raw| serde_json::from_str::<serde_json::Value>(raw).ok())
                        .and_then(|v| v.get("giftId").and_then(|g| g.as_i64()))
                        .and_then(|g| i32::try_from(g).ok())
                        .unwrap_or(0);
                    match self
                        .repos
                        .marketing
                        .product_gift
                        .dec_gift_stock_in_tx(&mut tx, gift_id, qty)
                        .await
                    {
                        Ok(true) => {}
                        Ok(false) => {
                            result = Err(Error::InsufficientStock {
                                product_id: pid.to_string(),
                                stock: 0,
                            });
                            break;
                        }
                        Err(e) => {
                            result = Err(e);
                            break;
                        }
                    }
                    continue;
                }
                // 预约行（预约接线命中时）：可售量由时段容量承载、
                // 不扣商品库存（与购物车对预约商品跳过商品库存校验的
                // 既有口径一致）；名额占用在订单落库后同事务执行。
                if reservation_plan.as_ref().is_some_and(|p| p.matches(item)) {
                    continue;
                }
                if matches!(card_presale, Some((_, true))) { continue; }
                // 无 SKU 商品（sku_id 缺省）必须按 product_stock 扣减：
                // 传 Some(0) 会 UPDATE product_sku WHERE sku_id=0 → 0 行 → 误报库存不足。
                let sku = lines.get(idx).and_then(|l| l.sku_id);
                match self
                    .repos.catalog.product
                    .deduct_stock_in_tx(&mut tx, pid, sku, qty)
                    .await
                {
                    Ok(true) => deducted.push((pid, sku, qty)),
                    Ok(false) => {
                        result = Err(Error::InsufficientStock {
                            product_id: pid.to_string(),
                            stock: 0,
                        });
                        break;
                    }
                    Err(e) => {
                        result = Err(e);
                        break;
                    }
                }
            }

            if result.is_ok() {
                result = self
                    .repos.trade.order
                    .insert_order_in_tx(&mut tx, &order, &items)
                    .await;
            }

            if let Ok(id) = &result {
                if digital_eligible {
                    sqlx::query("INSERT INTO order_digital_access(order_id,mode) VALUES ($1,$2)")
                        .bind(*id).bind(if gift_mode { "gift" } else { "sealed" })
                        .execute(&mut *tx).await.map_err(|e| Error::Database(e.to_string()))?;
                }
            }

            if let (Ok(id), Some((contact, hash))) = (&result, guest) {
                sqlx::query("INSERT INTO guest_order_access (order_id, contact, password_hash) VALUES ($1,$2,$3)")
                    .bind(*id).bind(contact).bind(hash).execute(&mut *tx).await
                    .map_err(|e| Error::Database(e.to_string()))?;
            }

            // 优惠券原子核销（与建单同事务）：任一券核销失败
            // （并发已被占用/过期/不属于买家）整单回滚，抵扣
            // 不得脱离核销生效（审计 B1）。
            if result.is_ok() && !valid_coupons.is_empty() {
                if let Some(order_id) = result.as_ref().ok().copied() {
                    let now_coupon = utils::now_seconds();
                    for user_coupon_id in &valid_coupons {
                        match self
                            .repos
                            .marketing
                            .coupon
                            .try_mark_used_in_tx(
                                &mut tx,
                                *user_coupon_id,
                                user_id,
                                order_id,
                                now_coupon,
                            )
                            .await
                        {
                            Ok(true) => {}
                            Ok(false) => {
                                result = Err(Error::biz(
                                    1001,
                                    "优惠券已被使用或已过期，请刷新后重试".to_string(),
                                ));
                                break;
                            }
                            Err(e) => {
                                result = Err(e);
                                break;
                            }
                        }
                    }
                }
            }

            // 幂等登记回填订单号（与建单同事务）：事务提交后登记行即
            // 完整，窗口内同键提交由 create 入口的重放查询返回原单。
            if result.is_ok() {
                if let (Some(key), Some(oid)) =
                    (idem_key.as_deref(), result.as_ref().ok().copied())
                {
                    if let Err(e) = sqlx::query(
                        "UPDATE order_idempotency SET order_id = $1 \
                         WHERE user_id = $2 AND idem_key = $3",
                    )
                    .bind(oid)
                    .bind(user_id)
                    .bind(key)
                    .execute(&mut *tx)
                    .await
                    {
                        result = Err(Error::Database(e.to_string()));
                    }
                }
            }

            // 预约名额占用 + 预约行落库（与订单同事务）：时段余量不足
            // 或预约行写入失败 → 整体回滚（商品/活动库存扣减、拼团
            // 记录与订单同事务），活动不得突破时段容量（不超卖铁律）。
            if result.is_ok() {
                if let (Some(plan), Some(order_id)) =
                    (&reservation_plan, result.as_ref().ok().copied())
                {
                    if let Err(e) = crate::trade::reservation::reserve_in_tx(
                        &self.repos,
                        &mut tx,
                        plan,
                        order_id,
                    )
                    .await
                    {
                        result = Err(e);
                    }
                }
            }

            // 上游货源采购预登记（Shop Bot 货源对接，我方新增）：绑定 SKU
            // 的订单行同事务写 upstream_order_log(awaiting_payment)，支付
            // 成功后由钩子触发采购；无绑定行时不写任何记录。
            if result.is_ok() {
                if let Some(order_id) = result.as_ref().ok().copied() {
                    let rows: Vec<(i32, i32, i32, i32)> = sqlx::query_as(
                        "SELECT item_id, product_id, sku_id, quantity FROM order_item WHERE order_id = $1",
                    )
                    .bind(order_id)
                    .fetch_all(&mut *tx)
                    .await
                    .map_err(|e| Error::Database(e.to_string()))?;
                    if !rows.is_empty() {
                        let upstream_svc =
                            crate::catalog::upstream_source::UpstreamSourceService::new(
                                self.repos.clone(),
                            );
                        if let Err(e) = upstream_svc
                            .prepare_logs_in_tx(
                                &mut tx,
                                order_id,
                                &order_sn,
                                user_id,
                                &rows,
                                card_presale,
                                digital && gift_mode,
                                &dto.upstream_forms,
                            )
                            .await
                        {
                            result = Err(e);
                        }
                    }
                }
            }

            // 拼团记录（与订单同事务；开团/参团状态机）
            if result.is_ok() && !groupon_lines.is_empty() {
                if let Some(order_id) = result.as_ref().ok().copied() {
                    for (product_name, line) in &groupon_lines {
                        match crate::trade::groupon::create_record_in_tx(
                            &mut tx,
                            &self.repos,
                            user_id,
                            &user.username,
                            order_id,
                            &order_sn,
                            product_name,
                            line,
                        )
                        .await
                        {
                            Ok(id) => {
                                if groupon_record_id.is_none() {
                                    groupon_record_id = Some(id);
                                }
                            }
                            Err(e) => {
                                result = Err(e);
                                break;
                            }
                        }
                    }
                }
            }

            // 秒杀库存扣减（与订单同事务，失败整体回滚）
            if result.is_ok() {
                for (rec_id, qty, _, _, _, _) in &seckill_lines {
                    match self
                        .repos
                        .marketing
                        .seckill
                        .dec_stock_inc_sales_in_tx(&mut tx, *rec_id, *qty)
                        .await
                    {
                        Ok(true) => {}
                        Ok(false) => {
                            result = Err(Error::biz(1001, "秒杀库存不足".to_string()));
                            break;
                        }
                        Err(e) => {
                            result = Err(e);
                            break;
                        }
                    }
                }
            }

            // 预售订单信息与订单同事务写入，避免「订单在、预售信息丢」
            if result.is_ok() {
                if let Some(mut row) = presale_row.clone() {
                    if let Some(order_id) = result.as_ref().ok() {
                        row.order_id = *order_id;
                        result = self
                            .repos
                            .payment
                            .pay
                            .insert_presale_in_tx(&mut tx, &row)
                            .await
                            .map(|_| row.order_id);
                    }
                }
            }

            // 随单发票申请与订单同事务写入（order_invoice + order.invoice_data）
            if result.is_ok() {
                if let (Some(order_id), Some(ref inv)) =
                    (result.as_ref().ok().copied(), &dto.invoice_data)
                {
                    if let Some(inv_type) = inv.invoice_type {
                        if inv_type > 0 {
                            let company_name = inv
                                .company_name
                                .as_deref()
                                .or(inv.title.as_deref())
                                .unwrap_or("个人");
                            let company_code = inv.tax_no.as_deref();
                            let title_type = if inv_type == 2 {
                                2
                            } else {
                                inv.title_type.unwrap_or(1)
                            };
                            match self
                                .repos
                                .trade
                                .order_invoice_client
                                .insert_invoice_in_tx(
                                    &mut tx,
                                    user_id,
                                    order_id,
                                    inv_type,
                                    title_type,
                                    company_name,
                                    company_code,
                                    None,
                                    inv.tax_phone.as_deref(),
                                    None,
                                    None,
                                    inv.content.as_deref(),
                                    total,
                                    inv.mobile.as_deref(),
                                    inv.email.as_deref(),
                                    now_ts,
                                )
                                .await
                            {
                                Ok(inv_id) => {
                                    let invoice_json = serde_json::json!({
                                        "id": inv_id,
                                        "orderId": order_id,
                                        "userId": user_id,
                                        "invoiceType": inv_type,
                                        "titleType": title_type,
                                        "companyName": company_name,
                                        "companyCode": company_code.unwrap_or(""),
                                        "amount": total.to_string(),
                                        "status": 0,
                                        "addTime": now_ts.to_string(),
                                    })
                                    .to_string();
                                    if let Err(e) = self
                                        .repos
                                        .trade
                                        .order
                                        .update_invoice_data_in_tx(&mut tx, order_id, &invoice_json)
                                        .await
                                    {
                                        result = Err(e);
                                    }
                                }
                                Err(e) => {
                                    result = Err(e);
                                }
                            }
                        }
                    }
                }
            }

            // 同城送达时段行与订单同事务写入（order_delivery_slot，
            // 迁移 025）：「有订单必有时段行」原子成立
            if result.is_ok() {
                if let (Some(oid), Some(slot)) =
                    (result.as_ref().ok().copied(), delivery_slot.as_ref())
                {
                    if let Err(e) =
                        crate::trade::delivery_slot::DeliverySlotService::insert_in_tx(
                            &mut tx,
                            oid,
                            &order_sn,
                            order.shop_id,
                            slot,
                            now_ts,
                        )
                        .await
                    {
                        result = Err(e);
                    }
                }
            }

            // 送礼物行与订单同事务写入（order_gift，迁移 014）：
            // 「有订单必有礼物行」原子成立，token 明文仅在此返回一次
            if result.is_ok() && gift_mode {
                if let Some(oid) = result.as_ref().ok().copied() {
                    match crate::trade::gift_order::GiftOrderService::insert_in_tx(
                        &mut tx,
                        oid,
                        &order_sn,
                        user_id,
                        &gift_message,
                        now_ts,
                    )
                    .await
                    {
                        Ok(token) => gift_token = Some(token),
                        Err(e) => {
                            result = Err(e);
                        }
                    }
                }
            }

            match result {
                Ok(id) => {
                    tx.commit().await.map_err(|e| Error::Database(e.to_string()))?;
                    id
                }
                Err(e) => {
                    // 事务回滚即撤消本事务内已扣的库存，无需手工补偿
                    let _ = tx.rollback().await;
                    // 库存被回滚，需失效详情缓存避免读到脏数据
                    for (pid, _, _) in &deducted {
                        self.product.invalidate_detail_cache(*pid).await;
                    }
                    if idem_conflict {
                        // 同键并发双发：先行事务已提交，原单即结果。
                        // 返回占位 0，由事务块后统一走重放返回。
                        0
                    } else {
                        return Err(e);
                    }
                }
            }
        };

        if idem_conflict {
            // 先行事务提交后登记行即可见；极少数时序下多试几次。
            let key = idem_key.as_deref().expect("idem_conflict implies key");
            for _ in 0..5 {
                if let Some(vo) = self.idempotent_replay(user_id, key).await? {
                    return Ok(vo);
                }
                tokio::time::sleep(std::time::Duration::from_millis(100)).await;
            }
            return Err(Error::biz(1001, "订单已提交，请勿重复提交".to_string()));
        }

        for item in items.iter_mut() {
            item.order_id = order_id;
        }

        // —— 店铺金额明细 + 优惠券明细落库（拆单数据源，对应原版结算
        // creatOrderAmountDetail / saveOrderCouponDetails）——
        // 尽力而为：失败仅告警，拆单侧有按商品额分摊的兜底口径。
        // 平台券与秒杀折扣无店铺归属，按店铺商品额分摊写入明细行，
        // 保证 Σ明细 == 父单总额（最后一店承接尾差）。
        {
            fn split_by_product(
                total: Decimal,
                store_amounts: &std::collections::BTreeMap<i32, Decimal>,
                product_amount: Decimal,
            ) -> std::collections::BTreeMap<i32, Decimal> {
                let mut out = std::collections::BTreeMap::new();
                let mut rest = total;
                let n = store_amounts.len();
                for (idx, (shop, amt)) in store_amounts.iter().enumerate() {
                    let share = if idx + 1 == n {
                        rest
                    } else if product_amount > Decimal::ZERO {
                        let s = (total * *amt / product_amount).round_dp(2);
                        rest -= s;
                        s
                    } else {
                        Decimal::ZERO
                    };
                    out.insert(*shop, share);
                }
                out
            }
            let admin_repo = &self.repos.trade.order_admin;
            let platform_coupon_total: Decimal = coupon_details
                .iter()
                .filter(|(_, s, _)| *s == 0)
                .map(|(_, _, a)| *a)
                .sum();
            let platform_shares =
                split_by_product(platform_coupon_total, &store_amounts, product_amount);
            let discount_shares =
                split_by_product(seckill_discount, &store_amounts, product_amount);
            for shop_id in store_amounts.keys() {
                let shop_coupon: Decimal = coupon_details
                    .iter()
                    .filter(|(_, s, _)| s == shop_id)
                    .map(|(_, _, a)| *a)
                    .sum();
                let detail = nextrade_core::entities::OrderAmountDetail {
                    order_discount_detail_id: 0,
                    order_id: Some(order_id),
                    shop_id: Some(*shop_id),
                    shipping_fee: Some(
                        shipping.per_store.get(shop_id).copied().unwrap_or_default(),
                    ),
                    discount_amount: Some(
                        discount_shares.get(shop_id).copied().unwrap_or_default(),
                    ),
                    coupon_amount: Some(
                        shop_coupon + platform_shares.get(shop_id).copied().unwrap_or_default(),
                    ),
                    time_discount_amount: Some(Decimal::ZERO),
                };
                if let Err(e) = admin_repo.insert_amount_detail(&detail).await {
                    tracing::warn!("订单 {order_id} 店铺金额明细写入失败: {e}");
                }
            }
            for (coupon_id, shop_id, amount) in &coupon_details {
                let row = nextrade_core::entities::OrderCouponDetail {
                    order_coupon_detail_id: 0,
                    order_id: Some(order_id),
                    shop_id: Some(*shop_id),
                    coupon_id: Some(*coupon_id),
                    coupon_fee: Some(*amount),
                };
                if let Err(e) = admin_repo.insert_coupon_detail(&row).await {
                    tracing::warn!("订单 {order_id} 优惠券明细写入失败: {e}");
                }
            }
        }

        // 清理已下单购物车行
        let cart_ids: Vec<i32> = lines.iter().map(|l| l.cart_id).collect();
        if let Err(e) = self.cart.remove(user_id, &cart_ids).await {
            tracing::warn!("清理购物车失败: {e}");
        }

        // 优惠券已在建单事务内原子核销（失败整单回滚），此处不再
        // 事务外 best-effort 占用（审计 B1）。

        // 扣减积分（与结算页口径一致；失败仅告警，避免已建订单接口失败）。
        // 注：订单事务已提交，此处 DB 异常同样只告警——曾用 `?` 上抛，
        // 会造成「接口报错但订单已建」的响应面异常（验收实测 submit
        // 多次响应错误但订单已落库的成因之一），与本函数其余提交后
        // 步骤（清购物车/占用优惠券/礼品卡/流水）的 best-effort 口径对齐。
        if points.used_points > 0 {
            match self
                .repos
                .member
                .user
                .try_debit_points(user_id, points.used_points)
                .await
            {
                Ok(true) => {}
                Ok(false) => {
                    tracing::warn!(
                        "订单 {order_id} 积分扣减失败: user={user_id}, points={}",
                        points.used_points
                    );
                }
                Err(e) => {
                    tracing::warn!("订单 {order_id} 积分扣减异常（订单已建，跳过）: {e}");
                }
            }
        }

        // 扣减成功，失效商品详情缓存
        for line in &lines {
            self.product.invalidate_detail_cache(line.product_id).await;
        }

        tracing::info!("创建订单成功: order_id={order_id}, sn={order_sn}, user={user_id}");

        // —— 礼品卡（标准对齐 D5/D6）：在余额之前抵扣 ——
        // 兑换流（购物车行带 giftCardsId）：卡已在 useCard 核销，商品金额由卡
        // 覆盖，只记 gift_card_amount（不扣储值余额、不写 usage_log）。
        // 普通流：所选储值卡在卡仓储事务内行锁扣 balance 并写 usage_log
        // type=1，失败（卡已不可用/余额为 0）仅告警不回滚订单。
        let mut gift_card_used = Decimal::ZERO;
        if presale_row.is_none() {
            if gift_exchange_card_id.is_some() {
                gift_card_used =
                    (product_amount - coupon_amount - points.points_amount).max(Decimal::ZERO);
            } else {
                let (sel_id, sel_sn) =
                    nextrade_core::models::trade::check::resolve_gift_card_selection(
                        dto.use_gift_card_id,
                        dto.use_gift_card_sn.as_deref(),
                    );
                if sel_id.is_some() || sel_sn.is_some() {
                    let now_gc = utils::now_seconds();
                    // 适用范围（我方新增）：限定卡的抵扣上限 = 范围内商品应付额
                    // （与结算 check 同口径 `scoped_deduct_base`）；全部商品卡
                    // cap = total，行为与改造前逐分一致。范围读取失败时回落
                    // total（不因范围读取失败阻断已成立的抵扣，与本段既有
                    // 「抵扣失败仅告警」口径一致）。
                    let mut cap = total;
                    if let Ok(Some(group_id)) = self
                        .repos
                        .marketing
                        .gift_card_issue
                        .find_owned_card_group_id(user_id, sel_id, sel_sn.as_deref())
                        .await
                    {
                        if let Ok(Some((scope_type, pids, cids))) = self
                            .repos
                            .marketing
                            .gift_card_groups
                            .find_scope(group_id)
                            .await
                        {
                            if scope_type != 0 {
                                let pairs = self
                                    .repos
                                    .marketing
                                    .gift_card_groups
                                    .list_category_pairs()
                                    .await
                                    .unwrap_or_default();
                                let scope =
                                    GiftCardScope::from_parts(scope_type, pids, cids, &pairs);
                                cap = scoped_deduct_base(
                                    &scope,
                                    &gift_scope_lines,
                                    product_amount,
                                    total,
                                );
                            }
                        }
                    }
                    match self
                        .repos
                        .marketing
                        .gift_card_issue
                        .deduct_stored_card(
                            user_id,
                            sel_id,
                            sel_sn.as_deref(),
                            order_id,
                            cap,
                            now_gc,
                        )
                        .await
                    {
                        Ok(Some(res)) => gift_card_used = res.amount,
                        Ok(None) => {
                            tracing::warn!(
                                "订单 {order_id} 礼品卡抵扣未生效（卡不可用）: user={user_id}"
                            );
                        }
                        Err(e) => {
                            tracing::warn!("订单 {order_id} 礼品卡抵扣失败: {e}");
                        }
                    }
                }
            }
            if gift_card_used > Decimal::ZERO {
                let _ = self
                    .repos
                    .trade
                    .order
                    .set_gift_card_amount(order_id, gift_card_used)
                    .await;
            }
        }

        // —— 余额抵扣（Java `OrderCheckServiceImpl#calcBalanceDeduction`）——
        // 定金预售：本次只支付定金，余额抵扣留给尾款阶段（避免把定金当全款结算）
        let mut online_amount = if presale_row.is_some() {
            deposit_now
        } else {
            (total - gift_card_used).max(Decimal::ZERO)
        };
        let mut return_type = 1_i32;
        let mut final_balance_used = Decimal::ZERO;
        if presale_row.is_none() {
            // 礼品卡已全额覆盖：直接标记已付（礼品卡抵扣计入 paid_amount）
            if gift_card_used >= total && total > Decimal::ZERO {
                let now = utils::now_seconds() as i32;
                // 订单已落库：标记已付的 DB 异常只告警，不再上抛造成
                // 「报错但订单已建」（状态滞后由对账兜底，见积分处注释）。
                let marked = match self
                    .repos
                    .trade
                    .order
                    .mark_paid(order_id, now, total)
                    .await
                {
                    Ok(v) => v,
                    Err(e) => {
                        tracing::warn!("订单 {order_id} 礼品卡全额标记已付异常（订单已建）: {e}");
                        false
                    }
                };
                if marked {
                    online_amount = Decimal::ZERO;
                    return_type = 2;
                }
            } else if gift_card_used > Decimal::ZERO {
                let _ = self
                    .repos
                    .trade
                    .order
                    .apply_partial_payment(order_id, gift_card_used)
                    .await;
            }
        if let Some(requested) = dto.use_balance {
            if requested > Decimal::ZERO {
                // 订单已落库：读余额的 DB 异常只告警并按可用 0 处理
                // （保守口径：不动钱），不再上抛造成「报错但订单已建」。
                let available = match self.repos.member.user.find_by_id(user_id).await {
                    Ok(u) => u.map(|u| u.available_balance()).unwrap_or(Decimal::ZERO),
                    Err(e) => {
                        tracing::warn!("订单 {order_id} 读取买家余额异常，跳过余额抵扣: {e}");
                        Decimal::ZERO
                    }
                };
                let mut balance_used = requested
                    .min((total - gift_card_used).max(Decimal::ZERO))
                    .min(available);
                if balance_used > Decimal::ZERO {
                    // 同上：扣款 DB 异常按未扣处理（不动钱），只告警。
                    let debited = match self
                        .repos
                        .member
                        .user
                        .try_debit_balance(user_id, balance_used)
                        .await
                    {
                        Ok(v) => v,
                        Err(e) => {
                            tracing::warn!("订单 {order_id} 余额扣减异常，按未扣处理: {e}");
                            false
                        }
                    };
                    if !debited {
                        balance_used = Decimal::ZERO;
                    }
                }
                if balance_used > Decimal::ZERO {
                    final_balance_used = balance_used;
                    let _ = self
                        .repos
                        .trade
                        .order
                        .set_balance_amount(order_id, balance_used)
                        .await;
                    let now = utils::now_seconds() as i32;
                    if balance_used + gift_card_used >= total {
                        // 同上：标记已付 DB 异常只告警（余额已扣、状态
                        // 滞后由对账兜底），不向已落库订单的调用方报错。
                        let marked = match self
                            .repos
                            .trade
                            .order
                            .mark_paid(order_id, now, total)
                            .await
                        {
                            Ok(v) => v,
                            Err(e) => {
                                tracing::warn!(
                                    "订单 {order_id} 余额付清标记已付异常（订单已建）: {e}"
                                );
                                false
                            }
                        };
                        if marked {
                            online_amount = Decimal::ZERO;
                            return_type = 2;
                            self.write_balance_paylog(order_id, &order_sn, total, balance_used, now)
                                .await;
                        }
                    } else {
                        let _ = self
                            .repos
                            .trade
                            .order
                            .apply_partial_payment(order_id, balance_used)
                            .await;
                        online_amount =
                            (total - gift_card_used - balance_used).max(Decimal::ZERO);
                        self.write_balance_paylog(order_id, &order_sn, total, balance_used, now)
                            .await;
                    }
                }
            }
        }
        }

        // —— 分销生成链·下单节点（best-effort，失败仅告警）——
        // 微商模式（distributionMode=2）：招募方式含「消费自动招募」时，
        // 买家首单自动成为分销员（原版 WechatBizRecruitService 口径）；
        // 推广模式（=1）：按购物车行暂存的 salesman_id 归属在下单时
        // 生成推广佣金（原版 OrderCheckServiceImpl 口径）。
        {
            let attributions: Vec<(i32, Option<i32>, i32)> = lines
                .iter()
                .filter(|l| l.salesman_id > 0)
                .map(|l| (l.product_id, l.sku_id, l.salesman_id))
                .collect();
            let generation =
                crate::marketing::salesman_generation::SalesmanGenerationService::new(
                    self.repos.clone(),
                );
            if let Err(e) = generation
                .on_order_submitted(user_id, order_id, &attributions)
                .await
            {
                tracing::warn!("订单 {order_id} 分销生成链（下单节点）失败: {e}");
            }
            // 提交即全额付清（礼品卡/余额全额覆盖，return_type=2）：订单已在
            // 上方 mark_paid，不会再走支付回调，同步补触发支付节点生成
            // （on_order_paid 内含整单防重，多通道重复触发不会双记）。
            if return_type == 2 {
                if let Err(e) = generation.on_order_paid(order_id).await {
                    tracing::warn!("订单 {order_id} 分销生成链（提交即付清）失败: {e}");
                }
                // 骑手 MVP 派送单生产者（同为 best-effort；内含订单级幂等）。
                let dispatch = crate::o2o::delivery_dispatch::DeliveryDispatchService::new(
                    self.repos.clone(),
                );
                if let Err(e) = dispatch.on_order_paid(order_id).await {
                    tracing::warn!("订单 {order_id} 派送单生产（提交即付清）失败: {e}");
                }
            }
        }

        // 余额或礼品卡全额抵扣成功后不会再走支付回调。与回调保持相同顺序：
        // 直接绑定的卡组先发卡，货源绑定的订单行留给拆单后的履约钩子。
        if return_type == 2 && items.iter().any(|item| item.product_type == 3) {
            self.allocate_local_cards(order_id, &order, utils::now_seconds() as i32).await;
        }

        // —— 跨店拆单（方案 A，原版 splitOrderAtSubmit）——
        // 排在礼品卡/余额抵扣与分销生成之后：子单金额以抵扣落定后的父单
        // 为准，生成在父单明细上的佣金行由拆单内重映射带走。尽力而为：
        // 失败仅记错误日志，未拆订单在支付时由 splitStoreOrder 兜底拆分。
        {
            let split = crate::trade::order_split::OrderSplitService::new(self.repos.clone());
            if let Err(e) = split.split_order_at_submit(order_id).await {
                tracing::error!("订单 {order_id} 提交拆单失败（支付时兜底）: {e}");
            }
            if return_type == 2 {
                // 提交即付清：同步激活子单（原版 setOrderPaid 末尾 splitStoreOrder）。
                if let Err(e) = split.split_store_order(order_id).await {
                    tracing::error!("订单 {order_id} 提交即付清子单激活失败: {e}");
                }
            }
        }

        if return_type == 2 {
            let upstream =
                crate::catalog::upstream_source::UpstreamSourceService::new(self.repos.clone());
            upstream.on_order_paid(order_id).await;
        }

        // —— 费率快照（原版有·v6.0.1 RecordRateServiceImpl）——
        // 拆单落定后父单+子单逐单写 record_rate，结算按快照扣平台
        // 服务费（此前无人写表、费率恒 0，6 个费率字段零消费）。
        // best-effort：失败记日志不阻断下单，结算缺行按 0 费率。
        {
            let record_rate =
                crate::trade::record_rate::RecordRateService::new(self.repos.clone());
            if let Err(e) = record_rate.save_order_record_rates(order_id).await {
                tracing::error!("订单 {order_id} 费率快照写入失败（结算按 0 费率）: {e}");
            }
        }

        // —— 新订单通知（v6 B4 补齐，AdminMsgTypeEnum.NEW_ORDER = 11）——
// 此前下单链整体无新订单消息。口径对齐 v6
// `sendNewOrderMsgWithChildren`：店铺/平台由父单消息覆盖
// （按子单所属店铺去重各一条），拆单子单只通知各自供应商，
// 避免同店多供应商时店铺收到多条、供应商收到他家子单消息。
// best-effort：通知失败不阻断下单。
{
let children = self
.repos
.trade
.order_admin
.find_children(order_id)
.await
.unwrap_or_default();
let title = format!("新订单通知：{},金额：{}", order_sn, total);
let content = "您有新订单，请注意查看。".to_string();
let related = serde_json::json!({ "orderId": order_id}).to_string();
let mut shop_ids: Vec<i32> = Vec::new();
if children.is_empty() {
shop_ids.push(header_shop_id(&items));
} else {
for child in &children {
if!shop_ids.contains(&child.shop_id) {
shop_ids.push(child.shop_id);
}
}
}
for shop_id in shop_ids {
let _ = self
.repos
.system
.admin_msg
.create_message(11, shop_id, order_id, &title, &content, &related)
.await;
}
if children.is_empty() {
if let Some(vendor_id) =
crate::trade::order_split::header_vendor_id(&items)
{
let _ = self
.repos
.system
.admin_msg
.create_vendor_message(
11,
vendor_id,
header_shop_id(&items),
order_id,
&title,
&content,
&related,
)
.await;
}
} else {
for child in &children {
if let Some(vendor_id) = child.vendor_id.filter(|v| *v > 0) {
let child_related =
serde_json::json!({ "orderId": child.order_id}).to_string();
let _ = self
.repos
.system
.admin_msg
.create_vendor_message(
11,
vendor_id,
child.shop_id,
child.order_id,
&title,
&content,
&child_related,
)
.await;
}
}
}
}

        // —— 商家短信（原版有·v5.8.67，best-effort，失败仅记日志）——
        // 对应 v6 OrderCheckServiceImpl 提交末尾 NEW_ORDER_SHOP：拆单
        // 落定后按所属店铺/门店逐单发（门店不回退、POS 不发、同店拆单
        // 去重，规则见 system::shop_sms）。提交即付清（return_type=2）
        // 不走支付回调，同步补发支付完成商家短信（v6 setOrderPaid 链）。
        if !pos_mode {
            let shop_sms =
                crate::system::shop_sms::ShopSmsService::new(self.repos.clone());
            shop_sms.send_new_order_shop_sms(order_id).await;
            if return_type == 2 {
                shop_sms.send_order_pay_shop_sms(order_id).await;
            }
        }

        // —— 客服邮件通知（serviceEmail 接消费，best-effort）——
        // 未开 sendServiceEmail/未填客服收件地址/SMTP 未配置恒跳过。
        if !pos_mode {
            crate::system::notify::send_service_email(
                &self.repos,
                &format!("新订单通知：{order_sn}"),
                &format!("<p>您有新订单【{order_sn}】，金额：{total}，请注意查看。</p>"),
            )
            .await;
        }

        // 提交即付清（余额/礼品卡全额抵扣）时礼物同步转待领取；
        // 在线支付的单由付款成功钩子激活（run_post_payment_hooks）
        if gift_mode && return_type == 2 {
            let gift_svc = crate::trade::gift_order::GiftOrderService::new(self.repos.clone());
            if let Err(e) = gift_svc.activate_on_paid(order_id).await {
                tracing::warn!("送礼物订单 {order_id} 提交即付清激活失败: {e}");
            }
        }

        let out_trade_no = format!("PAY{order_sn}");
        let vo = OrderCreateVO {
            order_id,
            order_sn,
            total_amount: total,
            online_amount,
            out_trade_no,
            return_type,
            groupon_promotion_record_id: groupon_record_id.and_then(|v| i32::try_from(v).ok()),
            balance: if final_balance_used > Decimal::ZERO { Some(final_balance_used) } else { None },
            is_card_redeem: Some(false),
            gift_token,
            idempotent_replay: false,
        };
        // 幂等响应快照（best-effort，失败仅告警）：窗口内同键重放
        // 优先返回快照，与首次响应逐字一致（含余额/礼品卡抵扣后的
        // online_amount 与 return_type，无法从订单行反推的部分以
        // 快照为准）。gift_token 明文不落库（order_gift 只存摘要的
        // 既有口径），快照内恒 None；重放命中礼物单时买家从订单
        // 详情走「重新生成分享」入口，不影响领取链。
        if let Some(key) = idem_key.as_deref() {
            let mut snapshot = vo.clone();
            snapshot.gift_token = None;
            if let Ok(json) = serde_json::to_string(&snapshot) {
                if let Err(e) = sqlx::query(
                    "UPDATE order_idempotency SET response_json = $1 \
                     WHERE user_id = $2 AND idem_key = $3",
                )
                .bind(json)
                .bind(user_id)
                .bind(key)
                .execute(&self.repos.pool)
                .await
                {
                    tracing::warn!("订单 {order_id} 幂等响应快照写入失败: {e}");
                }
            }
        }
        Ok(vo)
    }

    /// 幂等重放（我方新增）：查窗口内的同键登记行，命中则组装原单
    /// 结果返回（不重新建单）。三种情形：
    /// - 登记行已过期 → 删除后按未命中处理，键可被新结算重新占用；
    /// - 有响应快照 → 快照原样返回（与首次响应逐字一致），仅
    ///   `idempotent_replay` 置 true；
    /// - 无快照（首次请求已提交、快照尚未落库的极窄窗口）→ 按订单
    ///   行重建近似结果（金额以订单落库值为准，拼团记录 ID 不回填）。
    async fn idempotent_replay(
        &self,
        user_id: i32,
        key: &str,
    ) -> Result<Option<OrderCreateVO>> {
        let row: Option<(Option<i32>, String, String, i32)> = sqlx::query_as::<
            _,
            (Option<i32>, String, String, i32),
        >(
            "SELECT order_id, order_sn, response_json, add_time \
             FROM order_idempotency WHERE user_id = $1 AND idem_key = $2",
        )
        .bind(user_id)
        .bind(key)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(|e| Error::Database(e.to_string()))?;
        let Some((order_id, _order_sn, response_json, add_time)) = row else {
            return Ok(None);
        };
        if i64::from(add_time) < utils::now_seconds() - IDEMPOTENCY_WINDOW_SECONDS {
            let _ = sqlx::query(
                "DELETE FROM order_idempotency WHERE user_id = $1 AND idem_key = $2",
            )
            .bind(user_id)
            .bind(key)
            .execute(&self.repos.pool)
            .await;
            return Ok(None);
        }
        if !response_json.is_empty() {
            if let Ok(mut vo) = serde_json::from_str::<OrderCreateVO>(&response_json) {
                vo.idempotent_replay = true;
                return Ok(Some(vo));
            }
        }
        let Some(order_id) = order_id else {
            return Ok(None);
        };
        let Some(order) = self.repos.trade.order.find_by_id(order_id).await? else {
            return Ok(None);
        };
        Ok(Some(OrderCreateVO {
            order_id: order.order_id,
            order_sn: order.order_sn.clone(),
            total_amount: order.total_amount,
            online_amount: order.unpaid_amount,
            out_trade_no: format!("PAY{}", order.order_sn),
            return_type: if order.unpaid_amount == Decimal::ZERO {
                2
            } else {
                1
            },
            groupon_promotion_record_id: None,
            balance: if order.balance > Decimal::ZERO {
                Some(order.balance)
            } else {
                None
            },
            is_card_redeem: Some(false),
            gift_token: None,
            idempotent_replay: true,
        }))
    }

    /// 余额抵扣流水（对应 Java `PaylogService#creatPayLog(payCode="balance")`）。
    async fn write_balance_paylog(
        &self,
        order_id: i32,
        order_sn: &str,
        order_amount: Decimal,
        pay_amount: Decimal,
        now: i32,
    ) {
        use nextrade_core::entities::Paylog;
        use nextrade_core::models::payment::paylog::{generate_pay_sn, PayOrderType};
        use nextrade_infrastructure::db::repo::payment::paylog::PAYLOG_STATUS_PAID;
        let paylog = Paylog {
            paylog_id: 0,
            pay_sn: generate_pay_sn(),
            pay_name: format!("余额支付-订单{order_sn}"),
            order_id,
            order_sn: order_sn.to_string(),
            order_amount,
            order_type: PayOrderType::Product as i32,
            pay_amount,
            pay_status: PAYLOG_STATUS_PAID,
            pay_code: "balance".to_string(),
            profit_sharing_channel: None,
            add_time: Some(now),
            transaction_id: format!("BAL{}", utils::now_millis()),
            notify_data: String::new(),
            refund_amount: Decimal::ZERO,
            token_code: String::new(),
            appid: None,
        };
        if let Err(e) = self.repos.payment.paylog.insert(&paylog).await {
            tracing::warn!("余额支付流水写入失败: order_id={order_id} {e}");
        }
    }

    /// 订单详情。
    pub async fn detail(&self, order_id: i32, user_id: Option<i32>) -> Result<(OrderVO, Vec<OrderItem>)> {
        self.detail_inner(order_id, user_id, false).await
    }

    // 领取人的交付内容只在礼物凭证验证通过后读取。
    pub(super) async fn detail_inner(&self, order_id: i32, user_id: Option<i32>, recipient: bool) -> Result<(OrderVO, Vec<OrderItem>)> {
        let order = self
            .repos.trade.order
            .find_by_id(order_id)
            .await?
            .ok_or_else(|| Error::NotFound("订单不存在".into()))?;

        // 归属校验（非本人不可查）
        if let Some(uid) = user_id {
            if order.user_id != uid {
                return Err(Error::Forbidden("无权查看该订单".into()));
            }
        }

        let items = self.repos.trade.order.find_items(order_id).await?;
        let claim = self
            .repos
            .trade
            .offline_payment_claim
            .latest_for_order(order_id)
            .await?;
        let mut vo = to_vo(&order, &items, claim.as_ref());
        // 支付截止时间（site-audit-backend2）：与自动取消调度器同源配置
        vo.pay_end_time = pay_end_time_of(
            order.order_status,
            order.add_time,
            self.pay_cancel_minutes().await,
        );
        // 售后回填（site-audit-backend2）：每项最新售后 + 已占用数量
        attach_aftersales_info(&self.repos, order_id, &mut vo).await;
        // 买家取消直退（我方新增）：附加入口动作与退款进度
        let paid_cancel_enabled = self.paid_cancel_enabled().await;
        let latest_cancel = self
            .repos
            .payment
            .refund_apply
            .find_latest_by_order_initiator(
                order_id,
                RefundInitiator::BuyerCancel as i32,
            )
            .await
            .ok()
            .flatten();
        attach_paid_cancel_refund(
            &mut vo,
            &order,
            paid_cancel_enabled,
            latest_cancel.as_ref(),
        );
        // 送礼物标记 + 礼物面板（我方新增）：详情归属已限定买家本人，
        // gift_info 只对买家下发（领取人走领取页/收到列表的无价格视图）
        {
            let gift_svc = crate::trade::gift_order::GiftOrderService::new(self.repos.clone());
            if let Ok(Some(gift)) = gift_svc.resolve_for_order(order_id).await {
                vo.is_gift_order = true;
                vo.gift_status = Some(gift.gift_status);
                if gift.buyer_user_id == order.user_id {
                    if let Ok(info) = gift_svc.buyer_info(gift.order_id, order.user_id).await {
                        vo.gift_info = info;
                    }
                }
            }
        }
        // 同城送达时段（我方新增，论坛帖 467744）：详情回显买家所选时段
        {
            let slot_svc =
                crate::trade::delivery_slot::DeliverySlotService::new(self.repos.clone());
            if let Ok(Some(slot)) = slot_svc.resolve_for_order(order_id).await {
                vo.delivery_time_start = Some(slot.slot_start);
                vo.delivery_time_end = Some(slot.slot_end);
                vo.delivery_time_text = Some(slot.slot_text);
            }
        }
        // 拼团×自提回填（我方新增，论坛帖 407906）：拼团单成团状态 +
        // 自提单自提点详情（此前买家侧两字段恒 None，拼团自提单在订单
        // 详情看不到自提点与成团门提示）
        self.attach_groupon_pickup(&order, &mut vo).await;
        // 改约动作 + 当前预约/自提时间（原版有·v5.8.67）
        {
            let svc = crate::trade::reschedule::RescheduleService::new(self.repos.clone());
            svc.attach_actions(std::slice::from_ref(&order), std::slice::from_mut(&mut vo))
                .await;
        }
        // 卡密订单：补齐每个商品项已分配的电子卡券（原版 ECardItemVO）
        // 兜底分配与支付钩子同口径（2026-12-09 双层改造）：命中上游
        // 绑定的行不走本地分配，取组 SKU 级优先、回落商品级。
        let upstream_svc =
            crate::catalog::upstream_source::UpstreamSourceService::new(self.repos.clone());
        let mut has_card = false;
        for (idx, item) in items.iter().enumerate() {
            let mut cards = self
                .repos
                .catalog
                .e_card
                .find_by_order_item_id(item.item_id)
                .await?;
            // 历史卡密订单可能未在支付回调里分配成功；查看详情时兜底分配一次
            if order.pay_status == 2 && cards.is_empty() && item.product_type == 3 {
                let has_binding = self.repos.catalog.upstream_source.has_delivery_log(item.item_id).await? || upstream_svc
                    .resolve_binding(item.product_id, item.sku_id)
                    .await
                    .ok()
                    .flatten()
                    .is_some();
                if !has_binding {
                    if let Ok(Some(prod)) =
                        self.repos.catalog.product.find_by_id(item.product_id).await
                    {
                        let gid = upstream_svc
                            .effective_card_group(item.product_id, item.sku_id)
                            .await
                            .unwrap_or(prod.card_group_id);
                        if gid > 0 {
                            if let Ok(allocated) = self
                                .repos
                                .catalog
                                .e_card
                                .allocate_cards_to_order_item(
                                    gid,
                                    order_id,
                                    item.item_id,
                                    item.quantity,
                                )
                                .await
                            {
                                cards = allocated;
                            }
                        }
                    }
                }
            }
            if cards.is_empty() {
                continue;
            }
            has_card = true;
            vo.items[idx]["eCard"] = serde_json::json!(cards);
        }
        if has_card || items.iter().any(|it| it.product_type == 3) {
            vo.is_card_order = true;
        }
        // 纯卡密订单：卡券下发后直接进入“待收货”，无需物流发货
        if has_card && !items.is_empty() && items.iter().all(|it| it.product_type == 3) && vo.items.iter().all(|it| it["eCard"].as_array().is_some_and(|cards| !cards.is_empty())) {
            let now = utils::now_seconds() as i32;
            if self
                .repos
                .trade
                .order
                .mark_card_shipped(order_id, now)
                .await
                .is_ok()
            {
                vo.order_status = 2;
                vo.order_status_name = "待收货".into();
                vo.status_label = "待收货".into();
                vo.shipping_status = 1;
                vo.shipping_status_name = "已发货".into();
            }
        }
        // 虚拟内容（对应 Java `OrderItemServiceImpl#getItemByOrderIds` 按商品
        // 下发 `product.virtualSample` + `OrderServiceImpl#maskUndeliveredVirtualContent`
        // 买家侧遮蔽）：待发货时 type=2/3 不下发，发货后（含部分发货）下发。
        // 本 detail() 仅买家侧调用（后台走 order_admin 独立路径），无需管理员豁免判断。
        let eff_shipping_status = vo.shipping_status;
        let mut paid_rules = std::collections::HashMap::new();
        for (idx, item) in items.iter().enumerate() {
            let sample = match self.repos.catalog.product.find_by_id(item.product_id).await {
                Ok(Some(p)) => { paid_rules.insert(item.product_id,p.paid_content); p.virtual_sample.filter(|s| !s.trim().is_empty()) },
                _ => None,
            };
            vo.items[idx]["virtualSample"] =
                match virtual_sample_for(eff_shipping_status, item.product_type, sample) {
                    Some(s) => serde_json::json!(s),
                    None => serde_json::Value::Null,
                };
        }
        // 文件型交付（我方新增）：逐项注入附件列表，门控与 virtualSample
        // 同构（delivery_access）——未达门恒空数组、不下发文件名；附件
        // 按商品批量查询避免 N+1。下载另走令牌申领接口强校验。
        let delivery_product_ids: Vec<i32> = items
            .iter()
            .filter(|it| matches!(it.product_type, 2 | 4))
            .map(|it| it.product_id)
            .collect();
        let delivery_files = if delivery_product_ids.is_empty() {
            Vec::new()
        } else {
            self.repos
                .catalog
                .product_delivery
                .list_by_products(&delivery_product_ids)
                .await?
        };
        for (idx, item) in items.iter().enumerate() {
            let files: Vec<serde_json::Value> =
                if delivery_access(item.product_type, order.pay_status, eff_shipping_status) {
                    delivery_files
                        .iter()
                        .filter(|f| f.1 == item.product_id && crate::catalog::paid_units::file_allowed(
                            paid_rules.get(&item.product_id).and_then(|v|v.as_deref()),&f.4,item.sku_id))
                        .map(|f| {
                            serde_json::json!({
                                "fileId": f.0,
                                "productId": f.1,
                                "fileName": f.3,
                                "fileExt": f.5,
                                "fileSize": f.6,
                                "addTime": f.8,
                            })
                        })
                        .collect()
                } else {
                    Vec::new()
                };
            vo.items[idx]["deliveryFiles"] = serde_json::json!(files);
        }
        if !recipient && items.iter().any(|it| matches!(it.product_type, 2 | 3)) {
            let root = order.parent_order_id.filter(|id| *id > 0).unwrap_or(order_id);
            let mode: Option<String> = sqlx::query_scalar("SELECT mode FROM order_digital_access WHERE order_id=$1")
                .bind(root).fetch_optional(&self.repos.pool).await.map_err(|e| Error::Database(e.to_string()))?;
            if let Some(mode) = mode {
                let paid = order.pay_status == 2 && matches!(order.order_status, 1 | 2 | 5);
                let ready = paid && mode == "sealed" && (vo.items.iter().any(has_digital_content)
                    || upstream_svc.delivery_contents(order.user_id, order_id).await?.iter().any(|row|
                        !row.items.is_empty() || !row.fulfill_url.is_empty() || !row.result_text.is_empty()));
                vo.digital_access = Some(serde_json::json!({
                    "rootId": root, "mode": mode, "ready": ready, "paid": paid,
                    "giftStatus": vo.gift_status
                }));
                if mode != "opened" || !paid {
                    for item in &mut vo.items {
                        item["eCard"] = serde_json::json!([]);
                        item["virtualSample"] = serde_json::Value::Null;
                        item["deliveryFiles"] = serde_json::json!([]);
                    }
                }
            }
        }
        Ok((vo, items))
    }

    /// 订单分页。
    ///
    /// 过滤语义对齐 Java `OrderServiceImpl#list`：
    /// - `comment_status = Some(0)` → 待评价（`comment_status=0` 且订单已完成）；
    /// - `comment_status = Some(n>0)` → 已评价等值；
    /// - `-1` / `None` → 不过滤（前端“全部/待付款/…”标签传 -1）。
    /// - `is_showed = Some(0/1)` → 待晒单（按 comment 表过滤，见仓储注释）。
    pub async fn list(
        &self,
        user_id: Option<i32>,
        order_status: Option<i32>,
        comment_status: Option<i32>,
        is_showed: Option<i32>,
        keyword: Option<&str>,
        page: &PageQuery,
    ) -> Result<PageResult<OrderVO>> {
        // 与 Java 一致：-1 视为不过滤；待晒单 > -1 生效
        let comment_status = normalize_comment_status(comment_status);
        let is_showed = normalize_is_showed(is_showed);
        let keyword = normalize_keyword(keyword);
        // 店铺小程序作用域（我方新增）：买家订单列表只保留含本店
        // 明细的订单（作用域中间件已按 appid 定店；平台作用域不过滤）。
        let scope_shop_id =
            nextrade_infrastructure::db::repo::member::mini_shop_scope::MiniShopScope::current()
                .shop_id();
        let (total, orders) = self
            .repos.trade.order
            .paginate(
                user_id,
                order_status,
                comment_status,
                is_showed,
                keyword,
                page.page,
                page.page_size,
                scope_shop_id,
            )
            .await?;
        let order_ids: Vec<i32> = orders.iter().map(|o| o.order_id).collect();
        let claims = self
            .repos
            .trade
            .offline_payment_claim
            .latest_for_orders(&order_ids)
            .await?;
        // 买家取消直退（我方新增）：批量预取各单最新一笔买家取消申请
        let paid_cancel_enabled = self.paid_cancel_enabled().await;
        // 支付截止时间配置（site-audit-backend2）：整页只读一次
        let pay_cancel_minutes = self.pay_cancel_minutes().await;
        let buyer_cancel_map = self
            .repos
            .payment
            .refund_apply
            .latest_map_by_orders_initiator(
                &order_ids,
                RefundInitiator::BuyerCancel as i32,
            )
            .await
            .unwrap_or_default();
        // 送礼物标记批量解析（我方新增；子单经父单命中）
        let gift_svc = crate::trade::gift_order::GiftOrderService::new(self.repos.clone());
        let gift_keys: Vec<(i32, Option<i32>)> =
            orders.iter().map(|o| (o.order_id, o.parent_order_id)).collect();
        let gift_map = gift_svc.resolve_map(&gift_keys).await.unwrap_or_default();
        // 同城送达时段批量解析（我方新增，论坛帖 467744；子单经父单命中）
        let slot_svc = crate::trade::delivery_slot::DeliverySlotService::new(self.repos.clone());
        let slot_map = slot_svc.resolve_map(&gift_keys).await.unwrap_or_default();
        // 拼团成团状态批量预取（我方新增，论坛帖 407906）：order_id -> join_status
        let groupon_map: std::collections::HashMap<i32, i32> = self
            .repos
            .trade
            .order_admin
            .find_groupon_records(&order_ids)
            .await
            .unwrap_or_default()
            .into_iter()
            .map(|(oid, _, js)| (oid, js))
            .collect();
        let mut list = Vec::with_capacity(orders.len());
        for o in &orders {
            let items = self.repos.trade.order.find_items(o.order_id).await?;
            let mut vo = to_vo(o, &items, claims.get(&o.order_id));
            vo.pay_end_time = pay_end_time_of(o.order_status, o.add_time, pay_cancel_minutes);
            attach_aftersales_info(&self.repos, o.order_id, &mut vo).await;
            attach_paid_cancel_refund(
                &mut vo,
                o,
                paid_cancel_enabled,
                buyer_cancel_map.get(&o.order_id),
            );
            if let Some(gift) = gift_map.get(&o.order_id) {
                vo.is_gift_order = true;
                vo.gift_status = Some(gift.gift_status);
            }
            if let Some(slot) = slot_map.get(&o.order_id) {
                vo.delivery_time_start = Some(slot.slot_start);
                vo.delivery_time_end = Some(slot.slot_end);
                vo.delivery_time_text = Some(slot.slot_text.clone());
            }
            if let Some(js) = groupon_map.get(&o.order_id) {
                vo.join_status = Some(*js);
                vo.join_status_desc = Some(join_status::description(*js));
            }
            list.push(vo);
        }
        // 改约动作 + 当前预约/自提时间批量附加（原版有·v5.8.67）
        {
            let svc = crate::trade::reschedule::RescheduleService::new(self.repos.clone());
            svc.attach_actions(&orders, &mut list).await;
        }
        Ok(PageResult::new(total, list, page))
    }

    /// 自动取消分钟数（`config.autoCancelOrderMinute` 生效值，与调度器
    /// `run_auto_cancel` 同源同解析；缺失/非法/读取失败 → None，表示
    /// 无自动取消截止，见 [`pay_end_time_of`]）。
    async fn pay_cancel_minutes(&self) -> Option<i64> {
        let raw = self
            .repos
            .system
            .config_basic
            .find_by_code(crate::system::scheduler::CFG_AUTO_CANCEL_ORDER_MINUTE)
            .await
            .ok()
            .flatten();
        crate::system::scheduler::parse_positive_i64(raw.as_deref())
    }

    /// 买家取消直退主开关（生效值；读取失败按关处理，零行为变化）。
    async fn paid_cancel_enabled(&self) -> bool {
        let raw = self
            .repos
            .system
            .config_basic
            .find_by_code(crate::system::paid_cancel_refund::PAID_CANCEL_REFUND_CODE)
            .await
            .ok()
            .flatten();
        crate::system::paid_cancel_refund::effective_paid_cancel_refund(raw.as_deref())
            .enabled
    }

    /// 拼团×自提回填（我方新增，论坛帖 407906）：拼团订单回填成团状态
    /// （`join_status` / `join_status_desc`，此前买家侧恒 None）；自提订单
    /// （`shipping_method=2`，含拼团自提单）回填自提点详情 `pickup_detail`。
    /// 均为展示增强：查询失败静默跳过，不阻断详情主链。
    async fn attach_groupon_pickup(&self, order: &Order, vo: &mut OrderVO) {
        if order.order_type == Some(2) {
            if let Ok(records) = self
                .repos
                .trade
                .order_admin
                .find_groupon_records(&[order.order_id])
                .await
            {
                if let Some((_, _, js)) = records.into_iter().next() {
                    vo.join_status = Some(js);
                    vo.join_status_desc = Some(join_status::description(js));
                }
            }
        }
        if order.shipping_method == 2 {
            vo.pickup_detail = self.pickup_detail_for(order).await;
        }
    }

    /// 自提点详情：自提点 ID 在建单时快照进地址文案
    /// （`门店自提 (自提点ID: N)`，订单表无独立 pickup 列）；解析不到或
    /// 门店不存在时回退到订单店铺的自提门店（与结算页
    /// `check::build_delivery_option` 同一查询口径）。字段口径对齐前端
    /// `PickupDetail`（shopId / shopTitle / pickupName / address）。
    async fn pickup_detail_for(&self, order: &Order) -> Option<serde_json::Value> {
        let mut shop: Option<nextrade_core::entities::Shop> = None;
        if let Some(pickup_shop_id) = parse_pickup_shop_id(&order.address) {
            shop = sqlx::query_as::<_, nextrade_core::entities::Shop>(
                "SELECT * FROM shop WHERE shop_id = $1",
            )
            .bind(pickup_shop_id)
            .fetch_optional(&self.repos.pool)
            .await
            .ok()
            .flatten();
        }
        if shop.is_none() && order.shop_id > 0 {
            shop = sqlx::query_as::<_, nextrade_core::entities::Shop>(
                "SELECT * FROM shop WHERE store_parent_id = $1 AND status = 1 \
                 ORDER BY shop_id LIMIT 1",
            )
            .bind(order.shop_id)
            .fetch_optional(&self.repos.pool)
            .await
            .ok()
            .flatten();
        }
        let shop = shop?;
        let contact: serde_json::Value = shop
            .shop_contact_json
            .as_deref()
            .and_then(|s| serde_json::from_str(s).ok())
            .unwrap_or(serde_json::Value::Null);
        let address = contact
            .get("address")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string();
        Some(serde_json::json!({
            "shopId": shop.shop_id,
            "shopTitle": shop.shop_title.clone().unwrap_or_default(),
            "pickupName": shop.shop_title.unwrap_or_default(),
            "address": address,
            "contactMobile": shop.contact_mobile.clone().unwrap_or_default(),
            "shopContact": contact,
            "shopOpenCloseConfig": shop
                .shop_open_close_json
                .as_deref()
                .and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok()),
        }))
    }

    /// 取消订单（仅待付款可取消，取消后回滚库存）。
    pub async fn cancel(&self, order_id: i32, user_id: Option<i32>, reason: Option<&str>) -> Result<()> {
        let order = self
            .repos.trade.order
            .find_by_id(order_id)
            .await?
            .ok_or_else(|| Error::NotFound("订单不存在".into()))?;
        if let Some(uid) = user_id {
            if order.user_id != uid {
                return Err(Error::Forbidden("无权操作该订单".into()));
            }
        }
        // 拍卖订单不可自助取消：保证金已抵扣，取消即资损；违约由拍卖逾期任务统一处理
        if order.order_type == Some(11) {
            return Err(Error::Conflict("拍卖订单不可取消，请按期支付尾款".into()));
        }
        if !order.is_cancellable() {
            return Err(Error::Conflict("当前订单状态不可取消".into()));
        }

        // 回滚库存清单先行加载（outbox 接线需要把回补事件与状态
        // 流转放进同一事务）：预约订单的预约行建单时未扣商品库存
        // （名额由时段容量承载），不进回补清单、改走下方释放名额。
        let items = self.repos.trade.order.find_items(order_id).await?;
        let has_reservation = self
            .repos
            .payment
            .pay
            .find_reservation_by_order_id(order_id)
            .await
            .ok()
            .flatten()
            .is_some();
        // PR #8 INV-1：无 SKU 行 sku_id=0 必须传 None 走商品级库存，
        // 无条件 Some(0) 会更新 product_sku.sku_id=0（0 行、库存永不恢复）。
        // 与拍卖违约回滚/退款关单的既有正确口径一致。
        let reserved = self.repos.catalog.upstream_source.reserved_items(order_id).await?;
        let restore_list: Vec<(i32, i32, Option<i32>, i32)> = items
            .iter().filter(|it| !reserved.contains(&it.item_id))
            .filter(|item| {
                !(has_reservation
                    && nextrade_core::models::marketing::groupon_promotion_item::is_reservation_product(
                        Some(item.product_type),
                    ))
            })
            .map(|item| {
                (
                    item.item_id,
                    item.product_id,
                    (item.sku_id > 0).then_some(item.sku_id),
                    item.quantity,
                )
            })
            .collect();

        // 原子状态流转：UNPAID → CANCELED。回补清单非空时同事务
        // 落 stock_restore 事件（回补失败可由 worker 重放收敛，
        // 不再只记日志）；清单为空走原流转。
        let (ok, events_written) = if restore_list.is_empty() {
            (
                self.repos
                    .trade
                    .order
                    .transition_status(order_id, &[status::UNPAID], status::CANCELED)
                    .await?,
                false,
            )
        } else {
            self.repos
                .trade
                .order
                .transition_status_with_restore_events(
                    order_id,
                    &[status::UNPAID],
                    status::CANCELED,
                    &restore_list,
                )
                .await?
        };
        // PR #8 INV-6 次要瑕疵修正：`!ok` 检查必须在写 cancel_remark 之前，
        // 流转失败（并发已变更状态）时不得先把取消备注写进他人状态的订单。
        if !ok {
            return Err(Error::Conflict("订单状态已变更，请刷新后重试".into()));
        }
        // Java `cancelOrder(..., description)`:`order.cancel_remark = 取消原因`
        let remark = reason.map(str::trim).filter(|s| !s.is_empty());
        if let Some(remark) = remark {
            sqlx::query("UPDATE \"order\" SET cancel_remark = $1 WHERE order_id = $2")
                .bind(remark)
                .bind(order_id)
                .execute(&self.repos.pool)
                .await
                .map_err(|e| Error::Database(e.to_string()))?;
        }

        // 回滚库存：事件已落库则逐行认领执行（失败留待 worker
        // 按退避重放）；未落事件（outbox 降级）走原内联回补。
        if events_written {
            let outbox =
                crate::payment::outbox::OutboxService::new(self.repos.clone());
            for (item_id, _, _, _) in &restore_list {
                outbox.run_stock_restore_now(order_id, *item_id).await;
            }
        } else {
            for item in &items {
                let pid = item.product_id;
                let qty = item.quantity;
                if has_reservation
                    && nextrade_core::models::marketing::groupon_promotion_item::is_reservation_product(
                        Some(item.product_type),
                    )
                {
                    continue;
                }
                // PR #8 INV-1 口径同上：sku_id=0 传 None。
                let sku = (item.sku_id > 0).then_some(item.sku_id);
                if let Err(e) = self.product.restore_stock(pid, sku, qty).await {
                    tracing::error!("取消订单回滚库存失败 order={order_id} product={pid}: {e}");
                }
            }
        }
        if has_reservation {
            if let Err(e) =
                crate::trade::reservation::release_for_order(&self.repos, order_id, &items).await
            {
                tracing::warn!("订单 {order_id} 取消后释放预约名额失败: {e}");
            }
        }
        // 礼品卡返还（尽力而为）：按 usage_log type=1 扣减记录原额返还
        // 卡内余额并写 type=2 流水，仓储层幂等（已返还则跳过）。
        if let Err(e) = self
            .repos
            .marketing
            .gift_card_issue
            .return_stored_cards_for_order(order_id, utils::now_seconds())
            .await
        {
            tracing::warn!("取消订单 {order_id} 礼品卡返还失败: {e}");
        }
        // 资产返还（积分/余额/优惠券/秒杀/拼团/礼品卡组）：与后台
        // 取消同一实现（cancel_return）。上方状态 CAS 流转即返还
        // 认领，并发取消只有赢家走到这里，不会重复返还。此前买家
        // 取消/超时自动取消不返还上述资产（审计 B1）。
        if let Err(e) =
            crate::trade::cancel_return::return_cancel_assets(&self.repos, &order, &items).await
        {
            tracing::error!("取消订单 {order_id} 资产返还失败: {e}");
        }
        // 送礼物联动（我方新增）：未付款取消后礼物行转「未付款取消」
        // （非礼物订单无礼物行、空转；买家礼物取消入口另有退款路径，
        // 只处理待领取状态，不经本函数）
        {
            let gift_svc = crate::trade::gift_order::GiftOrderService::new(self.repos.clone());
            if let Err(e) = gift_svc.mark_canceled_unpaid(order_id).await {
                tracing::warn!("订单 {order_id} 取消后礼物行联动失败: {e}");
            }
        }
        tracing::info!("订单已取消: {order_id}");
        Ok(())
    }

    /// 支付成功回调（由支付服务调用，幂等）。
    pub async fn on_payment_success(
        &self,
        order_id: i32,
        paid_amount: Decimal,
        out_trade_no: Option<String>,
    ) -> Result<()> {
        let order = self
            .repos.trade.order
            .find_by_id(order_id)
            .await?
            .ok_or_else(|| Error::NotFound("订单不存在".into()))?;

        if order.is_paid() {
            tracing::info!("订单已支付，跳过重复回调: {order_id}");
            return Ok(()); // 幂等
        }

        let now = utils::now_seconds() as i32;
        // PR #8 INV-4/INV-5：必须检查 mark_paid 返回值。返回 false =
        // 本次没有真正完成流转（订单已被取消、或并发回调已先行付清），
        // 绝不执行支付后置钩子（否则积分/卡券/对账/会员记账会重复执行）。
        // 与余额支付等既有正确调用方口径一致。注意：false 不报错——
        // 渠道重复通知属常态，按幂等跳过处理；「渠道已扣款但订单已
        // 取消」的资金补偿策略属产品裁定，未定前仅记日志留痕。
        let marked = self
            .repos.trade.order
            .mark_paid(order_id, now, paid_amount)
            .await?;
        if !marked {
            tracing::warn!(
                "订单支付流转未生效（已取消或已付清），跳过后置钩子: {order_id}"
            );
            return Ok(());
        }

        self.run_post_payment_hooks(&order, paid_amount).await;

        if let Some(no) = out_trade_no {
            tracing::info!("订单支付成功: {order_id}, trade_no={no}");
        }
        Ok(())
    }

    /// 支付成功后置钩子（全仓单一入口）。
    ///
    /// 顺序：订单日志 → 积分赠送（Node 1）→ 电子卡券分配 → 对账单出账
    /// → 分销生成 → 骑手派送 → 跨店拆单激活 → 店铺会员记账。各段均为 best-effort
    /// （失败仅告警/忽略），本函数不返回错误。
    ///
    /// 调用方：`on_payment_success`（渠道回调 / POS / 线下认款 / 后台
    /// 设置已支付）在其 mark_paid 后调用；自管 mark_paid 与回滚语义、
    /// 不经 on_payment_success 的路径（余额支付全额付清、管理端预售
    /// 尾款确认）在其状态流转落定后直接调用本入口，保证任何把订单
    /// 推到已付的路径钩子齐全且实现唯一（禁止在各支付路径内手抄本
    /// 序列的子集——2026-11-21 批次 3 验收 P0：余额路径曾只补分销+
    /// 骑手两钩，拆单激活缺失，跨店子单永不激活）。
    ///
    /// 幂等前提：调用方须保证仅在订单本次真正完成付清流转时调用一次
    /// （已付守卫 / mark_paid 条件更新 / 状态机门控）；各钩子自身另有
    /// 订单级防重（分销整单防重、派送单订单级幂等、拆单按父单状态守卫、
    /// 礼物激活状态条件——PR #8 已逐个读实现复核属实；积分赠送按
    /// (user_id, relation_id, change_desc) 查存、卡券分配按订单行查存、
    /// 对账出账按 (record_type, record_id) 查存，均为 PR #8 INV-5 补齐；
    /// 店铺会员记账暂无订单级登记表，靠调用方流转门控防重）。
    pub async fn run_post_payment_hooks(&self, order: &Order, paid_amount: Decimal) {
        let order_id = order.order_id;
        let now = utils::now_seconds() as i32;

        // 0. 送礼物订单激活（我方新增）：礼物行 待付款 → 待领取 并起算
        // 领取有效期；非礼物订单无礼物行、天然空转。提交即付清路径不
        // 经本钩子，由 create 末尾单独调用同一 activate_on_paid。
        {
            let gift_svc = crate::trade::gift_order::GiftOrderService::new(self.repos.clone());
            if let Err(e) = gift_svc.activate_on_paid(order_id).await {
                tracing::warn!("送礼物订单 {order_id} 付款激活失败: {e}");
            }
        }

        // 1. 记录订单日志
        let _ = self.repos.trade.user_order.insert_order_log(
            order_id,
            &order.order_sn,
            order.user_id,
            order.shop_id,
            "订单支付成功",
            now,
        ).await;

        // 2. 积分赠送（待发货节点 Node 1）
        let _ = self.order_success_point(order, 1).await;

        // 3. 电子卡券分配
        self.allocate_local_cards(order_id, order, now).await;

        // 4. 对账单出账流水
        // PR #8 INV-5 纵深防重：同 (record_type, record_id) 已出账则跳过，
        // 防御钩子被任何路径重复触发时重复出账（双记结算金额）。
        let already_output = match self
            .repos
            .payment
            .statement
            .statement_output_exists(
                nextrade_core::models::payment::statement::statement_type::ORDER,
                order.order_id,
            )
            .await
        {
            Ok(exists) => exists,
            Err(e) => {
                tracing::warn!("订单 {order_id} 对账出账防重查询失败，继续出账: {e}");
                false
            }
        };
        if already_output {
            tracing::info!("订单 {order_id} 对账出账已存在，跳过重复出账");
        } else {
            let output = nextrade_core::entities::StatementOutput {
                statement_output_id: 0,
                shop_id: Some(order.shop_id),
                vendor_id: order.vendor_id,
                income: Some(paid_amount),
                expenditure: Some(Decimal::ZERO),
                gmt_create: Some(now as i64),
                record_sn: Some(order.order_sn.clone()),
                // Java `StatementType.ORDER`（3=订单收支）。此前误写 1（手续费）。
                record_type: Some(nextrade_core::models::payment::statement::statement_type::ORDER),
                record_id: Some(order.order_id),
                settlement_status: Some(0),
                real_settlement: Some(0),
                real_settlement_time: None,
            };
            let _ = self.repos.payment.statement.insert_statement_output(&output).await;
        }

        // 5. 分销生成链·支付节点（best-effort，失败仅告警）：微商模式在
        // 支付成功时生成佣金（原版 OrderServiceImpl 支付成功 → 生成口径）；
        // 生成服务内含整单防重，重复回调/多通道触发不会双记。
        {
            let generation =
                crate::marketing::salesman_generation::SalesmanGenerationService::new(
                    self.repos.clone(),
                );
            if let Err(e) = generation.on_order_paid(order_id).await {
                tracing::warn!("订单 {order_id} 分销生成链（支付节点）失败: {e}");
            }
        }

        // 6. 骑手 MVP 派送单生产者（best-effort，失败仅告警）：同城配送/
        // 上门服务订单付款成功后生成 delivery_order（生产者内含配置门与
        // 订单级幂等；不适用订单静默跳过）。
        {
            let dispatch = crate::o2o::delivery_dispatch::DeliveryDispatchService::new(
                self.repos.clone(),
            );
            if let Err(e) = dispatch.on_order_paid(order_id).await {
                tracing::warn!("订单 {order_id} 派送单生产（支付节点）失败: {e}");
            }
        }

        // 7. 跨店拆单激活/支付时拆单（best-effort，失败仅告警）：
        // 对应原版 setOrderPaid 末尾无条件调用 splitStoreOrder——已拆订单
        // 激活子单（父单转无效），未拆多店订单此时拆分并删除父单。
        // 排在分销生成之后：生成在父单明细上的佣金行由激活内重映射带走。
        {
            let split = crate::trade::order_split::OrderSplitService::new(self.repos.clone());
            if let Err(e) = split.split_store_order(order_id).await {
                tracing::warn!("订单 {order_id} 支付拆单/激活失败: {e}");
            }
        }

        // 8. 店铺会员记账（best-effort，失败仅告警）：原版 recordOnPaid——
        // 支付成功后按成交店铺把买家沉淀为该店会员并累计已支付订单数/金额。
        // 必须排在拆单（钩子 7）之后：成交单元以拆单落定结果为准（见
        // record_shop_member_on_paid）。记账不受店铺会员总开关控制（原版
        // 实现口径：总开关只冻结店铺端展示/写操作）。
        {
            let member = crate::member::shop_member::ShopMemberService::new(self.repos.clone());
            if let Err(e) = self
                .record_shop_member_on_paid(&member, order, paid_amount)
                .await
            {
                tracing::warn!("订单 {order_id} 店铺会员记账失败: {e}");
            }
        }

        // 9. 上游货源采购（Shop Bot 货源对接，我方新增，best-effort）：
        // 建单时预登记的 upstream_order_log(awaiting_payment) 在此触发
        // 采购/组单提交/履约链接生成；无预登记行时为空操作。必须排在
        // 拆单（钩子 7）之后：采购按拆单落定的子单逐单执行。
        {
            let upstream =
                crate::catalog::upstream_source::UpstreamSourceService::new(self.repos.clone());
            upstream.on_order_paid(order_id).await;
        }

        // 10. 资金模式快照（原版有·v6.0.1）：总部统收时把门店面
        // 订单（含拆单子单）fund_mode 记 2，结算/退款按快照走、
        // 模式切换不回溯。排在拆单（钩子 7）之后子单才落定；
        // 默认门店入账时空转，行为零变化。
        crate::system::platform_mode::stamp_order_snapshot(&self.repos.pool, order_id).await;

        // 11. 支付完成商家短信（原版有·v5.8.67，best-effort）：对应 v6
        // OrderPayMessageSender 的 ORDER_PAY_SHOP。必须排在拆单（钩子 7）
        // 之后：按拆单落定的子单逐店发（同店拆单只发父单一条、POS 不发、
        // 未付清不发，规则见 system::shop_sms）；内部吞一切失败。
        {
            let shop_sms =
                crate::system::shop_sms::ShopSmsService::new(self.repos.clone());
            shop_sms.send_order_pay_shop_sms(order_id).await;
        }

        // 12. 客服邮件通知（serviceEmail 接消费，best-effort）：
        // 支付完成通知客服收件地址；未配置恒跳过，内部吞失败。
        crate::system::notify::send_service_email(
            &self.repos,
            &format!("订单支付完成通知：{}", order.order_sn),
            &format!(
                "<p>订单【{}】已支付完成，金额：{}，请注意查看。</p>",
                order.order_sn, paid_amount
            ),
        )
        .await;
    }

    // 建单时 Order 尚未回填自增 ID，因此显式传入落库后的订单 ID。
    async fn allocate_local_cards(&self, order_id: i32, order: &Order, now: i32) {
        if let Ok(items) = self.repos.trade.order.find_items(order_id).await {
            let has_items = !items.is_empty();
            let all_card = has_items && items.iter().all(|it| it.product_type == 3);
            let mut allocated_ok = true;
            // 双层口径（2026-12-09，我方新增）：取组走「SKU 级优先、
            // 商品级回落」；命中启用中的上游绑定的行由上游采购交付，
            // 本地发卡跳过（互斥运行时兜底，防历史脏数据双发）。
            let upstream_svc =
                crate::catalog::upstream_source::UpstreamSourceService::new(self.repos.clone());
            for it in &items {
                if it.product_type != 3 {
                    continue;
                }
                if self.repos.catalog.upstream_source.has_delivery_log(it.item_id).await.unwrap_or(true) || upstream_svc
                    .resolve_binding(it.product_id, it.sku_id)
                    .await
                    .ok()
                    .flatten()
                    .is_some()
                {
                    allocated_ok = false;
                    continue;
                }
                let Ok(gid) = upstream_svc.effective_card_group(it.product_id, it.sku_id).await else {
                    allocated_ok = false;
                    continue;
                };
                if gid <= 0 || self.repos.catalog.e_card
                    .allocate_cards_to_order_item(gid, order_id, it.item_id, it.quantity)
                    .await.is_err()
                {
                    allocated_ok = false;
                }
            }
            // 纯卡密订单：下发卡券后直接转为“待收货”
            if all_card && allocated_ok {
                let _ = self.repos.trade.order.mark_card_shipped(order_id, now).await;
                let _ = self.repos.trade.user_order.insert_order_log(
                    order_id,
                    &order.order_sn,
                    order.user_id,
                    order.shop_id,
                    "卡券已发放，订单待收货",
                    now,
                ).await;
            }
        }
    }

    /// 店铺会员记账的成交单元解析（钩子 8 本体）。
    ///
    /// 拆单已在钩子 7 落定：有已付子单 ⇒ 逐子单按子单 `shop_id` +
    /// `paid_amount` 记账（跨店单天然分店沉淀）；无子单 ⇒ 按本单记账
    /// （重读订单取拆单回填后的 `shop_id` 与累计 `paid_amount`，读不到
    /// 回退入参快照 + 本次支付额）。子单不经 `on_payment_success`，不会
    /// 与本钩子重复记账。平台自营（shop_id<=0）在服务层跳过。
    async fn record_shop_member_on_paid(
        &self,
        member: &crate::member::shop_member::ShopMemberService,
        order: &Order,
        paid_amount: Decimal,
    ) -> Result<()> {
        let now = utils::now_seconds();
        let children = self
            .repos
            .trade
            .order_admin
            .find_children(order.order_id)
            .await?;
        // pay_status=2 为已支付；已取消子单不记账。
        let paid_children: Vec<&Order> = children
            .iter()
            .filter(|c| c.order_status != status::CANCELED && c.pay_status == 2)
            .collect();
        if !paid_children.is_empty() {
            for child in paid_children {
                member
                    .record_on_paid(child.shop_id, child.user_id, child.paid_amount, now)
                    .await?;
            }
            return Ok(());
        }
        let fresh = self.repos.trade.order.find_by_id(order.order_id).await?;
        let (shop_id, amount) = match &fresh {
            Some(o) => (o.shop_id, o.paid_amount),
            None => (order.shop_id, paid_amount),
        };
        member
            .record_on_paid(shop_id, order.user_id, amount, now)
            .await
    }

    /// 订单节点赠送积分（对齐 Java OrderServiceImpl#orderSuccessPoint）
    pub async fn order_success_point(&self, order: &Order, current_node: i32) -> Result<()> {
        let node_val = self
            .repos
            .system
            .config_basic
            .find_by_code("orderSendPointNode")
            .await?
            .unwrap_or_else(|| "1".into());
        let config_node = node_val.trim().parse::<i32>().unwrap_or(1);
        if current_node != config_node {
            return Ok(());
        }

        // 批发订单赠积分开关（`wholesaleGivePoints`，2026-11-21 接线，
        // 此前该配置无任何消费方、批发单与普通单一样赠分，与设置脱节）。
        // **整单口径**：订单含任一批发成交行（`is_wholesale_line = 1`，
        // 由批发加车链路在建单时落行）即按批发单处理——开关关 → 整单
        // 不赠分；开关开 → 与普通订单完全一致。取整单而非按行的理由：
        // 本函数按订单总金额在订单级计算积分（Java `orderSuccessPoint`
        // 原口径），积分流水也是订单级一条，无按行拆分结构；混合单
        // （批发线 + 普通行）按批发单处理与原版订单级判定一致。
        // 普通订单不读批发设置、行为逐字不变。
        {
            let items = self.repos.trade.order.find_items(order.order_id).await?;
            if items.iter().any(|it| it.is_wholesale_line == 1) {
                let setting = crate::wholesale::wholesale_setting::WholesaleSettingService::new(
                    self.repos.clone(),
                )
                .get()
                .await?;
                if setting.wholesale_give_points != 1 {
                    tracing::info!(
                        "批发订单按设置不赠送积分: order_id={}, node={}",
                        order.order_id,
                        current_node
                    );
                    return Ok(());
                }
            }
        }

        if current_node == 3 {
            let days_val = self
                .repos
                .system
                .config_basic
                .find_by_code("orderCompleteSendPointDays")
                .await?
                .unwrap_or_default();
            let delay_days = days_val.trim().parse::<i32>().unwrap_or(0);
            if delay_days > 0 {
                tracing::info!(
                    "订单已完成，积分延迟{}天后赠送: order_id={}",
                    delay_days,
                    order.order_id
                );
                return Ok(());
            }
        }

        let send_point_val = self
            .repos
            .system
            .config_basic
            .find_by_code("orderSendPoint")
            .await?
            .unwrap_or_default();
        let rate = send_point_val.trim().parse::<Decimal>().unwrap_or(Decimal::ZERO);
        if rate <= Decimal::ZERO {
            return Ok(());
        }

        let integral_name = self
            .repos
            .system
            .config_basic
            .find_by_code("integralName")
            .await?
            .unwrap_or_else(|| "积分".into());

        // 会员赠分倍率（原版有 · v6 OrderPointServiceImpl：
        // 基础赠分向上取整后乘 resolvePointMultiplier 再向上取整；
        // 此前我方只发基础赠分，等级多倍积分配置从未生效）
        let point_multiplier = {
            let rank_id = self
                .repos
                .member
                .user
                .find_by_id(order.user_id)
                .await?
                .map(|u| u.rank_id);
            match rank_id {
                Some(rid) => {
                    crate::member::member_benefit::MemberBenefitService::new(self.repos.clone())
                        .resolve_point_multiplier(order.user_id, rid)
                        .await?
                }
                None => Decimal::ONE,
            }
        };
        // 大额赠分超 i32 时钳制到 i32::MAX 并告警留痕【原版有·v6修复移植 C4】，
        // 不再 parse 失败 unwrap_or(0) 静默丢弃整笔赠分。
        let raw_points = nextrade_core::models::member::member_benefit::apply_point_multiplier(
            (order.total_amount * rate).ceil(),
            point_multiplier,
        );
        let (base_points, clamped) =
            nextrade_core::models::member::user_points_log::clamp_points_to_i32(raw_points);
        if clamped {
            tracing::warn!(
                "订单赠送积分超 i32 上限已钳制: order_id={}, user_id={}, raw_points={}, clamped_points={}",
                order.order_id,
                order.user_id,
                raw_points,
                base_points
            );
        }
        if base_points <= 0 {
            return Ok(());
        }

        let desc = format!("下单送{}", integral_name);
        // PR #8 INV-5 纵深防重：同订单同名赠分流水已存在则跳过，
        // 防御本函数被任何路径重复触发时重复赠分。
        if self
            .repos
            .member
            .user_points_log
            .has_order_point_grant(order.user_id, order.order_id, &desc)
            .await?
        {
            tracing::info!(
                "订单节点赠送积分已存在，跳过重复赠分: order_id={}, node={}",
                order.order_id,
                current_node
            );
            return Ok(());
        }
        self.repos
            .member
            .user_points_log
            .inc_points(base_points, order.user_id, &desc, Some(order.order_id))
            .await?;

        tracing::info!(
            "订单节点赠送积分成功: order_id={}, user_id={}, node={}, points={}",
            order.order_id,
            order.user_id,
            current_node,
            base_points
        );
        Ok(())
    }

    /// 发货（后台操作）。
    pub async fn ship(&self, order_id: i32, tracking_no: &str, logistics_name: &str) -> Result<()> {
        // 送礼物守卫（我方新增）：待领取时地址还是空快照，禁止发货
        crate::trade::gift_order::ensure_deliverable(self.repos.clone(), order_id).await?;
        let ok = self
            .repos.trade.order
            .transition_status(order_id, &[status::PAID], status::SHIPPED)
            .await?;
        if !ok {
            return Err(Error::Conflict("订单当前状态不可发货".into()));
        }
        self.repos.trade.order
            .update_shipping(order_id, tracking_no, logistics_name, utils::now_seconds() as i32)
            .await?;
        if let Ok(Some(order)) = self.repos.trade.order.find_by_id(order_id).await {
            let _ = self.order_success_point(&order, 2).await;
        }
        tracing::info!("订单已发货: {order_id}, 运单号: {tracking_no}");
        Ok(())
    }

    // ————————————————————— 线下支付认款（v5.8.61） —————————————————————

    /// 提交线下认款申请。
    pub async fn offline_claim_submit(
        &self,
        user_id: i32,
        dto: OfflinePaymentClaimSubmitDTO,
    ) -> Result<i32> {
        let order_id = dto.order_id.ok_or_else(|| Error::biz(400, "认款参数不完整"))?;
        let order = self
            .repos
            .trade
            .order
            .find_by_id(order_id)
            .await?
            .ok_or_else(|| Error::biz(400, "订单不存在"))?;
        if order.user_id != user_id {
            return Err(Error::biz(400, "订单不存在"));
        }
        if order.pay_type_id != nextrade_core::models::trade::order_admin::pay_type::OFFLINE
            || order.pay_status != 0
            || order.order_status != status::UNPAID
        {
            return Err(Error::biz(400, "当前订单不可提交线下认款"));
        }
        if let Some(latest) = self
            .repos
            .trade
            .offline_payment_claim
            .latest_for_order(order_id)
            .await?
        {
            if latest.status == OfflinePaymentClaim::STATUS_PENDING
                || (latest.status == OfflinePaymentClaim::STATUS_APPROVED && latest.paid_time == 0)
            {
                return Err(Error::biz(400, "该订单已有认款申请，请等待财务审核"));
            }
        }
        let vouchers: Vec<String> = dto
            .voucher_urls
            .clone()
            .unwrap_or_default()
            .into_iter()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
            .collect();
        if vouchers.is_empty() {
            return Err(Error::biz(400, "请上传付款凭证"));
        }
        let (stage, due) = self.offline_claim_stage(&order).await?;
        let now = utils::now_seconds() as i64;
        let claim = OfflinePaymentClaim {
            order_id,
            order_sn: order.order_sn.clone(),
            user_id,
            shop_id: order.shop_id,
            claimed_amount: due,
            pay_stage: stage,
            transfer_time: dto.transfer_time.unwrap_or(0),
            payer_name: dto.payer_name.unwrap_or_default().trim().to_string(),
            payer_account: dto.payer_account.unwrap_or_default().trim().to_string(),
            bank_serial_no: dto.bank_serial_no.unwrap_or_default().trim().to_string(),
            voucher_urls: Some(serde_json::to_string(&vouchers).unwrap_or_else(|_| "[]".to_string())),
            remark: dto.remark.unwrap_or_default().trim().to_string(),
            status: OfflinePaymentClaim::STATUS_PENDING,
            review_admin_id: 0,
            review_time: 0,
            paid_time: 0,
            audit_remark: String::new(),
            reject_reason: String::new(),
            add_time: now,
            update_time: now,
            claim_id: 0,
            source: OfflinePaymentClaim::SOURCE_BUYER,
            pay_method: String::new(),
        };
        let claim_id = self
            .repos
            .trade
            .offline_payment_claim
            .insert(&claim)
            .await?;
        let _ = self
            .repos
            .trade
            .user_order
            .insert_order_log(
                order_id,
                &order.order_sn,
                user_id,
                order.shop_id,
                "用户提交线下付款凭证，等待财务审核",
                now as i32,
            )
            .await;
        Ok(claim_id)
    }

    pub async fn offline_claim_latest(
        &self,
        order_id: i32,
        user_id: i32,
    ) -> Result<Option<OfflinePaymentClaimVO>> {
        let claim = self
            .repos
            .trade
            .offline_payment_claim
            .latest_for_order(order_id)
            .await?;
        Ok(claim
            .filter(|c| c.user_id == user_id)
            .map(|c| to_offline_claim_vo(&c)))
    }

    pub async fn offline_claim_history(
        &self,
        order_id: i32,
        user_id: i32,
    ) -> Result<Vec<OfflinePaymentClaimVO>> {
        let claims = self
            .repos
            .trade
            .offline_payment_claim
            .history_for_order(order_id, Some(user_id))
            .await?;
        Ok(claims.iter().map(to_offline_claim_vo).collect())
    }

    /// 管理端认款详情。作用域外认款单按不存在处理，不泄露他方收款
    /// 信息；供应商按订单 `vendor_id` 归属判定（认款单本身只有
    /// shop_id，订单缺失时供应商 fail-closed）。
    pub async fn offline_claim_admin_detail(
        &self,
        claim_id: i32,
        scope: OfflineClaimScope,
    ) -> Result<OfflinePaymentClaimVO> {
        let claim = self
            .repos
            .trade
            .offline_payment_claim
            .find_by_id(claim_id)
            .await?
            .ok_or_else(|| Error::biz(400, "认款单不存在"))?;
        let order_vendor_id = self
            .repos
            .trade
            .order
            .find_by_id(claim.order_id)
            .await?
            .and_then(|o| o.vendor_id);
        if !scope.can_access_order(claim.shop_id, order_vendor_id) {
            return Err(Error::biz(400, "认款单不存在"));
        }
        Ok(to_offline_claim_vo(&claim))
    }

    /// 登记收款预览【原版有·v5.8.67】：本期应收 + 待审核认款提示。
    /// 作用域/状态门与登记一致（预览不放宽），前端据 pendingClaimId
    /// 决定走审核还是登记表单。
    pub async fn offline_claim_register_preview(
        &self,
        order_id: i32,
        scope: OfflineClaimScope,
    ) -> Result<OfflinePaymentRegisterPreviewVO> {
        let order = self.require_registrable_order(order_id, scope).await?;
        let (stage, due) = self.offline_claim_stage(&order).await?;
        if due <= Decimal::ZERO {
            return Err(Error::biz(400, "该订单没有待收金额，无需确认收款"));
        }
        let pending_claim_id = self
            .repos
            .trade
            .offline_payment_claim
            .latest_for_order(order_id)
            .await?
            .filter(|c| c.status == OfflinePaymentClaim::STATUS_PENDING)
            .map_or(0, |c| c.claim_id);
        Ok(OfflinePaymentRegisterPreviewVO {
            order_id: order.order_id,
            order_sn: order.order_sn.clone(),
            pay_stage: stage,
            pay_stage_name: stage_name(stage),
            due_amount: due,
            pending_claim_id,
        })
    }

    /// 后台登记收款并确认入账【原版有·v5.8.67】：买家未申报时由
    /// 后台主动登记（金额固定本期应收、方式/凭证/转账信息落认款单），
    /// 随后走与买家认款相同的审核通过入账链。返回认款单 ID。
    ///
    /// 幂等：同一订单已有后台登记的待审核认款单（上次登记入账段
    /// 失败或重复提交）时不新建单，直接续走审核；已通过入账后订单
    /// 转已支付，重复登记被状态门拒绝，不会重复入账（审核条件更新
    /// `status=0` 亦保证并发下只有一笔通过）。
    pub async fn offline_claim_register(
        &self,
        admin_id: i32,
        scope: OfflineClaimScope,
        dto: OfflinePaymentRegisterDTO,
    ) -> Result<i32> {
        let order_id = dto.order_id.ok_or_else(|| Error::biz(400, "登记参数不完整"))?;
        let order = self.require_registrable_order(order_id, scope).await?;
        let latest = self
            .repos
            .trade
            .offline_payment_claim
            .latest_for_order(order_id)
            .await?;
        if let Some(claim) = &latest {
            if claim.status == OfflinePaymentClaim::STATUS_PENDING {
                if claim.source == OfflinePaymentClaim::SOURCE_ADMIN {
                    // 续走审核（幂等重试），不重复建单
                    self.offline_claim_audit(
                        admin_id,
                        scope,
                        OfflinePaymentClaimAuditDTO {
                            claim_id: Some(claim.claim_id),
                            pass: Some(true),
                            audit_remark: dto.remark.clone(),
                            reject_reason: None,
                        },
                    )
                    .await?;
                    return Ok(claim.claim_id);
                }
                return Err(Error::biz(
                    400,
                    "买家已提交付款信息，请在确认收款中核对后通过或驳回",
                ));
            }
            if claim.status == OfflinePaymentClaim::STATUS_APPROVED && claim.paid_time == 0 {
                return Err(Error::biz(400, "该订单收款正在入账，请稍后刷新"));
            }
        }
        let (stage, due) = self.offline_claim_stage(&order).await?;
        if due <= Decimal::ZERO {
            return Err(Error::biz(400, "该订单没有待收金额，无需确认收款"));
        }
        let now = utils::now_seconds() as i64;
        let pay_method = validate_register(&dto, due, now).map_err(|m| Error::biz(400, m))?;
        let vouchers: Vec<String> = dto
            .voucher_urls
            .clone()
            .unwrap_or_default()
            .into_iter()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
            .collect();
        let claim = OfflinePaymentClaim {
            order_id,
            order_sn: order.order_sn.clone(),
            user_id: order.user_id,
            shop_id: order.shop_id,
            claimed_amount: due,
            pay_stage: stage,
            transfer_time: dto.transfer_time.unwrap_or(0),
            payer_name: dto.payer_name.clone().unwrap_or_default().trim().to_string(),
            payer_account: dto.payer_account.clone().unwrap_or_default().trim().to_string(),
            bank_serial_no: dto.bank_serial_no.clone().unwrap_or_default().trim().to_string(),
            voucher_urls: Some(
                serde_json::to_string(&vouchers).unwrap_or_else(|_| "[]".to_string()),
            ),
            remark: dto.remark.clone().unwrap_or_default().trim().to_string(),
            status: OfflinePaymentClaim::STATUS_PENDING,
            review_admin_id: 0,
            review_time: 0,
            paid_time: 0,
            audit_remark: String::new(),
            reject_reason: String::new(),
            add_time: now,
            update_time: now,
            claim_id: 0,
            source: OfflinePaymentClaim::SOURCE_ADMIN,
            pay_method: pay_method.clone(),
        };
        let claim_id = self.repos.trade.offline_payment_claim.insert(&claim).await?;
        let _ = self
            .repos
            .trade
            .user_order
            .insert_order_log(
                order_id,
                &order.order_sn,
                order.user_id,
                order.shop_id,
                &format!(
                    "后台登记线下收款（{}）{}，认款单号：{claim_id}",
                    pay_method_name(&pay_method),
                    due
                ),
                now as i32,
            )
            .await;
        // 入账段失败时认款单留在待审核，可在确认收款里再次通过/驳回（同 v6）。
        self.offline_claim_audit(
            admin_id,
            scope,
            OfflinePaymentClaimAuditDTO {
                claim_id: Some(claim_id),
                pass: Some(true),
                audit_remark: dto.remark.clone(),
                reject_reason: None,
            },
        )
        .await?;
        Ok(claim_id)
    }

    /// 可登记收款的订单：作用域内 + 线下支付待付款主订单。
    /// 跨作用域按订单不存在处理（不泄露他店订单）。
    async fn require_registrable_order(
        &self,
        order_id: i32,
        scope: OfflineClaimScope,
    ) -> Result<Order> {
        let order = self
            .repos
            .trade
            .order
            .find_by_id(order_id)
            .await?
            .filter(|o| scope.can_access_order(o.shop_id, o.vendor_id))
            .ok_or_else(|| Error::biz(400, "订单不存在"))?;
        if order.pay_type_id != nextrade_core::models::trade::order_admin::pay_type::OFFLINE
            || order.pay_status != 0
            || order.order_status != status::UNPAID
        {
            return Err(Error::biz(400, "只有待付款的线下支付订单可以登记收款"));
        }
        if order.parent_order_id.is_some_and(|p| p > 0) {
            return Err(Error::biz(400, "请在主订单上确认收款"));
        }
        Ok(order)
    }

    /// 审核线下认款：通过后同步完成订单入账。作用域同详情口径。
    pub async fn offline_claim_audit(
        &self,
        admin_id: i32,
        scope: OfflineClaimScope,
        dto: OfflinePaymentClaimAuditDTO,
    ) -> Result<()> {
        let claim_id = dto.claim_id.ok_or_else(|| Error::biz(400, "审核参数不完整"))?;
        let pass = dto.pass.ok_or_else(|| Error::biz(400, "审核参数不完整"))?;
        let claim = self
            .repos
            .trade
            .offline_payment_claim
            .find_by_id(claim_id)
            .await?
            .ok_or_else(|| Error::biz(400, "认款单不存在"))?;
        let order = self
            .repos
            .trade
            .order
            .find_by_id(claim.order_id)
            .await?
            .ok_or_else(|| Error::biz(400, "订单当前不可审核认款"))?;
        // 作用域以订单归属为准（供应商认 vendor_id、自营单仅平台）；
        // 作用域外按认款单不存在处理，且在状态校验前拦截不泄露状态。
        if !scope.can_access_order(order.shop_id, order.vendor_id) {
            return Err(Error::biz(400, "认款单不存在"));
        }
        if claim.status != OfflinePaymentClaim::STATUS_PENDING {
            return Err(Error::biz(400, "该认款单已审核，请勿重复操作"));
        }
        if order.pay_status != 0 || order.order_status != status::UNPAID {
            return Err(Error::biz(400, "订单当前不可审核认款"));
        }
        let audit_remark = dto.audit_remark.unwrap_or_default().trim().to_string();
        let now = utils::now_seconds() as i64;
        if pass {
            let (stage, due) = self.offline_claim_stage(&order).await?;
            if claim.pay_stage != stage || claim.claimed_amount != due {
                return Err(Error::biz(400, "订单应付金额已变更，请驳回后让用户重新提交"));
            }
            let updated = self
                .repos
                .trade
                .offline_payment_claim
                .audit(claim_id, true, admin_id, &audit_remark, "", now)
                .await?;
            if !updated {
                return Err(Error::biz(400, "认款单已被其他管理员处理"));
            }
            // 入账口径与余额/在线支付一致：定金推进预售状态，全款/尾款触发支付成功。
            if claim.pay_stage == OfflinePaymentClaim::STAGE_DEPOSIT {
                if let Some(ps) = self
                    .repos
                    .payment
                    .pay
                    .find_presale_by_order_id(order.order_id)
                    .await?
                {
                    self.repos
                        .payment
                        .pay
                        .settle_presale_deposit(order.order_id, ps.deposit_amount)
                        .await?;
                    self.repos
                        .payment
                        .pay
                        .update_presale_deposit_paid(order.order_id, now as i32, Some(now as i32))
                        .await?;
                }
            } else {
                self.on_payment_success(order.order_id, order.total_amount, None)
                    .await?;
                if claim.pay_stage == OfflinePaymentClaim::STAGE_FINAL {
                    self.repos
                        .payment
                        .pay
                        .update_presale_final_paid(order.order_id, now as i32)
                        .await?;
                }
            }
            self.repos
                .trade
                .offline_payment_claim
                .mark_paid(claim_id, now)
                .await?;
            let _ = self
                .repos
                .trade
                .user_order
                .insert_order_log(
                    order.order_id,
                    &order.order_sn,
                    order.user_id,
                    order.shop_id,
                    &format!("线下认款审核通过，认款单号：{claim_id}，已入账"),
                    now as i32,
                )
                .await;
            Ok(())
        } else {
            let reason = dto.reject_reason.unwrap_or_default().trim().to_string();
            if reason.is_empty() {
                return Err(Error::biz(400, "请填写驳回原因"));
            }
            let updated = self
                .repos
                .trade
                .offline_payment_claim
                .audit(claim_id, false, admin_id, &audit_remark, &reason, now)
                .await?;
            if !updated {
                return Err(Error::biz(400, "认款单已被其他管理员处理"));
            }
            let _ = self
                .repos
                .trade
                .user_order
                .insert_order_log(
                    order.order_id,
                    &order.order_sn,
                    order.user_id,
                    order.shop_id,
                    &format!("线下认款审核驳回，原因：{reason}"),
                    now as i32,
                )
                .await;
            Ok(())
        }
    }

    async fn offline_claim_stage(&self, order: &Order) -> Result<(i32, Decimal)> {
        if order.presale_type != Some(2) {
            return Ok((OfflinePaymentClaim::STAGE_FULL, order.unpaid_amount));
        }
        let ps = self
            .repos
            .payment
            .pay
            .find_presale_by_order_id(order.order_id)
            .await?
            .ok_or_else(|| Error::biz(400, "当前订单不可提交线下认款"))?;
        match ps.presale_status {
            0 => {
                let due = ps.deposit_amount - order.balance;
                if due <= Decimal::ZERO {
                    return Err(Error::biz(400, "当前订单不可提交线下认款"));
                }
                Ok((OfflinePaymentClaim::STAGE_DEPOSIT, due))
            }
            1 => Ok((OfflinePaymentClaim::STAGE_FINAL, order.unpaid_amount)),
            _ => Err(Error::biz(400, "当前订单不可提交线下认款")),
        }
    }
}

/// 线下认款实体 → VO。
pub(crate) fn to_offline_claim_vo(c: &OfflinePaymentClaim) -> OfflinePaymentClaimVO {
    OfflinePaymentClaimVO {
        claim_id: c.claim_id,
        order_id: c.order_id,
        order_sn: c.order_sn.clone(),
        user_id: c.user_id,
        shop_id: c.shop_id,
        claimed_amount: c.claimed_amount,
        pay_stage: c.pay_stage,
        pay_stage_name: stage_name(c.pay_stage),
        transfer_time: c.transfer_time,
        payer_name: c.payer_name.clone(),
        payer_account: c.payer_account.clone(),
        bank_serial_no: c.bank_serial_no.clone(),
        voucher_urls: c
            .voucher_urls
            .as_deref()
            .and_then(|raw| serde_json::from_str(raw).ok())
            .unwrap_or_default(),
        remark: c.remark.clone(),
        status: c.status,
        status_name: status_name(c.status),
        review_admin_id: c.review_admin_id,
        review_time: c.review_time,
        paid_time: c.paid_time,
        audit_remark: c.audit_remark.clone(),
        reject_reason: c.reject_reason.clone(),
        add_time: c.add_time,
        update_time: c.update_time,
        source: c.source,
        source_name: source_name(c.source),
        pay_method: c.pay_method.clone(),
        pay_method_name: pay_method_name(&c.pay_method),
    }
}

/// 原版客户端 `OrderStatusEnum` 文案（0–5）；兼容历史内部状态 10/20/30/40/50。
fn client_status_label(status: i32) -> String {
    match status {
        0 => "待付款",
        1 => "已确认，待发货",
        2 => "待收货",
        3 => "已取消",
        4 => "无效",
        5 => "已完成",
        10 => "待发货",
        20 => "已发货",
        30 => "已完成",
        40 => "已取消",
        50 => "已关闭",
        _ => "未知状态",
    }
    .to_string()
}

/// 秒级时间戳 → `yyyy-MM-dd HH:mm:ss`（Java `TigUtils.handelTime`：≤0 返回空串）。
fn fmt_time(secs: i32) -> String {
    if secs <= 0 {
        return String::new();
    }
    use chrono::TimeZone;
    match nextrade_core::time::platform_offset().timestamp_opt(i64::from(secs), 0) {
        chrono::LocalResult::Single(dt) => dt.format("%Y-%m-%d %H:%M:%S").to_string(),
        _ => String::new(),
    }
}

/// 订单状态提示文案（对齐 Java `OrderStatusEnum.description`）。
///
/// PC 订单详情在无法展示支付倒计时时展示 `orderStatusTip`（见
/// `pc-semi/src/components/OrderDetailClient.tsx`），旧 Java `OrderVO` 会下发该字段。
#[must_use]
fn status_tip(status: i32) -> String {
    match status {
        0 => "待支付",
        1 => "已确认，待发货",
        2 => "处理中，已发货",
        3 => "已取消",
        4 => "无效",
        5 => "已完成",
        _ => "",
    }
    .to_string()
}

/// 虚拟内容下发口径（对应 Java `OrderServiceImpl#maskUndeliveredVirtualContent`）：
/// 买家侧订单待发货（shipping_status = 0）时，虚拟（2）/卡密（3）商品项的
/// 虚拟内容遮蔽不下发；一旦发货（含部分发货）即下发商品的 `virtual_sample`。
/// 其它类型商品项不受遮蔽影响（与 Java 一致）。
fn virtual_sample_for(
    shipping_status: i32,
    product_type: i32,
    sample: Option<String>,
) -> Option<String> {
    if shipping_status == 0 && matches!(product_type, 2 | 3) {
        None
    } else {
        sample
    }
}

fn has_digital_content(item: &serde_json::Value) -> bool {
    item["virtualSample"].as_str().is_some_and(|v| !v.trim().is_empty())
        || ["eCard", "deliveryFiles"].iter().any(|k| item[*k].as_array().is_some_and(|v| !v.is_empty()))
}

fn to_vo(o: &Order, items: &[OrderItem], claim: Option<&OfflinePaymentClaim>) -> OrderVO {
    let status_label = client_status_label(o.order_status);
    let item_values: Vec<serde_json::Value> = items
        .iter()
        .map(|it| {
            serde_json::json!({
                "itemId": it.item_id,
                "orderId": it.order_id,
                "productId": it.product_id,
                "productName": it.product_name,
                "productSn": it.product_sn,
                "picThumb": it.pic_thumb,
                "productImage": it.pic_thumb,
                "quantity": it.quantity,
                "price": it.price,
                "subtotal": it.price * Decimal::from(it.quantity),
                "productType": it.product_type,
                "shopId": it.shop_id,
                "skuId": it.sku_id,
                "skuData": serde_json::from_str::<serde_json::Value>(&it.sku_data)
                    .unwrap_or(serde_json::Value::Array(Vec::new())),
                "extraSkuData": it
                    .extra_sku_data
                    .as_deref()
                    .and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok())
                    .unwrap_or(serde_json::Value::Array(Vec::new())),
                "seoLink": serde_json::Value::Null,
                "aftersalesItem": serde_json::Value::Null,
                "aftersalesNumber": 0,
                "eCard": serde_json::Value::Array(Vec::new()),
                "isGift": it.is_gift,
            })
        })
        .collect();
    let order_type = o.order_type.unwrap_or(0);
    let to_pay = o.order_status == 0;
    let to_comment = o.order_status == 5;
    // 线下认款入口：线下支付订单且已有认款单时可看详情；被驳回时可修改申请
    // （已取消订单不再提供入口，与 PC/H5 前端守卫口径一致）。
    let is_offline_order =
        o.pay_type_id == nextrade_core::models::trade::order_admin::pay_type::OFFLINE;
    let claim_detail = is_offline_order && claim.is_some() && o.order_status != status::CANCELED;
    let claim_edit = is_offline_order
        && claim.is_some_and(|c| c.status == OfflinePaymentClaim::STATUS_REJECTED)
        && o.order_status != status::CANCELED;
    let available_actions = serde_json::json!({
        "toPay": to_pay,
        "cancelOrder": to_pay,
        "delOrder": matches!(o.order_status, 3 | 4 | 5 | 40 | 50),
        // v6 B2：自提单不下发确认收货（靠核销完成）
        "confirmReceipt": o.order_status == 2 && o.shipping_method != 2 && o.shipping_type_id != 2,
        // 待发货（1，已付款未发货）同样可申请售后：售后 create 只要求
        // pay_status=已付，aftersales_client 对 CONFIRMED 状态有专门的
        // 退款额口径，前端申请页对 status=1 只开放「仅退款」类型；
        // 此前只给 2|5 导致待发货订单全站无售后入口（site-audit-backend2）。
        "toAftersales": matches!(o.order_status, 1 | 2 | 5),
        "rebuy": true,
        "toComment": to_comment,
        "offlinePaymentClaimDetail": claim_detail,
        "editOfflinePaymentClaim": claim_edit,
    });
    let pay_status_name = match o.pay_status {
        0 => "未支付",
        1 => "支付中",
        2 => "已支付",
        3 => "退款中",
        4 => "已退款",
        _ => "未知状态",
    }
    .to_string();
    let shipping_status_name = match o.shipping_status {
        0 => "未发货",
        1 => "部分发货",
        2 => "已发货",
        3 => "已收货",
        _ => "未知状态",
    }
    .to_string();
    let user_address = {
        let regions = serde_json::from_str::<Vec<String>>(&o.region_names)
            .map(|v| v.join(""))
            .unwrap_or_else(|_| o.region_names.clone());
        format!("{regions}{}", o.address)
    };
    OrderVO {
        order_id: o.order_id,
        order_sn: o.order_sn.clone(),
        shop_id: o.shop_id,
        order_status: o.order_status,
        order_status_name: status_label.clone(),
        status_label,
        order_status_tip: status_tip(o.order_status),
        pay_status: o.pay_status,
        shipping_status: o.shipping_status,
        total_amount: o.total_amount,
        paid_amount: o.paid_amount,
        consignee: o.consignee.clone(),
        mobile: o.mobile.clone(),
        add_time: fmt_time(o.add_time),
        item_count: i32::try_from(items.len()).unwrap_or(0),
        items: item_values,
        available_actions,
        cancel_remark: o.cancel_remark.clone(),
        order_type: o.order_type,
        parent_order_sn: o.parent_order_sn.clone(),
        is_card_order: o.is_card_order != 0,
        is_cycle_order: o.is_cycle_order,
        is_pickup: matches!(o.shipping_method, 2),
        presale_info: None,
        order_source: Some(o.order_source.clone()),
        cycle_card_info: None,
        invoice_data: o
            .invoice_data
            .as_deref()
            .and_then(|s| serde_json::from_str(s).ok()),
        balance: o.balance,
        shipping_fee: o.shipping_fee,
        pay_status_name,
        shipping_status_name,
        pay_end_time: None,
        pay_time: if o.pay_time > 0 { Some(fmt_time(o.pay_time)) } else { None },
        shipping_time: if o.shipping_time > 0 { Some(fmt_time(o.shipping_time)) } else { None },
        received_time: if o.received_time > 0 { Some(fmt_time(o.received_time)) } else { None },
        buyer_note: o.buyer_note.clone(),
        online_paid_amount: o.online_paid_amount,
        offline_paid_amount: o.offline_paid_amount,
        credit_amount: o.credit_amount,
        invoice_fee: o.invoice_fee,
        shipping_type_name: o.shipping_type_name.clone(),
        tracking_no: o.tracking_no.clone(),
        logistics_name: o.logistics_name.clone(),
        user_address,
        pay_type_id: o.pay_type_id,
        product_amount: o.product_amount,
        coupon_amount: o.coupon_amount,
        points_amount: o.points_amount,
        discount_amount: o.discount_amount,
        service_fee: o.service_fee,
        unpaid_amount: o.unpaid_amount,
        is_presale: o.is_presale != 0,
        auto_delivery_days: None,
        join_status: None,
        join_status_desc: None,
        after_sales_ing: false,
        pickup_detail: None,
        delivery_order_info: None,
        order_reservation: None,
        is_reservation_home: false,
        shop: None,
        offline_payment_claim_status: claim.map(|c| c.status),
        offline_payment_claim_status_name: claim.map(|c| status_name(c.status)),
        offline_payment_claim_id: claim.map(|c| c.claim_id),
        offline_payment_claim_reject_reason: claim.and_then(|c| {
            (c.status == OfflinePaymentClaim::STATUS_REJECTED && !c.reject_reason.is_empty())
                .then(|| c.reject_reason.clone())
        }),
        offline_payment_claim: claim.map(to_offline_claim_vo),
        // 买家取消直退进度由 list/detail 后置附加（需查退款申请表）
        paid_cancel_refund_status: None,
        paid_cancel_refund_status_name: None,
        // 同城送达时段由 list/detail 在 to_vo 后回填（默认未选时段）
        delivery_time_start: None,
        delivery_time_end: None,
        delivery_time_text: None,
        // 送礼物标记由 list/detail 在 to_vo 后回填（默认非礼物）
        is_gift_order: false,
        gift_status: None,
        gift_info: None,
        digital_access: None,
        // 改约当前自提时间由 list/detail 后置附加（默认无值）
        expect_pickup_time: None,
    }
}

/// 买家取消直退入口可见性（纯函数，供单测）：设置主开关开 +
/// 订单处于「已支付未发货」+ 无进行中的买家取消申请。
/// 与服务端 `create_buyer_cancel` 的状态门同口径（拍卖/拼团除外）。
#[must_use]
pub(crate) fn paid_cancel_action_visible(
    settings_enabled: bool,
    order_status: i32,
    pay_status: i32,
    shipping_status: i32,
    is_valid: i32,
    order_type: Option<i32>,
    has_active_apply: bool,
) -> bool {
    settings_enabled
        && !has_active_apply
        && is_valid == 1
        && order_status == status::PAID
        && pay_status == 2
        && shipping_status == 0
        && !matches!(order_type, Some(11) | Some(2))
}

/// 给买家订单 VO 附加买家取消直退的入口动作与退款进度（我方新增）。
///
/// 设置主开关关时不加动作（买家侧无入口）；已存在的申请进度
/// 无论开关都展示，保证在途退款的进度可见性不随开关丢失。
fn attach_paid_cancel_refund(
    vo: &mut OrderVO,
    order: &Order,
    settings_enabled: bool,
    latest: Option<&nextrade_core::entities::RefundApply>,
) {
    if let Some(apply) = latest {
        vo.paid_cancel_refund_status = Some(apply.refund_status);
        vo.paid_cancel_refund_status_name =
            Some(paid_cancel_status_name(apply.refund_status).to_string());
    }
    let has_active = latest.is_some_and(|a| matches!(a.refund_status, 0 | 1));
    if paid_cancel_action_visible(
        settings_enabled,
        order.order_status,
        order.pay_status,
        order.shipping_status,
        order.is_valid,
        order.order_type,
        has_active,
    ) {
        if let Some(obj) = vo.available_actions.as_object_mut() {
            obj.insert(
                "cancelPaidRefund".to_string(),
                serde_json::Value::Bool(true),
            );
        }
    }
}

/// 待付款订单支付截止时间（site-audit-backend2 补齐，此前 VO 硬编码
/// `pay_end_time: None`，PC 详情倒计时永不显示）。
///
/// 口径与自动取消调度器同源：`config.autoCancelOrderMinute` 为正整数时
/// 截止 = 下单时间 + 该分钟数；配置缺失/非法时调度器本身不执行自动
/// 取消（run_auto_cancel 直接跳过），此时无真实截止时间、保持 None，
/// 不学 order_admin VO 的 30 分钟硬编码兜底（会展示错误倒计时）。
fn pay_end_time_of(order_status: i32, add_time: i32, minutes: Option<i64>) -> Option<String> {
    if order_status != status::UNPAID || add_time <= 0 {
        return None;
    }
    let minutes = minutes?;
    let deadline = i64::from(add_time).saturating_add(minutes.saturating_mul(60));
    let deadline = i32::try_from(deadline).unwrap_or(i32::MAX);
    Some(fmt_time(deadline))
}

/// 买家订单 VO 售后回填（原版 `OrderItemVO.aftersalesItem` /
/// `aftersalesNumber`，此前 to_vo 硬编码 Null / 0，订单列表与详情的
/// 「售后详情」入口永不出现、剩余可申请数量恒按全量计算）。
///
/// - `aftersalesItem`：该订单项最新一笔售后（aftersaleId + 状态文案，
///   文案走买家端口径 `client_status_name`，财务驳回细分标志此处无
///   数据源、按 false 处理）；
/// - `aftersalesNumber`：有效状态（`valid_statuses`，与申请数量校验
///   `valid_quantity_by_item` 同口径，不含审核未通过）已占用数量。
/// 查询失败静默跳过（展示增强，不阻断订单主链）。
async fn attach_aftersales_info(
    repos: &nextrade_infrastructure::db::Repositories,
    order_id: i32,
    vo: &mut OrderVO,
) {
    let repo = &repos.trade.aftersales_client;
    let latest = repo
        .latest_aftersales_by_order(order_id)
        .await
        .unwrap_or_default();
    let used = repo
        .valid_quantity_by_item(
            order_id,
            &nextrade_core::models::trade::aftersales_client::aftersales_status::valid_statuses(),
            None,
        )
        .await
        .unwrap_or_default();
    if latest.is_empty() && used.is_empty() {
        return;
    }
    for item in vo.items.iter_mut() {
        let Some(item_id) = item.get("itemId").and_then(serde_json::Value::as_i64) else {
            continue;
        };
        let item_id = i32::try_from(item_id).unwrap_or(0);
        if let Some((aftersale_id, ty, st, close_type)) = latest.get(&item_id) {
            let status_name = nextrade_core::models::trade::aftersales_client::client_status_name(
                Some(*ty),
                Some(*st),
                Some(*close_type),
                false,
            );
            item["aftersalesItem"] = serde_json::json!({
                "aftersaleId": aftersale_id,
                "status": st,
                "statusName": status_name.unwrap_or_default(),
            });
        }
        if let Some(n) = used.get(&item_id) {
            item["aftersalesNumber"] = serde_json::json!(n);
        }
    }
}

/// 买家取消直退进度展示名（与退款申请状态机同口径）。
#[must_use]
pub(crate) fn paid_cancel_status_name(status: i32) -> &'static str {
    match status {
        0 => "待审核",
        1 => "退款中",
        2 => "已退款",
        3 => "已拒绝",
        4 => "已退回",
        _ => "退款中",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 买家取消直退入口可见性：主开关关 = 恒不可见（零行为变化）。
    #[test]
    fn paid_cancel_action_visibility_matrix() {
        // (enabled, order_status, pay_status, shipping, is_valid, type, active)
        assert!(paid_cancel_action_visible(true, 1, 2, 0, 1, Some(1), false));
        // 主开关关
        assert!(!paid_cancel_action_visible(false, 1, 2, 0, 1, Some(1), false));
        // 已有进行中申请
        assert!(!paid_cancel_action_visible(true, 1, 2, 0, 1, Some(1), true));
        // 未支付 / 已发货 / 部分发货 / 父单 / 拍卖 / 拼团
        assert!(!paid_cancel_action_visible(true, 0, 0, 0, 1, Some(1), false));
        assert!(!paid_cancel_action_visible(true, 2, 2, 2, 1, Some(1), false));
        assert!(!paid_cancel_action_visible(true, 1, 2, 1, 1, Some(1), false));
        assert!(!paid_cancel_action_visible(true, 1, 2, 0, 0, Some(1), false));
        assert!(!paid_cancel_action_visible(true, 1, 2, 0, 1, Some(11), false));
        assert!(!paid_cancel_action_visible(true, 1, 2, 0, 1, Some(2), false));
    }

    #[test]
    fn test_order_create_dto_deserialization_with_invoice_and_o2o() {
        let json_str = r#"{
            "cartIds": [1, 2],
            "deliveryType": 2,
            "pickupId": 105,
            "pickupContactName": "王五",
            "pickupContactMobile": "13800138000",
            "invoiceData": {
                "invoiceType": 2,
                "titleType": 2,
                "companyName": "佰商科技",
                "taxNo": "91360100MA35XXXXXX",
                "content": "技术服务费",
                "email": "finance@nextrade.com"
            }
        }"#;

        let dto: OrderCreateDTO =
            serde_json::from_str(json_str).expect("deserialize OrderCreateDTO");
        assert_eq!(dto.cart_ids, vec![1, 2]);
        assert_eq!(dto.delivery_type, Some(2));
        assert_eq!(dto.pickup_id, Some(105));
        assert_eq!(dto.pickup_contact_name.as_deref(), Some("王五"));
        assert_eq!(dto.pickup_contact_mobile.as_deref(), Some("13800138000"));

        let inv = dto.invoice_data.expect("invoice_data present");
        assert_eq!(inv.invoice_type, Some(2));
        assert_eq!(inv.title_type, Some(2));
        assert_eq!(inv.company_name.as_deref(), Some("佰商科技"));
        assert_eq!(inv.tax_no.as_deref(), Some("91360100MA35XXXXXX"));
        assert_eq!(inv.content.as_deref(), Some("技术服务费"));
        assert_eq!(inv.email.as_deref(), Some("finance@nextrade.com"));
    }

    #[test]
    fn test_tax_amount_calculation_and_ceiling() {
        use crate::trade::check::calc_tax_amount;

        // 100 元，10% 税率 -> 10.00
        assert_eq!(calc_tax_amount(Decimal::new(10000, 2), Decimal::new(100, 1)), Decimal::new(1000, 2));

        // 0 元或 0 税率 -> 0
        assert_eq!(calc_tax_amount(Decimal::ZERO, Decimal::new(100, 1)), Decimal::ZERO);
        assert_eq!(calc_tax_amount(Decimal::new(10000, 2), Decimal::ZERO), Decimal::ZERO);

        // 向上取整 (CEILING)：10.55 元 * 6.5% = 0.68575 -> 0.69
        let res = calc_tax_amount(Decimal::new(1055, 2), Decimal::new(65, 1));
        assert_eq!(res, Decimal::new(69, 2));
    }
}

#[cfg(test)]
mod header_shop_id_tests {
    use super::header_shop_id;
    use nextrade_core::entities::OrderItem;

    fn item(shop_id: i32) -> OrderItem {
        OrderItem {
            shop_id,
            ..Default::default()
        }
    }

    #[test]
    fn single_shop_items_set_header() {
        assert_eq!(header_shop_id(&[item(7), item(7)]), 7);
        assert_eq!(header_shop_id(&[item(7)]), 7);
    }

    #[test]
    fn platform_only_items_keep_zero() {
        assert_eq!(header_shop_id(&[item(0), item(0)]), 0);
    }

    #[test]
    fn mixed_shops_keep_zero_pending_split_model() {
        assert_eq!(header_shop_id(&[item(7), item(9)]), 0);
        assert_eq!(header_shop_id(&[item(0), item(9)]), 0);
        assert_eq!(header_shop_id(&[]), 0);
    }
}

#[cfg(test)]
mod shipping_type_snapshot_tests {
    use super::shipping_type_snapshot;

    /// 原版 `OrderDeliveryTypeEnum` + 建单写入：deliveryType 原样落
    /// 订单头 shipping_type_id，名称取枚举描述。
    #[test]
    fn known_delivery_types_map_to_enum() {
        assert_eq!(shipping_type_snapshot(1), (1, "物流配送"));
        assert_eq!(shipping_type_snapshot(2), (2, "到店自提"));
        // 同城=3 是派送单生产者的触发值，必须原样透传
        assert_eq!(shipping_type_snapshot(3), (3, "同城配送"));
    }

    #[test]
    fn parse_pickup_shop_id_from_address_snapshot() {
        use super::parse_pickup_shop_id;
        // 建单自提快照原文
        assert_eq!(parse_pickup_shop_id("门店自提 (自提点ID: 105)"), Some(105));
        assert_eq!(parse_pickup_shop_id("门店自提 (自提点ID:105)"), Some(105));
        // 普通配送地址 / 空快照 / 非法 ID → None（回退店铺自提门店）
        assert_eq!(parse_pickup_shop_id("广东省深圳市南山区xx路1号"), None);
        assert_eq!(parse_pickup_shop_id(""), None);
        assert_eq!(parse_pickup_shop_id("门店自提 (自提点ID: 0)"), None);
        assert_eq!(parse_pickup_shop_id("门店自提 (自提点ID: )"), None);
    }

    /// 未知值：id 原样透传（Java `setShippingTypeId(param.getDeliveryType())`
    /// 不做白名单过滤），名称为空串（Java `getDesc` 未命中返回 ""）。
    #[test]
    fn unknown_delivery_type_passes_through_with_empty_name() {
        assert_eq!(shipping_type_snapshot(0), (0, ""));
        assert_eq!(shipping_type_snapshot(9), (9, ""));
    }
}

#[cfg(test)]
mod order_list_filter_tests {
    use super::{normalize_comment_status, normalize_is_showed, normalize_keyword};

    #[test]
    fn comment_status_minus_one_means_no_filter() {
        assert_eq!(normalize_comment_status(None), None);
        assert_eq!(normalize_comment_status(Some(-1)), None);
    }

    #[test]
    fn comment_status_zero_means_pending_and_positive_is_exact() {
        // 0 = 待评价（仓储层追加 order_status=5 条件）；>0 = 已评价等值
        assert_eq!(normalize_comment_status(Some(0)), Some(0));
        assert_eq!(normalize_comment_status(Some(1)), Some(1));
        assert_eq!(normalize_comment_status(Some(2)), Some(2));
    }

    #[test]
    fn keyword_blank_is_no_filter() {
        assert_eq!(normalize_keyword(None), None);
        assert_eq!(normalize_keyword(Some("   ")), None);
        assert_eq!(normalize_keyword(Some(" SN001 ")), Some("SN001"));
    }

    #[test]
    fn is_showed_only_filters_from_zero_upwards() {
        assert_eq!(normalize_is_showed(None), None);
        assert_eq!(normalize_is_showed(Some(-1)), None);
        assert_eq!(normalize_is_showed(Some(0)), Some(0));
        assert_eq!(normalize_is_showed(Some(1)), Some(1));
    }
}

#[cfg(test)]
mod order_contract_tests {
    use super::pay_end_time_of;
    use super::status_tip;
    use super::virtual_sample_for;

    #[test]
    fn pay_end_time_only_for_unpaid_with_configured_minutes() {
        // 待付款 + 配置分钟数 → 有截止时间，且随分钟数变化
        let base = 1_700_000_000;
        let t30 = pay_end_time_of(0, base, Some(30)).expect("应有截止时间");
        let t60 = pay_end_time_of(0, base, Some(60)).expect("应有截止时间");
        assert_ne!(t30, t60);
        // 非待付款状态恒 None
        assert_eq!(pay_end_time_of(1, base, Some(30)), None);
        assert_eq!(pay_end_time_of(5, base, Some(30)), None);
        // 配置缺失（调度器不自动取消）→ 无真实截止，保持 None
        assert_eq!(pay_end_time_of(0, base, None), None);
        // 下单时间异常 → None
        assert_eq!(pay_end_time_of(0, 0, Some(30)), None);
    }

    #[test]
    fn status_tip_matches_java_order_status_enum() {
        assert_eq!(status_tip(0), "待支付");
        assert_eq!(status_tip(1), "已确认，待发货");
        assert_eq!(status_tip(2), "处理中，已发货");
        assert_eq!(status_tip(3), "已取消");
        assert_eq!(status_tip(4), "无效");
        assert_eq!(status_tip(5), "已完成");
        assert_eq!(status_tip(99), "");
    }

    #[test]
    fn virtual_sample_masked_until_shipped_for_virtual_and_card_items() {
        let sample = || Some("https://example.com/delivery".to_string());
        // 待发货（0）：虚拟（2）/卡密（3）遮蔽不下发
        assert_eq!(virtual_sample_for(0, 2, sample()), None);
        assert_eq!(virtual_sample_for(0, 3, sample()), None);
        // 部分发货（1）/已发货（2）/已收货（3）：下发
        assert_eq!(virtual_sample_for(1, 2, sample()), sample());
        assert_eq!(virtual_sample_for(2, 2, sample()), sample());
        assert_eq!(virtual_sample_for(3, 3, sample()), sample());
        // 实物（1）不受遮蔽影响（与 Java maskUndeliveredVirtualContent 一致）
        assert_eq!(virtual_sample_for(0, 1, sample()), sample());
        // 商品本身无虚拟内容时恒为 None
        assert_eq!(virtual_sample_for(2, 2, None), None);
    }
}

#[cfg(test)]
mod post_payment_hooks_tests {
    //! 结构断言（源码级，无 DB）：钉死「支付成功后置钩子单一入口」不变量——
    //! 任何把订单推到已付的路径都必须经 `run_post_payment_hooks` 触发全套
    //! 钩子，禁止再在单个支付路径里手抄子集（2026-11-21 批次 3 验收 P0：
    //! 余额支付只补了分销+骑手两钩、拆单激活缺失，跨店子单永不激活）。
    //! 切片区间以真实函数定义为界，测试模块位于文件尾，不会污染区间。

    use super::{coupon_eligible_base, dedupe_coupon_ids, is_exchange_cart, parse_send_range_data, Decimal};

    const ORDER_RS: &str = include_str!("order.rs");
    const BALANCE_PAY_RS: &str = include_str!("../payment/balance_pay.rs");
    const ORDER_ADMIN_RS: &str = concat!(
        include_str!("order_admin/mod.rs"),
        include_str!("order_admin/common.rs"),
        include_str!("order_admin/vo.rs"),
        include_str!("order_admin/query.rs"),
        include_str!("order_admin/deliver.rs"),
        include_str!("order_admin/actions.rs"),
        include_str!("order_admin/modify.rs"),
        include_str!("order_admin/print.rs"),
        include_str!("order_admin/export.rs"),
        include_str!("order_admin/import.rs"),
    );

    /// 按起止标记切出函数体。
    fn fn_body<'a>(src: &'a str, start: &str, end: &str) -> &'a str {
        let s = src
            .find(start)
            .unwrap_or_else(|| panic!("未找到起点标记: {start}"));
        let e = src[s..]
            .find(end)
            .unwrap_or_else(|| panic!("未找到终点标记: {end}"))
            + s;
        &src[s..e]
    }

    #[test]
    fn fully_paid_checkout_dispatches_cards_once_in_payment_hook_order() {
        let body = fn_body(ORDER_RS, "pub async fn create_with_access", "async fn write_balance_paylog");
        let local = body.find("self.allocate_local_cards(").unwrap();
        let split = body.find("split.split_store_order(").unwrap();
        let upstream = body.find("upstream.on_order_paid(order_id)").unwrap();
        assert!(local < split && split < upstream);
        assert!(body[..local].trim_end().ends_with("if return_type == 2 && items.iter().any(|item| item.product_type == 3) {"));
        assert!(body[split..upstream].contains("if return_type == 2 {"));
        assert_eq!(body.matches("upstream.on_order_paid(").count(), 1);
        assert_eq!(body.matches("self.allocate_local_cards(").count(), 1);
    }

    #[test]
    fn shared_hook_entry_covers_all_eight_hooks() {
        let body = fn_body(
            ORDER_RS,
            "pub async fn run_post_payment_hooks",
            "pub async fn order_success_point",
        );
        for needle in [
            "insert_order_log",             // 1 订单日志
            "order_success_point",          // 2 积分赠送 Node 1
            "allocate_cards_to_order_item", // 3 电子卡券分配
            "insert_statement_output",      // 4 对账单出账
            "SalesmanGenerationService",    // 5 分销生成
            "DeliveryDispatchService",      // 6 骑手派送
            "split_store_order",            // 7 跨店拆单激活
            "ShopMemberService",            // 8 店铺会员记账
        ] {
            assert!(
                body.contains(needle),
                "run_post_payment_hooks 缺钩子: {needle}"
            );
        }
    }

    #[test]
    fn on_payment_success_delegates_without_inlining_hooks() {
        let body = fn_body(
            ORDER_RS,
            "pub async fn on_payment_success",
            "pub async fn run_post_payment_hooks",
        );
        assert!(body.contains("run_post_payment_hooks"));
        // 钩子实现只能在共享入口里有一份，on_payment_success 不得再内联
        assert!(!body.contains("split_store_order"));
        assert!(!body.contains("insert_statement_output"));
        assert!(!body.contains("allocate_cards_to_order_item"));
    }

    #[test]
    fn balance_pay_full_pay_goes_through_shared_entry() {
        let body = fn_body(
            BALANCE_PAY_RS,
            "pub async fn pay_order",
            "pub async fn refund",
        );
        assert!(body.contains("run_post_payment_hooks"));
        // 旧手抄补偿块（只补分销+骑手两钩）必须已拆除，防止子集接线回潮
        assert!(!body.contains("SalesmanGenerationService"));
        assert!(!body.contains("DeliveryDispatchService"));
    }

    /// PR #8 INV-1 回归钉：买家/自动取消恢复库存时，无 SKU 行（sku_id=0）
    /// 必须归一为 None 走商品级库存，不得再无条件 Some(item.sku_id)。
    #[test]
    fn cancel_restores_stock_with_sku_normalization() {
        let body = fn_body(
            ORDER_RS,
            "pub async fn cancel(",
            "pub async fn on_payment_success",
        );
        assert!(
            body.contains("(item.sku_id > 0).then_some(item.sku_id)"),
            "cancel 恢复库存前必须把 sku_id>0 才转 Some"
        );
        assert!(
            !body.contains("restore_stock(pid, Some(item.sku_id), qty)"),
            "cancel 不得再无条件 Some(item.sku_id) 调 restore_stock"
        );
    }

    /// PR #8 INV-6 次要瑕疵回归钉：cancel 的 `!ok` 检查必须排在
    /// cancel_remark 写入之前（流转失败不得先写备注）。
    #[test]
    fn cancel_checks_transition_before_writing_remark() {
        let body = fn_body(
            ORDER_RS,
            "pub async fn cancel(",
            "pub async fn on_payment_success",
        );
        let ok_pos = body.find("if !ok").expect("cancel 必须检查流转结果");
        let remark_pos = body
            .find("SET cancel_remark")
            .expect("cancel 必须写 cancel_remark");
        assert!(ok_pos < remark_pos, "!ok 检查必须在 cancel_remark 写入之前");
    }

    /// PR #8 INV-4/INV-5 回归钉：on_payment_success 必须检查 mark_paid
    /// 返回值，false 时在钩子之前返回（不跑 run_post_payment_hooks）。
    #[test]
    fn on_payment_success_skips_hooks_when_mark_paid_fails() {
        let body = fn_body(
            ORDER_RS,
            "pub async fn on_payment_success",
            "pub async fn run_post_payment_hooks",
        );
        let marked_pos = body.find("let marked").expect("必须绑定 mark_paid 返回值");
        let guard_pos = body.find("if !marked").expect("必须检查 !marked");
        let hooks_pos = body
            .find("run_post_payment_hooks")
            .expect("必须调用共享钩子入口");
        assert!(marked_pos < guard_pos && guard_pos < hooks_pos);
        let guard_block = &body[guard_pos..hooks_pos];
        assert!(
            guard_block.contains("return Ok(())"),
            "!marked 时必须在钩子前返回"
        );
    }

    /// 审计 B1 回归钉：重复传同一用户券 id 只抵扣一次（去重保序），
    /// 非正 id 剔除——此前重复 id 可叠加抵扣。
    #[test]
    fn coupon_ids_deduped_before_discount() {
        assert_eq!(dedupe_coupon_ids(&[7, 7, 7]), vec![7]);
        assert_eq!(dedupe_coupon_ids(&[3, 1, 3, 0, -2, 1]), vec![3, 1]);
        assert!(dedupe_coupon_ids(&[]).is_empty());
    }

    /// 审计 B1 回归钉：优惠券适用范围基数只计范围内行，
    /// 指定商品（1/3 双口径）/品牌（2）/排除商品（4）/店铺范围。
    #[test]
    fn coupon_eligible_base_respects_range_and_shop() {
        // (product_id, brand_id, shop_id, subtotal)
        let lines = vec![
            (10, 100, 1, Decimal::from(50)),
            (11, 101, 1, Decimal::from(30)),
            (12, 100, 2, Decimal::from(20)),
        ];
        // 平台券全部商品
        assert_eq!(
            coupon_eligible_base(0, &[], 0, &lines),
            Some(Decimal::from(100))
        );
        // 店铺券只计本店
        assert_eq!(
            coupon_eligible_base(0, &[], 1, &lines),
            Some(Decimal::from(80))
        );
        // 指定商品：NexTrade 后台口径 1 与 v6 口径 3 同义
        assert_eq!(
            coupon_eligible_base(1, &[10], 0, &lines),
            Some(Decimal::from(50))
        );
        assert_eq!(
            coupon_eligible_base(3, &[10, 12], 0, &lines),
            Some(Decimal::from(70))
        );
        // 指定品牌
        assert_eq!(
            coupon_eligible_base(2, &[100], 0, &lines),
            Some(Decimal::from(70))
        );
        // 不含以下商品
        assert_eq!(
            coupon_eligible_base(4, &[10], 0, &lines),
            Some(Decimal::from(50))
        );
        // 范围内无商品 → 基数 0（下单侧拒绝抵扣）
        assert_eq!(
            coupon_eligible_base(1, &[999], 0, &lines),
            Some(Decimal::ZERO)
        );
        // 未知范围取值 → None（拒绝，不静默放行）
        assert_eq!(coupon_eligible_base(9, &[], 0, &lines), None);
    }

    /// 【我方修复】兑换单判定只认购物车行 type=3：含兑换行（含混合
    /// 车）标 1，普通/POS/礼品卡流（type≠3）不标，前端 flowType
    /// 不参与判定。
    #[test]
    fn exchange_order_marked_from_cart_type() {
        assert!(is_exchange_cart(&[3]));
        assert!(is_exchange_cart(&[1, 3]));
        assert!(!is_exchange_cart(&[1]));
        assert!(!is_exchange_cart(&[12]));
        assert!(!is_exchange_cart(&[]));
    }

    /// 【我方修复】建单必须把 is_exchange_order 写进订单结构体
    /// （此前 ..Default::default() 恒 None，标记永不落库）。
    #[test]
    fn create_writes_is_exchange_order() {
        assert!(
            ORDER_RS.contains("is_exchange_order: Some("),
            "create 的 Order 结构体必须显式写 is_exchange_order"
        );
        assert!(
            ORDER_RS.contains("is_exchange_cart("),
            "兑换判定必须走购物车行 type 口径"
        );
    }

    #[test]
    fn send_range_data_parses_java_list_form() {
        assert_eq!(parse_send_range_data("[1, 2, 30]"), vec![1, 2, 30]);
        assert_eq!(parse_send_range_data("[]"), Vec::<i32>::new());
        assert_eq!(parse_send_range_data(""), Vec::<i32>::new());
    }

    /// 审计 B1 回归钉：建单必须按用户券 id 验持有并在事务内核销，
    /// 不得再事务外 best-effort use_coupons。
    #[test]
    fn create_validates_coupon_ownership_and_marks_used_in_tx() {
        let body = fn_body(ORDER_RS, "pub async fn create(", "pub async fn cancel(");
        assert!(
            body.contains("find_user_coupons_by_ids"),
            "建单必须按用户券 id 查持有"
        );
        assert!(
            body.contains("try_mark_used_in_tx"),
            "核销必须在建单事务内原子执行"
        );
        assert!(
            !body.contains(".use_coupons("),
            "不得再事务外 best-effort 核销"
        );
    }

    /// 审计 B1 回归钉：买家取消必须走共享资产返还链
    /// （积分/余额/券/秒杀），与后台取消同口径。
    #[test]
    fn buyer_cancel_returns_assets_via_shared_chain() {
        let body = fn_body(
            ORDER_RS,
            "pub async fn cancel(",
            "pub async fn on_payment_success",
        );
        assert!(
            body.contains("cancel_return::return_cancel_assets"),
            "买家取消必须调用共享返还链"
        );
    }

    #[test]
    fn admin_set_paid_covers_both_branches() {
        let body = fn_body(
            ORDER_ADMIN_RS,
            "pub async fn set_paid",
            "pub async fn cancel_order",
        );
        // 非预售分支经 on_payment_success；预售尾款分支直调共享入口
        assert!(body.contains("on_payment_success"));
        assert!(body.contains("run_post_payment_hooks"));
    }
}
