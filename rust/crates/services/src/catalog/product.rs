//! 商品服务：商品查询、详情缓存、库存操作。

use std::sync::Arc;

use nextrade_core::entities::Product;
use nextrade_core::models::catalog::product_group::parse_product_ids;
use nextrade_core::models::catalog::product_manage_client::inquiry_summary;
use nextrade_core::models::{ProductListQuery, ProductVO};
use nextrade_core::types::{PageQuery, PageResult};
use nextrade_core::{Error, Result};
use nextrade_infrastructure::cache::CacheService;
use nextrade_infrastructure::db::Repositories;

/// 商品详情缓存 TTL（秒）。
const PRODUCT_CACHE_TTL: u64 = 300;

/// 询价商品/型号禁购文案（2026-11-15；加购/结算/下单共用校验处使用；
/// 批发批量加车的行级购买裁决同文案复用，见
/// `wholesale::wholesale_client::batch_line_gate_error`）。
pub(crate) const MSG_INQUIRY_NOT_PURCHASABLE: &str = "该商品为询价商品，请提交询价";

#[derive(Clone)]
pub struct ProductService {
    repos: Arc<Repositories>,
    cache: Option<CacheService>,
}

impl ProductService {
    pub fn new(repos: Arc<Repositories>, cache: Option<CacheService>) -> Self {
        Self { repos, cache }
    }

    /// 商品分页列表。
    pub async fn list(&self, query: &ProductListQuery) -> Result<PageResult<ProductVO>> {
        let page = PageQuery {
            page: query.page.unwrap_or(1),
            page_size: query.page_size.unwrap_or(20),
        };
        let mut expanded = query.clone();
        // 店铺小程序作用域（我方新增）：服务端强制只查本店商品，
        // 覆盖客户端传入的任何 shopId（作用域中间件已按 appid 定店）。
        if let Some(bound_shop_id) =
            nextrade_infrastructure::db::repo::member::mini_shop_scope::MiniShopScope::current()
                .shop_id()
        {
            expanded.shop_id = Some(bound_shop_id);
        }
        // 原版首页/分类页的分类筛选包含子分类；公开列表此前只做精确
        // `category_id = ?`，导致父分类下的商品在首页为空。
        if expanded.category_ids.is_empty() {
            if let Some(root) = expanded.category_id.filter(|v| *v > 0) {
                let cats = self.repos.catalog.category.find_categories(false).await?;
                let pairs: Vec<(i32, i32)> = cats
                    .iter()
                    .map(|c| (c.category_id, c.parent_id))
                    .collect();
                expanded.category_ids =
                    crate::catalog::product_manage::descendant_category_ids(&pairs, root);
            }
        }
        // 装修 `pc-product-group` 的 productGroup 数据源：分组商品存于
        // `product_group.product_ids`（JSON），先展开成分组内商品 ID。
        if let Some(group_id) = expanded.product_group_id {
            let group = self
                .repos
                .catalog
                .product_group
                .find_by_id(group_id)
                .await?;
            let ids = group
                .as_ref()
                .map(|item| parse_product_ids(item.product_ids.as_deref()))
                .unwrap_or_default();
            if ids.is_empty() {
                return Ok(PageResult::new(0, Vec::new(), &page));
            }
            if expanded.ids.is_none() {
                expanded.ids = Some(ids.iter().map(i32::to_string).collect::<Vec<_>>().join(","));
            }
        }
        let (total, products) = self.repos.catalog.product.paginate(&expanded).await?;
        // 询价派生态：一次查齐本页商品的启用 SKU 后逐商品推导（避免 N+1）
        let ids: Vec<i32> = products.iter().map(|p| p.product_id).collect();
        let skus = if ids.is_empty() {
            Vec::new()
        } else {
            self.repos
                .catalog
                .product_manage
                .find_skus_by_product_ids(&ids, false)
                .await?
        };
        let mut by_product: std::collections::HashMap<
            i32,
            Vec<nextrade_core::entities::ProductSku>,
        > = std::collections::HashMap::new();
        for s in skus {
            by_product.entry(s.product_id).or_default().push(s);
        }
        let mut promotions = if query.include_card_promotions == Some(true) {
            super::card_promotion::load(&self.repos, &products).await
        } else {
            Default::default()
        };
        let list = products
            .into_iter()
            .map(|p| {
                let empty: &[nextrade_core::entities::ProductSku] = &[];
                let list = by_product.get(&p.product_id).map_or(empty, Vec::as_slice);
                let summary = inquiry_summary(&p, list);
                let mut vo = to_vo(p);
                vo.card_promotion = promotions.remove(&vo.product_id);
                vo.inquiry_state = summary.state.to_string();
                vo.min_priced_price = summary.min_priced_price;
                vo
            })
            .collect();
        Ok(PageResult::new(total, list, &page))
    }

    /// 商品详情（缓存优先，替代原 Java @Cacheable）。
    pub async fn detail(&self, product_id: i32) -> Result<ProductVO> {
        // v3：ProductVO 新增 seoIdentification，旧缓存无此字段须失效
        let key = format!("product:detail:v3:{product_id}");

        let loader = || async {
            let p = self
                .repos.catalog.product
                .find_by_id(product_id)
                .await?
                .ok_or_else(|| Error::NotFound(format!("商品 {product_id} 不存在")))?;
            if !p.is_on_sale() {
                return Err(Error::NotFound("商品已下架".into()));
            }
            // 渠道可见性（我方新增，论坛帖 507800）：「仅 POS 线下」商品
            // 在线上详情按不存在处理（与下架同口径）。
            if !p.visible_online() {
                return Err(Error::NotFound("商品不存在".into()));
            }
            // 询价派生态按启用 SKU 推导（本仓储 find_skus 不过滤启用态，手动过滤）
            let skus: Vec<nextrade_core::entities::ProductSku> = self
                .repos
                .catalog
                .product
                .find_skus(product_id)
                .await?
                .into_iter()
                .filter(|s| s.is_enabled == 1)
                .collect();
            let summary = inquiry_summary(&p, &skus);
            let mut vo = to_vo(p);
            vo.inquiry_state = summary.state.to_string();
            vo.min_priced_price = summary.min_priced_price;
            Ok(vo)
        };

        let vo = match &self.cache {
            Some(cache) => cache.get_or_load(&key, PRODUCT_CACHE_TTL, loader).await,
            None => loader().await,
        }?;
        // 店铺小程序作用域：详情走缓存，加载后按归属强制校验
        // （他店商品在店铺小程序内不可见，403）。
        nextrade_infrastructure::db::repo::member::mini_shop_scope::MiniShopScope::current()
            .ensure_access(vo.shop_id)?;
        Ok(vo)
    }

    /// 目标商品/型号是否命中询价（与 [`Self::check_purchasable`] 的
    /// 询价禁购同口径）：商品级或目标型号级任一开启询价即命中。
    /// 购买门控的询价豁免判定共用此口径（2026-11-20 裁定）。
    ///
    /// # Errors
    /// - 仓储失败 ⇒ `Error::Database`
    pub async fn is_inquiry_target(&self, product_id: i32, sku_id: Option<i32>) -> Result<bool> {
        let Some(p) = self.repos.catalog.product.find_by_id(product_id).await? else {
            return Ok(false);
        };
        if p.is_inquiry == 1 {
            return Ok(true);
        }
        if let Some(sid) = sku_id {
            let skus = self.repos.catalog.product.find_skus(product_id).await?;
            return Ok(skus.iter().any(|s| s.sku_id == sid && s.is_inquiry == 1));
        }
        Ok(false)
    }

    /// 下单前校验可购买性。
    pub async fn check_purchasable(
        &self,
        product_id: i32,
        sku_id: Option<i32>,
        quantity: i32,
    ) -> Result<()> {
        if quantity <= 0 {
            return Err(Error::Validation("购买数量必须大于0".into()));
        }
        // v5.8.61 商品禁售：加入购物车/结算/下单共用同一校验。
        let sale_state = self
            .repos
            .catalog
            .product_sale
            .setting(product_id, None)
            .await?;
        if sale_state.sale_status == 0 {
            return Err(Error::biz(400, "商品已下架".to_string()));
        }
        // 询价禁购（2026-11-15）：商品级或目标型号级任一开启询价即拒绝，
        // 本校验为加购/结算/下单共用，只藏前端按钮挡不住直接调接口。
        if self.is_inquiry_target(product_id, sku_id).await? {
            return Err(Error::biz(400, MSG_INQUIRY_NOT_PURCHASABLE.to_string()));
        }
        // 渠道可见性（我方新增，论坛帖 507800）：「仅 POS 线下」商品在线上
        // 不可购买；本校验为线上加购/结算/下单共用，POS 收银不经此路
        // （POS 侧口径在下单创建的整单复检中按 pos_mode 对称拦截）。
        if let Some(p) = self.repos.catalog.product.find_by_id(product_id).await? {
            if !p.visible_online() {
                return Err(Error::biz(
                    400,
                    "该商品仅供线下门店销售，无法在线购买".to_string(),
                ));
            }
        }
        if !self
            .repos.catalog.product
            .check_purchasable(product_id, sku_id, quantity)
            .await?
        {
            return Err(Error::InsufficientStock {
                product_id: product_id.to_string(),
                stock: 0,
            });
        }
        Ok(())
    }

    /// 起售量校验（原版 v5.8.32 起售量/起购量）：按同一商品的合计数量判定。
    pub async fn ensure_min_buy(&self, product_id: i32, total_quantity: i32) -> Result<()> {
        let Some(p) = self.repos.catalog.product.find_by_id(product_id).await? else {
            return Ok(());
        };
        ensure_min_buy_count(&p.product_name, p.min_buy_count, total_quantity)
    }

    /// 扣减库存（下单核心，失败即库存不足）。
    pub async fn deduct_stock(
        &self,
        product_id: i32,
        sku_id: Option<i32>,
        quantity: i32,
    ) -> Result<()> {
        let ok = self
            .repos.catalog.product
            .deduct_stock(product_id, sku_id, quantity)
            .await?;
        if !ok {
            return Err(Error::InsufficientStock {
                product_id: product_id.to_string(),
                stock: 0,
            });
        }
        // 库存变更后失效详情缓存
        self.invalidate_detail_cache(product_id).await;
        Ok(())
    }

    /// 回滚库存（取消订单/退款）。
    pub async fn restore_stock(
        &self,
        product_id: i32,
        sku_id: Option<i32>,
        quantity: i32,
    ) -> Result<()> {
        self.repos.catalog.product
            .restore_stock(product_id, sku_id, quantity)
            .await?;
        self.invalidate_detail_cache(product_id).await;
        Ok(())
    }

    /// 失效商品详情缓存（库存变更后调用）。无缓存时为空操作。
    pub async fn invalidate_detail_cache(&self, product_id: i32) {
        if let Some(cache) = &self.cache {
            let _ = cache.del(&format!("product:detail:v3:{product_id}")).await;
        }
    }
}

/// 实体 → VO 转换。
fn to_vo(p: Product) -> ProductVO {
    // 虚拟商品不管理库存，库里 stock 常为 0；原版前端用 stock > 0 判断售罄，
    // 因此对虚拟类商品返回一个可售库存值。
    let product_stock = if p.is_virtual_product() {
        999_999
    } else {
        p.product_stock
    };
    // 先于字段搬移计算询价派生（无 SKU 口径；list/detail 会按启用 SKU 覆盖）
    let inquiry_default = inquiry_summary(&p, &[]);
    ProductVO {
        card_promotion: None,
        product_brief: p.product_brief,
        is_best: p.is_best,
        is_hot: p.is_hot,
        is_new: p.is_new,
        product_id: p.product_id,
        product_name: p.product_name,
        product_sn: p.product_sn,
        seo_identification: p.seo_identification,
        product_price: p.product_price,
        market_price: p.market_price,
        product_stock,
        product_status: p.product_status,
        category_id: p.category_id,
        brand_id: p.brand_id,
        shop_id: p.shop_id,
        pic_url: p.pic_url,
        pic_thumb: p.pic_thumb,
        sales: p.virtual_sales,
        price: Some(p.product_price),
        virtual_sales: p.virtual_sales,
        // 默认按无 SKU 推导；list/detail 会用启用 SKU 重新推导后覆盖后两项
        is_inquiry: p.is_inquiry,
        inquiry_state: inquiry_default.state.to_string(),
        min_priced_price: inquiry_default.min_priced_price,
        add_time: p.add_time,
        store_product_name: None,
        store_product_price: None,
        store_pic_url: None,
        store_product_status: None,
        store_product_stock: None,
    }
}
/// 渠道拦截纯判定（我方新增，论坛帖 507800，供单测）：下单创建的整单
/// 复检用——线上单拦截「仅 POS 线下」（`sale_channel = 2`），POS 单
/// 拦截「仅线上」（`sale_channel = 1`），全渠道（0）两面放行。
#[must_use]
pub fn channel_blocks_order(pos_mode: bool, sale_channel: i32) -> bool {
    if pos_mode {
        sale_channel == 1
    } else {
        sale_channel == 2
    }
}

/// 起售量纯校验：`min_buy_count` 0/1 = 不限，>= 2 时合计数量不足即报错
/// （文案含商品名与起售件数）。加购（合并同商品行后）与下单创建共用。
pub fn ensure_min_buy_count(product_name: &str, min_buy_count: i32, total_quantity: i32) -> Result<()> {
    if min_buy_count >= 2 && total_quantity < min_buy_count {
        return Err(Error::biz(
            400,
            format!("商品「{product_name}」起售{min_buy_count}件，当前购买数量不足，请增加购买数量"),
        ));
    }
    Ok(())
}

#[cfg(test)]
mod channel_tests {
    use super::channel_blocks_order;

    #[test]
    fn channel_matrix() {
        // 全渠道：两面放行
        assert!(!channel_blocks_order(false, 0));
        assert!(!channel_blocks_order(true, 0));
        // 仅线上：线上放行、POS 拦截
        assert!(!channel_blocks_order(false, 1));
        assert!(channel_blocks_order(true, 1));
        // 仅 POS 线下：线上拦截、POS 放行
        assert!(channel_blocks_order(false, 2));
        assert!(!channel_blocks_order(true, 2));
        // 未知值：两面放行（存量/异常值不误伤）
        assert!(!channel_blocks_order(false, 9));
        assert!(!channel_blocks_order(true, 9));
    }
}

#[cfg(test)]
mod min_buy_tests {
    use super::ensure_min_buy_count;

    #[test]
    fn min_buy_zero_and_one_mean_unlimited() {
        assert!(ensure_min_buy_count("x", 0, 1).is_ok());
        assert!(ensure_min_buy_count("x", 1, 1).is_ok());
    }

    #[test]
    fn min_buy_blocks_below_and_allows_at_threshold() {
        assert!(ensure_min_buy_count("x", 3, 2).is_err());
        assert!(ensure_min_buy_count("x", 3, 3).is_ok());
        assert!(ensure_min_buy_count("x", 3, 5).is_ok());
    }
}
