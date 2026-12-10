//! 联邦面：商品与元信息（持钥读取对端目录）。
//!
//! 由 `federation.rs` 按子域拆分（TD-003 后续），纯代码搬家，行为不变。

use nextrade_common::utils;
use nextrade_core::models::catalog::product_feed::{
    expand_categories, validate_rule, FeedAudience, FeedProductListQuery, PriceRule,
    SCOPE_CATEGORIES, SCOPE_PRODUCTS,
};
use nextrade_core::models::hub::federation::*;
use nextrade_core::types::{PageQuery, PageResult};
use nextrade_core::{Error, Result};
use super::FederationService;
use super::{INSTANCE_VERSION, API_VERSION};

impl FederationService {
    // ———————————————————— 联邦面：商品与元信息 ————————————————————
    pub async fn hub_meta(
        &self,
        cred: &HubCredential,
        settings: &FederationSettings,
    ) -> Result<HubMetaVO> {
        let product_count = if cred.scopes & SCOPE_PRODUCT_READ != 0 {
            let aud = self.audience_for_credential(cred).await?;
            self.feed.count_for(&aud).await?
        } else {
            0
        };
        Ok(HubMetaVO {
            instance_uuid: settings.instance_uuid.clone(),
            instance_name: settings.instance_name.clone(),
            version: INSTANCE_VERSION.to_string(),
            server_time: utils::now_seconds(),
            api_version: API_VERSION.to_string(),
            credential_name: cred.cred_name.clone(),
            scopes: cred.scopes,
            product_count,
        })
    }

    pub async fn hub_categories(
        &self,
        cred: &HubCredential,
    ) -> Result<Vec<nextrade_core::models::catalog::product_feed::FeedCategoryVO>> {
        let aud = self.audience_for_credential(cred).await?;
        self.feed.categories_for(&aud).await
    }

    pub async fn hub_products(
        &self,
        cred: &HubCredential,
        q: &FeedProductListQuery,
    ) -> Result<PageResult<nextrade_core::models::catalog::product_feed::FeedProductVO>> {
        let aud = self.audience_for_credential(cred).await?;
        self.feed.products_for(&aud, q).await
    }

    pub async fn hub_product_detail(
        &self,
        cred: &HubCredential,
        product_id: i32,
    ) -> Result<nextrade_core::models::catalog::product_feed::FeedProductDetailVO> {
        let aud = self.audience_for_credential(cred).await?;
        self.feed.product_detail_for(&aud, product_id).await
    }

}
