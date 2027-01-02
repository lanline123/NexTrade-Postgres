//! 商品域服务（切片 catalog::product_manage）：管理端商品 CRUD、批量修改、导入模板下载，
//! 前台商品详情。
//!
//! 对应原 Java：
//! - `com.nextrade.service.product.impl.ProductServiceImpl`
//!   （`list` 289-711、`detail` 1112-1260、`create` 1646-1792、
//!   `update` 2176-2306、`buildProduct` 1797-1861、`saveProductSku` 1459-1611、
//!   `saveProductAttr` 1954-1998、`saveProductGallery` 2056-2089、
//!   `saveProductArticle` 2130-2154、`clientDetail` 3520-）
//! - `com.nextrade.service.product.impl.ProductBatchServiceImpl`
//!   （`downloadTemplate` 102-119、`productBatchModify` 235-360、
//!   `productBatchEdit` 1181-1200）
//!
//! 迁移要点（逐条对照 Java）：
//! - `create` / `update` 的校验顺序与提示语原文一致（商品名称/价格/货号、
//!   SKU 启用状态、SKU 汇总）
//! - `update` 采用「先按 ID 读库 → 用入参非空字段覆盖 → 全列回写」，
//!   等价于 Java `BeanUtils.copyProperties` + `updateById` 的
//!   `FieldStrategy.NOT_NULL` 语义（入参未传的字段保持库中原值）
//! - SKU：新增（`skuId` 为空）/ 删除（库中启用但未提交）/ 编辑三分支，
//!   空 SKU 列表等价「删除全部启用规格」；新增规格 `skuSn` 为空时
//!   自动生成 `productSn + "-" + skuId`
//! - 相册：`imgList` 非空时「先删（shop_id=0）后插」；为空时**不动**库
//!   （Java `saveProductGallery` 的 early return）
//!
//! **未迁移（刻意不编造，依赖其它域就绪后补齐）**：
//! - 供应商、多门店 O2O（`store_product` 覆盖价/库存、`nearestShopId`）
//! - 秒杀/拼团/限时折扣/批发/积分兑换/周期购/礼品卡/预约/付费内容等
//!   营销与会员域字段（VO 中保留字段但恒为 `None`）
//! - 商品自动上下架任务 `product_auto_status`、库存调整记录、
//!   保证金校验、ES 同步、审核消息、多语言翻译
//! - 图片尺寸后缀（Java `galleryPicService.getImageSize()` 配置）
//! - `ProductBatchServiceImpl#productBatchModify` 的 Excel 解析
//!   （本 crate 未启用 `calamine`，见 [`ProductManageService::batch_modify`]）

use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use rust_decimal::Decimal;
use nextrade_common::utils;
use nextrade_core::entities::{
    Brand, Category, Product, ProductArticle, ProductAttributes, ProductGallery,
    ProductInventoryLog, ProductSku, ProductVideo,
};
use nextrade_core::models::catalog::product_manage::{
    AdminProductDetailVO, AdminProductListQuery, BarcodeLookupVO, BarcodeProductVO, BarcodeSkuVO,
    BrandOptionVO, CatAndBrandVO, CategoryOptionVO, ClientProductDetailVO, ClientProductInfoVO,
    GalleryPicDTO, ProductAttrGroupVO, ProductAttributeVO, ProductAttrsVO, ProductBatchEditDTO,
    ProductBatchModifyVO, ProductDescVO, ProductGalleryVO, ProductListItemVO, ProductSaveDTO,
    ProductSkuSaveDTO, ProductSkuVO, ProductVideoVO, ServicesVO,
};
use nextrade_core::models::catalog::product_manage_client::{inquiry_summary, InquirySummary};
use nextrade_core::models::catalog::product_sale::ProductSaleState;
use nextrade_core::types::{PageQuery, PageResult};
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::repo::catalog::product_manage::ProductListFilter;
use nextrade_infrastructure::db::Repositories;

// ————————————————————— 提示语（与原 Java 常量逐字一致） —————————————————————

/// `ProductConstants.PRODUCT_NAME_IS_NULL`
const ERR_NAME_EMPTY: &str = "商品名称不能为空";
/// `ProductConstants.PRODUCT_NAME_OVER_LENGTH`
const ERR_NAME_TOO_LONG: &str = "商品名称不能超过200个字符";
/// `ProductConstants.PRODUCT_SN_EXIST`
const ERR_SN_EXIST: &str = "商品货号已存在";
/// `ProductConstants.PRODUCT_PRICE_LE_0`
const ERR_PRICE: &str = "商品售价不能小于0";
/// `applyEnabledSkuSummary` 中价格缺失时的提示
const ERR_PRICE_EMPTY: &str = "商品价格不能为空";
/// `ProductConstants.PRODUCT_NOT_EXIST`
const ERR_NOT_EXIST: &str = "商品不存在";
/// `normalizeSkuStatus`
const ERR_SKU_STATUS: &str = "规格状态不正确";
/// `normalizeAndValidateSkuStatus`
const ERR_SKU_AT_LEAST_ONE: &str = "请至少启用一个SKU";
/// `saveProductSku` 编辑分支
const ERR_SKU_NOT_EXIST: &str = "商品规格不存在";
/// `saveProductSku` 新增分支
const ERR_SKU_VALUE_EXISTS: &str = "该规格已存在，请重新启用";
/// `productBatchModify` 入参校验
const ERR_FILE_EMPTY: &str = "请上传文件";
/// `downloadTemplate` 读取失败
const ERR_TEMPLATE: &str = "商品导入模板文件不存在或读取失败";
/// `create` 成功文案（平台账号分支）
const MSG_CREATED: &str = "商品已添加";
/// `update` 成功文案（平台账号分支）
const MSG_UPDATED: &str = "商品管理更新成功";
/// `update` 失败文案
const MSG_UPDATE_FAIL: &str = "商品管理更新失败";

/// 导入模板（多商户）磁盘路径候选：Java 侧为
/// `classpath:template/多商户商品导入模板.xlsx`。
const TEMPLATE_MERCHANT: &str =
    concat!(env!("CARGO_MANIFEST_DIR"), "/../../../java/nextrade-adminapi/src/main/resources/template/多商户商品导入模板.xlsx");
/// 导入模板（O2O）磁盘路径候选。
const TEMPLATE_O2O: &str =
    concat!(env!("CARGO_MANIFEST_DIR"), "/../../../java/nextrade-adminapi/src/main/resources/template/o2o商品导入模板.xlsx");
/// 下载文件名（多商户），对应 Java `DOWNLOAD_NAME_MERCHANT`。
const DOWNLOAD_NAME_MERCHANT: &str = "商品导入模板.xlsx";
/// 下载文件名（O2O），对应 Java `DOWNLOAD_NAME_O2O`。
const DOWNLOAD_NAME_O2O: &str = "o2o商品导入模板.xlsx";

/// 商品域服务。
pub struct ProductManageService {
    repos: Arc<Repositories>,
}

impl ProductManageService {
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    // 商品级分组的单规格卡密按可用卡数计库存。独立 SKU 和上游货源保留原库存来源。
    async fn refresh_card_stock<'a>(
        &self,
        rows: impl IntoIterator<Item = &'a mut Product>,
        saving: bool,
    ) -> Result<()> {
        use nextrade_core::models::catalog::product_stock::product_type::CARD;
        let cards: Vec<_> = rows.into_iter()
            .filter(|p| p.product_type == Some(CARD) && p.card_group_id > 0)
            .collect();
        let ids: Vec<_> = cards.iter().map(|p| p.card_group_id).collect();
        if ids.is_empty() {
            return Ok(());
        }
        let counts: HashMap<_, _> = self.repos.catalog.product_manage
            .available_card_counts(&ids).await?.into_iter()
            .map(|(id, shop, count)| ((id, shop), i32::try_from(count).unwrap_or(i32::MAX)))
            .collect();
        for row in cards {
            let count = counts.get(&(row.card_group_id, row.shop_id));
            if saving && count.is_none() {
                return Err(Error::biz(400, "电子卡券分组不可用，请重新选择"));
            }
            row.product_stock = count.copied().unwrap_or_default();
        }
        Ok(())
    }

    // ————————————————————— 管理端：列表 —————————————————————

    /// 管理端商品分页（对应 `ProductServiceImpl#list`）。
    ///
    /// 已实现过滤项见 [`ProductListFilter`]；N+1 优化：规格列表按整页
    /// 商品 ID 批量查询后在内存分组（Java 侧为逐商品查询）。
    pub async fn admin_list(
        &self,
        q: &AdminProductListQuery,
    ) -> Result<PageResult<ProductListItemVO>> {
        let page = q.page_query();
        let filter = self.build_list_filter(q, &page).await?;
        let (total, mut rows) = self.repos.catalog.product_manage.paginate_products(&filter).await?;

        let ids: Vec<i32> = rows.iter().map(|p| p.product_id).collect();
        let skus = self
            .repos.catalog.product_manage
            .find_skus_by_product_ids(&ids, false)
            .await?;
        let mut sku_map: HashMap<i32, Vec<ProductSku>> = HashMap::new();
        for s in skus {
            sku_map.entry(s.product_id).or_default().push(s);
        }
        self.refresh_card_stock(
            rows.iter_mut().filter(|p| !sku_map.contains_key(&p.product_id)),
            false,
        ).await?;

        // v5.8.61 列表返回最终可售状态与手动设置，后台据此展示禁售标签。
        let mut sale_map: HashMap<i32, ProductSaleState> = HashMap::new();
        for p in &rows {
            let state = self
                .repos
                .catalog
                .product_sale
                .setting(p.product_id, None)
                .await?;
            sale_map.insert(p.product_id, state);
        }

        let mut list: Vec<ProductListItemVO> = rows
            .iter()
            .map(|p| {
                let skus = sku_map.get(&p.product_id).cloned().unwrap_or_default();
                to_list_item(p, &skus, sale_map.get(&p.product_id))
            })
            .collect();

        // 仅查询当前页商品所属的店铺，店名不可用时仍可按 shopId 识别来源。
        let mut shop_ids: Vec<_> = list.iter().map(|p| p.shop_id).filter(|&id| id > 0).collect();
        shop_ids.sort_unstable();
        shop_ids.dedup();
        if !shop_ids.is_empty() {
            match self.repos.merchant.shop.find_shop_titles(&shop_ids).await {
                Ok(titles) => fill_product_shops(&mut list, titles),
                Err(e) => tracing::warn!("商品列表店铺名查询失败: err={e}"),
            }
        }

        // 批发首价回填（2026-11-21 补齐）：管理端无买家身份，按平台
        // 通用口径（grade_id = 0，仅通用阶梯行）回填 firstWholesalePrice
        // ——这是商品事实（该商品的通用首条批发价），与 C 端「按买家
        // 等级回填」分开。批发总开关关 / 店级开关关 / 无可用价格行 →
        // 保持 null（店级门控与 C 端共用 display_tiers 的同一判定）。
        // 展示附带动作，失败只告警不影响列表。
        let display_items: Vec<(i32, i32, Decimal)> = rows
            .iter()
            .map(|p| (p.product_id, p.shop_id, p.product_price))
            .collect();
        match crate::wholesale::wholesale_client::WholesaleClientService::new(self.repos.clone())
            .display_tiers(&display_items, 0)
            .await
        {
            Ok(map) => {
                for item in &mut list {
                    if let Some(tiers) = map.get(&item.product_id) {
                        item.first_wholesale_price = tiers.first().map(|t| t.price);
                    }
                }
            }
            Err(e) => tracing::warn!("批发首价回填失败（已忽略）: err={e}"),
        }

        if q.include_card_promotions == Some(true) {
            let mut promotions = super::card_promotion::load(&self.repos, &rows).await;
            for item in &mut list {
                item.card_promotion = promotions.remove(&item.product_id);
            }
        }
        Ok(PageResult::new(total, list, &page))
    }

    /// 归一化列表查询条件（对应 Java `buildQueryWrapper` 的可迁移部分）。
    async fn build_list_filter(
        &self,
        q: &AdminProductListQuery,
        page: &PageQuery,
    ) -> Result<ProductListFilter> {
        let keyword_like = q
            .keyword
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|k| format!("%{k}%"));

        // Java：categoryId > 0 时按「本分类 + 全部子孙分类」过滤
        let category_ids = match q.category_id.filter(|v| *v > 0) {
            Some(root) => {
                let cats = self.repos.catalog.product_manage.find_categories().await?;
                let pairs: Vec<(i32, i32)> =
                    cats.iter().map(|c| (c.category_id, c.parent_id)).collect();
                descendant_category_ids(&pairs, root)
            }
            None => Vec::new(),
        };

        // Java：productGroupId > 0 时用 product_group.product_ids 过滤，
        // 分组内无商品则用 `product_id = -1` 让结果为空
        let group_product_ids = match q.product_group_id.filter(|v| *v > 0) {
            Some(gid) => {
                let raw = self
                    .repos.catalog.product_manage
                    .find_group_product_ids(gid)
                    .await?
                    .unwrap_or_default();
                Some(parse_id_json_lossy(&raw))
            }
            None => None,
        };

        let sort_field = if q.sort_by_total_sales == Some(true)
            || q.sort_by_thirty_day_sales == Some(true)
        {
            Some("virtualSales")
        } else {
            q.sort_field.as_deref()
        };

        let (limit, offset) = page.limit_offset();
        let mut id_list = q.id_list.clone().unwrap_or_default();
        if id_list.is_empty() {
            if let Some(raw) = q.ids.as_deref() {
                id_list = raw
                    .split(',')
                    .filter_map(|s| s.trim().parse::<i32>().ok())
                    .collect();
            }
        }
        if id_list.is_empty() {
            if let Some(ids) = &q.product_ids {
                id_list = ids.clone();
            }
        }
        Ok(ProductListFilter {
            keyword_like,
            id_list,
            // Java：isDelete 合法值（0/1）用之，否则强制 0
            is_delete: match q.is_delete {
                Some(v) if v == 0 || v == 1 => v,
                _ => 0,
            },
            // Java：shopId == -1 表示全部店铺（跳过该条件）
            shop_id: q.shop_id.filter(|v| *v != -1),
            product_status: q.product_status,
            check_status: q.check_status,
            product_id: q.product_id,
            // Java：productType > 0 才生效
            product_type: q.product_type.filter(|v| *v > 0),
            product_types: q.product_types.clone().unwrap_or_default(),
            exclude_product_types: q.exclude_product_types.clone().unwrap_or_default(),
            category_ids,
            // Java：brandId >= 0 生效（0 表示「无品牌」也要匹配）
            brand_id: q.brand_id.filter(|v| *v >= 0),
            brand_ids: q
                .parsed_brand_ids()
                .map_err(|e| Error::biz(400, e))?
                .unwrap_or_default(),
            shop_category_id: q.shop_category_id.filter(|v| *v > 0),
            extra_product_ids: q.extra_product_ids.clone().unwrap_or_default(),
            group_product_ids,
            min_price: q.min_price,
            max_price: q.max_price,
            min_sales: q.min_sales,
            max_sales: q.max_sales,
            added_start_time: q.added_start_time,
            added_end_time: q.added_end_time,
            min_stock: q.min_stock,
            max_stock: q.max_stock,
            // Java：isNew > -1 才生效
            is_new: q.is_new.filter(|v| *v > -1),
            suppliers_id: q.suppliers_id.filter(|v| *v > 0),
            sale_mode: q.sale_mode,
            field_order_ids: q.parsed_ids().map_err(|e| Error::biz(400, e))?.unwrap_or_default(),
            order_column: resolve_order_column(sort_field),
            order_asc: q
                .sort_order
                .as_deref()
                .is_some_and(|s| s.eq_ignore_ascii_case("asc")),
            limit,
            offset,
        })
    }

    // ————————————————————— 管理端：详情 —————————————————————

    /// 管理端商品详情（对应 `ProductServiceImpl#detail`）。
    ///
    /// Java 在商品不存在时返回 `null`（HTTP 200 + `data: null`），
    /// 因此这里返回 `Option`。
    pub async fn admin_detail(&self, product_id: i32) -> Result<Option<AdminProductDetailVO>> {
        let Some(mut product) = self.repos.catalog.product_manage.find_product(product_id).await? else {
            return Ok(None);
        };
        // Java：detail 每次访问 clickCount + 1 并回写
        self.repos.catalog.product_manage.inc_click_count(product_id).await?;

        let gallery = self.repos.catalog.product_manage.find_gallery(product_id).await?;
        let videos = self.repos.catalog.product_manage.find_videos(product_id).await?;
        let attrs = self.repos.catalog.product_manage.find_attributes(product_id).await?;
        let article_ids = self.repos.catalog.product_manage.find_article_ids(product_id).await?;
        // Java：`getProductSkusByPid(productId, true)` —— 详情包含禁用规格
        let skus = self.repos.catalog.product_manage.find_skus(product_id, true).await?;
        if skus.is_empty() {
            self.refresh_card_stock([&mut product], false).await?;
        }

        let mut detail = to_admin_detail(
            &product,
            &skus,
            &gallery,
            &videos,
            &attrs,
            &article_ids,
        );
        if matches!(product.sale_mode, 1 | 2) {
            if let Some(rule) = self.repos.catalog.product_manage.find_presale(product_id).await? {
                detail.presale_info = client_presale_info(&rule, product.sale_mode, product.product_price);
                if let Some(info) = detail.presale_info.as_mut() {
                    info["depositRatio"] = serde_json::json!(rule.deposit_ratio);
                    info["depositFixedAmount"] = serde_json::json!(rule.deposit_fixed_amount);
                    info["deliveryDate"] = serde_json::json!(rule.delivery_date);
                    info["finalPaymentStartTime"] = serde_json::json!(rule.final_payment_start_time);
                    info["finalPaymentEndTime"] = serde_json::json!(rule.final_payment_end_time);
                }
            }
        }
        if matches!(product.product_type, Some(5 | 6)) {
            let slots = self.repos.o2o.stock_calendar.find_times(product_id).await?;
            detail.reservation_times = slots.into_iter().map(|slot| serde_json::json!({
                "startTime": slot.start_time, "endTime": slot.end_time,
            })).collect();
        }
        Ok(Some(detail))
    }

    // ————————————————————— 管理端：分类 + 品牌下拉 —————————————————————

    /// 分类 + 品牌下拉（`GET /adminapi/product/product/catAndBrandList`）。
    ///
    /// **不确定点**：该方法在现存 Java 源码中不存在（全仓无
    /// `catAndBrandList`），这里按「商品编辑表单所需下拉数据」实现：
    /// 全量分类（id/名称/父级/排序/显示）+ 显示中的品牌。
    pub async fn cat_and_brand_list(&self) -> Result<CatAndBrandVO> {
        let cats = self.repos.catalog.product_manage.find_categories().await?;
        let brands = self.repos.catalog.product_manage.find_brands(Some(1)).await?;
        Ok(CatAndBrandVO {
            cat_list: cats.iter().map(to_category_option).collect(),
            brand_list: brands.iter().map(to_brand_option).collect(),
        })
    }

    // ————————————————————— 管理端：创建 —————————————————————

    /// 创建商品（对应 `ProductServiceImpl#create`）。
    ///
    /// 返回提示语文本（Java 直接返回 `String`，Spring 包装为 `data`）。
    pub async fn create(&self, dto: &ProductSaveDTO) -> Result<String> {
        self.create_with_id(dto).await?;
        Ok(MSG_CREATED.to_string())
    }

    /// 商品编辑器需要准确的主键继续保存货源和定时可售设置。
    pub async fn create_with_id(&self, dto: &ProductSaveDTO) -> Result<i32> {
        // 1. 名称 / 价格 / 货号校验（与 Java 同序同文案）
        validate_product_name(dto.product_name.as_deref())?;
        validate_product_price(dto.product_price)?;
        if let Some(sn) = non_empty(dto.product_sn.as_deref()) {
            if self.repos.catalog.product_manage.count_product_sn(sn, None).await? > 0 {
                return Err(Error::biz(400, ERR_SN_EXIST));
            }
        }

        // 2. SKU 校验 + 汇总（Java `normalizeAndValidateSkuStatus` +
        //    `applyEnabledSkuSummary`）
        let (stock, price) = resolve_save_summary(dto)?;

        let now = utils::now_seconds() as i32;
        let mut product = Product::default();
        apply_dto_to_product(&mut product, dto.clone(), true);
        product.product_stock = stock;
        if dto.product_list.as_ref().is_none_or(Vec::is_empty) {
            self.refresh_card_stock([&mut product], true).await?;
        }
        product.product_price = price;
        product.add_time = now;
        product.last_update = now;
        sync_free_shipping_with_shipping_type(&mut product);
        // SEO 标识为空时按名称自动生成（原版有）；人工已填不覆盖，
        // 翻译失败留空待批量、不阻断保存（见 content::seo::auto_seo_slug）。
        if product
            .seo_identification
            .as_deref()
            .is_none_or(|s| s.trim().is_empty())
        {
            product.seo_identification = crate::content::seo::auto_seo_slug(
                &self.repos,
                crate::content::seo::SeoSlugKind::Product,
                &product.product_name,
                None,
            )
            .await;
        }

        self.validate_gift_groups(&product, dto).await?;
        let slots = reservation_slots(&product, dto, true)?;
        let (product_id, sn) = self.repos.catalog.product_manage.insert_product_with_slots(&product, slots, presale_settings(&product, dto, true)?).await?;
        product.product_sn = sn;
        product.product_id = product_id;

        // 3. 子表（SKU / 相册 / 属性 / 视频 / 关联文章）
        self.sync_skus(&product, dto.product_list.as_deref()).await?;
        self.sync_gallery(&product, dto.img_list.as_deref()).await?;
        self.sync_attributes(&product, dto.attr_list.as_ref())
            .await?;
        self.sync_videos(&product, dto.product_video_info.as_deref())
            .await?;
        self.sync_articles(&product, dto.product_article_list.as_deref())
            .await?;

        // 4. 单规格商品写一条库存日志（Java `create` 中
        //    `CollUtil.isEmpty(param.getProductList())` 分支）
        if dto
            .product_list
            .as_ref()
            .is_none_or(|l| l.is_empty())
        {
            let log = ProductInventoryLog {
                product_id: Some(product_id),
                spec_id: Some(0),
                number: Some(product.product_stock),
                add_time: Some(now),
                old_number: Some(0),
                r#type: Some(1),
                change_number: Some(product.product_stock),
                desc: Some("库存新增".into()),
                shop_id: product.shop_id,
                ..Default::default()
            };
            self.repos.catalog.product_manage.insert_inventory_log(&log).await?;
        }

        let log_info = format!("创建商品:{}", product.product_name);
        let admin_log = crate::identity::admin_log::AdminLogService::new(self.repos.clone());
        let sid = product.shop_id;
        if let Err(e) = admin_log
            .record_current_log(if sid > 0 { "shop" } else { "admin" }, sid, &log_info)
            .await
        {
            tracing::warn!("写管理操作日志失败（创建商品）: {e}");
        }

        tracing::info!("创建商品成功: product_id={product_id}, sn={:?}", product.product_sn);
        Ok(product_id)
    }

    // ————————————————————— 管理端：更新 —————————————————————

    /// 更新商品（对应 `ProductServiceImpl#update`）。
    pub async fn update(&self, dto: &ProductSaveDTO) -> Result<String> {
        let product_id = dto
            .product_id
            .ok_or_else(|| Error::biz(400, "商品ID不能为空"))?;
        let mut db = self
            .repos.catalog.product_manage
            .find_product(product_id)
            .await?
            .ok_or_else(|| Error::biz(400, ERR_NOT_EXIST))?;

        // 多租户隔离：商户账号禁止越权修改其他商户商品
        if let Some(target_shop_id) = dto.shop_id {
            if target_shop_id > 0 && db.shop_id != target_shop_id && db.shop_id != 0 {
                return Err(Error::biz(403, "无权操作其他商户商品"));
            }
        }

        // 1. 名称 / 价格校验（入参未传时保持库中原值，不触发校验）
        if dto.product_name.is_some() {
            validate_product_name(dto.product_name.as_deref())?;
        }
        if dto.product_price.is_some() {
            validate_product_price(dto.product_price)?;
        }

        // 2. 货号唯一（Java：自身已占用同一货号时跳过校验）
        if let Some(sn) = non_empty(dto.product_sn.as_deref()) {
            if db.product_sn != sn && self.repos.catalog.product_manage.count_product_sn(sn, Some(product_id)).await? > 0 {
                return Err(Error::biz(400, ERR_SN_EXIST));
            }
        }

        // 3. 入参非空字段覆盖（等价 MyBatis-Plus NOT_NULL 更新策略），
        //    随后按 SKU 汇总改写价格/库存（Java：先
        //    `applyEnabledSkuSummary(param)` 再 copy，等价于覆盖在最后）
        let old_stock = db.product_stock;
        // 更新前原标识：显式清空后重生成时不与自身冲突
        let own_seo_slug = db.seo_identification.clone();
        let single_spec = dto
            .product_list
            .as_ref()
            .is_none_or(|l| l.is_empty());
        let previous_content=db.paid_content.clone();
        apply_dto_to_product(&mut db, dto.clone(), false);
        if single_spec {
            if let Some(stock) = dto.product_stock {
                db.product_stock = stock;
            }
            self.refresh_card_stock([&mut db], true).await?;
        } else {
            let (stock, price) = resolve_save_summary(dto)?;
            db.product_stock = stock;
            db.product_price = price;
        }
        db.last_update = utils::now_seconds() as i32;
        sync_free_shipping_with_shipping_type(&mut db);
        // SEO 标识为空时按名称自动生成（原版有）：入参未传标识且库中
        // 已有标识时上方 NOT_NULL 覆盖已保留原值、此处不触发（改名不
        // 自动改标识）；人工已填不覆盖；翻译失败留空待批量。
        if db
            .seo_identification
            .as_deref()
            .is_none_or(|s| s.trim().is_empty())
        {
            db.seo_identification = crate::content::seo::auto_seo_slug(
                &self.repos,
                crate::content::seo::SeoSlugKind::Product,
                &db.product_name,
                own_seo_slug.as_deref(),
            )
            .await;
        }

        // 必须在主表写入前拒绝卡券组与上游货源的冲突。
        self.validate_gift_groups(&db, dto).await?;
        self.validate_card_binding_conflicts(&db, dto).await?;
        let slots = reservation_slots(&db, dto, false)?;
        let (affected, sn) = self.repos.catalog.product_manage.update_product_with_slots(&db, slots, presale_settings(&db, dto, false)?).await?;
        db.product_sn = sn;
        if affected == 0 {
            return Ok(MSG_UPDATE_FAIL.to_string());
        }

        // 5. 子表
        self.sync_skus(&db, dto.product_list.as_deref()).await?;
        if db.product_type==Some(4) && dto.paid_content.is_some() {
            if let (Some(before),Some(after))=(previous_content.as_deref(),db.paid_content.as_deref()) {
                super::product_delivery::ProductDeliveryService::new(self.repos.clone())
                    .retire_removed(product_id,before,after).await?;
            }
        }
        if !single_spec && matches!(db.product_type, Some(2 | 3)) {
            self.repos.catalog.upstream_source.summarize_supply_stock(product_id, db.product_stock).await?;
        }
        self.sync_gallery(&db, dto.img_list.as_deref()).await?;
        self.sync_attributes(&db, dto.attr_list.as_ref()).await?;
        self.sync_videos(&db, dto.product_video_info.as_deref())
            .await?;
        self.sync_articles(&db, dto.product_article_list.as_deref())
            .await?;

        // 6. 单规格库存变化日志（Java `update` 中的 diff 分支）
        if single_spec {
            let diff = db.product_stock - old_stock;
            if diff != 0 {
                let log = ProductInventoryLog {
                    product_id: Some(product_id),
                    spec_id: Some(0),
                    number: Some(db.product_stock),
                    add_time: Some(utils::now_seconds() as i32),
                    old_number: Some(old_stock),
                    r#type: Some(if diff > 0 { 1 } else { 2 }),
                    change_number: Some(diff),
                    desc: Some("库存编辑".into()),
                    shop_id: db.shop_id,
                    ..Default::default()
                };
                self.repos.catalog.product_manage.insert_inventory_log(&log).await?;
            }
        }

        let log_info = format!("更新商品:{}", db.product_name);
        let admin_log = crate::identity::admin_log::AdminLogService::new(self.repos.clone());
        if let Err(e) = admin_log
            .record_current_log(
                if db.shop_id > 0 { "shop" } else { "admin" },
                db.shop_id,
                &log_info,
            )
            .await
        {
            tracing::warn!("写管理操作日志失败（更新商品）: {e}");
        }

        tracing::info!("更新商品成功: product_id={product_id}");
        Ok(MSG_UPDATED.to_string())
    }

    // ————————————————————— 管理端：删除 —————————————————————

    /// 删除商品（软删除 `is_delete = 1`）。
    ///
    /// **不确定点**：契约中的 `POST /adminapi/product/product/del` 在现存
    /// Java 源码中不存在（`ProductController` 只有 `/batch`、`/recycle`），
    /// 这里按「软删除」实现（与原系统回收站语义一致，不做物理删除）。
    pub async fn delete(&self, ids: &[i32]) -> Result<u64> {
        self.delete_scoped(ids, None).await
    }

    /// 删除商品（带租户店铺隔离）。
    pub async fn delete_scoped(&self, ids: &[i32], shop_id: Option<i32>) -> Result<u64> {
        if ids.is_empty() {
            return Err(Error::biz(400, "商品ID不能为空"));
        }
        let affected = self
            .repos
            .catalog
            .product_manage
            .soft_delete_products_scoped(ids, shop_id)
            .await?;
        tracing::info!("软删除商品 {} 个 (shop_id: {:?})", affected, shop_id);
        Ok(affected)
    }


    // ————————————————————— 管理端：批量修改 —————————————————————

    /// 商品批量修改（对应 `ProductBatchServiceImpl#productBatchEdit`）。
    ///
    /// 与原 Java 一致：逐行「货号重复校验」→ 逐行全列回写
    /// （`updateBatchById` 的非空字段更新语义），库中不存在的行静默跳过。
    pub async fn batch_edit(&self, dto: &ProductBatchEditDTO) -> Result<bool> {
        self.batch_edit_scoped(dto, None).await
    }

    /// 商品批量修改（支持多商户租户隔离）。
    pub async fn batch_edit_scoped(
        &self,
        dto: &ProductBatchEditDTO,
        scoped_shop_id: Option<i32>,
    ) -> Result<bool> {
        let items = dto.edit_items.clone().unwrap_or_default();
        if items.is_empty() {
            // Java：`CollUtil.isNotEmpty(dto.getEditItems())` 不成立时直接返回 true
            return Ok(true);
        }

        // 1. 货号重复校验（排除自身）
        for item in &items {
            if let Some(sn) = non_empty(item.product_sn.as_deref()) {
                let exclude = item.product_id;
                if self.repos.catalog.product_manage.count_product_sn(sn, exclude).await? > 0 {
                    return Err(Error::biz(400, format!("{ERR_SN_EXIST}：{sn}")));
                }
            }
        }

        // 2. 逐行回写
        for item in &items {
            let Some(product_id) = item.product_id else {
                return Err(Error::biz(400, "商品ID不能为空"));
            };
            let Some(mut product) = self.repos.catalog.product_manage.find_product(product_id).await? else {
                tracing::warn!("批量修改跳过不存在的商品: product_id={product_id}");
                continue;
            };
            if let Some(sid) = scoped_shop_id {
                if product.shop_id != sid {
                    return Err(Error::biz(403, "无权修改其他商家的商品"));
                }
            }
            apply_batch_item(&mut product, item);
            self.repos.catalog.product_manage.update_product(&product).await?;
        }

        tracing::info!("商品批量修改完成: {} 行", items.len());
        Ok(true)
    }

    // ————————————————————— 管理端：导入 —————————————————————

    /// 下载商品导入模板（对应 `ProductBatchServiceImpl#downloadTemplate`）。
    ///
    /// Java 直接流式输出 classpath 下的 xlsx（`application/vnd.
    /// openxmlformats-officedocument.spreadsheetml.sheet`）。
    ///
    /// **不确定点**：O2O 开关（Java `nextradeProperties.getIsO2o()`）在 Rust
    /// 侧尚未有配置项，这里读环境变量 `NEXTTRADE_IS_O2O`（=1 走 O2O 模板），
    /// 默认多商户模板；模板文件按磁盘路径读取（运行时缺失则报
    /// 「商品导入模板文件不存在或读取失败」，与 Java 文案一致）。
    pub async fn download_template(&self) -> Result<(String, Vec<u8>)> {
        let o2o = std::env::var("NEXTTRADE_IS_O2O").is_ok_and(|v| v.trim() == "1");
        let (path, name) = if o2o {
            (TEMPLATE_O2O, DOWNLOAD_NAME_O2O)
        } else {
            (TEMPLATE_MERCHANT, DOWNLOAD_NAME_MERCHANT)
        };
        // 候选路径：显式环境变量 → 相对路径 → 编译期基准路径
        let mut candidates: Vec<String> = Vec::new();
        if let Ok(p) = std::env::var("NEXTTRADE_PRODUCT_IMPORT_TEMPLATE") {
            if !p.trim().is_empty() {
                candidates.push(p);
            }
        }
        let actual_filename = if o2o { "o2o商品导入模板.xlsx" } else { "多商户商品导入模板.xlsx" };
        candidates.push(format!("template/{actual_filename}"));
        candidates.push(format!("rust/template/{actual_filename}"));
        candidates.push(format!("../template/{actual_filename}"));
        candidates.push(format!("java/nextrade-adminapi/src/main/resources/template/{actual_filename}"));
        candidates.push(path.to_string());
        if o2o {
            candidates.push(TEMPLATE_MERCHANT.to_string());
        }

        for candidate in candidates {
            match tokio::fs::read(&candidate).await {
                Ok(bytes) if !bytes.is_empty() => {
                    tracing::info!("商品导入模板读取成功: {candidate} ({} 字节)", bytes.len());
                    return Ok((name.to_string(), bytes));
                }
                Ok(_) => tracing::warn!("商品导入模板为空文件: {candidate}"),
                Err(e) => tracing::debug!("商品导入模板候选路径不可用 {candidate}: {e}"),
            }
        }
        Err(Error::biz(500, ERR_TEMPLATE))
    }

    /// 商品导入（对应 `ProductBatchServiceImpl#productBatchModify`）。
    ///
    /// 通过 `calamine` 解析上传的 Excel xlsx 二进制数据并逐组按商品录入/更新。
    pub async fn batch_modify(
        &self,
        is_auto_cat: Option<i32>,
        is_auto_brand: Option<i32>,
        is_change_pic: Option<i32>,
        is_upload: Option<i32>,
        file_name: Option<&str>,
        file_bytes: &[u8],
    ) -> Result<ProductBatchModifyVO> {
        self.batch_modify_scoped(
            is_auto_cat,
            is_auto_brand,
            is_change_pic,
            is_upload,
            file_name,
            file_bytes,
            None,
        )
        .await
    }

    /// 商品导入（支持多商户租户隔离）。
    pub async fn batch_modify_scoped(
        &self,
        is_auto_cat: Option<i32>,
        _is_auto_brand: Option<i32>,
        is_change_pic: Option<i32>,
        _is_upload: Option<i32>,
        file_name: Option<&str>,
        file_bytes: &[u8],
        shop_id: Option<i32>,
    ) -> Result<ProductBatchModifyVO> {
        if file_bytes.is_empty() {
            return Err(Error::biz(400, ERR_FILE_EMPTY));
        }

        tracing::info!(
            "开始处理 Excel 商品导入: file={:?}, size={} 字节, shop_id={:?}",
            file_name,
            file_bytes.len(),
            shop_id
        );

        // 1. 调用系统公共模块读取 Excel 文件
        let raw_rows = match crate::system::excel::read_xlsx(file_bytes) {
            Ok(rows) => rows,
            Err(e) => {
                tracing::warn!("Excel 解析失败: {e}");
                return Err(Error::biz(400, "读取Excel文件失败"));
            }
        };

        if raw_rows.is_empty() || raw_rows.len() <= 1 {
            return Ok(ProductBatchModifyVO {
                add_num: 0,
                update_num: 0,
                fail_num: 0,
                error_msg: Some("请上传有数据的文件".to_string()),
                error_list: Vec::new(),
            });
        }

        // 2. 表头位置解析
        let header = &raw_rows[0];
        let find_col = |name: &str| -> Option<usize> {
            header.iter().position(|h| h.trim() == name)
        };
        let c_sn = find_col("商品编码").unwrap_or(0);
        let c_name = find_col("商品名称").unwrap_or(1);
        let c_pic = find_col("商品图片").unwrap_or(2);
        let c_cat = find_col("商品分类").unwrap_or(3);
        let c_status = find_col("是否上架（默认1）")
            .or_else(|| find_col("是否上架"))
            .unwrap_or(6);
        let c_spec = find_col("商品规格").unwrap_or(7);
        let c_sku_sn = find_col("规格编码").unwrap_or(9);
        let c_sku_tsn = find_col("规格条码").unwrap_or(10);
        let c_price = find_col("商品售价").unwrap_or(12);
        let c_stock = find_col("库存").unwrap_or(13);
        let c_market = find_col("市场价").unwrap_or(14);
        let c_tsn = find_col("商品条码").unwrap_or(15);
        let c_keywords = find_col("搜索关键词").unwrap_or(16);
        let c_brief = find_col("商品描述")
            .or_else(|| find_col("商品简介"))
            .unwrap_or(17);
        let c_cost = find_col("成本价").unwrap_or(18);

        let cell = |r: &[String], idx: usize| -> String {
            r.get(idx).map(|s| s.trim()).unwrap_or("").to_string()
        };

        // 3. 数据行抽取与按商品分组
        let mut grouped: Vec<(String, Vec<ParsedRowData>)> = Vec::new();
        let mut group_map: HashMap<String, usize> = HashMap::new();
        let mut error_list: Vec<String> = Vec::new();
        let mut fail_num = 0;

        for (row_idx, row) in raw_rows.iter().enumerate().skip(1) {
            if row.iter().all(|c| c.trim().is_empty()) {
                continue;
            }
            let sn = cell(row, c_sn);
            let name = cell(row, c_name);
            if sn.is_empty() && name.is_empty() {
                fail_num += 1;
                error_list.push(format!("第 {} 行：商品编码和商品名称均为空", row_idx + 1));
                continue;
            }
            if sn.len() > 50 {
                fail_num += 1;
                error_list.push(format!("第 {} 行：商品编码超过50个字符", row_idx + 1));
                continue;
            }
            let key = if !sn.is_empty() {
                format!("SN:{sn}")
            } else {
                format!("NAME:{name}")
            };

            let row_data = ParsedRowData {
                product_sn: sn,
                product_name: name,
                pic_url: cell(row, c_pic),
                category_name: cell(row, c_cat),
                product_status: cell(row, c_status),
                spec_name: cell(row, c_spec),
                sku_sn: cell(row, c_sku_sn),
                sku_tsn: cell(row, c_sku_tsn),
                product_price: cell(row, c_price),
                product_stock: cell(row, c_stock),
                market_price: cell(row, c_market),
                product_tsn: cell(row, c_tsn),
                keywords: cell(row, c_keywords),
                product_brief: cell(row, c_brief),
                cost_price: cell(row, c_cost),
            };

            if let Some(&idx) = group_map.get(&key) {
                grouped[idx].1.push(row_data);
            } else {
                let idx = grouped.len();
                group_map.insert(key.clone(), idx);
                grouped.push((key, vec![row_data]));
            }
        }

        // 4. 加载基础字典与分类
        let categories = self.repos.catalog.product_manage.find_categories().await?;
        let now = utils::now_seconds() as i32;

        let mut add_num = 0;
        let mut update_num = 0;

        for (group_idx, (_key, rows)) in grouped.into_iter().enumerate() {
            let first = &rows[0];
            let product_sn = if !first.product_sn.is_empty() {
                first.product_sn.clone()
            } else {
                format!("SN{}", utils::now_millis())
            };

            if first.product_name.is_empty() {
                fail_num += 1;
                error_list.push(format!("第 {} 组({})：商品名称为空", group_idx + 1, product_sn));
                continue;
            }

            // 查询库中是否已存在
            let existing = self.repos.catalog.product_manage.find_product_by_sn(&product_sn).await?;
            if let Some(mut exist) = existing {
                // 多商户租户隔离
                if let Some(sid) = shop_id {
                    if sid > 0 && exist.shop_id != sid && exist.shop_id != 0 {
                        fail_num += 1;
                        error_list.push(format!("第 {} 组({})：商品属于其他店铺，无权修改", group_idx + 1, product_sn));
                        continue;
                    }
                }

                // 更新商品字段
                if !first.product_name.is_empty() {
                    exist.product_name = first.product_name.clone();
                }
                if let Ok(price) = first.product_price.parse::<Decimal>() {
                    exist.product_price = price;
                }
                if let Ok(stock) = first.product_stock.parse::<i32>() {
                    exist.product_stock = stock;
                }
                if is_change_pic == Some(1) && !first.pic_url.is_empty() {
                    // 更新口径与 setImgList 编辑支一致：pic_url 存裸值、
                    // pic_large 拼 size_800（此前本分支从不写 pic_large，
                    // 换图后大图字段残留旧图/旧裸值，一并收口）。
                    exist.pic_url = first.pic_url.clone();
                    exist.pic_thumb = utils::pic_thumb_200(&first.pic_url);
                    exist.pic_original = first.pic_url.clone();
                    exist.pic_large = utils::pic_sized_800(&first.pic_url);
                }
                exist.last_update = now;

                if let Err(e) = self.repos.catalog.product_manage.update_product(&exist).await {
                    fail_num += 1;
                    error_list.push(format!("第 {} 组({})：更新失败: {e}", group_idx + 1, product_sn));
                    continue;
                }
                update_num += 1;
            } else {
                // 新建商品
                let cat_id = resolve_cat_id(&categories, &first.category_name);
                if cat_id == 0 && is_auto_cat != Some(1) {
                    fail_num += 1;
                    error_list.push(format!("第 {} 组({})：分类【{}】不存在", group_idx + 1, product_sn, first.category_name));
                    continue;
                }

                let price = first.product_price.parse::<Decimal>().unwrap_or(Decimal::ZERO);
                let stock = first.product_stock.parse::<i32>().unwrap_or(0);
                let market = first.market_price.parse::<Decimal>().unwrap_or(price * Decimal::from_str_exact("1.2").unwrap_or(Decimal::ONE));
                let cost = first.cost_price.parse::<Decimal>().ok();

                let opt_non_empty = |s: &str| {
                    let trimmed = s.trim();
                    if trimmed.is_empty() {
                        None
                    } else {
                        Some(trimmed.to_string())
                    }
                };

                let mut product = Product {
                    product_sn: product_sn.clone(),
                    product_name: first.product_name.clone(),
                    product_tsn: opt_non_empty(&first.product_tsn),
                    category_id: cat_id,
                    brand_id: 0,
                    shop_id: shop_id.unwrap_or(0),
                    product_price: price,
                    market_price: market,
                    cost_price: cost,
                    product_stock: stock,
                    // 新增口径与 setImgList 新增支一致：pic_url 拼
                    // size_400、pic_large 拼 size_800（此前 pic_large 无人
                    // 赋值、恒落空串，详情大图消费者只能回退裸原图）。
                    pic_url: utils::pic_sized_400(&first.pic_url),
                    pic_thumb: utils::pic_thumb_200(&first.pic_url),
                    pic_original: first.pic_url.clone(),
                    pic_large: utils::pic_sized_800(&first.pic_url),
                    product_brief: first.product_brief.clone(),
                    keywords: opt_non_empty(&first.keywords),
                    product_status: first.product_status.parse::<i32>().unwrap_or(1),
                    check_status: 1,
                    add_time: now,
                    last_update: now,
                    ..Default::default()
                };

                let product_id = match self.repos.catalog.product_manage.insert_product(&product).await {
                    Ok(id) => id,
                    Err(e) => {
                        fail_num += 1;
                        error_list.push(format!("第 {} 组({})：创建商品记录失败: {e}", group_idx + 1, product_sn));
                        continue;
                    }
                };
                product.product_id = product_id;

                // 写入商品相册
                if !first.pic_url.is_empty() {
                    let gallery = ProductGallery {
                        product_id,
                        pic_url: first.pic_url.clone(),
                        pic_thumb: utils::pic_thumb_200(&first.pic_url),
                        pic_original: first.pic_url.clone(),
                        // 与 sync_gallery 同口径：pic_large 拼 size_800
                        pic_large: utils::pic_sized_800(&first.pic_url),
                        sort_order: 0,
                        shop_id: product.shop_id as i64,
                        ..Default::default()
                    };
                    let _ = self.repos.catalog.product_manage.insert_gallery(&gallery).await;
                }

                // 写入规格 SKU
                let has_sku = rows.len() > 1 || !first.spec_name.is_empty() || !first.sku_sn.is_empty();
                if has_sku {
                    for r in &rows {
                        let sku_price = r.product_price.parse::<Decimal>().unwrap_or(price);
                        let sku_stock = r.product_stock.parse::<i32>().unwrap_or(stock);
                        let sku = ProductSku {
                            product_id,
                            sku_sn: opt_non_empty(&r.sku_sn),
                            sku_tsn: opt_non_empty(&r.sku_tsn),
                            sku_value: r.spec_name.clone(),
                            sku_price: Some(sku_price),
                            sku_stock: Some(sku_stock),
                            is_enabled: 1,
                            market_price: Some(r.market_price.parse::<Decimal>().unwrap_or(market)),
                            cost_price: r.cost_price.parse::<Decimal>().ok(),
                            ..Default::default()
                        };
                        let _ = self.repos.catalog.product_manage.insert_sku(&sku).await;
                    }
                }

                add_num += 1;
            }
        }

        let error_msg = if error_list.is_empty() {
            Some("上传完成".to_string())
        } else {
            Some(format!("上传完成，{} 组成功，{} 组失败", add_num + update_num, fail_num))
        };

        Ok(ProductBatchModifyVO {
            add_num,
            update_num,
            fail_num,
            error_msg,
            error_list,
        })
    }


    // ————————————————————— 前台：商品详情 —————————————————————

    /// 条码精确查询（摄像头扫码入库/回填用，我方新增）。
    ///
    /// 匹配优先级：规格条码/规格编码 → 商品条码 → 商品编码，全部大小写
    /// 不敏感精确匹配；已删除商品不命中。与管理端商品域现状一致按平台
    /// 账号语义处理（不做店铺过滤，与 `find_product_by_sn` 现行口径相同）。
    pub async fn find_by_barcode(&self, code: &str) -> Result<BarcodeLookupVO> {
        let code = code.trim();
        if code.is_empty() {
            return Ok(BarcodeLookupVO::default());
        }
        let repo = &self.repos.catalog.product_manage;

        // 1) 规格码优先：一物一码时扫到的多是印在规格上的条码。
        if let Some(sku) = repo.find_sku_by_code(code).await? {
            if let Some(product) = repo.find_product(sku.product_id).await? {
                if product.is_delete == 0 {
                    let match_type = if sku
                        .sku_tsn
                        .as_deref()
                        .is_some_and(|v| v.eq_ignore_ascii_case(code))
                    {
                        "skuTsn"
                    } else {
                        "skuSn"
                    };
                    let skus = repo.find_skus(product.product_id, false).await?;
                    return Ok(BarcodeLookupVO {
                        matched: true,
                        match_type: match_type.to_string(),
                        product: Some(barcode_product_vo(&product)),
                        sku: Some(barcode_sku_vo(&sku)),
                        skus: skus.iter().map(barcode_sku_vo).collect(),
                    });
                }
            }
        }

        // 2) 商品条码 / 商品编码（复用既有 find_product_by_sn，已过滤删除）。
        if let Some(product) = repo.find_product_by_sn(code).await? {
            let match_type = if product
                .product_tsn
                .as_deref()
                .is_some_and(|v| v.eq_ignore_ascii_case(code))
            {
                "productTsn"
            } else {
                "productSn"
            };
            let skus = repo.find_skus(product.product_id, false).await?;
            return Ok(BarcodeLookupVO {
                matched: true,
                match_type: match_type.to_string(),
                product: Some(barcode_product_vo(&product)),
                sku: None,
                skus: skus.iter().map(barcode_sku_vo).collect(),
            });
        }

        Ok(BarcodeLookupVO::default())
    }

    /// 前台商品详情（对应 `ProductServiceImpl#clientDetail`）。
    ///
    /// shop_id 优先于 nearest_shop_id，用于解析门店商品。
    ///
    /// `user_id` 为可选登录身份（匿名传 `None`）：用于付费内容（type=4）的
    /// `isBuy` 计算（对应 Java `ProductServiceImpl#isBuy`）——已购才下发
    /// `paidContent` 全文，未购/匿名置空，防止未付款从公开接口扒全文。
    pub async fn client_detail(
        &self,
        sn: &str,
        shop_id: Option<i32>,
        nearest_shop_id: Option<i32>,
        user_id: Option<i32>,
    ) -> Result<ClientProductDetailVO> {
        let sn = sn.trim();
        if sn.is_empty() {
            return Err(Error::biz(400, ERR_NOT_EXIST));
        }
        let product = self
            .repos.catalog.product_manage
            .find_product_by_sn(sn)
            .await?
            .ok_or_else(|| Error::biz(400, ERR_NOT_EXIST))?;

        self.build_client_detail(product, shop_id, nearest_shop_id, user_id).await
    }

    pub async fn client_detail_by_id(
        &self,
        id: i32,
        shop_id: Option<i32>,
        nearest_shop_id: Option<i32>,
        user_id: Option<i32>,
    ) -> Result<ClientProductDetailVO> {
        let product = self.repos.catalog.product_manage.find_product(id).await?
            .ok_or_else(|| Error::biz(400, ERR_NOT_EXIST))?;
        self.build_client_detail(product, shop_id, nearest_shop_id, user_id).await
    }

    // 两种入口共用可见性、禁售、门店覆盖及付费内容校验。
    async fn build_client_detail(
        &self,
        product: Product,
        shop_id: Option<i32>,
        nearest_shop_id: Option<i32>,
        user_id: Option<i32>,
    ) -> Result<ClientProductDetailVO> {
        // Java：`isDelete == 1 || productStatus != 1` → PRODUCT_NOT_EXIST
        if product.is_delete == 1 || product.product_status != 1 {
            return Err(Error::biz(400, ERR_NOT_EXIST));
        }

        // 渠道可见性（我方新增，论坛帖 507800）：「仅 POS 线下」商品
        // 在线上详情按不存在处理（与下架同口径）。
        if !product.visible_online() {
            return Err(Error::biz(400, ERR_NOT_EXIST));
        }

        let product_id = product.product_id;
        // v5.8.61 商品禁售：搜索/列表/详情使用同一套读时判定。
        let sale_state = self
            .repos
            .catalog
            .product_sale
            .setting(product_id, shop_id)
            .await?;
        if sale_state.sale_status == 0 {
            return Err(Error::biz(400, ERR_NOT_EXIST));
        }
        let mut product = product;
        let mut skus = self.repos.catalog.product_manage.find_skus(product_id, false).await?;

        // O2O：请求带门店（shopId 优先，其次 nearestShopId）时用 store_product /
        // store_product_sku 覆盖商品名、价格、库存、主图、详情和店铺归属。
        let store_shop_id = shop_id
            .filter(|v| *v > 0)
            .or_else(|| nearest_shop_id.filter(|v| *v > 0));
        if let Some(store_shop_id) = store_shop_id {
            if let Some(store) = self
                .repos
                .catalog
                .product_stock
                .find_store_product(product_id, store_shop_id)
                .await?
            {
                if let Some(name) = store.product_name.as_deref().filter(|s| !s.is_empty()) {
                    product.product_name = name.to_string();
                }
                if let Some(price) = store.product_price {
                    product.product_price = price;
                }
                if let Some(stock) = store.product_stock {
                    product.product_stock = stock;
                }
                product.product_status = store.product_status;
                product.shop_id = i32::try_from(store.shop_id).unwrap_or(product.shop_id);
                if let Some(pic) = store.pic_url.as_deref().filter(|s| !s.is_empty()) {
                    product.pic_url = pic.to_string();
                }
                if let Some(desc) = store.product_desc.as_deref().filter(|s| !s.is_empty()) {
                    product.product_desc = Some(desc.to_string());
                }
                for sku in &mut skus {
                    if let Some(store_sku) = self
                        .repos
                        .catalog
                        .product_stock
                        .find_store_product_sku(store.store_product_id, sku.sku_id)
                        .await?
                    {
                        if let Some(price) = store_sku.sku_price {
                            sku.sku_price = Some(price);
                        }
                        if let Some(stock) = store_sku.sku_stock {
                            sku.sku_stock = Some(stock);
                        }
                    }
                }
            }
        }
        // 门店商品下架时按商品不存在处理（避免把门店下架商品露出）
        if product.product_status != 1 {
            return Err(Error::biz(400, ERR_NOT_EXIST));
        }
        let skus = skus;
        let gallery = self.repos.catalog.product_manage.find_gallery(product_id).await?;
        let videos = self.repos.catalog.product_manage.find_videos(product_id).await?;
        let attrs = self.repos.catalog.product_manage.find_attributes(product_id).await?;
        let service_ids = parse_id_json_lossy(product.product_service_ids.as_deref().unwrap_or(""));
        let services = self
            .repos.catalog.product_manage
            .find_services_by_ids(&service_ids)
            .await?;

        let mut sku_list: Vec<ProductSkuVO> = skus.iter().map(to_sku_vo).collect();
        // 默认规格预选（v5.8.63）：启用 SKU 中 is_default = 1 者（至多一个，
        // 保存时已互斥）；checked_value 按其 sku_data 展开 `name:value`，
        // 前端据此预选后价格 / 库存 / 规格图走既有选择联动。
        let default_sku = skus.iter().find(|s| s.is_default != 0);
        let checked_value = default_sku.map(sku_checked_tokens).unwrap_or_default();
        let default_sku_id = default_sku.map(|s| s.sku_id);
        let attr_list = group_attributes(&attrs);
        let delivery_mode = product.delivery_mode;
        // 询价派生态（按最终口径的启用 SKU 推导；门店覆盖只改价/库存不改标志）
        let inquiry = inquiry_summary(&product, &skus);

        // 付费内容已购判定（对应 Java `ProductServiceImpl#isBuy`，详情路径
        // 对全部商品计算）：登录用户存在该商品的已支付未删订单 → 1。
        // 匿名不查库恒 0；未购时 paid_content 置空下发（堵全文泄露）。
        let purchased = match user_id.filter(|v| *v > 0 && product.product_type==Some(4)) {
            Some(uid)=>super::paid_units::orders(&self.repos.pool,uid,product_id,None).await?,
            None=>Vec::new(),
        };
        let paid_exists = if product.product_type==Some(4){!purchased.is_empty()}else{match user_id.filter(|v| *v > 0) {
            Some(uid) => {
                self.repos
                    .trade
                    .order
                    .exists_paid_order_with_product(uid, product_id)
                    .await?
            }
            None => false,
        }};
        let is_buy = resolve_is_buy(user_id, paid_exists);
        let mut item = to_client_info(&product, &inquiry);
        if matches!(product.sale_mode, 1 | 2) {
            if let Some(rule) = self.repos.catalog.product_manage.find_presale(product_id).await? {
                item.presale_info = client_presale_info(&rule, product.sale_mode, product.product_price);
                if product.product_type == Some(3) && rule.delivery_type == 3 && item.presale_info.is_some() {
                    let available = self.repos.catalog.upstream_source.restock_available(product_id).await?.unwrap_or(0);
                    item.product_stock = available;
                    for sku in &mut sku_list { sku.sku_stock = available; }
                }
            }
        }
        item.is_buy = is_buy;
        item.paid_content = apply_buy_gate(is_buy, item.paid_content)
            .map(|data| super::paid_units::filter(data,&purchased));
        // 文件型交付（我方新增）：已购才下发附件列表，与 paid_content 同门；
        // 未购恒空列表，不泄漏文件名。下载另走令牌申领接口强校验。
        if is_buy == 1 {
            let all_files = self
                .repos
                .catalog
                .product_delivery
                .list_by_product(product_id)
                .await?;
            let allowed_files: Vec<_> = all_files.iter()
                .filter(|f| purchased.iter().any(|o| super::paid_units::file_allowed(product.paid_content.as_deref(),&f.4,o.1)) || super::paid_units::file_ref(&f.4).is_none())
                .collect();
            if let Some(units)=item.paid_content.as_mut().and_then(serde_json::Value::as_array_mut) {
                for unit in units.iter_mut().filter(|u|u["type"]=="unit") {
                    let attach = |unit: &mut serde_json::Value| {
                        let file = unit["fileRef"].as_str().and_then(|tag| {
                            allowed_files.iter().find(|f| super::paid_units::file_ref(&f.4) == Some(tag))
                        });
                        unit["fileId"] = serde_json::json!(file.map(|f| f.0));
                    };
                    if unit["k"] == 2 { attach(unit) }
                    for part in unit.get_mut("parts").and_then(serde_json::Value::as_array_mut)
                        .into_iter().flatten().filter(|p| p["kind"] == "file") {
                        attach(part)
                    }
                }
            }
            item.delivery_files = allowed_files.into_iter()
                .map(crate::catalog::product_delivery::row_to_vo)
                .collect();
        }

        // 批发价展示回填（2026-11-21 补齐，原 Java 详情口径）：
        // 登录且为启用中批发商时按其等级回填阶梯价；匿名 / 非批发商
        // 恒 None（不泄漏批发价）。价格门控在接口层另行遮罩
        // （wholesalePriceList 内 price / wholesalePrice 键属 PRICE_KEYS
        // 遮罩范围），本层回填不绕过门控。回填属展示附带动作，
        // 失败只告警、详情照常返回。
        let (wholesale_price_list, wholesale_price_mode) = match user_id.filter(|v| *v > 0) {
            Some(uid) => match wholesale_detail_display(
                &self.repos,
                uid,
                product.product_id,
                product.shop_id,
                product.product_price,
            )
            .await
            {
                Ok(pair) => pair,
                Err(e) => {
                    tracing::warn!(
                        "批发价展示回填失败（已忽略）: product_id={}, err={e}",
                        product.product_id
                    );
                    (None, None)
                }
            },
            None => (None, None),
        };

        // 拼团详情回填（2026-11-21 补齐接线，原 Java 详情口径）：
        // 商品挂进行中拼团活动时下发活动信息（H5 规格弹窗的拼团入口
        // 与详情页拼团区消费 grouponDetail；此前该字段恒 None、入口
        // 对全部商品失效）。与 PC 详情页单独调 getGrouponInfo 同源
        // （同一 GrouponPromotionService::get_groupon_info，无商品
        // 类型门控，预约商品同样命中）。回填属展示附带动作，失败
        // 只告警、详情照常返回（与批发价回填同口径）。
        let groupon_detail = match crate::marketing::groupon_promotion::GrouponPromotionService::new(
            self.repos.clone(),
        )
        .get_groupon_info(product.product_id, user_id)
        .await
        {
            Ok(info) => info.and_then(|i| serde_json::to_value(i).ok()),
            Err(e) => {
                tracing::warn!(
                    "拼团详情回填失败（已忽略）: product_id={}, err={e}",
                    product.product_id
                );
                None
            }
        };

        let activity_notes = match self.repos.system.config_basic
            .find_by_code(crate::system::activity_notes::CODE).await {
            Ok(Some(raw)) => crate::system::activity_notes::matching(
                &raw, product_id, product.category_id, i64::from(nextrade_core::time::now_seconds_i32()),
            ),
            Ok(None) => Vec::new(),
            Err(e) => {
                tracing::warn!("读取商品活动说明失败: {e}");
                Vec::new()
            }
        };
        Ok(ClientProductDetailVO {
            activity_notes,
            shop_id: product.shop_id,
            item,
            desc_arr: desc_arr_from_html(product.product_desc.as_deref().unwrap_or("")),
            sku_list,
            pic_list: gallery.iter().map(to_gallery_vo).collect(),
            video_list: videos.iter().map(to_video_vo).collect(),
            attr_list,
            // 以下字段依赖评论 / 秒杀 / 积分域，未迁移，保持空
            // （拼团详情已于上方回填，不在此列）
            rank_detail: None,
            seckill_detail: Vec::new(),
            groupon_detail,
            service_list: services.iter().map(to_services_vo).collect(),
            checked_value,
            default_sku_id,
            consultation_total: None,
            exchange_info: None,
            delivery_mode,
            delivery_mode_text: if delivery_mode == 2 {
                "周期购".to_string()
            } else {
                "普通商品".to_string()
            },
            wholesale_price_list,
            wholesale_price_mode,
        })
    }

    // ————————————————————— 子表同步（内部） —————————————————————

    /// SKU 同步（对应 Java `saveProductSku`）。
    ///
    /// - `None` / 空列表：删除该商品全部**启用**规格（Java 语义）
    /// - 新增：`skuId` 为空的行；`skuSn` 为空时生成 `productSn-skuId`
    /// - 删除：库中启用但未在提交列表中的行
    /// - 编辑：提交了 `skuId` 的行；库中原为禁用或状态发生变化时
    ///   **保留库中原值**只改启用状态（Java `prepareSkuForUpdate`）
    /// - 收尾：按启用规格重算商品价格/库存汇总
    /// 卡券组 × 上游货源绑定互斥校验（2026-12-09 双层改造，我方新增）。
    ///
    /// 「有效卡券组」（SKU 级优先、回落商品级）与「有效上游绑定」
    /// （SKU 级优先、商品级兜底）在同一规格上不可并存：两者同开时
    /// 支付成功后本地发卡与上游采购会双发（客户拿两份、商家付双份
    /// 成本）。此处按**保存后**口径预检：商品级组取本次合并后的
    /// `product.card_group_id`，SKU 级组取本次提交值（未提交保持库值）；
    /// 绑定侧只认启用中的绑定。绑定保存路径有同口径校验，发卡钩子
    /// 有运行时兜底，三处口径一致。
    async fn validate_card_binding_conflicts(
        &self,
        product: &Product,
        dto: &ProductSaveDTO,
    ) -> Result<()> {
        use nextrade_core::models::catalog::upstream_source::{
            MSG_CARD_BINDING_CONFLICT_PRODUCT, MSG_CARD_BINDING_CONFLICT_SKU,
        };
        let product_id = product.product_id;
        let upstream = &self.repos.catalog.upstream_source;
        let product_binding = upstream
            .list_bindings_by_product_sku(product_id, 0)
            .await?;
        // 商品层：商品级组 × 商品级绑定
        if product.card_group_id > 0 && product_binding.is_some() {
            return Err(Error::biz(400, MSG_CARD_BINDING_CONFLICT_PRODUCT));
        }
        // SKU 层：逐条按保存后有效组判定（有效绑定 = SKU 级 ?? 商品级）
        if let Some(list) = dto.product_list.as_deref() {
            let db_skus = self
                .repos
                .catalog
                .product_manage
                .find_skus(product_id, true)
                .await?;
            let db_map: HashMap<i32, &ProductSku> =
                db_skus.iter().map(|s| (s.sku_id, s)).collect();
            for item in list {
                let sku_group = match item.sku_id {
                    Some(id) => item
                        .card_group_id
                        .map(|v| v.max(0))
                        .unwrap_or_else(|| db_map.get(&id).map_or(0, |s| s.card_group_id)),
                    None => item.card_group_id.unwrap_or(0).max(0),
                };
                let effective_group = if sku_group > 0 {
                    sku_group
                } else {
                    product.card_group_id
                };
                if effective_group <= 0 {
                    continue;
                }
                let sku_binding = match item.sku_id {
                    Some(id) if id > 0 => upstream.list_bindings_by_sku(id).await?,
                    _ => None,
                };
                if sku_binding.is_some() || product_binding.is_some() {
                    let name = item.sku_value.clone().unwrap_or_default();
                    return Err(Error::biz(
                        400,
                        format!("规格「{name}」：{MSG_CARD_BINDING_CONFLICT_SKU}"),
                    ));
                }
            }
        }
        Ok(())
    }

    async fn validate_gift_groups(&self, product: &Product, dto: &ProductSaveDTO) -> Result<()> {
        let skus = dto.product_list.as_deref().unwrap_or_default();
        let kind = match product.product_type {
            Some(7) => 2,
            Some(8) => 1,
            _ if skus.iter().any(|s| s.gift_card_groups_id.unwrap_or(0) != 0) =>
                return Err(Error::biz(400, "仅礼品卡规格可关联礼品卡组")),
            _ => return Ok(()),
        };
        let default = product.gift_card_groups_id.unwrap_or_default();
        if default <= 0 { return Err(Error::biz(400, "请选择默认礼品卡组")); }
        let mut ids = HashSet::from([default]);
        ids.extend(skus.iter().filter_map(|s| s.gift_card_groups_id).filter(|id| *id != 0));
        self.repos.marketing.gift_card_groups.validate_product_groups(
            product.product_id, product.shop_id, kind, &ids.into_iter().collect::<Vec<_>>(),
        ).await
    }

    async fn sync_skus(
        &self,
        product: &Product,
        submitted: Option<&[ProductSkuSaveDTO]>,
    ) -> Result<()> {
        let product_id = product.product_id;
        let Some(list) = submitted else {
            self.repos.catalog.product_manage.delete_enabled_skus(product_id).await?;
            return Ok(());
        };
        if list.is_empty() {
            self.repos.catalog.product_manage.delete_enabled_skus(product_id).await?;
            return Ok(());
        }
        validate_sku_list(list)?;

        let db_skus = self.repos.catalog.product_manage.find_skus(product_id, true).await?;
        let db_map: HashMap<i32, ProductSku> =
            db_skus.iter().map(|s| (s.sku_id, s.clone())).collect();
        // 本次提交中显式设为默认的 SKU id（按提交顺序，收尾互斥时后者优先）
        let mut default_intent: Vec<i32> = Vec::new();
        let disabled_values: HashSet<String> = db_skus
            .iter()
            .filter(|s| s.is_enabled == 0)
            .filter_map(|s| Some(s.sku_value.clone()))
            .collect();
        let now = utils::now_seconds() as i32;

        // — 新增 —
        let mut created_ids = Vec::new();
        let adds: Vec<&ProductSkuSaveDTO> = list.iter().filter(|s| s.sku_id.is_none()).collect();
        if !adds.is_empty() {
            if adds.iter().any(|s| {
                s.sku_value
                    .as_deref()
                    .is_some_and(|v| disabled_values.contains(v))
            }) {
                return Err(Error::biz(400, ERR_SKU_VALUE_EXISTS));
            }
            for item in adds {
                let mut sku = build_sku_from_dto(item, product_id, None)?;
                let sku_id = self.repos.catalog.product_manage.insert_sku(&sku).await?;
                created_ids.push(sku_id);
                if sku.is_default != 0 {
                    default_intent.push(sku_id);
                }
                if sku.sku_sn.as_deref().is_none_or(str::is_empty) {
                    let generated = format!("{}-{sku_id}", product.product_sn);
                    self.repos.catalog.product_manage.update_sku_sn(sku_id, &generated).await?;
                    sku.sku_sn = Some(generated);
                }
                let log = ProductInventoryLog {
                    product_id: Some(product_id),
                    spec_id: Some(sku_id),
                    number: sku.sku_stock,
                    add_time: Some(now),
                    old_number: Some(0),
                    r#type: Some(1),
                    change_number: sku.sku_stock,
                    desc: Some("新增产品规格".into()),
                    shop_id: product.shop_id,
                    ..Default::default()
                };
                self.repos.catalog.product_manage.insert_inventory_log(&log).await?;
            }
        }

        // — 删除 —
        let keep: HashSet<i32> = list.iter().filter_map(|s| s.sku_id).collect();
        let dels: Vec<i32> = db_skus
            .iter()
            .filter(|s| s.is_enabled != 0 && !keep.contains(&s.sku_id))
            .map(|s| s.sku_id)
            .collect();
        if !dels.is_empty() {
            for sku_id in &dels {
                let old = db_map.get(sku_id).and_then(|s| s.sku_stock).unwrap_or(0);
                let log = ProductInventoryLog {
                    product_id: Some(product_id),
                    spec_id: Some(*sku_id),
                    number: Some(0),
                    add_time: Some(now),
                    old_number: Some(old),
                    r#type: Some(1),
                    change_number: Some(-old),
                    desc: Some("删除产品规格".into()),
                    shop_id: product.shop_id,
                    ..Default::default()
                };
                self.repos.catalog.product_manage.insert_inventory_log(&log).await?;
            }
            self.repos.catalog.product_manage.delete_skus(&dels).await?;
        }

        // — 编辑 —
        for item in list.iter().filter(|s| s.sku_id.is_some()) {
            let sku_id = item.sku_id.unwrap_or_default();
            let db_sku = db_map
                .get(&sku_id)
                .ok_or_else(|| Error::biz(400, ERR_SKU_NOT_EXIST))?;
            let target_status = normalize_sku_enabled(item.is_enabled)?;
            let merged = if db_sku.is_enabled == 0 || target_status != db_sku.is_enabled {
                // 原为禁用 / 状态变化：保留库中原值，只改启用状态；
                // 询价开关为例外——它是编辑器里的独立开关，提交了就按提交值落库
                let mut preserved = db_sku.clone();
                preserved.is_enabled = target_status;
                if let Some(v) = item.is_inquiry {
                    preserved.is_inquiry = i32::from(v != 0);
                }
                // 默认规格同为编辑器独立开关，提交了就按提交值落库
                if let Some(v) = item.is_default {
                    preserved.is_default = i32::from(v != 0);
                }
                // SKU 级卡券组同为编辑器独立控件，提交了就按提交值落库
                if let Some(v) = item.card_group_id {
                    preserved.card_group_id = v.max(0);
                }
                if let Some(v) = item.gift_card_groups_id {
                    preserved.gift_card_groups_id = v;
                }
                preserved
            } else {
                build_sku_from_dto(item, product_id, Some(db_sku))?
            };
            self.repos.catalog.product_manage.update_sku(&merged).await?;
            if item.is_default.is_some_and(|v| v != 0) && merged.is_default != 0 {
                default_intent.push(sku_id);
            }
            let old = db_sku.sku_stock.unwrap_or(0);
            let new = merged.sku_stock.unwrap_or(0);
            if old != new {
                let log = ProductInventoryLog {
                    product_id: Some(product_id),
                    spec_id: Some(sku_id),
                    number: Some(new),
                    add_time: Some(now),
                    old_number: Some(old),
                    r#type: Some(1),
                    change_number: Some(new - old),
                    // 注：原 Java 该分支文案写死为「删除产品规格」（疑为复制粘贴笔误），
                    // 这里按语义写「编辑产品规格」。
                    desc: Some("编辑产品规格".into()),
                    shop_id: product.shop_id,
                    ..Default::default()
                };
                self.repos.catalog.product_manage.insert_inventory_log(&log).await?;
            }
        }

        // — 默认规格互斥（v5.8.63）：同商品至多一个「启用」SKU 为默认 —
        // 本次提交显式指定者优先（多个时取最后指定）；否则保留现存
        // 启用默认行中 sku_id 最小者；其余（含禁用行上的残留默认）全部清零。
        let all_skus = self.repos.catalog.product_manage.find_skus(product_id, true).await?;
        if all_skus.iter().any(|s| s.is_default != 0) {
            let keep = default_intent
                .iter()
                .rev()
                .find(|id| {
                    all_skus
                        .iter()
                        .any(|s| s.sku_id == **id && s.is_enabled != 0 && s.is_default != 0)
                })
                .copied()
                .or_else(|| {
                    all_skus
                        .iter()
                        .filter(|s| s.is_enabled != 0 && s.is_default != 0)
                        .map(|s| s.sku_id)
                        .min()
                })
                .unwrap_or(0);
            self.repos
                .catalog
                .product_manage
                .clear_sku_defaults_except(product_id, keep)
                .await?;
        }

        if product.product_type == Some(4) {
            if let Some(raw)=product.paid_content.as_deref() {
                let mut new_ids=created_ids.into_iter();
                let ids:Vec<i32>=list.iter().map(|s|s.sku_id.or_else(||new_ids.next()).unwrap_or_default()).collect();
                if let Some(bound)=super::paid_units::bind_new(raw,&ids)? {
                    let updated=sqlx::query("UPDATE product SET paid_content=$1 WHERE product_id=$2 AND paid_content=$3")
                        .bind(bound).bind(product_id).bind(raw).execute(&self.repos.pool).await.map_err(|e|Error::Database(e.to_string()))?;
                    if updated.rows_affected()!=1{return Err(Error::Validation("付费内容已变更，请刷新后核对规格".into()))}
                }
            }
        }
        // — 汇总回写（Java `updateProductSkuSummary`）—
        let saved = self.repos.catalog.product_manage.find_skus(product_id, true).await?;
        if let Some((stock, price)) = summary_from_entities(&saved) {
            self.repos.catalog.product_manage
                .update_product_summary(product_id, stock, price)
                .await?;
        }
        Ok(())
    }

    /// 相册同步（对应 Java `saveProductGallery`）。
    ///
    /// 注意 Java 的 `CollUtil.isEmpty(imgList)` 会 **early return**，
    /// 即「不传图片列表」不会清空相册；只有传了非空列表才整体替换。
    async fn sync_gallery(&self, product: &Product, img_list: Option<&[GalleryPicDTO]>) -> Result<()> {
        let Some(list) = img_list else { return Ok(()) };
        if list.is_empty() {
            return Ok(());
        }
        self.repos.catalog.product_manage.delete_gallery(product.product_id).await?;
        for (idx, pic) in list.iter().enumerate() {
            let pic_url = pic.pic_url.clone().unwrap_or_default();
            let row = ProductGallery {
                product_id: product.product_id,
                pic_url: pic_url.clone(),
                pic_desc: pic.pic_name.clone().unwrap_or_default(),
                // pic_thumb 归一：缺失/裸值（与原图逐字相同）按 OSS 200 口径再生，
                // 已带处理参数或异图缩略保留（utils::normalize_pic_thumb）。
                // Java saveProductGallery 透传图库 thumb；图库裸行在此兜底再生。
                pic_thumb: utils::normalize_pic_thumb(
                    &pic_url,
                    pic.pic_thumb.as_deref().unwrap_or(""),
                ),
                pic_original: pic_url.clone(),
                // pic_large 按 size_800 派生【原版有·我方改口径】：Java
                // saveProductGallery 内有同派生分支，但其唯一调用点
                // otherUpdates 恒传已落库 productId，该分支在原版主流程
                // 不可达、相册行实际存裸值；我方 PC/H5 详情画廊均以相册行
                // picLarge 为主图源，裸原图字节代价实测显著，故在此使派生
                // 实际生效。pic_url / pic_original 仍存裸值（与原版主流程
                // 一致，且避免派生值污染 pic_original 的再保存链）。
                pic_large: utils::pic_sized_800(&pic_url),
                sort_order: i32::try_from(idx).unwrap_or(i32::MAX),
                shop_id: 0,
                ..Default::default()
            };
            self.repos.catalog.product_manage.insert_gallery(&row).await?;
        }
        Ok(())
    }

    /// 属性同步（对应 Java `saveProductAttr`）。
    ///
    /// 展平顺序与 Java 一致：`extra` → `spe` → `normal`，`sortOrder` 取
    /// 展平后的下标；带 `attributesId` 的走更新、其余新增，
    /// 并删除不在提交集合中的历史属性。
    async fn sync_attributes(
        &self,
        product: &Product,
        attr_list: Option<&ProductAttrsVO>,
    ) -> Result<()> {
        let Some(attrs) = attr_list else { return Ok(()) };
        let product_id = product.product_id;
        let mut images = Vec::new();
        for url in attrs.spec_images.iter().flatten() {
            if url.trim().is_empty() || url.chars().count() > 255 {
                return Err(Error::biz(400, "规格参数图片地址为空或过长，请重新选择素材"));
            }
            images.push(ProductAttributeVO {
                attr_type: 3,
                attr_pic: Some(url.clone()),
                ..Default::default()
            });
        }
        let flattened: Vec<&ProductAttributeVO> = attrs
            .extra
            .iter()
            .chain(attrs.spe.iter())
            .chain(attrs.normal.iter())
            .flat_map(|g| g.attr_list.iter())
            .filter(|a| a.attr_type != 3)
            .chain(images.iter())
            .collect();

        let keep_ids: Vec<i32> = flattened
            .iter()
            .filter_map(|a| a.attributes_id)
            .collect();
        self.repos.catalog.product_manage
            .delete_attributes_except(product_id, &keep_ids, attrs.spec_images.is_some())
            .await?;

        for (idx, a) in flattened.iter().enumerate() {
            let row = ProductAttributes {
                attributes_id: a.attributes_id.unwrap_or_default(),
                product_id,
                attr_type: a.attr_type,
                attr_name: a.attr_name.clone(),
                attr_value: a.attr_value.clone(),
                attr_price: a.attr_price,
                attr_color: a.attr_color.clone(),
                attr_pic: a.attr_pic.clone(),
                attr_pic_thumb: a.attr_pic_thumb.clone(),
                sort_order: Some(i32::try_from(idx).unwrap_or(i32::MAX)),
            };
            if a.attributes_id.is_some() {
                self.repos.catalog.product_manage.update_attribute(&row).await?;
            } else {
                self.repos.catalog.product_manage.insert_attribute(&row).await?;
            }
        }
        Ok(())
    }

    /// 视频同步（对应 Java `otherUpdates` 中的视频分支：
    /// 先清空该商品全部视频，再按入参写入；入参为空也清空）。
    async fn sync_videos(&self, product: &Product, videos: Option<&[ProductVideoVO]>) -> Result<()> {
        let product_id = product.product_id;
        self.repos.catalog.product_manage.delete_videos(product_id).await?;
        let Some(list) = videos else { return Ok(()) };
        for v in list {
            let row = ProductVideo {
                id: 0,
                // 前端把图库视频 ID 放在 id 字段，Java 转存到 video_id
                video_id: v.video_id.or(v.id).unwrap_or(0),
                product_id,
                video_url: v.video_url.clone().unwrap_or_default(),
                video_cover: v.video_cover.clone().unwrap_or_default(),
                format: v.format.clone().unwrap_or_default(),
            };
            self.repos.catalog.product_manage.insert_video(&row).await?;
        }
        Ok(())
    }

    /// 编辑器传完整选择。缺省保留，显式空列表清除。
    async fn sync_articles(&self, product: &Product, articles: Option<&[i32]>) -> Result<()> {
        let Some(list) = articles else { return Ok(()) };
        let product_id = product.product_id;
        self.repos.catalog.product_manage
            .delete_articles(product_id)
            .await?;
        for article_id in list {
            self.repos.catalog.product_manage
                .insert_article(&ProductArticle {
                    goods_id: product_id,
                    article_id: *article_id,
                })
                .await?;
        }
        Ok(())
    }
}

// ————————————————————— 纯逻辑（可单测） —————————————————————

/// 分类子孙展开（对应 Java `CategoryService#getCategoryAllChildIds`）。
///
/// 返回「自身 + 全部子孙」，按层级 BFS 顺序去重。
/// `all` 为 `(category_id, parent_id)` 全量分类。
pub fn descendant_category_ids(all: &[(i32, i32)], root: i32) -> Vec<i32> {
    let mut out = vec![root];
    let mut seen: HashSet<i32> = HashSet::from([root]);
    let mut frontier = vec![root];
    while let Some(current) = frontier.pop() {
        for (id, parent) in all {
            if *parent == current && !seen.contains(id) {
                seen.insert(*id);
                out.push(*id);
                frontier.push(*id);
            }
        }
    }
    out
}

/// 解析 `[1,2,3]` 形式的 JSON 数字数组；非法内容返回空列表。
///
/// 对应 Java `StringUtils.str2IntList` 与
/// `productGroupService.detail(id).getProductIds()` 的宽松解析。
pub fn parse_id_json_lossy(raw: &str) -> Vec<i32> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }
    if let Ok(v) = serde_json::from_str::<serde_json::Value>(trimmed) {
        if let Some(arr) = v.as_array() {
            return arr.iter().filter_map(|x| x.as_i64()).filter_map(|n| i32::try_from(n).ok()).collect();
        }
        if let Some(n) = v.as_i64() {
            return i32::try_from(n).map(|v| vec![v]).unwrap_or_default();
        }
    }
    // 退化为逗号分隔
    trimmed
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .filter_map(|s| s.parse::<i32>().ok())
        .collect()
}

/// 图文详情 HTML → 片段数组（对应 Java `ProductDescDTO.getProductDescArr`）。
///
/// 以 `<div data-division=1></div>` 分割；含 `desc-video-item` 的片段
/// 取 `data-cover` / `data-video`，含 `desc-pic-item` 的取 `<img src>`，
/// 其余按 `text` 处理。
pub fn desc_arr_from_html(html: &str) -> Vec<ProductDescVO> {
    if html.trim().is_empty() {
        return Vec::new();
    }
    const DIVISION: &str = "<div data-division=1></div>";
    html.split(DIVISION)
        .map(|value| {
            if value.contains("desc-video-item") {
                ProductDescVO {
                    r#type: "video".into(),
                    cover: extract_quoted_attr(value, "data-cover"),
                    video_url: extract_quoted_attr(value, "data-video"),
                    html: Some(value.to_string()),
                    ..Default::default()
                }
            } else if value.contains("desc-pic-item") {
                ProductDescVO {
                    r#type: "pic".into(),
                    pic: extract_img_src(value),
                    html: Some(value.to_string()),
                    ..Default::default()
                }
            } else {
                ProductDescVO {
                    r#type: "text".into(),
                    html: Some(value.to_string()),
                    ..Default::default()
                }
            }
        })
        .collect()
}

/// 片段数组 → 图文详情 HTML（对应 Java `ProductDescDTO.getProductDesc`）。
pub fn desc_html_from_arr(arr: &[ProductDescVO]) -> String {
    let parts: Vec<String> = arr
        .iter()
        .filter_map(|item| match item.r#type.as_str() {
            "pic" => Some(format!(
                "<div class=\"desc-pic-item\"><img src=\"{}\"></div>",
                item.pic.clone().unwrap_or_default()
            )),
            "video" => Some(format!(
                "<div class=\"desc-video-item\" data-cover=\"{}\" data-video=\"{}\"></div>",
                item.cover.clone().unwrap_or_default(),
                item.video_url.clone().unwrap_or_default()
            )),
            "text" => item.html.clone(),
            _ => None,
        })
        .filter(|s| !s.is_empty())
        .collect();
    parts.join("<div data-division=1></div>")
}

/// 商品属性行 → 分组结构（对应 Java
/// `ProductAttributesServiceImpl#getProductAttributes`）。
///
/// `attr_type`：0 普通、1 规格、2 附加；组内按 `attr_name` 聚合，
/// 组顺序保持库中 `sort_order` 顺序。
pub fn group_attributes(rows: &[ProductAttributes]) -> ProductAttrsVO {
    let mut images = Vec::new();
    let mut normal: Vec<&ProductAttributes> = Vec::new();
    let mut spe: Vec<&ProductAttributes> = Vec::new();
    let mut extra: Vec<&ProductAttributes> = Vec::new();
    for row in rows {
        match row.attr_type {
            1 => spe.push(row),
            2 => extra.push(row),
            3 => images.extend(row.attr_pic.iter().filter(|url| !url.is_empty()).cloned()),
            _ => normal.push(row),
        }
    }
    ProductAttrsVO {
        normal: group_by_name(&normal),
        spe: group_by_name(&spe),
        extra: group_by_name(&extra),
        spec_images: Some(images),
    }
}

/// 按 `attr_name` 聚合（保持首次出现顺序）。
fn group_by_name(rows: &[&ProductAttributes]) -> Vec<ProductAttrGroupVO> {
    let mut order: Vec<String> = Vec::new();
    let mut map: HashMap<String, Vec<ProductAttributeVO>> = HashMap::new();
    for row in rows {
        let name = row.attr_name.clone();
        if !map.contains_key(&name) {
            order.push(name.clone());
        }
        map.entry(name).or_default().push(ProductAttributeVO {
            attributes_id: Some(row.attributes_id),
            product_id: Some(row.product_id),
            attr_type: row.attr_type,
            attr_name: row.attr_name.clone(),
            attr_value: row.attr_value.clone(),
            attr_price: row.attr_price,
            attr_color: row.attr_color.clone(),
            attr_pic: row.attr_pic.clone(),
            attr_pic_thumb: row.attr_pic_thumb.clone(),
            sort_order: row.sort_order,
        });
    }
    order
        .into_iter()
        .map(|name| {
            let attr_list = map.remove(&name).unwrap_or_default();
            ProductAttrGroupVO {
                attr_name: name,
                attr_list,
            }
        })
        .collect()
}

/// 规格类型判定（对应 Java `resolveSkuType`）：
/// 有规格属性或 SKU 多于 1 条 → 2（多规格），否则 1（统一规格）。
pub fn resolve_sku_type(attrs: &ProductAttrsVO, sku_count: usize) -> i32 {
    if !attrs.spe.is_empty() || sku_count > 1 {
        2
    } else {
        1
    }
}

/// 列表排序字段白名单（对应 Java `getColumnByPropertyName`：命中属性名或
/// 列名则用之，否则回落主键 `product_id`，防注入）。
///
/// 未列入的字段（依赖其它域或当前列表不展示的列）一律回落主键。
#[must_use]
pub fn resolve_order_column(sort_field: Option<&str>) -> &'static str {
    let Some(field) = sort_field.map(str::trim).filter(|s| !s.is_empty()) else {
        return "product_id";
    };
    match field {
        "productId" | "product_id" => "product_id",
        "productName" | "product_name" => "product_name",
        "productSn" | "product_sn" => "product_sn",
        "productPrice" | "product_price" => "product_price",
        "marketPrice" | "market_price" => "market_price",
        "productStock" | "product_stock" => "product_stock",
        "productStatus" | "product_status" => "product_status",
        "checkStatus" | "check_status" => "check_status",
        "categoryId" | "category_id" => "category_id",
        "brandId" | "brand_id" => "brand_id",
        "shopId" | "shop_id" => "shop_id",
        "addTime" | "add_time" => "add_time",
        "sortOrder" | "sort_order" => "sort_order",
        "storeSortOrder" | "store_sort_order" => "store_sort_order",
        "virtualSales" | "virtual_sales" => "virtual_sales",
        "clickCount" | "click_count" => "click_count",
        "isBest" | "is_best" => "is_best",
        "isNew" | "is_new" => "is_new",
        "isHot" | "is_hot" => "is_hot",
        "lastUpdate" | "last_update" => "last_update",
        "productWeight" | "product_weight" => "product_weight",
        "limitNumber" | "limit_number" => "limit_number",
        _ => "product_id",
    }
}

/// 规格启用状态归一化（对应 Java `normalizeSkuStatus`）：
/// `null` → 1（启用）；仅接受 0/1，其余报「规格状态不正确」。
pub fn normalize_sku_enabled(is_enabled: Option<i32>) -> Result<i32> {
    match is_enabled {
        None => Ok(1),
        Some(0) => Ok(0),
        Some(1) => Ok(1),
        Some(_) => Err(Error::biz(400, ERR_SKU_STATUS)),
    }
}

/// SKU 列表校验（对应 Java `normalizeAndValidateSkuStatus`）。
pub fn validate_sku_list(list: &[ProductSkuSaveDTO]) -> Result<()> {
    if list.is_empty() {
        return Ok(());
    }
    let mut has_enabled = false;
    for item in list {
        let status = normalize_sku_enabled(item.is_enabled)?;
        if status == 1 {
            has_enabled = true;
        }
    }
    if !has_enabled {
        return Err(Error::biz(400, ERR_SKU_AT_LEAST_ONE));
    }
    Ok(())
}

/// 启用规格汇总（对应 Java `applyEnabledSkuSummary`）：
/// 返回 `(库存合计, 最低价)`；无启用规格价格时返回「商品价格不能为空」。
pub fn enabled_sku_summary(list: &[ProductSkuSaveDTO]) -> Result<(i32, Decimal)> {
    let mut stock = 0_i32;
    let mut price: Option<Decimal> = None;
    for item in list {
        if normalize_sku_enabled(item.is_enabled)? != 1 {
            continue;
        }
        stock += item.sku_stock.unwrap_or(0);
        if let Some(p) = item.sku_price {
            price = Some(match price {
                Some(cur) if cur <= p => cur,
                _ => p,
            });
        }
    }
    price
        .map(|p| (stock, p))
        .ok_or_else(|| Error::biz(400, ERR_PRICE_EMPTY))
}

/// 创建 / 更新的最终 `(库存, 价格)`：
/// 多规格由启用规格汇总，单规格直接取入参。
pub fn resolve_save_summary(dto: &ProductSaveDTO) -> Result<(i32, Decimal)> {
    match dto.product_list.as_ref() {
        Some(list) if !list.is_empty() => {
            validate_sku_list(list)?;
            enabled_sku_summary(list)
        }
        _ => Ok((dto.product_stock.unwrap_or(0), dto.product_price.unwrap_or(Decimal::ZERO))),
    }
}

/// 已落库规格的汇总（对应 Java `updateProductSkuSummary`）：
/// 无启用规格时返回 `None`（Java 此时不更新商品汇总字段）。
pub fn summary_from_entities(skus: &[ProductSku]) -> Option<(i32, Decimal)> {
    let mut stock = 0_i32;
    let mut price: Option<Decimal> = None;
    for sku in skus.iter().filter(|s| s.is_enabled == 1) {
        stock += sku.sku_stock.unwrap_or(0);
        if let Some(p) = sku.sku_price {
            price = Some(match price {
                Some(cur) if cur <= p => cur,
                _ => p,
            });
        }
    }
    price.map(|p| (stock, p))
}

/// `free_shipping` 与运费方式对齐（对应 Java
/// `syncFreeShippingWithShippingType`）。
pub fn sync_free_shipping_with_shipping_type(product: &mut Product) {
    let Some(kind) = product.fixed_shipping_type else {
        return;
    };
    match kind {
        2 => product.free_shipping = 0,
        1 => {
            let is_free = product
                .fixed_shipping_fee
                .is_none_or(|fee| fee == Decimal::ZERO);
            product.free_shipping = if is_free { 1 } else { 0 };
        }
        _ => {}
    }
}

/// 商品名称校验（对应 `@NotBlank` + `@Size(max=200)`）。
pub fn validate_product_name(name: Option<&str>) -> Result<()> {
    let Some(name) = name.map(str::trim).filter(|s| !s.is_empty()) else {
        return Err(Error::biz(400, ERR_NAME_EMPTY));
    };
    if name.chars().count() > 200 {
        return Err(Error::biz(400, ERR_NAME_TOO_LONG));
    }
    Ok(())
}

/// 商品价格校验（对应 `checkProductPrice`：为空或 < 0 都报同一文案）。
pub fn validate_product_price(price: Option<Decimal>) -> Result<()> {
    match price {
        Some(p) if p >= Decimal::ZERO => Ok(()),
        _ => Err(Error::biz(400, ERR_PRICE)),
    }
}

/// URL 编码（对应 Java `URLEncoder.encode(name, UTF-8).replace("+", "%20")`，
/// 用于 `Content-Disposition` 的中文文件名）。
#[must_use]
pub fn percent_encode_utf8(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for byte in raw.as_bytes() {
        match *byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'*' => {
                out.push(*byte as char);
            }
            b' ' => out.push_str("%20"),
            other => out.push_str(&format!("%{other:02X}")),
        }
    }
    out
}

/// 从 HTML 片段里取 `<img ... src="...">`。
fn extract_img_src(html: &str) -> Option<String> {
    extract_quoted_attr(html, "src")
}

/// 从 HTML 片段里取 `attr="value"`（同时兼容单引号）。
fn extract_quoted_attr(html: &str, attr: &str) -> Option<String> {
    let mut search_from = 0;
    while let Some(pos) = html[search_from..].find(attr) {
        let abs = search_from + pos;
        let rest = &html[abs + attr.len()..];
        let rest_trimmed = rest.trim_start();
        if let Some(after_eq) = rest_trimmed.strip_prefix('=') {
            let after_eq = after_eq.trim_start();
            let quote = after_eq.chars().next()?;
            if quote == '"' || quote == '\'' {
                let body = &after_eq[quote.len_utf8()..];
                if let Some(end) = body.find(quote) {
                    return Some(body[..end].to_string());
                }
            }
        }
        search_from = abs + attr.len();
    }
    None
}

/// 非空字符串（\"None\" / 空白 → \"None\"）。
fn non_empty(raw: Option<&str>) -> Option<&str> {
    raw.map(str::trim).filter(|s| !s.is_empty())
}

// ————————————————————— DTO → 实体 —————————————————————

fn presale_settings<'a>(p: &Product, dto: &'a ProductSaveDTO, create: bool)
    -> Result<Option<&'a nextrade_core::models::catalog::product_manage::PresaleSettings>> {
    if p.sale_mode == 0 { return Ok(None); }
    let Some(r) = dto.presale_config.as_ref() else {
        if create || dto.sale_mode.is_some() {
            return Err(Error::biz(400, "请设置预售方式和发货时间"));
        }
        return Ok(None);
    };
    let valid = |v: Option<i32>| matches!(v, Some(0..=32767));
    if !matches!(p.product_type, Some(1 | 3)) || !matches!(p.sale_mode, 1 | 2) ||
        !match r.delivery_type {
            1 => valid(r.delivery_relative_days) && valid(r.delivery_relative_hours),
            2 => r.delivery_date.unwrap_or(0) > 0,
            3 => p.product_type == Some(3) && matches!(r.restock_mode, Some(1 | 2)) && matches!(r.restock_limit, Some(1..=999999)),
            _ => false,
        } { return Err(Error::biz(400, "请检查预售类型及发货时间")); }
    if p.sale_mode == 2 {
        match (r.deposit_start_time, r.deposit_end_time) {
            (None, None) => {}
            (Some(start), Some(end)) if start > 0 && start < end &&
                (r.final_payment_type != Some(2) || r.final_payment_end_time.map(i64::from) > Some(end)) &&
                (r.delivery_type != 2 || r.delivery_date.map(|d| i64::from(d).saturating_add(86399)) >= Some(end)) => {}
            _ => return Err(Error::biz(400, "请检查定金支付时段与尾款、发货日期")),
        }
        let minimum = dto.product_list.iter().flatten().filter(|s| s.is_enabled != Some(0))
            .filter_map(|s| s.sku_price).min().unwrap_or(p.product_price);
        let deposit = nextrade_core::models::trade::check::calc_deposit(minimum, r.deposit_type,
            r.deposit_ratio, r.deposit_fixed_amount, r.is_round_down);
        if deposit <= Decimal::ZERO || deposit >= minimum ||
           (r.deposit_type == Some(1) && !matches!(r.deposit_ratio, Some(1..=99))) ||
           (r.deposit_type == Some(2) && r.deposit_fixed_amount.is_none_or(|a| a.scale() > 2)) {
            return Err(Error::biz(400, "定金须大于零且低于最低售价"));
        }
        let times = match r.final_payment_type {
            Some(1) => valid(r.final_payment_relative_days) && valid(r.final_payment_duration_days) &&
                valid(r.final_payment_duration_hours) &&
                (r.final_payment_duration_days > Some(0) || r.final_payment_duration_hours > Some(0)),
            Some(2) => r.final_payment_start_time > Some(0) && r.final_payment_end_time > r.final_payment_start_time &&
                (r.delivery_type != 2 || r.delivery_date.map(|d| d.saturating_add(86399)) >= r.final_payment_start_time),
            _ => false,
        };
        if !times { return Err(Error::biz(400, "请检查尾款支付期限和发货日期")); }
    }
    Ok(Some(r))
}

/// 预约类新建时必须设置时段，部分更新未提交时保留原时段。
fn reservation_slots<'a>(
    product: &Product,
    dto: &'a ProductSaveDTO,
    create: bool,
) -> Result<Option<&'a [nextrade_core::models::catalog::product_manage::ReservationSlot]>> {
    if !matches!(product.product_type, Some(5 | 6)) || (!create && dto.reservation_times.is_none()) {
        return Ok(None);
    }
    let slots = dto.reservation_times.as_deref().unwrap_or_default();
    if product.reservation_tpl_id.unwrap_or_default() < 1 || !(1..=10).contains(&slots.len()) {
        return Err(Error::biz(400, "请选择预约模板并填写 1 至 10 个预约时段"));
    }
    let valid = |s: &str| s.len() == 5 && s.as_bytes()[2] == b':' &&
        chrono::NaiveTime::parse_from_str(s, "%H:%M").is_ok();
    let mut last = "";
    for slot in slots {
        if !valid(&slot.start_time) || !valid(&slot.end_time)
            || slot.start_time >= slot.end_time || slot.start_time.as_str() < last
        {
            return Err(Error::biz(400, "请按时间先后填写预约时段，时段不能重叠"));
        }
        last = &slot.end_time;
    }
    Ok(Some(slots))
}

/// 入参覆盖到商品实体。
///
/// `is_create = true` 时未传字段按 `pure.sql` 的 DDL 默认值补齐
/// （因为仓储层是全列 INSERT，不能依赖库默认值）；
/// `is_create = false` 时只覆盖入参**已传**的字段
/// （等价 MyBatis-Plus `FieldStrategy.NOT_NULL`）。
fn apply_dto_to_product(product: &mut Product, dto: ProductSaveDTO, is_create: bool) {
    /// 实体字段非 \"Option\" 时直接赋值。
    macro_rules! set_opt {
        ($field:ident, $value:expr) => {
            if let Some(v) = $value {
                product.$field = v;
            }
        };
    }
    /// 实体字段是 `Option<T>` 时包一层。
    macro_rules! set_some {
        ($field:ident, $value:expr) => {
            if let Some(v) = $value {
                product.$field = Some(v);
            }
        };
    }

    set_some!(product_type, dto.product_type);
    product.is_dish = product.product_type.unwrap_or(1) == 1 && dto.is_dish.unwrap_or(product.is_dish);
    if is_create || dto.kitchen_batch.is_some() {
        product.kitchen_batch = dto.kitchen_batch.unwrap_or(true);
    }
    set_opt!(sale_mode, dto.sale_mode);
    set_opt!(delivery_mode, dto.delivery_mode);
    set_opt!(product_stock, dto.product_stock);
    set_opt!(free_shipping, dto.free_shipping);
    set_opt!(shop_category_id, dto.shop_category_id);
    set_opt!(product_status, dto.product_status);
    set_opt!(give_integral, dto.give_integral);
    set_opt!(rank_integral, dto.rank_integral);
    set_opt!(integral, dto.integral);
    set_opt!(product_weight, dto.product_weight);
    set_some!(product_volume, dto.product_volume);
    set_some!(seo_identification, dto.seo_identification);
    set_some!(seo_title, dto.seo_title);
    set_some!(seo_description, dto.seo_description);
    // 新建留空由仓储按实际 ID 生成，编辑留空不清除旧货号。
    if let Some(sn) = non_empty(dto.product_sn.as_deref()) {
        product.product_sn = sn.to_owned();
    }
    set_some!(product_tsn, dto.product_tsn);
    set_opt!(product_price, dto.product_price);
    set_opt!(market_price, dto.market_price);
    set_some!(cost_price, dto.cost_price);
    set_opt!(is_inquiry, dto.is_inquiry);
    // \"shipping_tpl_id\"：Java DTO 为 Long，库列为 mediumint（i32）
    if let Some(v) = dto.shipping_tpl_id {
        product.shipping_tpl_id = i32::try_from(v).unwrap_or(product.shipping_tpl_id);
    }
    set_opt!(category_id, dto.category_id);
    set_opt!(brand_id, dto.brand_id);
    set_opt!(shop_id, dto.shop_id);
    set_some!(keywords, dto.keywords);
    set_opt!(check_status, dto.check_status);
    set_opt!(check_reason, dto.check_reason);
    set_opt!(click_count, dto.click_count);
    set_opt!(promote_price, dto.promote_price);
    set_opt!(seckill_max_num, dto.seckill_max_num);
    set_opt!(product_brief, dto.product_brief);
    set_opt!(pic_url, dto.pic_url);
    // pic_thumb 不裸透传：以生效 pic_url 为基准归一（裸值按 OSS 200 口径再生，
    // 已带参/异图缩略保留）。克隆导入等构造方直抄原图时在此收口。
    if let Some(v) = dto.pic_thumb {
        let effective_url = product.pic_url.clone();
        product.pic_thumb = utils::normalize_pic_thumb(&effective_url, &v);
    }
    set_opt!(pic_original, dto.pic_original);
    set_some!(comment_tag, dto.comment_tag);
    set_opt!(sort_order, dto.sort_order);
    set_opt!(store_sort_order, dto.store_sort_order);
    set_opt!(is_delete, dto.is_delete);
    set_opt!(is_best, dto.is_best);
    set_opt!(is_new, dto.is_new);
    set_opt!(is_hot, dto.is_hot);
    set_some!(fixed_shipping_type, dto.fixed_shipping_type);
    set_some!(fixed_shipping_fee, dto.fixed_shipping_fee);
    set_opt!(remark, dto.remark);
    if let Some(url) = dto.transparent_pic_url {
        product.transparent_pic_url = (!url.trim().is_empty()).then(|| url.trim().to_owned());
    }
    // New clients submit the full ordered selection, including [] to clear it.
    // A legacy edit that re-sends the primary must preserve secondary suppliers.
    if let Some(ids) = dto.supplier_ids {
        let mut seen = std::collections::HashSet::new();
        product.supplier_ids = ids.into_iter().filter(|id| *id > 0 && seen.insert(*id)).collect();
        product.suppliers_id = product.supplier_ids.first().copied();
    } else if let Some(id) = dto.suppliers_id {
        if product.suppliers_id != Some(id) {
            product.suppliers_id = (id > 0).then_some(id);
            product.supplier_ids = product.suppliers_id.into_iter().collect();
        }
    }
    set_opt!(virtual_sales, dto.virtual_sales);
    set_opt!(limit_number, dto.limit_number);
    // 起售量：负数归 0（不限），0/1 不限、>=2 生效
    if let Some(v) = dto.min_buy_count {
        product.min_buy_count = v.max(0);
    }
    // 销售渠道（我方新增，论坛帖 507800）：仅接受 0 全渠道 / 1 仅线上 /
    // 2 仅 POS 线下，非法值归 0（全渠道，不误伤存量）
    if let Some(v) = dto.sale_channel {
        product.sale_channel = if matches!(v, 0 | 1 | 2) { v } else { 0 };
    }
    // 称重商品（我方新增）：开关归一为 0/1，计价单位克数非法值回落 500（元/500g）
    if let Some(v) = dto.is_weighing {
        product.is_weighing = i32::from(v != 0);
    }
    if let Some(v) = dto.weigh_unit_grams {
        product.weigh_unit_grams = v;
    }
    if product.weigh_unit_grams <= 0 {
        product.weigh_unit_grams = 500;
    }
    set_some!(product_care, dto.product_care);
    set_opt!(is_support_return, dto.is_support_return);
    set_opt!(is_support_cod, dto.is_support_cod);
    set_some!(product_video, dto.product_video);
    set_some!(prepay_price, dto.prepay_price);
    set_opt!(card_group_id, dto.card_group_id);
    set_some!(virtual_sample, dto.virtual_sample);
    set_some!(no_shipping, dto.no_shipping);
    set_opt!(is_shop_pickup, dto.is_shop_pickup);
    set_opt!(is_logistics, dto.is_logistics);
    set_opt!(is_shop_delivery, dto.is_shop_delivery);
    set_some!(shop_pickup_tpl_id, dto.shop_pickup_tpl_id);
    set_some!(reservation_tpl_id, dto.reservation_tpl_id);
    set_some!(gift_card_groups_id, dto.gift_card_groups_id);
    set_some!(product_unit, dto.product_unit);
    set_some!(attributes_tpl_id, dto.attributes_tpl_id);
    set_opt!(delivery_service_fee_type, dto.delivery_service_fee_type);
    set_opt!(delivery_service_fee_value, dto.delivery_service_fee_value);
    set_opt!(server_service_fee_type, dto.server_service_fee_type);
    set_opt!(server_service_fee_value, dto.server_service_fee_value);

    // 布尔入参 → 0/1
    if let Some(v) = dto.is_promote {
        product.is_promote = i32::from(v);
    }
    if let Some(v) = dto.is_promote_activity {
        product.is_promote_activity = i32::from(v);
    }

    // 名称
    if let Some(v) = &dto.product_name {
        product.product_name = v.clone();
    }

    // 商品描述：优先 \"productDescArr\"（Java `ProductDescDTO.getProductDesc`），
    // 其次直接用 \"productDesc\"
    if let Some(arr) = &dto.product_desc_arr {
        let html = desc_html_from_arr(arr);
        if !html.is_empty() {
            product.product_desc = Some(html);
        }
    } else if let Some(desc) = &dto.product_desc {
        product.product_desc = Some(desc.clone());
    }

    // 关联商品 / 服务项：Java 存 `List.toString()`（`[1, 2]`）格式
    if let Some(list) = &dto.product_related {
        product.product_related = Some(format_int_list(list));
    }
    if let Some(list) = &dto.product_service_ids {
        product.product_service_ids = Some(format_int_list(list));
    }

    // 付费内容（JSON 文本）
    if let Some(v) = &dto.paid_content {
        product.paid_content = serde_json::to_string(v).ok();
    }

    // 促销起止：Java 入参为 `yyyy-MM-dd HH:mm:ss` 字符串，库中为秒级时间戳
    if let Some(ts) = dto.promote_start_date.as_deref().and_then(parse_datetime_seconds) {
        product.promote_start_date = ts;
    }
    if let Some(ts) = dto.promote_end_date.as_deref().and_then(parse_datetime_seconds) {
        product.promote_end_date = ts;
    }

    // 主图：Java \"setImgList\" 取相册第一张
    if let Some(img) = dto.img_list.as_ref().and_then(|l| l.first()) {
        if let Some(url) = non_empty(img.pic_url.as_deref()) {
            // Java setImgList（ProductServiceImpl:2158-2173）分新增/编辑两支：
            // picOriginal 恒裸值；picLarge 两支都拼 size_800；picUrl 仅新增
            // （productId==null）拼 size_400、编辑存裸值——逐字按原版分叉，
            // 不做「编辑也派生」的口径变更（如需变更另行定版）。
            product.pic_url = if is_create {
                utils::pic_sized_400(url)
            } else {
                url.to_string()
            };
            product.pic_original = url.to_string();
            product.pic_large = utils::pic_sized_800(url);
            // Java setImgList 透传首图 thumb；图库裸行/缺失时按 OSS 200 口径再生
            product.pic_thumb =
                utils::normalize_pic_thumb(url, img.pic_thumb.as_deref().unwrap_or(""));
        }
    }

    if is_create {
        // 以下默认值取自 `java/database/pure.sql` 的 \"product\" DDL，
        // 因为仓储层是全列 INSERT，必须显式补齐
        if dto.product_status.is_none() {
            product.product_status = 1;
        }
        if dto.check_status.is_none() {
            product.check_status = 1;
        }
        if dto.product_type.is_none() {
            product.product_type = Some(1);
        }
        if dto.delivery_mode.is_none() {
            product.delivery_mode = 1;
        }
        if dto.sort_order.is_none() {
            product.sort_order = 100;
        }
        if dto.store_sort_order.is_none() {
            product.store_sort_order = 100;
        }
        if dto.is_logistics.is_none() {
            product.is_logistics = 1;
        }
        if dto.is_support_cod.is_none() {
            product.is_support_cod = 1;
        }
        if dto.brand_id.is_none() {
            product.brand_id = 0;
        }
    }
}

/// 批量修改单行覆盖（对应 Java `ProductBatchEditDTO.buildProducts()`；
/// 后者未使用 \"costPrice\"，此处同样忽略）。
fn apply_batch_item(product: &mut Product, item: &nextrade_core::models::catalog::product_manage::ProductBatchEditItem) {
    if let Some(v) = &item.product_name {
        product.product_name = v.clone();
    }
    if let Some(v) = item.category_id {
        product.category_id = v;
    }
    if let Some(v) = item.brand_id {
        product.brand_id = v;
    }
    if let Some(v) = non_empty(item.product_sn.as_deref()) {
        product.product_sn = v.to_owned();
    }
    if let Some(v) = &item.product_tsn {
        product.product_tsn = Some(v.clone());
    }
    if let Some(v) = item.product_price {
        product.product_price = v;
    }
    if let Some(v) = item.market_price {
        product.market_price = v;
    }
    if let Some(v) = item.shipping_tpl_id {
        product.shipping_tpl_id = i32::try_from(v).unwrap_or(product.shipping_tpl_id);
    }
    if let Some(v) = item.free_shipping {
        product.free_shipping = v;
    }
    if let Some(v) = item.is_new {
        product.is_new = v;
    }
    if let Some(v) = item.is_best {
        product.is_best = v;
    }
    if let Some(v) = item.is_hot {
        product.is_hot = v;
    }
    if let Some(v) = item.sort_order {
        product.sort_order = v;
    }
    if let Some(v) = item.product_status {
        product.product_status = v;
    }
    if let Some(ids) = &item.product_service_ids {
        if !ids.is_empty() {
            product.product_service_ids = Some(format_int_list(ids));
        }
    }
}

/// `[1, 2, 3]` 文本（与 Java `List.toString()` 等价）。
fn format_int_list(list: &[i32]) -> String {
    let body = list
        .iter()
        .map(i32::to_string)
        .collect::<Vec<_>>()
        .join(", ");
    format!("[{body}]")
}

/// `yyyy-MM-dd HH:mm:ss` / `yyyy-MM-dd` → 秒级时间戳。
fn parse_datetime_seconds(raw: &str) -> Option<i32> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let formats = ["%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d"];
    for fmt in formats {
        if let Ok(dt) = chrono::NaiveDateTime::parse_from_str(trimmed, fmt) {
            return i32::try_from(dt.and_utc().timestamp()).ok();
        }
        if let Ok(d) = chrono::NaiveDate::parse_from_str(trimmed, fmt) {
            return i32::try_from(d.and_hms_opt(0, 0, 0)?.and_utc().timestamp()).ok();
        }
    }
    trimmed.parse::<i32>().ok()
}

// ————————————————————— 批发价展示回填 —————————————————————

/// 详情页批发价展示回填：买家等级 → 阶梯 JSON + 定价模式。
///
/// 非批发商 / 总开关关 / 无可用价格行 → `(None, None)`。
/// 阶梯条目键名与前端容错口径对齐（PC 详情读 `minNum` / `price` 等
/// 多键名；价格门控测试锁定 `price` / `wholesalePrice` 为遮罩键、
/// `minQty` 不遮罩），价格以字符串下发（与门控测试载荷同形）。
///
/// `wholesale_price_mode` 我方口径（该字段原版 DTO 语义无从考证、
/// 现网无消费方）：生效阶梯含等级专属行 → `2`（等级价），
/// 仅通用阶梯 → `1`（阶梯价）。
async fn wholesale_detail_display(
    repos: &Arc<Repositories>,
    user_id: i32,
    product_id: i32,
    shop_id: i32,
    retail_price: Decimal,
) -> Result<(Option<serde_json::Value>, Option<i32>)> {
    let svc = crate::wholesale::wholesale_client::WholesaleClientService::new(repos.clone());
    let Some(grade_id) = svc.buyer_grade_id(user_id).await? else {
        return Ok((None, None));
    };
    let map = svc
        .display_tiers(&[(product_id, shop_id, retail_price)], grade_id)
        .await?;
    let Some(tiers) = map.get(&product_id) else {
        return Ok((None, None));
    };
    let mode = if tiers.iter().any(|t| t.grade_id > 0) {
        2
    } else {
        1
    };
    let list: Vec<serde_json::Value> = tiers
        .iter()
        .map(|t| {
            serde_json::json!({
                "minQty": t.min_qty,
                "minNum": t.min_qty,
                "tierMinQty": t.min_qty,
                "price": t.price.to_string(),
                "wholesalePrice": t.price.to_string(),
                "gradeId": t.grade_id,
                "priceMode": t.price_mode,
            })
        })
        .collect();
    Ok((Some(serde_json::Value::Array(list)), Some(mode)))
}

// ————————————————————— 实体 → VO —————————————————————

fn fill_product_shops(items: &mut [ProductListItemVO], titles: Vec<(i32, String)>) {
    let shops: HashMap<_, _> = titles
        .into_iter()
        .filter(|(id, title)| *id > 0 && !title.trim().is_empty())
        .map(|(id, title)| (id, serde_json::json!({ "shopId": id, "shopTitle": title.trim() })))
        .collect();
    for item in items {
        item.shop = shops.get(&item.shop_id).cloned();
    }
}

/// 商品实体 + 规格 → 列表项（对应 Java \"ProductListResDTO\"）。
fn to_list_item(
    p: &Product,
    skus: &[ProductSku],
    sale: Option<&ProductSaleState>,
) -> ProductListItemVO {
    let sku_vo: Vec<ProductSkuVO> = skus.iter().map(to_sku_vo).collect();
    ProductListItemVO {
        is_dish: p.is_dish,
        card_promotion: None,
        category_id: p.category_id,
        brand_id: p.brand_id,
        product_tsn: p.product_tsn.clone(),
        market_price: p.market_price,
        shipping_tpl_id: i64::from(p.shipping_tpl_id),
        free_shipping: p.free_shipping,
        product_id: p.product_id,
        pic_url: p.pic_url.clone(),
        pic_large: p.pic_large.clone(),
        pic_thumb: p.pic_thumb.clone(),
        product_brief: p.product_brief.clone(),
        product_name: p.product_name.clone(),
        check_status: p.check_status,
        check_reason: p.check_reason.clone(),
        shop_id: p.shop_id,
        suppliers_id: p.suppliers_id,
        product_type: p.product_type,
        sale_mode: p.sale_mode,
        product_sale_mode: i32::from(p.sale_mode > 0),
        product_service_ids: parse_id_json_lossy(p.product_service_ids.as_deref().unwrap_or("")),
        product_sn: p.product_sn.clone(),
        product_price: p.product_price,
        product_status: p.product_status,
        sale_status: sale.map_or(1, |s| s.sale_status),
        manual_sale_status: sale.map_or(1, |s| s.manual_sale_status),
        sale_ban_time: sale.map_or(0, |s| s.sale_ban_time),
        sale_recover_time: sale.map_or(0, |s| s.sale_recover_time),
        sale_reason: sale.and_then(|s| s.sale_reason.clone()),
        is_best: p.is_best,
        is_new: p.is_new,
        is_hot: p.is_hot,
        product_stock: p.product_stock,
        sort_order: p.sort_order,
        sku_count: i32::try_from(sku_vo.len()).unwrap_or(i32::MAX),
        product_sku: sku_vo,
        shop: None, // admin_list 按页批量回填
        // —— 以下字段依赖营销/周期购/O2O 域，本切片未迁移；
        // firstWholesalePrice 例外：由 admin_list 在构造后按平台通用
        // 口径回填（见 admin_list 的批发首价回填段）——
        distance: None,
        price: None,
        is_time_discount: None,
        vendor_product_id: p.vendor_product_id,
        org_product_price: None,
        is_seckill: None,
        is_groupon: None,
        is_need_re_import_vendor_product: p.is_need_re_import_vendor_product,
        attributes_tpl_id: p.attributes_tpl_id,
        limit_number: p.limit_number,
        min_buy_count: p.min_buy_count,
        sale_channel: p.sale_channel,
        is_weighing: p.is_weighing,
        weigh_unit_grams: p.weigh_unit_grams,
        delivery_mode: p.delivery_mode,
        group_type: None,
        is_cycle_product: None,
        cycle_price: None,
        cycle_original_price: None,
        cycle_period_name: None,
        virtual_sales: p.virtual_sales,
        delivery_type: None,
        is_card_product: None,
        redeem_total_times: None,
        effective_type_desc: None,
        validity_desc: None,
        unit_price: None,
        first_wholesale_price: None,
        wholesale_card_moq: None,
        wholesale_moq_dimension: None,
        wholesale_multiple: None,
    }
}

/// 商品实体 + 子表 → 管理端详情（对应 Java \"ProductDetailDTO\"）。
fn to_admin_detail(
    p: &Product,
    skus: &[ProductSku],
    gallery: &[ProductGallery],
    videos: &[ProductVideo],
    attrs: &[ProductAttributes],
    article_ids: &[i32],
) -> AdminProductDetailVO {
    let sku_vo: Vec<ProductSkuVO> = skus.iter().map(to_sku_vo).collect();
    let attr_list = group_attributes(attrs);
    let sku_type = resolve_sku_type(&attr_list, sku_vo.len());
    AdminProductDetailVO {
        is_dish: p.is_dish,
        kitchen_batch: p.kitchen_batch,
        product_id: p.product_id,
        product_name: p.product_name.clone(),
        seo_identification: p.seo_identification.clone(),
        seo_title: p.seo_title.clone(),
        seo_description: p.seo_description.clone(),
        product_sn: p.product_sn.clone(),
        product_tsn: p.product_tsn.clone(),
        product_stock: p.product_stock,
        product_price: p.product_price,
        market_price: p.market_price,
        cost_price: p.cost_price,
        is_inquiry: p.is_inquiry,
        shipping_tpl_id: i64::from(p.shipping_tpl_id),
        product_status: p.product_status,
        product_type: p.product_type,
        sale_mode: p.sale_mode,
        product_sale_mode: i32::from(p.sale_mode > 0),
        presale_info: None,
        category_id: p.category_id,
        brand_id: p.brand_id,
        shop_id: p.shop_id,
        keywords: p.keywords.clone(),
        shop_category_id: p.shop_category_id,
        check_status: p.check_status,
        check_reason: p.check_reason.clone(),
        // Java 在返回前已把 clickCount +1
        click_count: p.click_count + 1,
        product_weight: p.product_weight,
        product_volume: p.product_volume,
        is_promote: p.is_promote,
        is_promote_activity: p.is_promote_activity,
        promote_price: p.promote_price,
        promote_start_date: p.promote_start_date,
        promote_end_date: p.promote_end_date,
        seckill_max_num: p.seckill_max_num,
        product_brief: p.product_brief.clone(),
        product_desc: p.product_desc.clone(),
        pic_url: p.pic_url.clone(),
        pic_thumb: p.pic_thumb.clone(),
        pic_original: p.pic_original.clone(),
        pic_large: p.pic_large.clone(),
        product_service_ids: parse_id_json_lossy(p.product_service_ids.as_deref().unwrap_or("")),
        free_shipping: p.free_shipping,
        integral: p.integral,
        add_time: i64::from(p.add_time),
        sort_order: p.sort_order,
        store_sort_order: p.store_sort_order,
        is_delete: p.is_delete,
        is_best: p.is_best,
        is_new: p.is_new,
        is_hot: p.is_hot,
        last_update: p.last_update,
        remark: p.remark.clone(),
        give_integral: p.give_integral,
        rank_integral: p.rank_integral,
        suppliers_id: p.suppliers_id,
        supplier_ids: p.supplier_ids.clone(),
        transparent_pic_url: p.transparent_pic_url.clone(),
        virtual_sales: p.virtual_sales,
        limit_number: p.limit_number,
        min_buy_count: p.min_buy_count,
        sale_channel: p.sale_channel,
        is_weighing: p.is_weighing,
        weigh_unit_grams: p.weigh_unit_grams,
        product_care: p.product_care.clone(),
        product_related: parse_id_json_lossy(p.product_related.as_deref().unwrap_or("")),
        is_support_return: p.is_support_return,
        is_support_cod: p.is_support_cod,
        product_video: p.product_video.clone(),
        prepay_price: p.prepay_price,
        product_desc_arr: desc_arr_from_html(p.product_desc.as_deref().unwrap_or("")),
        img_list: gallery.iter().map(to_gallery_vo).collect(),
        product_video_info: videos.iter().map(to_video_vo).collect(),
        product_article_list: article_ids.to_vec(),
        attr_list,
        sku_count: i32::try_from(sku_vo.len()).unwrap_or(i32::MAX),
        product_list: sku_vo,
        sku_type,
        card_group_id: p.card_group_id,
        virtual_sample: p.virtual_sample.clone(),
        paid_content: p
            .paid_content
            .as_deref()
            .and_then(|raw| serde_json::from_str(raw).ok()),
        no_shipping: p.no_shipping,
        fixed_shipping_type: p.fixed_shipping_type,
        fixed_shipping_fee: p.fixed_shipping_fee,
        is_shop_pickup: p.is_shop_pickup,
        shop_pickup_tpl: None,
        vendor_product_id: p.vendor_product_id,
        vendor_id: p.vendor_id,
        is_logistics: p.is_logistics,
        is_shop_delivery: p.is_shop_delivery,
        reservation_tpl_id: p.reservation_tpl_id,
        reservation_times: Vec::new(),
        gift_card_groups_id: p.gift_card_groups_id,
        product_unit: p.product_unit.clone(),
        attributes_tpl_id: p.attributes_tpl_id,
        auto_online_time: None,
        auto_offline_time: None,
        auto_online_task_id: None,
        auto_offline_task_id: None,
        auto_online_task_status: None,
        auto_offline_task_status: None,
        auto_task_error_msg: None,
        timed_off_shelf: 0,
        delivery_mode: p.delivery_mode,
        delivery_service_fee_enabled: None,
        server_service_fee_enabled: None,
        store_assign_delivery_service_fee: None,
        store_assign_server_service_fee: None,
        delivery_fee_editable: None,
        server_fee_editable: None,
        platform_delivery_service_fee_type: Some(p.delivery_service_fee_type),
        platform_delivery_service_fee_value: Some(p.delivery_service_fee_value),
        platform_server_service_fee_type: Some(p.server_service_fee_type),
        platform_server_service_fee_value: Some(p.server_service_fee_value),
        store_delivery_service_fee_type: None,
        store_delivery_service_fee_value: None,
        store_server_service_fee_type: None,
        store_server_service_fee_value: None,
    }
}

/// 默认规格的预选 token（Java `checkedValue` 口径：`sku_data` 的
/// `{name, value}` 逐项展开为 `name:value`；数据缺失 / 非法 JSON 时为空）。
fn sku_checked_tokens(s: &ProductSku) -> Vec<String> {
    let Some(raw) = s.sku_data.as_deref() else {
        return Vec::new();
    };
    let Ok(serde_json::Value::Array(items)) = serde_json::from_str::<serde_json::Value>(raw)
    else {
        return Vec::new();
    };
    items
        .iter()
        .filter_map(|item| {
            let name = item.get("name")?.as_str()?;
            let value = item.get("value")?.as_str()?;
            if name.is_empty() || value.is_empty() {
                None
            } else {
                Some(format!("{name}:{value}"))
            }
        })
        .collect()
}

/// 规格实体 → VO。
fn to_sku_vo(s: &ProductSku) -> ProductSkuVO {
    ProductSkuVO {
        sku_id: s.sku_id,
        product_id: s.product_id,
        sku_value: s.sku_value.clone(),
        sku_data: s
            .sku_data
            .as_deref()
            .and_then(|raw| serde_json::from_str(raw).ok()),
        sku_sn: s.sku_sn.clone(),
        sku_stock: s.sku_stock.unwrap_or(0),
        sku_tsn: s.sku_tsn.clone(),
        sku_weight: s.sku_weight,
        sku_volume: s.sku_volume,
        sku_price: s.sku_price,
        is_inquiry: s.is_inquiry,
        is_default: s.is_default,
        card_group_id: s.card_group_id,
        gift_card_groups_id: s.gift_card_groups_id,
        is_enabled: s.is_enabled,
        market_price: s.market_price,
        cost_price: s.cost_price,
        delivery_service_fee_type: s.delivery_service_fee_type,
        delivery_service_fee_value: s.delivery_service_fee_value,
        server_service_fee_type: s.server_service_fee_type,
        server_service_fee_value: s.server_service_fee_value,
        vendor_product_sku_id: s.vendor_product_sku_id,
    }
}

/// 入参 SKU → 实体（\"db\" 为 \"Some\" 时按「入参非空覆盖库值」合并）。
fn build_sku_from_dto(
    item: &ProductSkuSaveDTO,
    product_id: i32,
    db: Option<&ProductSku>,
) -> Result<ProductSku> {
    let base = db.cloned().unwrap_or_default();
    Ok(ProductSku {
        sku_id: item.sku_id.unwrap_or(base.sku_id),
        product_id,
        sku_value: item
            .sku_value
            .clone()
            .unwrap_or_else(|| base.sku_value.clone()),
        sku_data: item
            .sku_data
            .as_ref()
            .map(|v| serde_json::to_string(v).unwrap_or_default())
            .or_else(|| base.sku_data.clone()),
        sku_sn: item.sku_sn.clone().or_else(|| base.sku_sn.clone()),
        sku_stock: item.sku_stock.or(base.sku_stock),
        sku_tsn: item.sku_tsn.clone().or_else(|| base.sku_tsn.clone()),
        sku_price: item.sku_price.or(base.sku_price),
        // 询价开关归一化为 0/1；不传保持库中原值
        is_inquiry: item
            .is_inquiry
            .map(|v| i32::from(v != 0))
            .unwrap_or(base.is_inquiry),
        // 默认规格标志归一化为 0/1；不传保持库中原值（互斥清零在 sync_skus 收尾）
        is_default: item
            .is_default
            .map(|v| i32::from(v != 0))
            .unwrap_or(base.is_default),
        // SKU 级卡券组：负数归零；不传保持库中原值（0 = 回落商品级）
        card_group_id: item
            .card_group_id
            .map(|v| v.max(0))
            .unwrap_or(base.card_group_id),
        gift_card_groups_id: item.gift_card_groups_id.unwrap_or(base.gift_card_groups_id),
        sku_weight: item.sku_weight.or(base.sku_weight),
        sku_volume: item.sku_volume.or(base.sku_volume),
        is_enabled: normalize_sku_enabled(item.is_enabled)?,
        market_price: item.market_price.or(base.market_price),
        cost_price: item.cost_price.or(base.cost_price),
        delivery_service_fee_type: item
            .delivery_service_fee_type
            .unwrap_or(base.delivery_service_fee_type),
        delivery_service_fee_value: item
            .delivery_service_fee_value
            .unwrap_or(base.delivery_service_fee_value),
        server_service_fee_type: item
            .server_service_fee_type
            .unwrap_or(base.server_service_fee_type),
        server_service_fee_value: item
            .server_service_fee_value
            .unwrap_or(base.server_service_fee_value),
        vendor_product_sku_id: item.vendor_product_sku_id.or(base.vendor_product_sku_id),
    })
}

/// 相册实体 → VO。
fn to_gallery_vo(g: &ProductGallery) -> ProductGalleryVO {
    ProductGalleryVO {
        pic_id: g.pic_id,
        product_id: g.product_id,
        pic_url: g.pic_url.clone(),
        pic_desc: g.pic_desc.clone(),
        pic_thumb: g.pic_thumb.clone(),
        pic_original: g.pic_original.clone(),
        pic_large: g.pic_large.clone(),
        sort_order: g.sort_order,
        shop_id: g.shop_id,
    }
}

/// 视频实体 → VO。
fn to_video_vo(v: &ProductVideo) -> ProductVideoVO {
    ProductVideoVO {
        id: Some(v.id),
        video_id: Some(v.video_id),
        product_id: Some(v.product_id),
        video_url: Some(v.video_url.clone()),
        video_cover: Some(v.video_cover.clone()),
        format: Some(v.format.clone()),
    }
}

/// 商品服务实体 → VO。
fn to_services_vo(s: &nextrade_core::entities::ProductServices) -> ServicesVO {
    ServicesVO {
        product_service_id: s.product_service_id,
        product_service_name: s.product_service_name.clone(),
        product_service_desc: s.product_service_desc.clone(),
        ico_img: s.ico_img.clone(),
        sort_order: s.sort_order,
        default_on: s.default_on,
        shop_id: s.shop_id,
    }
}

/// 分类实体 → 下拉项。
/// 条码查询命中商品 → 前端摘要（摄像头扫码用）。
fn barcode_product_vo(p: &Product) -> BarcodeProductVO {
    BarcodeProductVO {
        product_id: p.product_id,
        product_name: p.product_name.clone(),
        product_sn: p.product_sn.clone(),
        product_tsn: p.product_tsn.clone(),
        product_price: p.product_price,
        product_stock: p.product_stock,
        product_status: p.product_status,
        shop_id: p.shop_id,
    }
}

/// 条码查询命中规格 → 前端摘要（摄像头扫码用）。
fn barcode_sku_vo(s: &ProductSku) -> BarcodeSkuVO {
    BarcodeSkuVO {
        sku_id: s.sku_id,
        product_id: s.product_id,
        sku_value: s.sku_value.clone(),
        sku_sn: s.sku_sn.clone(),
        sku_tsn: s.sku_tsn.clone(),
        sku_price: s.sku_price,
        sku_stock: s.sku_stock,
        is_enabled: s.is_enabled,
    }
}

fn to_category_option(c: &Category) -> CategoryOptionVO {
    CategoryOptionVO {
        category_id: c.category_id,
        category_name: c.category_name.clone(),
        parent_id: c.parent_id,
        sort_order: c.sort_order,
        is_show: c.is_show,
    }
}

/// 品牌实体 → 下拉项。
fn to_brand_option(b: &Brand) -> BrandOptionVO {
    BrandOptionVO {
        brand_id: b.brand_id,
        brand_name: b.brand_name.clone(),
        brand_logo: b.brand_logo.clone(),
        first_word: b.first_word.clone(),
        sort_order: b.sort_order,
        is_show: b.is_show,
    }
}

/// 已购标志派生（对应 Java `ProductServiceImpl#isBuy`）：仅当存在有效
/// 登录身份（user_id > 0）且查到已支付订单时为 1；匿名恒 0（匿名不查库，
/// `paid_exists` 传 false，此处再兜底一道，保证身份缺失永不判已购）。
fn resolve_is_buy(user_id: Option<i32>, paid_exists: bool) -> i32 {
    match user_id {
        Some(uid) if uid > 0 && paid_exists => 1,
        _ => 0,
    }
}

/// 付费内容下发门（对应 Java `isBuy` 内 `isBuy == 0 → setPaidContent("")`）：
/// 已购下发解析后的全文，未购/匿名置空——公开详情接口不得泄露付费全文。
fn apply_buy_gate(
    is_buy: i32,
    paid_content: Option<serde_json::Value>,
) -> Option<serde_json::Value> {
    if is_buy == 1 {
        paid_content
    } else {
        None
    }
}

/// 只展示与当前销售模式一致的启用规则，金额复用下单时的计算。
fn client_presale_info(
    rule: &nextrade_core::entities::ProductPresale,
    mode: i32,
    price: Decimal,
) -> Option<serde_json::Value> {
    if rule.status != 1 || rule.sale_mode != mode || !matches!(mode, 1 | 2) {
        return None;
    }
    let deposit = if mode == 2 {
        nextrade_core::models::trade::check::calc_deposit(
            price, rule.deposit_type, rule.deposit_ratio, rule.deposit_fixed_amount, rule.is_round_down,
        )
    } else {
        Decimal::ZERO
    };
    let date = |time: Option<i32>, fmt: &str| {
        time.filter(|t| *t > 0)
            .map(|t| nextrade_core::time::format_epoch_seconds_with(i64::from(t), fmt))
            .unwrap_or_default()
    };
    Some(serde_json::json!({
        "presaleId": rule.presale_id,
        "productId": rule.product_id,
        "saleMode": mode,
        "status": rule.status,
        "depositStartTime": rule.deposit_start_time,
        "depositEndTime": rule.deposit_end_time,
        "depositType": rule.deposit_type,
        "depositAmount": deposit,
        "isRoundDown": rule.is_round_down,
        "finalPaymentType": rule.final_payment_type,
        "finalPaymentRelativeDays": rule.final_payment_relative_days,
        "finalPaymentDurationDays": rule.final_payment_duration_days,
        "finalPaymentDurationHours": rule.final_payment_duration_hours,
        "finalPaymentStartTime": date(rule.final_payment_start_time, "%Y-%m-%d %H:%M"),
        "finalPaymentEndTime": date(rule.final_payment_end_time, "%Y-%m-%d %H:%M"),
        "deliveryType": rule.delivery_type,
        "restockMode": rule.restock_mode,
        "restockLimit": rule.restock_limit,
        "deliveryRelativeDays": rule.delivery_relative_days,
        "deliveryRelativeHours": rule.delivery_relative_hours,
        "deliveryDate": date(rule.delivery_date, "%Y-%m-%d"),
    }))
}

/// 商品实体 → 前台详情主体（对应 Java `ProductInfoDTO` 的可迁移部分）。
fn to_client_info(p: &Product, inquiry: &InquirySummary) -> ClientProductInfoVO {
    // 虚拟类商品不管理库存，库里常为 0；原版前端用 productStock > 0 判断售罄。
    let product_stock = if p.is_virtual_product() {
        999_999
    } else {
        p.product_stock
    };
    ClientProductInfoVO {
        product_id: p.product_id,
        product_name: p.product_name.clone(),
        product_sn: p.product_sn.clone(),
        product_tsn: p.product_tsn.clone(),
        seo_identification: p.seo_identification.clone(),
        product_stock,
        product_price: p.product_price,
        market_price: p.market_price,
        cost_price: p.cost_price,
        is_inquiry: inquiry.is_inquiry,
        inquiry_state: inquiry.state.to_string(),
        min_priced_price: inquiry.min_priced_price,
        product_brief: p.product_brief.clone(),
        product_desc: p.product_desc.clone(),
        pic_url: p.pic_url.clone(),
        pic_thumb: p.pic_thumb.clone(),
        pic_original: p.pic_original.clone(),
        pic_large: p.pic_large.clone(),
        keywords: p.keywords.clone(),
        category_id: p.category_id,
        brand_id: p.brand_id,
        shop_id: p.shop_id,
        product_status: p.product_status,
        product_type: p.product_type,
        sale_mode: p.sale_mode,
        product_sale_mode: i32::from(p.sale_mode > 0),
        delivery_mode: p.delivery_mode,
        free_shipping: p.free_shipping,
        fixed_shipping_type: p.fixed_shipping_type,
        fixed_shipping_fee: p.fixed_shipping_fee,
        no_shipping: p.no_shipping,
        is_logistics: p.is_logistics,
        is_shop_delivery: p.is_shop_delivery,
        is_shop_pickup: p.is_shop_pickup,
        integral: p.integral,
        give_integral: p.give_integral,
        rank_integral: p.rank_integral,
        virtual_sales: p.virtual_sales,
        limit_number: p.limit_number,
        min_buy_count: p.min_buy_count,
        sale_channel: p.sale_channel,
        is_weighing: p.is_weighing,
        weigh_unit_grams: p.weigh_unit_grams,
        product_weight: p.product_weight,
        product_volume: p.product_volume,
        product_unit: p.product_unit.clone(),
        product_care: p.product_care.clone(),
        product_service_ids: parse_id_json_lossy(p.product_service_ids.as_deref().unwrap_or("")),
        is_support_return: p.is_support_return,
        is_support_cod: p.is_support_cod,
        is_best: p.is_best,
        is_new: p.is_new,
        is_hot: p.is_hot,
        add_time: p.add_time,
        click_count: p.click_count,
        is_delete: p.is_delete,
        card_group_id: p.card_group_id,
        virtual_sample: p.virtual_sample.clone(),
        paid_content: p
            .paid_content
            .as_deref()
            .and_then(|raw| serde_json::from_str(raw).ok()),
        // 由 client_detail 按当前登录用户计算后回填（对应 Java isBuy）
        is_buy: 0,
        // 由 client_detail 在 is_buy = 1 时回填（文件型交付，我方新增）
        delivery_files: Vec::new(),
        prepay_price: p.prepay_price,
        card_product: None,
        presale_info: None,
        sale_mode_text: None,
        is_distribution: None,
    }
}

#[derive(Debug, Clone, Default)]
struct ParsedRowData {
    product_sn: String,
    product_name: String,
    pic_url: String,
    category_name: String,
    product_status: String,
    spec_name: String,
    sku_sn: String,
    sku_tsn: String,
    product_price: String,
    product_stock: String,
    market_price: String,
    product_tsn: String,
    keywords: String,
    product_brief: String,
    cost_price: String,
}

fn resolve_cat_id(categories: &[Category], raw_name: &str) -> i32 {
    let name = raw_name.trim();
    if name.is_empty() {
        return 0;
    }
    // 1. 精确匹配分类名称
    if let Some(cat) = categories.iter().find(|c| c.category_name.trim() == name) {
        return cat.category_id;
    }
    // 2. 匹配路径末级分类，例如 "服装 > 女装 > 上衣" 或 "服装/女装/上衣"
    let leaf_name = name.split(['>', '/', '\\']).last().unwrap_or("").trim();
    if !leaf_name.is_empty() {
        if let Some(cat) = categories.iter().find(|c| c.category_name.trim() == leaf_name) {
            return cat.category_id;
        }
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;
    use rust_decimal::prelude::FromPrimitive;
    use std::str::FromStr;

    #[test]
    fn product_shops_match_by_id_and_skip_platform_or_missing_titles() {
        let mut items = [7, 0, 3, 7, 9].map(|shop_id| ProductListItemVO {
            shop_id,
            ..Default::default()
        });
        fill_product_shops(
            &mut items,
            vec![(0, "平台".into()), (3, " ".into()), (7, " 春日茶铺 ".into())],
        );
        let shop = serde_json::json!({ "shopId": 7, "shopTitle": "春日茶铺" });
        assert_eq!(items[0].shop.as_ref(), Some(&shop));
        assert_eq!(items[3].shop, items[0].shop);
        assert!(items[1].shop.is_none() && items[2].shop.is_none() && items[4].shop.is_none());
    }

    fn sku_save(id: Option<i32>, enabled: Option<i32>, stock: i32, price: &str) -> ProductSkuSaveDTO {
        ProductSkuSaveDTO {
            sku_id: id,
            is_enabled: enabled,
            sku_stock: Some(stock),
            sku_price: Some(Decimal::from_str(price).unwrap()),
            sku_value: Some(format!("值{stock}")),
            ..Default::default()
        }
    }

    #[test]
    fn is_buy_requires_identity_and_paid_order() {
        // 已购：有登录身份且查到已支付订单 → 1
        assert_eq!(resolve_is_buy(Some(5), true), 1);
        // 未购：有身份但无已支付订单 → 0
        assert_eq!(resolve_is_buy(Some(5), false), 0);
        // 匿名：恒 0（身份缺失永不判已购，与查库结果无关）
        assert_eq!(resolve_is_buy(None, true), 0);
        assert_eq!(resolve_is_buy(None, false), 0);
        // 无效身份（<=0）同匿名
        assert_eq!(resolve_is_buy(Some(0), true), 0);
    }

    #[test]
    fn paid_content_gate_blanks_full_text_until_bought() {
        let full = serde_json::json!([{"type": "text", "html": "<p>付费全文</p>"}]);
        // 已购：全文下发
        assert_eq!(apply_buy_gate(1, Some(full.clone())), Some(full.clone()));
        // 未购：置空（公开详情接口不得泄露付费全文）
        assert_eq!(apply_buy_gate(0, Some(full.clone())), None);
        // 已购但商品本身无付费内容：保持空
        assert_eq!(apply_buy_gate(1, None), None);
    }

    #[test]
    fn descendant_category_ids_includes_self_and_children() {
        // 1 ─ 2 ─ 4 ; 1 ─ 3
        let all = vec![(1, 0), (2, 1), (3, 1), (4, 2), (9, 0)];
        let mut ids = descendant_category_ids(&all, 1);
        ids.sort_unstable();
        assert_eq!(ids, vec![1, 2, 3, 4]);
        // 叶子节点只返回自己
        assert_eq!(descendant_category_ids(&all, 4), vec![4]);
        // 未出现在表中的分类：仍按自身过滤（不放大为全表）
        assert_eq!(descendant_category_ids(&all, 7), vec![7]);
    }

    #[test]
    fn resolve_order_column_whitelists_and_falls_back() {
        assert_eq!(resolve_order_column(Some("productPrice")), "product_price");
        assert_eq!(resolve_order_column(Some("virtualSales")), "virtual_sales");
        assert_eq!(resolve_order_column(Some("product_price")), "product_price");
        // 注入尝试与未知字段一律回落主键
        assert_eq!(resolve_order_column(Some("product_price; DROP TABLE product")), "product_id");
        assert_eq!(resolve_order_column(Some("unknownField")), "product_id");
        assert_eq!(resolve_order_column(None), "product_id");
        assert_eq!(resolve_order_column(Some("  ")), "product_id");
    }

    #[test]
    fn presale_detail_uses_active_rule_and_order_amounts() {
        let mut rule = nextrade_core::entities::ProductPresale {
            status: 1, sale_mode: 2, deposit_type: Some(1), deposit_ratio: Some(20),
            delivery_type: 1, delivery_relative_days: Some(3), ..Default::default()
        };
        rule.deposit_start_time = Some(100);
        rule.deposit_end_time = Some(200);
        assert!(!rule.accepts_deposit(99));
        assert!(rule.accepts_deposit(100));
        assert!(!rule.accepts_deposit(200));
        let price = Decimal::from(959);
        let info = client_presale_info(&rule, 2, price).unwrap();
        assert_eq!(serde_json::from_value::<Decimal>(info["depositAmount"].clone()).unwrap(), Decimal::new(1918, 1));
        assert_eq!(info["deliveryRelativeDays"], 3);
        assert!(client_presale_info(&rule, 1, price).is_none());
        rule.sale_mode = 1;
        assert_eq!(client_presale_info(&rule, 1, price).unwrap()["depositAmount"], serde_json::json!(Decimal::ZERO));
        rule.status = 0;
        assert!(client_presale_info(&rule, 1, price).is_none());
    }

    #[test]
    fn sku_enabled_normalization_matches_java() {
        assert_eq!(normalize_sku_enabled(None).unwrap(), 1);
        assert_eq!(normalize_sku_enabled(Some(0)).unwrap(), 0);
        assert_eq!(normalize_sku_enabled(Some(1)).unwrap(), 1);
        let err = normalize_sku_enabled(Some(2)).unwrap_err();
        assert!(matches!(err, Error::Biz { msg, .. } if msg == ERR_SKU_STATUS));
    }

    #[test]
    fn sku_list_requires_at_least_one_enabled() {
        // 全禁用 → 报错
        let list = vec![sku_save(Some(1), Some(0), 1, "1.00")];
        let err = validate_sku_list(&list).unwrap_err();
        assert!(matches!(err, Error::Biz { msg, .. } if msg == ERR_SKU_AT_LEAST_ONE));

        // 未传 isEnabled 视为启用
        let list = vec![sku_save(None, None, 1, "1.00")];
        assert!(validate_sku_list(&list).is_ok());
    }

    #[test]
    fn enabled_sku_summary_sums_stock_and_takes_min_price() {
        let list = vec![
            sku_save(None, Some(1), 3, "9.90"),
            sku_save(None, Some(1), 2, "8.50"),
            // 禁用规格不计入
            sku_save(None, Some(0), 100, "1.00"),
        ];
        let (stock, price) = enabled_sku_summary(&list).unwrap();
        assert_eq!(stock, 5);
        assert_eq!(price, Decimal::from_str("8.50").unwrap());
    }

    #[test]
    fn enabled_sku_summary_requires_price() {
        let list = vec![ProductSkuSaveDTO {
            sku_id: None,
            is_enabled: Some(1),
            sku_stock: Some(1),
            sku_price: None,
            ..Default::default()
        }];
        let err = enabled_sku_summary(&list).unwrap_err();
        assert!(matches!(err, Error::Biz { msg, .. } if msg == ERR_PRICE_EMPTY));
    }

    #[test]
    fn card_restock_requires_bounded_capacity_and_explicit_release() {
        let mut p = Product { product_type: Some(3), sale_mode: 1, product_price: Decimal::from(100), ..Default::default() };
        let mut dto: ProductSaveDTO = serde_json::from_value(serde_json::json!({"saleMode":1,"presaleConfig":{
            "deliveryType":3,"restockMode":1,"restockLimit":30
        }})).unwrap();
        assert!(presale_settings(&p,&dto,true).is_ok());
        dto.presale_config.as_mut().unwrap().restock_mode=Some(2);
        assert!(presale_settings(&p,&dto,false).is_ok());
        dto.presale_config.as_mut().unwrap().restock_limit=Some(0);
        assert!(presale_settings(&p,&dto,false).is_err());
        dto.presale_config.as_mut().unwrap().restock_limit=Some(30);
        p.product_type=Some(1);
        assert!(presale_settings(&p,&dto,true).is_err());
    }

    #[test]
    fn presale_settings_validate_deposit_and_fulfillment() {
        let p = Product { product_type: Some(1), sale_mode: 2, product_price: Decimal::from(100), ..Default::default() };
        let mut dto: ProductSaveDTO = serde_json::from_value(serde_json::json!({"saleMode":2,"presaleConfig":{
            "deliveryType":1,"deliveryRelativeDays":2,"deliveryRelativeHours":0,
            "depositType":1,"depositRatio":20,"finalPaymentType":1,"finalPaymentRelativeDays":7,
            "finalPaymentDurationDays":3,"finalPaymentDurationHours":0
        }})).unwrap();
        assert!(presale_settings(&p, &dto, true).unwrap().is_some());
        dto.presale_config.as_mut().unwrap().deposit_ratio = Some(100);
        assert!(presale_settings(&p, &dto, false).is_err());
        assert!(presale_settings(&p, &ProductSaveDTO::default(), false).unwrap().is_none());
    }

    #[test]
    fn reservation_slots_validate_time_order_and_preserve_partial_updates() {
        let mut product = Product::default();
        product.product_type = Some(5);
        product.reservation_tpl_id = Some(3);
        let mut dto = ProductSaveDTO::default();
        assert!(reservation_slots(&product, &dto, true).is_err());
        assert!(reservation_slots(&product, &dto, false).unwrap().is_none());
        dto.reservation_times = Some(serde_json::from_value(serde_json::json!([
            {"startTime":"08:00","endTime":"10:00"},
            {"startTime":"10:00","endTime":"12:00"}
        ])).unwrap());
        assert!(reservation_slots(&product, &dto, true).is_ok());
        dto.reservation_times.as_mut().unwrap()[1].start_time = "09:30".into();
        assert!(reservation_slots(&product, &dto, false).is_err());
    }

    #[test]
    fn save_summary_single_spec_uses_input_values() {
        let dto = ProductSaveDTO {
            product_stock: Some(7),
            product_price: Some(Decimal::from_str("12.30").unwrap()),
            product_list: Some(Vec::new()),
            ..Default::default()
        };
        let (stock, price) = resolve_save_summary(&dto).unwrap();
        assert_eq!(stock, 7);
        assert_eq!(price, Decimal::from_str("12.30").unwrap());
    }

    #[test]
    fn free_shipping_follows_fixed_shipping_type() {
        // 固定运费 0 元 → 包邮
        let mut p = Product {
            fixed_shipping_type: Some(1),
            fixed_shipping_fee: Some(Decimal::ZERO),
            free_shipping: 0,
            ..Default::default()
        };
        sync_free_shipping_with_shipping_type(&mut p);
        assert_eq!(p.free_shipping, 1);

        // 固定运费 > 0 → 不包邮
        let mut p = Product {
            fixed_shipping_type: Some(1),
            fixed_shipping_fee: Some(Decimal::from_str("5.00").unwrap()),
            free_shipping: 1,
            ..Default::default()
        };
        sync_free_shipping_with_shipping_type(&mut p);
        assert_eq!(p.free_shipping, 0);

        // 运费模板(2) → 不包邮
        let mut p = Product {
            fixed_shipping_type: Some(2),
            fixed_shipping_fee: None,
            free_shipping: 1,
            ..Default::default()
        };
        sync_free_shipping_with_shipping_type(&mut p);
        assert_eq!(p.free_shipping, 0);

        // 未传运费类型 → 不动
        let mut p = Product {
            fixed_shipping_type: None,
            free_shipping: 1,
            ..Default::default()
        };
        sync_free_shipping_with_shipping_type(&mut p);
        assert_eq!(p.free_shipping, 1);
    }

    #[test]
    fn name_and_price_validation_messages() {
        assert!(matches!(
            validate_product_name(None).unwrap_err(),
            Error::Biz { msg, .. } if msg == ERR_NAME_EMPTY
        ));
        assert!(matches!(
            validate_product_name(Some("   ")).unwrap_err(),
            Error::Biz { msg, .. } if msg == ERR_NAME_EMPTY
        ));
        let long = "商".repeat(201);
        assert!(matches!(
            validate_product_name(Some(&long)).unwrap_err(),
            Error::Biz { msg, .. } if msg == ERR_NAME_TOO_LONG
        ));
        assert!(validate_product_name(Some(&"商".repeat(200))).is_ok());

        assert!(matches!(
            validate_product_price(None).unwrap_err(),
            Error::Biz { msg, .. } if msg == ERR_PRICE
        ));
        assert!(matches!(
            validate_product_price(Some(Decimal::from_str("-0.01").unwrap())).unwrap_err(),
            Error::Biz { msg, .. } if msg == ERR_PRICE
        ));
        assert!(validate_product_price(Some(Decimal::ZERO)).is_ok());
    }

    #[test]
    fn desc_html_round_trip() {
        let arr = vec![
            ProductDescVO {
                r#type: "pic".into(),
                pic: Some("a.jpg".into()),
                ..Default::default()
            },
            ProductDescVO {
                r#type: "video".into(),
                cover: Some("c.jpg".into()),
                video_url: Some("v.mp4".into()),
                ..Default::default()
            },
            ProductDescVO {
                r#type: "text".into(),
                html: Some("<p>hi</p>".into()),
                ..Default::default()
            },
        ];
        let html = desc_html_from_arr(&arr);
        assert!(html.contains("desc-pic-item"));
        assert!(html.contains("desc-video-item"));
        assert!(html.contains("<p>hi</p>"));

        let back = desc_arr_from_html(&html);
        assert_eq!(back.len(), 3);
        assert_eq!(back[0].r#type, "pic");
        assert_eq!(back[0].pic.as_deref(), Some("a.jpg"));
        assert_eq!(back[1].r#type, "video");
        assert_eq!(back[1].cover.as_deref(), Some("c.jpg"));
        assert_eq!(back[1].video_url.as_deref(), Some("v.mp4"));
        assert_eq!(back[2].r#type, "text");
    }

    #[test]
    fn desc_arr_empty_html_yields_empty() {
        assert!(desc_arr_from_html("").is_empty());
        assert!(desc_arr_from_html("  ").is_empty());
    }

    #[test]
    fn parameter_images_keep_order_without_becoming_options() {
        let rows = ["size.png", "drawing.png"].map(|url| ProductAttributes {
            attr_type: 3,
            attr_pic: Some(url.into()),
            ..Default::default()
        });
        let attrs = group_attributes(&rows);
        assert!(attrs.normal.is_empty() && attrs.spe.is_empty() && attrs.extra.is_empty());
        assert_eq!(resolve_sku_type(&attrs, 1), 1);
        assert_eq!(serde_json::to_value(attrs).unwrap()["specImages"], serde_json::json!(["size.png", "drawing.png"]));
    }

    #[test]
    fn group_attributes_splits_by_type_and_keeps_order() {
        let rows = vec![
            ProductAttributes {
                attributes_id: 1,
                product_id: 9,
                attr_type: 1,
                attr_name: "颜色".into(),
                attr_value: "红".into(),
                sort_order: Some(0),
                ..Default::default()
            },
            ProductAttributes {
                attributes_id: 2,
                product_id: 9,
                attr_type: 1,
                attr_name: "颜色".into(),
                attr_value: "蓝".into(),
                sort_order: Some(1),
                ..Default::default()
            },
            ProductAttributes {
                attributes_id: 3,
                product_id: 9,
                attr_type: 0,
                attr_name: "材质".into(),
                attr_value: "棉".into(),
                sort_order: Some(2),
                ..Default::default()
            },
            ProductAttributes {
                attributes_id: 4,
                product_id: 9,
                attr_type: 2,
                attr_name: "附赠".into(),
                attr_value: "说明书".into(),
                sort_order: Some(3),
                ..Default::default()
            },
        ];
        let attrs = group_attributes(&rows);
        assert_eq!(attrs.spe.len(), 1);
        assert_eq!(attrs.spe[0].attr_name, "颜色");
        assert_eq!(attrs.spe[0].attr_list.len(), 2);
        assert_eq!(attrs.spe[0].attr_list[1].attr_value, "蓝");
        assert_eq!(attrs.normal.len(), 1);
        assert_eq!(attrs.extra.len(), 1);

        // 有规格属性 → 多规格
        assert_eq!(resolve_sku_type(&attrs, 2), 2);
        // 无规格属性且仅 1 条 SKU → 统一规格
        let empty = ProductAttrsVO::default();
        assert_eq!(resolve_sku_type(&empty, 1), 1);
        // 无规格属性但 SKU 多于 1 条 → 多规格
        assert_eq!(resolve_sku_type(&empty, 2), 2);
    }

    #[test]
    fn parse_id_json_accepts_java_list_to_string() {
        // Java `List.toString()` 结果
        assert_eq!(parse_id_json_lossy("[3, 1, 2]"), vec![3, 1, 2]);
        assert_eq!(parse_id_json_lossy("[1,2]"), vec![1, 2]);
        assert_eq!(parse_id_json_lossy("1,2,3"), vec![1, 2, 3]);
        assert_eq!(parse_id_json_lossy("5"), vec![5]);
        assert!(parse_id_json_lossy("").is_empty());
        assert!(parse_id_json_lossy("abc").is_empty());
    }

    #[test]
    fn format_int_list_matches_java_to_string() {
        assert_eq!(format_int_list(&[1, 2, 3]), "[1, 2, 3]");
        assert_eq!(format_int_list(&[7]), "[7]");
    }

    #[test]
    fn summary_from_entities_ignores_disabled() {
        let skus = vec![
            ProductSku {
                sku_id: 1,
                is_enabled: 1,
                sku_stock: Some(4),
                sku_price: Some(Decimal::from_str("6.60").unwrap()),
                ..Default::default()
            },
            ProductSku {
                sku_id: 2,
                is_enabled: 1,
                sku_stock: Some(1),
                sku_price: Some(Decimal::from_str("5.50").unwrap()),
                ..Default::default()
            },
            ProductSku {
                sku_id: 3,
                is_enabled: 0,
                sku_stock: Some(999),
                sku_price: Some(Decimal::from_str("0.10").unwrap()),
                ..Default::default()
            },
        ];
        let (stock, price) = summary_from_entities(&skus).unwrap();
        assert_eq!(stock, 5);
        assert_eq!(price, Decimal::from_str("5.50").unwrap());

        // 全部禁用 → 不更新商品汇总
        let disabled = vec![ProductSku {
            sku_id: 3,
            is_enabled: 0,
            sku_stock: Some(1),
            sku_price: Some(Decimal::from_str("1.00").unwrap()),
            ..Default::default()
        }];
        assert!(summary_from_entities(&disabled).is_none());
    }

    #[test]
    fn percent_encode_handles_chinese_and_space() {
        // Java: URLEncoder.encode("商品导入模板.xlsx").replace("+","%20")
        let encoded = percent_encode_utf8(DOWNLOAD_NAME_MERCHANT);
        assert!(encoded.ends_with(".xlsx"));
        assert!(encoded.starts_with("%E5%95%86"));
        assert!(!encoded.contains('+'));
        assert_eq!(percent_encode_utf8("a b"), "a%20b");
    }

    #[test]
    fn parse_datetime_seconds_supports_java_formats() {
        // 2024-01-02 03:04:05 UTC
        let ts = parse_datetime_seconds("2024-01-02 03:04:05").unwrap();
        assert_eq!(ts, 1_704_164_645);
        // 纯时间戳原样通过
        assert_eq!(parse_datetime_seconds("1704164645"), Some(1_704_164_645));
        assert_eq!(parse_datetime_seconds(""), None);
    }

    #[test]
    fn apply_dto_fills_ddl_defaults_on_create() {
        let dto = ProductSaveDTO {
            product_name: Some("测试".into()),
            product_price: Some(Decimal::from_str("1.00").unwrap()),
            ..Default::default()
        };
        let mut p = Product::default();
        apply_dto_to_product(&mut p, dto.clone(), true);
        // 与 java/database/pure.sql 的 DDL 默认值一致
        assert_eq!(p.product_status, 1);
        assert_eq!(p.check_status, 1);
        assert_eq!(p.product_type, Some(1));
        assert_eq!(p.delivery_mode, 1);
        assert_eq!(p.sort_order, 100);
        assert_eq!(p.store_sort_order, 100);
        assert_eq!(p.is_logistics, 1);
        assert_eq!(p.is_support_cod, 1);
        assert_eq!(p.product_name, "测试");
    }

    #[test]
    fn apply_dto_keeps_db_values_when_field_absent() {
        let mut p = Product {
            product_name: "库里原有".into(),
            product_status: 0,
            brand_id: 5,
            check_status: 2,
            ..Default::default()
        };
        let dto = ProductSaveDTO {
            product_name: Some("新名字".into()),
            ..Default::default()
        };
        apply_dto_to_product(&mut p, dto.clone(), false);
        assert_eq!(p.product_name, "新名字");
        // 未传字段保持库中原值（NOT_NULL 更新策略）
        assert_eq!(p.product_status, 0);
        assert_eq!(p.brand_id, 5);
        assert_eq!(p.check_status, 2);
    }

    #[test]
    fn transparent_picture_is_independent_of_gallery_and_legacy_updates() {
        let mut p = Product::default();
        apply_dto_to_product(&mut p, ProductSaveDTO {
            transparent_pic_url: Some("cutout.png".into()), ..Default::default()
        }, true);
        apply_dto_to_product(&mut p, ProductSaveDTO::default(), false);
        assert_eq!(p.transparent_pic_url.as_deref(), Some("cutout.png"));
        apply_dto_to_product(&mut p, ProductSaveDTO {
            transparent_pic_url: Some(String::new()), ..Default::default()
        }, false);
        assert!(p.transparent_pic_url.is_none());
    }

    #[test]
    fn ordered_suppliers_support_legacy_edits_and_explicit_clear() {
        let mut p = Product::default();
        apply_dto_to_product(&mut p, ProductSaveDTO {
            supplier_ids: Some(vec![8, 3, 8, 0]), ..Default::default()
        }, true);
        assert_eq!(p.suppliers_id, Some(8));
        apply_dto_to_product(&mut p, ProductSaveDTO {
            suppliers_id: Some(8), ..Default::default()
        }, false);
        assert_eq!(p.supplier_ids, vec![8, 3]);
        apply_dto_to_product(&mut p, ProductSaveDTO {
            supplier_ids: Some(vec![]), ..Default::default()
        }, false);
        assert!(p.supplier_ids.is_empty());
        assert_eq!(p.suppliers_id, None);
    }

    #[test]
    fn apply_dto_maps_related_and_services_as_java_list_to_string() {
        let dto = ProductSaveDTO {
            product_related: Some(vec![2, 4]),
            product_service_ids: Some(vec![9]),
            ..Default::default()
        };
        let mut p = Product::default();
        apply_dto_to_product(&mut p, dto.clone(), true);
        assert_eq!(p.product_related.as_deref(), Some("[2, 4]"));
        assert_eq!(p.product_service_ids.as_deref(), Some("[9]"));
    }

    #[test]
    fn apply_dto_takes_first_gallery_pic_as_main_image() {
        let dto = ProductSaveDTO {
            img_list: Some(vec![
                GalleryPicDTO {
                    pic_url: Some("a.jpg".into()),
                    pic_thumb: Some("a_thumb.jpg".into()),
                    ..Default::default()
                },
                GalleryPicDTO {
                    pic_url: Some("b.jpg".into()),
                    ..Default::default()
                },
            ]),
            ..Default::default()
        };
        let mut p = Product::default();
        apply_dto_to_product(&mut p, dto.clone(), true);
        assert_eq!(
            p.pic_url,
            "a.jpg?x-oss-process=image/resize,m_pad,h_500,h_500"
        );
        assert_eq!(p.pic_original, "a.jpg");
        assert_eq!(
            p.pic_large,
            "a.jpg?x-oss-process=image/resize,m_pad,h_800,h_800"
        );
        assert_eq!(p.pic_thumb, "a_thumb.jpg");
    }

    #[test]
    fn batch_item_maps_only_provided_fields() {
        let item = nextrade_core::models::catalog::product_manage::ProductBatchEditItem {
            product_id: Some(1),
            product_name: Some("批量名".into()),
            product_price: Some(Decimal::from_str("3.30").unwrap()),
            product_service_ids: Some(vec![1, 2]),
            ..Default::default()
        };
        let mut p = Product {
            product_status: 1,
            free_shipping: 1,
            ..Default::default()
        };
        apply_batch_item(&mut p, &item);
        assert_eq!(p.product_name, "批量名");
        assert_eq!(p.product_price, Decimal::from_str("3.30").unwrap());
        assert_eq!(p.product_service_ids.as_deref(), Some("[1, 2]"));
        // 未传字段不动
        assert_eq!(p.product_status, 1);
        assert_eq!(p.free_shipping, 1);
    }

    #[test]
    fn decimal_helper_is_used_for_money_only() {
        // 金额统一 Decimal，避免 f64 精度问题
        let v = Decimal::from_f64(0.1 + 0.2).unwrap();
        assert_eq!(v.to_string(), "0.3");
    }

    #[test]
    fn test_resolve_cat_id() {
        let cats = vec![
            Category {
                category_id: 10,
                category_name: "服装".to_string(),
                ..Default::default()
            },
            Category {
                category_id: 101,
                category_name: "女装".to_string(),
                ..Default::default()
            },
            Category {
                category_id: 102,
                category_name: "连衣裙".to_string(),
                ..Default::default()
            },
        ];

        // 精确匹配
        assert_eq!(resolve_cat_id(&cats, "服装"), 10);
        assert_eq!(resolve_cat_id(&cats, "女装"), 101);

        // 路径末级匹配
        assert_eq!(resolve_cat_id(&cats, "服装 > 女装 > 连衣裙"), 102);
        assert_eq!(resolve_cat_id(&cats, "服装/女装/连衣裙"), 102);

        // 未匹配
        assert_eq!(resolve_cat_id(&cats, "数码3C"), 0);
        assert_eq!(resolve_cat_id(&cats, ""), 0);
    }

    #[test]
    fn test_excel_round_trip_for_import() {
        let headers = vec!["商品编码", "商品名称", "售价", "库存", "分类名称"];
        let rows = vec![
            vec![
                "SN001".to_string(),
                "测试商品1".to_string(),
                "99.00".to_string(),
                "100".to_string(),
                "服装".to_string(),
            ],
            vec![
                "SN002".to_string(),
                "测试商品2".to_string(),
                "199.00".to_string(),
                "50".to_string(),
                "女装".to_string(),
            ],
        ];

        let bytes = crate::system::excel::build_xlsx(&headers, &rows, "Sheet1").unwrap();
        assert!(!bytes.is_empty());

        let read_back = crate::system::excel::read_xlsx(&bytes).unwrap();
        assert_eq!(read_back.len(), 3);
        assert_eq!(read_back[0], vec!["商品编码", "商品名称", "售价", "库存", "分类名称"]);
        assert_eq!(read_back[1][0], "SN001");
        assert_eq!(read_back[1][1], "测试商品1");
        assert_eq!(read_back[2][0], "SN002");
    }

    #[test]
    fn sku_checked_tokens_expand_sku_data_name_value() {
        let mut sku = ProductSku::default();
        assert!(sku_checked_tokens(&sku).is_empty(), "无 sku_data 时为空");
        sku.sku_data = Some(
            "[{\"name\":\"颜色\",\"value\":\"红色\"},{\"name\":\"尺码\",\"value\":\"XL\"}]".into(),
        );
        assert_eq!(sku_checked_tokens(&sku), vec!["颜色:红色", "尺码:XL"]);
        // 非法 JSON / 空值项不产出 token
        sku.sku_data = Some("not-json".into());
        assert!(sku_checked_tokens(&sku).is_empty());
        sku.sku_data = Some("[{\"name\":\"颜色\",\"value\":\"\"}]".into());
        assert!(sku_checked_tokens(&sku).is_empty());
    }
}
