//! 商品查询与展示 DTO，对应原 Java `dto/product`、`query/product`、`vo/product`。

use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};

/// 商品分页查询参数，对应原 Java `ProductPageQuery` / `ProductListDTO`。
#[derive(Debug, Clone, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ProductListQuery {
    pub include_card_promotions: Option<bool>,
    /// 关键词（商品名/编号）
    pub keyword: Option<String>,
    pub category_id: Option<i32>,
    /// 服务层展开后的分类 ID 集合（含自身与子分类）；不参与 JSON 反序列化。
    #[serde(skip)]
    pub category_ids: Vec<i32>,
    pub brand_id: Option<i32>,
    pub shop_id: Option<i32>,
    pub product_status: Option<i32>,
    /// 价格区间
    pub price_min: Option<Decimal>,
    pub price_max: Option<Decimal>,
    /// 排序字段：sales-销量 price-价格 add_time-上架时间
    pub sort_by: Option<String>,
    pub sort_order: Option<String>,
    pub page: Option<u64>,
    #[serde(alias = "size")]
    pub page_size: Option<u64>,
    /// 商品 ID 组，**逗号分隔字符串**（Java `ProductListDTO.ids`）。
    ///
    /// 原版前端首页楼层 / 推荐位用 `?ids=322,321,320` 精确指定商品：
    /// Java 侧同时用它做两件事——
    /// 1. `queryWrapper.in(Product::getProductId, ids)` **过滤**；
    /// 2. `ORDER BY FIELD(product_id, ids)` **按给定顺序排序**。
    ///
    /// Rust 早期实现缺这个字段，serde 直接丢弃 → 查询退化成「全表按时间倒序」，
    /// 于是所有楼层显示同一批商品（2026-10-21 首页楼层商品不符的根因）。
    pub ids: Option<String>,
    /// 商品分组 ID（装修 pc-product-group 的 productGroup 数据源）。
    pub product_group_id: Option<i32>,
    /// 标签筛选（装修推荐商品「按标签」的 productTag → introType）。
    ///
    /// 原版 Java `ProductListDTO.introType`：best=精品(is_best=1)、new=新品(is_new=1)、
    /// hot=热销(is_hot=1)。此前 Rust 缺这个字段，serde 静默丢弃 → 「按标签」恒返回
    /// 无过滤的最新商品（2026-11-12 排查确认）。
    pub intro_type: Option<String>,
    /// 仅礼品卡商品（原版搜索口径 `onlyGiftCardProduct=1`）：绑卡组商品
    /// （product.gift_card_groups_id > 0）。原版无礼品卡频道页，「购买礼品卡」
    /// 入口即跳此过滤的搜索结果（standard-alignment D8）。
    pub only_gift_card_product: Option<i32>,
}

/// 商品卡仅展示公开活动，不代表用户已领券。
#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CardPromotion {
    pub coupon: Option<String>,
    pub gift: bool,
    pub discount: bool,
    #[serde(default)]
    pub discount_label: Option<String>,
}

/// 商品列表 VO（含原 Java `@TableField(exist = false)` 的门店扩展字段）。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ProductVO {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub card_promotion: Option<super::product::CardPromotion>,
    #[serde(default)]
    pub product_brief: String,
    #[serde(default)]
    pub is_best: i32,
    #[serde(default)]
    pub is_hot: i32,
    #[serde(default)]
    pub is_new: i32,
    pub product_id: i32,
    pub product_name: String,
    pub product_sn: String,
    /// SEO 标识（名称链接 slug，与详情 `item.seoIdentification` 同名同口径；
    /// 为空时前端回退编号链接）
    #[serde(default)]
    pub seo_identification: Option<String>,
    pub product_price: Decimal,
    pub market_price: Decimal,
    pub product_stock: i32,
    pub product_status: i32,
    pub category_id: i32,
    pub brand_id: i32,
    pub shop_id: i32,
    pub pic_url: String,
    pub pic_thumb: String,
    pub sales: i32,
    /// 推荐卡片兼容字段：前端 `ProductCard` 读取 `product.price`
    pub price: Option<Decimal>,
    /// 推荐卡片兼容字段：前端读取 `product.virtualSales`
    pub virtual_sales: i32,
    /// 是否询价商品（商品级原始标志）：0 否 1 是（2026-11-15）
    pub is_inquiry: i32,
    /// 询价派生态：`none` / `partial` / `all`（按启用 SKU 推导，2026-11-15）
    pub inquiry_state: String,
    /// 有价型号最低价（全询价为 `None`；卡片「最低价起」口径，2026-11-15）
    pub min_priced_price: Option<Decimal>,
    /// 上架时间（库中为 int unsigned 秒级时间戳）
    pub add_time: i32,
    // —— 原 Java exist=false 的门店扩展字段 ——
    pub store_product_name: Option<String>,
    pub store_product_price: Option<Decimal>,
    pub store_pic_url: Option<String>,
    pub store_product_status: Option<i32>,
    pub store_product_stock: Option<i32>,
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 原版前端首页楼层传 `?ids=322,321,320`：必须被解析进 `ids` 字段，
    /// 否则查询会退化成「全表按时间倒序」→ 所有楼层显示同一批商品。
    #[test]
    fn product_list_query_accepts_ids_from_original_frontend() {
        let q: ProductListQuery =
            serde_json::from_str(r#"{"ids":"322,321,320","page":1,"size":20}"#).unwrap();
        assert_eq!(q.ids.as_deref(), Some("322,321,320"));
        assert_eq!(q.page, Some(1));
        assert_eq!(q.page_size, Some(20));
        // 未传 ids 时保持 None（不改变默认语义）
        let q2: ProductListQuery = serde_json::from_str(r#"{"page":1}"#).unwrap();
        assert!(q2.ids.is_none());
    }

    #[test]
    fn product_list_query_accepts_product_group_id() {
        let q: ProductListQuery = serde_json::from_str(r#"{"productGroupId":25}"#).unwrap();
        assert_eq!(q.product_group_id, Some(25));
        let q2: ProductListQuery = serde_json::from_str(r#"{"page":1}"#).unwrap();
        assert!(q2.product_group_id.is_none());
    }

    /// 装修推荐商品「按标签」：productTag → introType 必须被解析进查询，
    /// 否则按标签恒返回无过滤的最新商品（serde 静默丢弃）。
    #[test]
    fn product_list_query_accepts_intro_type() {
        let q: ProductListQuery = serde_json::from_str(r#"{"introType":"best","page":1,"size":20}"#).unwrap();
        assert_eq!(q.intro_type.as_deref(), Some("best"));
        let q2: ProductListQuery = serde_json::from_str(r#"{"page":1}"#).unwrap();
        assert!(q2.intro_type.is_none());
    }

    /// 礼品卡商品过滤（原版 onlyGiftCardProduct）必须被解析进查询。
    #[test]
    fn product_list_query_accepts_only_gift_card_product() {
        let q: ProductListQuery =
            serde_json::from_str(r#"{"onlyGiftCardProduct":1,"page":1}"#).unwrap();
        assert_eq!(q.only_gift_card_product, Some(1));
        let q2: ProductListQuery = serde_json::from_str(r#"{"page":1}"#).unwrap();
        assert!(q2.only_gift_card_product.is_none());
    }
}
