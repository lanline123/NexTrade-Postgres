/// Java `InitDecorateDataConstants.DECORATE_DATA`
///
/// 页面级背景种子口径调整【原版有·我方改口径】：原版 pageModule 的
/// `backgroundColor` / `background_color` 均为空串；用户 2026-11-21 裁定
/// 后台自动生成页的页面背景与编辑器新建页种子统一为 `#f7f8fa`，故此处两键
/// 改为 `#f7f8fa`。仅影响今后新开店生成的默认页，存量页数据不动；
/// moduleList 内各模块自身 frame / module 级背景为模块设计默认值，不在此列。
///
/// 页面标题种子口径【原版有·v6.0.1 优化2】：v6
/// `InitDecorateDataConstants.DECORATE_DATA` 的 `pageModule.title`
/// 已置空，新店铺装修模板不预填原厂名 `tig-shop`，此处同步置空；
/// 仅影响今后新开店种子，存量页不动。
pub const DEFAULT_DECORATE_DATA: &str = r##"{"pageModule":{"type":"page","module":[],"backgroundRepeat":"","backgroundSize":"","style":0,"title":"","titleColor":"","headerStyle":1,"titleBackgroundColor":"","backgroundImage":{"picUrl":"","picThumb":""},"backgroundColor":"#f7f8fa","background_repeat":1,"background_size":1,"title_color":"","title_background_color":"","background_image":{"pic_url":"","pic_thumb":""},"background_color":"#f7f8fa","active":true},"moduleList":[{"type":"shopInfo","url":"mobilePromotion","label":"店铺信息","module":{"customPic":{"picUrl":"","picThumb":""},"backgroundDefault":1,"style":1,"frame":{"textColor":"","itemBackgroundColor":"","backgroundColor":"#ffffff","innerPadding":0,"itemHeight":35,"itemRadius":3,"boxRadius":0,"boxPadding":10,"boxPaddingTop":5,"boxPaddingBottom":5}},"isShow":true,"moduleIndex":1747970689080},{"type":"product","url":"mobile","label":"商品","module":{"style":2,"goodsStyle":1,"goodsRadioStyle":1,"textAlign":1,"textWeight":1,"goodsNameRow":2,"goodsNamePadding":1,"showName":1,"showBrief":1,"showPrice":1,"goodsPadding":5,"buyBtnStyle":1,"backgroundColor":"","boxRadius":0,"innerPadding":0,"boxPadding":10,"boxPaddingTop":5,"boxPaddingBottom":5,"imgPadding":1,"waterfall":0,"swiperPageColor":"","frame":{"textColor":"","itemBackgroundColor":"","backgroundColor":"#ffffff","innerPadding":0,"itemHeight":35,"itemRadius":3,"boxRadius":0,"boxPadding":10,"boxPaddingTop":5,"boxPaddingBottom":5},"title":{"showTitle":0,"titleStyle":1,"titleAlign":1,"titleBackground":"","titleBackground2":"","titleBackgroundPic":{"picUrl":"","picThumb":""},"titleRadius":0,"titleText":"标题内容","titleColor":"","descText":"描述内容","descColor":"#aaaaaa","showMore":0,"moreLink":[],"moreColor":"#aaaaaa","format":{"titleBackground":"","titleRadius":""}},"products":{"productSelectType":1,"productIds":[],"productCategoryId":[],"productNumber":0,"productTag":""}},"isShow":true,"moduleIndex":1747970691231}]}"##;

#[cfg(test)]
mod tests {
    use super::DEFAULT_DECORATE_DATA;

    #[test]
    fn default_decorate_title_is_empty_not_factory_name() {
        let v: serde_json::Value = serde_json::from_str(DEFAULT_DECORATE_DATA).unwrap();
        assert_eq!(v["pageModule"]["title"], "");
        assert!(!DEFAULT_DECORATE_DATA.contains("tig-shop"));
    }
}
