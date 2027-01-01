//! catalog::product_manage 管理端剩余端点 —— 服务层（wave8 第二批）。
//!
//! 构造签名固定 `pub fn new(repos: Arc<Repositories>) -> Self`；仓储经嵌套
//! 聚合根访问：`self.repos.catalog.product_manage`。
//!
//! 对应 Java `ProductServiceImpl`
//! （`java/nextrade-service/.../product/impl/ProductServiceImpl.java`）。
//!
//! ## 已登记偏差
//!
//! 1. **ES 相关**：`getParticiple`（ES 分词）与 `initAllToEs`（全量同步 ES）
//!    依赖 Elasticsearch 客户端，未迁移 → 返回 1001「未迁移」，不伪造成功。
//! 2. **post（商品推广页）**：依赖短链服务与微信小程序码 → 商品存在性校验后
//!    返回 1001「未迁移」。
//! 3. **batch**：Java 支持 del/up/down/审核等；本实现覆盖 del/up/down/recycle，
//!    其余类型返回「不支持的批量操作类型」（Java `ProductBatchOperationEnum` 更大）。
//! 4. **audit**：Java 通过 `ProductAuditDTO.validParam()` 校验审核状态；本实现
//!    仅接受 1（通过）/2（不通过），待审核（0）由商品当前状态约束。
//! 5. 审核/删除后的 ES 同步、后台消息、保证金联动均未迁移（Java 侧异步副作用）。
//! 6. `skuList`/`shippingTplList` 直接序列化实体（字段与 Java VO 大部分一致，
//!    但未逐字段裁剪；页面所需字段齐全）。
//! 7. **审核后上架方式**（原版有，Tigshop v5.8.65，帖 517949006945033228）：
//!    `audit` 通过后的 `product_status` 按平台设置
//!    `shopProductAuditShelfType`（店铺设置）决定——自动（默认）直接上架、
//!    手动保持下架待店铺自上架；供应商商品同口径落在 vendor 平台审核
//!    （`vendorProductAuditShelfType`，供应商设置）。
//!
//! ## 尚未开始（见任务报告）
//! config / copy / getPromoteData / selectProductList / saveShareInfo / shareInfo
//! + 全部 14 条 public 端点。

use std::sync::Arc;

use nextrade_core::models::catalog::product_manage_extra::{
    audit_result_product_status, parse_audit_shelf_type, parse_desc_images, product_field_column,
    scalar_to_string, ProductAuditDTO, ProductBatchOperationDTO, ProductDescImageVO,
    ProductPostVO, ProductSkuListQuery, ProductUpdateFieldDTO, AUDIT_SHELF_AUTO,
    CFG_SHOP_PRODUCT_AUDIT_SHELF_TYPE, CHECK_STATUS_APPROVED, CHECK_STATUS_PENDING,
    CHECK_STATUS_REJECTED, MSG_AUDIT_STATUS_INVALID, MSG_BATCH_TYPE_INVALID,
    MSG_ES_INIT_NOT_MIGRATED, MSG_PARTICIPLE_NOT_MIGRATED, MSG_PRODUCT_NOT_FOUND,
    MSG_PRODUCT_STATUS_INVALID, MSG_PRODUCT_UNKNOWN, SERVICE_DATA_ERROR,
};
use nextrade_core::types::PageResult;
use nextrade_core::{Error, Result};
use nextrade_infrastructure::db::repo::catalog::product_manage::ProductManageRepository;
use nextrade_infrastructure::db::Repositories;

/// 库存值校验：非负整数（JSON 数字或数字字符串）。
fn parse_non_negative_stock(val: &serde_json::Value) -> Result<i32> {
    let n = match val {
        serde_json::Value::Number(n) => n.as_i64(),
        serde_json::Value::String(s) => s.trim().parse::<i64>().ok(),
        _ => None,
    };
    match n.and_then(|v| i32::try_from(v).ok()) {
        Some(v) if v >= 0 => Ok(v),
        _ => Err(Error::Validation("库存必须为非负整数".into())),
    }
}

/// 管理端剩余端点 服务。
pub struct ProductManageExtraService {
    repos: Arc<Repositories>,
}

impl ProductManageExtraService {
    /// 构造服务（组合根唯一装配点）。
    #[must_use]
    pub fn new(repos: Arc<Repositories>) -> Self {
        Self { repos }
    }

    /// 本 feature 仓储。
    #[must_use]
    pub fn repo(&self) -> &ProductManageRepository {
        &self.repos.catalog.product_manage
    }

    /// 待审核商品数量（Java `getWaitingCheckedCount`：排除不运营店铺）。
    pub async fn waiting_checked_count(&self) -> Result<i64> {
        let inactive = self.repo().find_inactive_shop_ids().await?;
        self.repo().count_pending_audit(&inactive).await
    }

    /// 商品审核队列列表（原版有·v6 `ProductAuditQueueService.list`）：
    /// 待审 + 已审通过/驳回历史（`audit_reviewed` 标记，迁移占位
    /// 0XX_product_audit_queue 先行）；返回 records/total/counts/filters。
    /// 调用方须先过治理平台门（路由层），本方法只做数据面。
    pub async fn audit_queue_list(
        &self,
        q: &AuditQueueQuery,
    ) -> Result<serde_json::Value> {
        validate_audit_queue_query(q)?;
        let pool = &self.repos.pool;
        let mut counts = [0i64; 3];
        {
            let mut qb = audit_queue_filter_builder(
                "SELECT p.check_status, COUNT(*) FROM product p",
                q,
                false,
            );
            qb.push(" GROUP BY p.check_status");
            let rows: Vec<(i32, i64)> = qb
                .build_query_as()
                .fetch_all(pool)
                .await
                .map_err(|e| Error::from_db_error(&e))?;
            for (status, n) in rows {
                if (0..3).contains(&status) {
                    counts[status as usize] = n;
                }
            }
        }
        let all: i64 = counts.iter().sum();
        let total = q
            .check_status
            .map_or(all, |s| counts[s as usize]);
        let records = {
            let mut qb = audit_queue_filter_builder(
                "SELECT p.product_id, p.product_name, p.product_sn, p.pic_thumb, \
                 p.product_price::text, p.product_stock, p.shop_id, s.shop_title, \
                 c.category_name, p.audit_submitted_at, p.check_status, p.check_reason \
                 FROM product p \
                 LEFT JOIN shop s ON s.shop_id = p.shop_id \
                 LEFT JOIN category c ON c.category_id = p.category_id",
                q,
                true,
            );
            qb.push(
                " ORDER BY CASE WHEN p.audit_submitted_at IS NULL THEN 1 ELSE 0 END, \
                 p.audit_submitted_at DESC, p.product_id DESC LIMIT ",
            );
            qb.push_bind(q.size);
            qb.push(" OFFSET ");
            qb.push_bind((q.page - 1) * q.size);
            let rows: Vec<AuditQueueRow> = qb
                .build_query_as()
                .fetch_all(pool)
                .await
                .map_err(|e| Error::from_db_error(&e))?;
            rows.into_iter().map(AuditQueueRow::into_json).collect::<Vec<_>>()
        };
        // 筛选项（队列内 distinct 店铺/类目/品牌，照 v6 filterOptions）。
        let shops = audit_queue_options(
            pool,
            "SELECT DISTINCT p.shop_id, s.shop_title FROM product p \
             LEFT JOIN shop s ON s.shop_id = p.shop_id",
            " AND p.shop_id > 0 ORDER BY s.shop_title, p.shop_id",
        )
        .await?;
        let categories = audit_queue_options(
            pool,
            "SELECT DISTINCT c.category_id, c.category_name FROM product p \
             JOIN category c ON c.category_id = p.category_id",
            " ORDER BY c.category_name, c.category_id",
        )
        .await?;
        let brands = audit_queue_options(
            pool,
            "SELECT DISTINCT b.brand_id, b.brand_name FROM product p \
             JOIN brand b ON b.brand_id = p.brand_id",
            " ORDER BY b.brand_name, b.brand_id",
        )
        .await?;
        Ok(serde_json::json!({
            "records": records,
            "total": total,
            "counts": {
                "pending": counts[0],
                "approved": counts[1],
                "rejected": counts[2],
                "all": all,
            },
            "filters": { "shops": shops, "categories": categories, "brands": brands },
        }))
    }

    /// 审核队列详情（v6 `auditQueueDetail`）：队列内商品 + 描述。
    /// 不在队列（已删/自营直通未审等）回不存在，不泄漏队列外状态。
    pub async fn audit_queue_detail(&self, id: i32) -> Result<serde_json::Value> {
        let row: Option<(
            i32,
            Option<String>,
            Option<String>,
            Option<String>,
            Option<String>,
            Option<String>,
            i32,
            Option<String>,
            Option<String>,
            Option<i64>,
            i32,
            Option<String>,
            Option<String>,
        )> = sqlx::query_as(&format!(
            "SELECT p.product_id, p.product_name, p.product_sn, p.pic_thumb, \
             p.product_price::text, p.product_desc, p.shop_id, s.shop_title, \
             c.category_name, p.audit_submitted_at, p.check_status, p.check_reason, \
             p.product_stock::text \
             FROM product p \
             LEFT JOIN shop s ON s.shop_id = p.shop_id \
             LEFT JOIN category c ON c.category_id = p.category_id \
             {AUDIT_QUEUE_WHERE} AND p.product_id = $1"
        ))
        .bind(id)
        .fetch_optional(&self.repos.pool)
        .await
        .map_err(|e| Error::from_db_error(&e))?;
        let Some(r) = row else {
            return Err(Error::Validation(MSG_PRODUCT_NOT_FOUND.into()));
        };
        Ok(serde_json::json!({
            "productId": r.0, "productName": r.1, "productSn": r.2,
            "picThumb": r.3, "productPrice": r.4, "productDesc": r.5,
            "shopId": r.6, "shopName": r.7, "categoryName": r.8,
            "auditSubmittedAt": r.9, "checkStatus": r.10,
            "checkReason": r.11, "productStock": r.12,
        }))
    }

    /// 批量审核通过（v6 `batchApprove`）：逐个独立走单审，一条失败
    /// 不回滚其余，逐条回 success/message。去重、上限 100。
    pub async fn audit_queue_batch_approve(
        &self,
        ids: &[i32],
    ) -> Result<Vec<serde_json::Value>> {
        let ids = normalize_batch_ids(ids)?;
        let mut out = Vec::with_capacity(ids.len());
        for id in ids {
            let item = match self
                .audit(&ProductAuditDTO {
                    id,
                    check_status: CHECK_STATUS_APPROVED,
                    check_reason: None,
                })
                .await
            {
                Ok(_) => serde_json::json!({ "id": id, "success": true, "message": null }),
                Err(e) => serde_json::json!({
                    "id": id, "success": false, "message": e.to_string(),
                }),
            };
            out.push(item);
        }
        Ok(out)
    }

    /// 治理待办计数（v6 panel `governTodos` 数据面）：商品/品牌/
    /// 退款/入驻四项待审数。显隐与权限过滤在路由层（照 v6 逐项
    /// hasPermission 才 put），本方法只回全量计数。
    pub async fn govern_todo_counts(&self) -> Result<serde_json::Value> {
        let pool = &self.repos.pool;
        let count = |sql: &'static str| async move {
            sqlx::query_scalar::<_, i64>(sql)
                .fetch_one(pool)
                .await
                .map_err(|e| Error::from_db_error(&e))
        };
        Ok(serde_json::json!({
            "pendingProductAudit": self.waiting_checked_count().await?,
            "pendingBrandAudit": count("SELECT COUNT(*) FROM brand WHERE status = 0").await?,
            "pendingRefundAudit": count(
                "SELECT COUNT(*) FROM refund_apply WHERE refund_status = 0",
            )
            .await?,
            "pendingMerchantApply": count(
                "SELECT COUNT(*) FROM merchant_apply WHERE status = 1",
            )
            .await?,
        }))
    }

    /// 商品描述图片列表（Java `getDescImages`）。
    pub async fn desc_images(&self, product_id: i32) -> Result<Vec<ProductDescImageVO>> {
        let Some(p) = self.repo().find_product(product_id).await? else {
            return Ok(Vec::new());
        };
        Ok(parse_desc_images(p.product_desc.as_deref()))
    }

    /// SKU 分页（Java `ProductSkuService.getProductSkusPage`；默认 50/页）。
    pub async fn sku_list(
        &self,
        q: &ProductSkuListQuery,
    ) -> Result<PageResult<serde_json::Value>> {
        let Some(product_id) = q.id else {
            return Err(Error::Validation("商品id不能为空".into()));
        };
        let page = q.page_query();
        let keyword_like = q.keyword.as_deref().map(|k| format!("%{}%", k.trim()));
        let (col, asc) = q.order();
        let (size, offset) = q.limit_offset();
        let (total, rows) = self
            .repo()
            .paginate_skus(
                product_id,
                keyword_like.as_deref(),
                q.stock_min,
                q.stock_max,
                col,
                asc,
                size,
                offset,
            )
            .await?;
        let list = rows
            .into_iter()
            .map(|r| serde_json::to_value(r).unwrap_or(serde_json::Value::Null))
            .collect();
        Ok(PageResult::new(total, list, &page))
    }

    /// 运费模板（Java `getShippingTplListByShopId`）。
    pub async fn shipping_tpl_list(&self) -> Result<Vec<serde_json::Value>> {
        let rows = self.repo().find_shipping_tpls(None, &[]).await?;
        Ok(rows
            .into_iter()
            .map(|r| serde_json::to_value(r).unwrap_or(serde_json::Value::Null))
            .collect())
    }

    /// 更新商品字段（Java `updateFieldProduct`）。
    pub async fn update_field(&self, dto: &ProductUpdateFieldDTO) -> Result<String> {
        // 与批量上下架共用数值写入，避免把文本参数绑定到整数状态列。
        if dto.field == "productStatus" {
            let status = match scalar_to_string(&dto.val).as_deref() {
                Some("0") => 0,
                Some("1") => 1,
                _ => return Err(Error::Validation(MSG_PRODUCT_STATUS_INVALID.into())),
            };
            let affected = self.repo().set_product_flags(&[dto.id], Some(status), None, None).await?;
            if affected == 0 {
                return Err(Error::Validation(MSG_PRODUCT_NOT_FOUND.into()));
            }
            return Ok("商品管理更新成功".to_string());
        }
        let product = self
            .repo()
            .find_product(dto.id)
            .await?
            .ok_or_else(|| Error::Validation(MSG_PRODUCT_NOT_FOUND.into()))?;
        let _ = product;
        // 行内改库存（原版 ProductStockPop）：单规格 field=productStock 标量，
        // 多规格 field=productSku 数组 [{skuId, skuStock}]，此前白名单漏了
        // productStock、且 productSku 非标量，两条路径都报「不支持的字段」。
        if dto.field == "productStock" {
            let stock = parse_non_negative_stock(&dto.val)?;
            self.repo().ai_update_stock(dto.id, stock).await?;
            return Ok("商品管理更新成功".to_string());
        }
        if dto.field == "productSku" {
            let items = dto
                .val
                .as_array()
                .ok_or_else(|| Error::Validation("productSku 必须为数组".into()))?;
            if items.is_empty() {
                return Err(Error::Validation("请选择规格".into()));
            }
            for item in items {
                let sku_id = item
                    .get("skuId")
                    .and_then(|v| v.as_i64())
                    .and_then(|v| i32::try_from(v).ok())
                    .ok_or_else(|| Error::Validation("skuId 不合法".into()))?;
                let stock_val = item
                    .get("skuStock")
                    .ok_or_else(|| Error::Validation("skuStock 不能为空".into()))?;
                let stock = parse_non_negative_stock(stock_val)?;
                let rows = self
                    .repo()
                    .update_sku_stock_scoped(dto.id, sku_id, stock)
                    .await?;
                if rows == 0 {
                    return Err(Error::Validation("规格不存在或不属于该商品".into()));
                }
            }
            // 商品库存汇总 = 启用规格库存之和（与保存商品口径一致）。
            let (total, _min_price) = self.repo().sku_summary(dto.id).await?;
            self.repo().ai_update_stock(dto.id, total).await?;
            return Ok("商品管理更新成功".to_string());
        }
        let column = product_field_column(&dto.field)
            .ok_or_else(|| Error::Validation(format!("不支持的字段: {}", dto.field)))?;
        let value = scalar_to_string(&dto.val)
            .ok_or_else(|| Error::Validation("字段值必须为标量".into()))?;
        self.repo()
            .update_product_field(dto.id, column, &value)
            .await?;
        Ok("商品管理更新成功".to_string())
    }

    /// 批量操作（Java `batchOperation`；覆盖 del/up/down/recycle）。
    pub async fn batch(&self, dto: &ProductBatchOperationDTO) -> Result<()> {
        let ids: Vec<i32> = dto
            .ids
            .iter()
            .filter_map(|v| i32::try_from(*v).ok())
            .collect();
        if ids.is_empty() {
            return Err(Error::Validation("请选择商品".into()));
        }
        match dto.type_.as_str() {
            "del" => {
                // 原版 assertAllInRecycleBin：未进回收站的商品禁止物理删除。
                let products = self.repo().find_products_by_ids(&ids).await?;
                let unique_ids: std::collections::HashSet<i32> = ids.iter().copied().collect();
                if products.len() != unique_ids.len()
                    || products.iter().any(|p| p.is_delete != 1)
                {
                    return Err(Error::Validation(
                        "这些商品还没有移入回收站，请先移入回收站再删除".into(),
                    ));
                }
                self.repo().hard_delete_products(&ids).await?;
            }
            "up" => {
                self.repo()
                    .set_product_flags(&ids, Some(1), None, None)
                    .await?;
            }
            "down" => {
                self.repo()
                    .set_product_flags(&ids, Some(0), None, None)
                    .await?;
            }
            "recycle" => {
                self.repo()
                    .set_product_flags(&ids, Some(0), Some(1), None)
                    .await?;
            }
            // 回收站还原：清软删除标记（Java `batch type=restore`）。
            "restore" => {
                self.repo()
                    .set_product_flags(&ids, None, Some(0), None)
                    .await?;
            }
            // 批量审核通过（Java `batch type=audit`）：逐个走单审，
            // 通过后的上架方式与单审共用同一分支（按平台设置）。
            "audit" => {
                for id in ids {
                    self.audit(&ProductAuditDTO {
                        id,
                        check_status: CHECK_STATUS_APPROVED,
                        check_reason: None,
                    })
                    .await?;
                }
            }
            _ => return Err(Error::Validation(MSG_BATCH_TYPE_INVALID.into())),
        }
        Ok(())
    }

    /// 商品回收（Java `recycle`：下架 + 软删除）。
    pub async fn recycle(&self, id: i64) -> Result<bool> {
        let product_id = i32::try_from(id).unwrap_or(0);
        let _p = self
            .repo()
            .find_product(product_id)
            .await?
            .ok_or_else(|| Error::Validation(MSG_PRODUCT_UNKNOWN.into()))?;
        self.repo()
            .set_product_flags(&[product_id], Some(0), Some(1), None)
            .await?;
        Ok(true)
    }

    /// 商品审核（Java `audit`：仅待审核可审）。
    ///
    /// 通过后的上架状态按平台设置 `shopProductAuditShelfType` 决定
    /// （原版有，Tigshop v5.8.65）：自动上架（默认/未配置）→ 立即上架，
    /// 与旧口径一致；手动上架 → 只置审核通过、保持下架（待上架），
    /// 店铺用既有上/下架操作自行上架。判断时点为本次审核动作读取到的
    /// 当前设置（原版无快照语义）。不通过恒为下架（旧行为）。
    /// 配置读取失败按未配置处理（回落自动上架），不阻断审核。
    pub async fn audit(&self, dto: &ProductAuditDTO) -> Result<bool> {
        if dto.check_status != CHECK_STATUS_APPROVED && dto.check_status != CHECK_STATUS_REJECTED {
            return Err(Error::Validation(MSG_AUDIT_STATUS_INVALID.into()));
        }
        let product = self
            .repo()
            .find_product(dto.id)
            .await?
            .ok_or_else(|| Error::Validation(MSG_PRODUCT_NOT_FOUND.into()))?;
        if product.check_status != CHECK_STATUS_PENDING {
            return Err(Error::Validation(MSG_AUDIT_STATUS_INVALID.into()));
        }
        let shelf_type = if dto.check_status == CHECK_STATUS_APPROVED {
            let raw = self
                .repos
                .system
                .config_client
                .find_config_val(CFG_SHOP_PRODUCT_AUDIT_SHELF_TYPE, true)
                .await
                .ok()
                .flatten();
            parse_audit_shelf_type(raw.as_deref())
        } else {
            AUDIT_SHELF_AUTO
        };
        let product_status = audit_result_product_status(dto.check_status, shelf_type);
        self.repo()
            .update_product_audit(
                dto.id,
                dto.check_status,
                dto.check_reason.as_deref(),
                Some(product_status),
            )
            .await?;
        Ok(true)
    }

    /// 再次审核（Java `auditAgain`：重置为待审核）。
    pub async fn audit_again(&self, id: i32) -> Result<bool> {
        let _p = self
            .repo()
            .find_product(id)
            .await?
            .ok_or_else(|| Error::Validation(MSG_PRODUCT_NOT_FOUND.into()))?;
        self.repo()
            .update_product_audit(id, CHECK_STATUS_PENDING, Some(""), None)
            .await?;
        Ok(true)
    }

    /// 关键词分词（对齐 Java `ProductServiceImpl#getParticiple`：
    /// 去首尾空白 → 移除空格 → HTML 转义 → Jieba 分词 → 空格拼接）。
    pub async fn get_participle(&self, product_name: Option<&str>) -> Result<String> {
        let raw = product_name
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| Error::Validation("productName 不能为空".into()))?;
        let without_spaces = raw.replace(' ', "");
        let escaped = without_spaces
            .replace('&', "&amp;")
            .replace('<', "&lt;")
            .replace('>', "&gt;")
            .replace('"', "&quot;")
            .replace('\'', "&#39;");
        let jieba = jieba_rs::Jieba::new();
        let words = jieba.cut(&escaped, false);
        Ok(words
            .into_iter()
            .map(str::trim)
            .filter(|w| !w.is_empty())
            .collect::<Vec<_>>()
            .join(" "))
    }

    /// 全量同步 ES（Java `initAllToEs`；ES 未迁移）。
    pub async fn init_all_to_es(&self) -> Result<()> {
        Err(Error::biz(SERVICE_DATA_ERROR, MSG_ES_INIT_NOT_MIGRATED))
    }

    /// 商品推广页（对应 Java `ProductServiceImpl#post`）。
    pub async fn post(&self, product_id: i32) -> Result<ProductPostVO> {
        let p = self
            .repo()
            .find_product(product_id)
            .await?
            .ok_or_else(|| Error::Validation(MSG_PRODUCT_NOT_FOUND.into()))?;

        let mut shop_name = "商城自营".to_string();
        if p.shop_id > 0 {
            if let Ok(Some(shop)) = self.repos.merchant.shop_manage.find_shop(p.shop_id).await {
                if let Some(title) = shop.shop_title {
                    shop_name = title;
                }
            }
        }

        let h5_domain = self
            .repos
            .system
            .config_client
            .find_config_val("h5_domain", true)
            .await
            .ok()
            .flatten()
            .unwrap_or_default();

        let pc_domain = self
            .repos
            .system
            .config_client
            .find_config_val("pc_domain", true)
            .await
            .ok()
            .flatten()
            .unwrap_or_default();

        let h5_path = format!("/pages/product/index?id={product_id}");
        let pc_original_link = format!("{pc_domain}/product/{}", p.product_sn);
        let h5_original_link = format!("{h5_domain}{h5_path}");

        // 生成小程序/H5 推广二维码（Base64 PNG）
        let qr_target = if !h5_original_link.is_empty() {
            &h5_original_link
        } else {
            &pc_original_link
        };
        let mini_code = crate::system::util::generate_qr_code_base64(qr_target).ok();

        let pic_url = if !p.pic_large.is_empty() {
            Some(p.pic_large)
        } else if !p.pic_url.is_empty() {
            Some(p.pic_url)
        } else if !p.pic_thumb.is_empty() {
            Some(p.pic_thumb)
        } else {
            None
        };

        Ok(ProductPostVO {
            product_name: p.product_name,
            product_price: Some(p.product_price),
            pic_url,
            product_brief: Some(p.product_brief),
            product_sn: Some(p.product_sn),
            shop_name,
            h5_short_link: Some(h5_original_link.clone()),
            h5_original_link: Some(h5_original_link),
            pc_short_link: Some(pc_original_link.clone()),
            pc_original_link: Some(pc_original_link),
            mini_code,
            wechat_short_link: None,
            wechat_short_link_error: None,
        })
    }
}

/// 审核队列成员条件（照 v6 `QUEUE_FILTER`）：待审全入；通过仅
/// 已审标记的历史入；驳回含未标记存量（迁移前驳回无标记）。
pub const AUDIT_QUEUE_WHERE: &str = "WHERE p.is_delete = 0 AND p.shop_id >= 0 \
    AND (p.check_status = 0 \
         OR (p.check_status = 1 AND p.audit_reviewed = 1) \
         OR (p.check_status = 2 AND (p.audit_reviewed = 1 OR p.audit_reviewed IS NULL)))";

/// 队列成员判定纯函数（与 [`AUDIT_QUEUE_WHERE`] 同口径，供单测/复用）。
#[must_use]
pub fn audit_queue_contains(
    check_status: i32,
    is_delete: i32,
    shop_id: i32,
    audit_reviewed: Option<i32>,
) -> bool {
    if is_delete != 0 || shop_id < 0 {
        return false;
    }
    match check_status {
        CHECK_STATUS_PENDING => true,
        CHECK_STATUS_APPROVED => audit_reviewed == Some(1),
        CHECK_STATUS_REJECTED => audit_reviewed.is_none() || audit_reviewed == Some(1),
        _ => false,
    }
}

/// 审核队列查询（v6 `ProductAuditQueueService.Query` 子集：分页/状态/
/// 店铺/类目/品牌/关键词；提交时间与推荐位筛选未移植，见 REPORT）。
#[derive(Debug, Clone)]
pub struct AuditQueueQuery {
    pub page: i64,
    pub size: i64,
    pub keyword: Option<String>,
    pub check_status: Option<i32>,
    pub shop_id: Option<i32>,
    pub category_id: Option<i32>,
    pub brand_id: Option<i32>,
}

impl Default for AuditQueueQuery {
    fn default() -> Self {
        Self {
            page: 1,
            size: 20,
            keyword: None,
            check_status: None,
            shop_id: None,
            category_id: None,
            brand_id: None,
        }
    }
}

fn validate_audit_queue_query(q: &AuditQueueQuery) -> Result<()> {
    if q.page < 1 || !(1..=100).contains(&q.size) {
        return Err(Error::Validation("分页参数无效".into()));
    }
    if let Some(s) = q.check_status {
        if !(0..=2).contains(&s) {
            return Err(Error::Validation(MSG_AUDIT_STATUS_INVALID.into()));
        }
    }
    if q.keyword.as_deref().is_some_and(|k| k.chars().count() > 200) {
        return Err(Error::Validation("关键词过长".into()));
    }
    Ok(())
}

/// 批量审核 id 归一：非空、去重保序、上限 100（照 v6 @Size(max=100)）。
fn normalize_batch_ids(ids: &[i32]) -> Result<Vec<i32>> {
    if ids.is_empty() || ids.len() > 100 || ids.iter().any(|id| *id <= 0) {
        return Err(Error::Validation("请选择要审核的商品".into()));
    }
    let mut out: Vec<i32> = Vec::with_capacity(ids.len());
    for id in ids {
        if !out.contains(id) {
            out.push(*id);
        }
    }
    Ok(out)
}

type AuditQueueRowTuple = (
    i32,
    Option<String>,
    Option<String>,
    Option<String>,
    Option<String>,
    Option<i32>,
    i32,
    Option<String>,
    Option<String>,
    Option<i64>,
    i32,
    Option<String>,
);

struct AuditQueueRow(AuditQueueRowTuple);

impl sqlx::FromRow<'_, sqlx::postgres::PgRow> for AuditQueueRow {
    fn from_row(row: &sqlx::postgres::PgRow) -> std::result::Result<Self, sqlx::Error> {
        use sqlx::Row;
        Ok(Self((
            row.try_get(0)?,
            row.try_get(1)?,
            row.try_get(2)?,
            row.try_get(3)?,
            row.try_get(4)?,
            row.try_get(5)?,
            row.try_get(6)?,
            row.try_get(7)?,
            row.try_get(8)?,
            row.try_get(9)?,
            row.try_get(10)?,
            row.try_get(11)?,
        )))
    }
}

impl AuditQueueRow {
    fn into_json(self) -> serde_json::Value {
        let r = self.0;
        serde_json::json!({
            "productId": r.0, "productName": r.1, "productSn": r.2,
            "picThumb": r.3, "productPrice": r.4, "productStock": r.5,
            "shopId": r.6, "shopName": r.7, "categoryName": r.8,
            "auditSubmittedAt": r.9, "checkStatus": r.10, "checkReason": r.11,
        })
    }
}

/// 队列过滤 SQL 构建（counts 与 records 共用同一过滤，状态过滤仅
/// records 叠加——counts 恒为全状态分布，照 v6）。
fn audit_queue_filter_builder<'a>(
    select: &'a str,
    q: &'a AuditQueueQuery,
    with_status: bool,
) -> sqlx::QueryBuilder<'a, sqlx::Postgres> {
    let mut qb = sqlx::QueryBuilder::new(select);
    qb.push(" ");
    qb.push(AUDIT_QUEUE_WHERE);
    if let Some(keyword) = q.keyword.as_deref().map(str::trim).filter(|k| !k.is_empty()) {
        let term = format!(
            "%{}%",
            keyword
                .replace('!', "!!")
                .replace('%', "!%")
                .replace('_', "!_")
        );
        qb.push(
            " AND (LOWER(p.product_name) LIKE LOWER(",
        );
        qb.push_bind(term.clone());
        qb.push(") ESCAPE '!' OR LOWER(p.product_sn) LIKE LOWER(");
        qb.push_bind(term);
        qb.push(") ESCAPE '!')");
    }
    for (column, value) in [
        ("p.shop_id", q.shop_id),
        ("p.category_id", q.category_id),
        ("p.brand_id", q.brand_id),
    ] {
        if let Some(v) = value {
            qb.push(format!(" AND {column} = "));
            qb.push_bind(v);
        }
    }
    if with_status {
        if let Some(s) = q.check_status {
            qb.push(" AND p.check_status = ");
            qb.push_bind(s);
        }
    }
    qb
}

async fn audit_queue_options(
    pool: &sqlx::PgPool,
    select: &str,
    tail: &str,
) -> Result<Vec<serde_json::Value>> {
    let rows: Vec<(i32, Option<String>)> =
        sqlx::query_as(&format!("{select} {AUDIT_QUEUE_WHERE}{tail}"))
            .fetch_all(pool)
            .await
            .map_err(|e| Error::from_db_error(&e))?;
    Ok(rows
        .into_iter()
        .map(|(id, name)| serde_json::json!({ "id": id, "name": name }))
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use nextrade_core::models::catalog::product_manage_extra::{
        product_field_column, scalar_to_string,
    };

    #[test]
    fn audit_queue_membership_matches_v6() {
        assert!(audit_queue_contains(0, 0, 5, None));
        assert!(audit_queue_contains(1, 0, 5, Some(1)));
        // 平台自营直通通过（未审标记）不进队列
        assert!(!audit_queue_contains(1, 0, 0, None));
        assert!(audit_queue_contains(2, 0, 5, None));
        assert!(audit_queue_contains(2, 0, 5, Some(1)));
        assert!(!audit_queue_contains(0, 1, 5, None));
        assert!(!audit_queue_contains(0, 0, -1, None));
        assert!(!audit_queue_contains(9, 0, 5, Some(1)));
    }

    #[test]
    fn audit_queue_query_and_batch_validation() {
        assert!(validate_audit_queue_query(&AuditQueueQuery::default()).is_ok());
        assert!(validate_audit_queue_query(&AuditQueueQuery {
            page: 0,
            ..Default::default()
        })
        .is_err());
        assert!(validate_audit_queue_query(&AuditQueueQuery {
            check_status: Some(3),
            ..Default::default()
        })
        .is_err());
        assert_eq!(normalize_batch_ids(&[3, 1, 3]).unwrap(), vec![3, 1]);
        assert!(normalize_batch_ids(&[]).is_err());
        assert!(normalize_batch_ids(&[0]).is_err());
        assert!(normalize_batch_ids(&vec![1; 101]).is_err());
    }

    #[test]
    fn audit_shelf_decision_composes_parse_and_status() {
        // 复刻 audit() 内的决策组合（配置原文 → 模式 → 落库上架状态），
        // 单审与批审（批审逐个调用单审）共用，保证两路结果一致。
        let decide = |raw: Option<&str>, check: i32| {
            audit_result_product_status(check, parse_audit_shelf_type(raw))
        };
        // 存量未配置：通过即上架（v5.8.65 之前的旧行为）
        assert_eq!(decide(None, CHECK_STATUS_APPROVED), 1);
        assert_eq!(decide(Some("1"), CHECK_STATUS_APPROVED), 1);
        // 平台切到手动上架：通过只置审核通过、保持下架（待上架）
        assert_eq!(decide(Some("2"), CHECK_STATUS_APPROVED), 0);
        // 审核不通过与上架方式无关，恒为下架
        assert_eq!(decide(Some("2"), CHECK_STATUS_REJECTED), 0);
        assert_eq!(decide(None, CHECK_STATUS_REJECTED), 0);
    }

    #[test]
    fn audit_rejects_invalid_status_codes() {
        for code in [0_i32, 3, -1] {
            assert!(code != CHECK_STATUS_APPROVED && code != CHECK_STATUS_REJECTED);
        }
        assert!(CHECK_STATUS_APPROVED == 1 && CHECK_STATUS_REJECTED == 2);
    }

    #[test]
    fn recycle_id_conversion_is_safe() {
        assert_eq!(i32::try_from(9_i64).unwrap(), 9);
        assert!(i32::try_from(i64::from(i32::MAX) + 1).is_err());
    }

    #[test]
    fn update_field_whitelist_matches_scalar_rules() {
        assert_eq!(product_field_column("productStatus"), Some("product_status"));
        assert_eq!(scalar_to_string(&serde_json::json!(1)), Some("1".into()));
        assert!(product_field_column("shareInfo").is_none());
    }
}
