/**
 * 活动装修存量 camelCase type → DecorateRenderer 新链 kebab 注册表 key。
 * 旧链类型本身已下线，这里只是活动页存量数据的迁移映射（新数据应直接
 * 存 kebab 类型）。放在非页面模块：Next App Router 的 page.tsx 只允许
 * 导出 fixed 字段，额外 export 会让 .next/types 的 checkFields 校验失败。
 */
export const TYPE_MAP: Record<string, string> = {
  pcImageAd: 'pc-image-ad',
  pcImageSquareAd: 'pc-image-square-ad',
  pcImageHotarea: 'pc-image-hotarea',
  pcProduct: 'pc-product',
  pcWhiteLine: 'pc-divider',
  pcWhiteBlank: 'pc-spacer',
  pcImageNav: 'pc-image-nav',
  pcTitleAd: 'pc-title-ad',
  pcNotice: 'pc-notice',
  pcCoupon: 'pc-home-coupon',
  pcSeckill: 'pc-home-seckill',
  pcGroupon: 'pc-home-groupon',
  // 原版 activity/pcProductGrouping 与首页装修老 type 的映射（registry 已注册）
  pcProductGrouping: 'pc-product-group',
  pcProductGroup: 'pc-product-group',
  pcGroupBanner: 'pc-group-banner',
  pcHomeQuickNav: 'pc-home-quick-nav',
  pcCategoryNav3: 'pc-category-nav3',
  pcHomeHero: 'pc-home-hero',
  pcBanner2: 'pc-banner2',
  // 原版独有样式迁新链（与首页同口径，不再映射到近似的新链模块）
  pcBanner: 'pc-banner-hero',
  pcCatProductNormal: 'pc-cat-product-normal',
  pcCatProductWide: 'pc-cat-product-wide',
  pcCatProductSimple: 'pc-cat-product-simple',
  pcCustomAd1: 'pc-custom-ad1',
  pcCustomAd2: 'pc-custom-ad2',
  pcCategoryNav: 'pc-category-hot-nav',
  pcRecommendProduct: 'pc-recommend-manual',
};
