/** PC 装修 JSON 契约（新链 kebab 类型；店铺装修 camelCase 见 components/contract.ts）。 */

export interface DecoratePic {
  picId?: string | number;
  picUrl?: string;
  picThumb?: string;
  picName?: string;
  picTitle?: string;
  picDesc?: string;
  picLink?: { link?: string; name?: string; label?: string };
}

export interface DecorateTitle {
  showTitle?: number;
  title?: string;
  subTitle?: string;
  titleColor?: string;
  textAlign?: number;
  titleSize?: number;
}

export interface DecorateFrame {
  boxPadding?: number;
  boxPaddingTop?: number;
  boxPaddingBottom?: number;
  boxRadius?: number;
  backgroundColor?: string;
}

export type ModuleFrameLike = DecorateFrame;

export interface PcHeaderConfig {
  logoPic?: DecoratePic;
  logoWidth?: number;
  showMainNav?: number;
  mainNav?: Array<{ title?: string; link?: string; name?: string }>;
  navColor?: string;
  backgroundColor?: string;
  [key: string]: unknown;
}

export interface PageModule {
  type?: string;
  style?: number;
  /** 首页风格版本（原版 isNewHome 判定字段）：'new' 新版 / 'old' 旧版，缺失时按模块形态兜底 */
  homeStyleVersion?: string;
  backgroundColor?: string;
  backgroundImage?: DecoratePic;
  backgroundRepeat?: number;
  backgroundSize?: number;
  pcHeader?: PcHeaderConfig;
  [key: string]: unknown;
}

/**
 * 原版独有模块（迁新链 pc-banner-hero / pc-cat-product-* / pc-custom-ad*）的图片项。
 * 源码对照：view/pc/components/home/*.vue 的 module.picList / picList2 / picList3。
 */
export interface CatProductPicItem {
  picUrl?: string;
  picThumb?: string;
  picTitle?: string;
  picDesc?: string;
  picLink?: { link?: string; title?: string };
}

/**
 * 「分类商品」系（pc-cat-product-normal / wide / simple）的字段契约。
 * 旧版 Vue 组件直接消费这些字段，迁移后新链组件同样直读。
 */
export interface CatProductContract {
  categoryId?: number | number[];
  title?: string;
  shortTitle?: string;
  enTitle?: string;
  color?: string;
  color2?: string;
  logo?: { picUrl?: string; picThumb?: string };
  picList?: CatProductPicItem[];
  picList2?: CatProductPicItem[];
  picList3?: CatProductPicItem[];
  productIds?: number[];
  linkList?: Array<{ link?: { link?: string; title?: string }; linkTitle?: string }>;
  childCategoryIds?: number[];
  baseStyle?: number;
  products?: {
    productSelectType?: number;
    productCategoryId?: number;
    productNumber?: number;
    productIds?: number[];
    productTag?: string;
  };
  moreLink?: string;
}

export interface DecorateModule<T = Record<string, any>> {
  type: string;
  url?: string;
  label?: string;
  moduleIndex?: number | string;
  isShow?: boolean;
  fixed?: boolean;
  module: T;
  /**
   * 服务端首屏预取的注水数据（见 decorate/server-prefetch.ts）：仅在服务端渲染
   * 路径上附加，形状按模块类型约定；客户端组件首屏据此直接渲染，不存在时
   * 回落原客户端取数。不会回写后台装修数据。
   */
  __initialData?: unknown;
}

export interface DecorateData {
  decorateId?: number;
  moduleList: DecorateModule[];
  pageModule?: PageModule | null;
  isHome?: number;
}

export interface HomeDecorateResponse extends DecorateData {}
