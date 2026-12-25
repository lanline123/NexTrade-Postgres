/**
 * 店铺装修 camelCase type（旧版 pages/shop/src/ShopHomepage.vue 的 11 个组件）
 * → C 端现有渲染器 props 的纯适配层。消费方：ShopHomepageClient。
 *
 * PC 首页装修旧链（16 个 camelCase type）已按用户裁定下线：8 个原版独有样式
 * 迁为新链 kebab 类型并在 registry.tsx 直接注册渲染器（字段归一收进各组件 /
 * prefetch-shared），6 个重复 + 2 个子集删除；本文件不再承载 PC 旧链适配。
 *
 * 约定：只做字段名/结构转换（纯函数，无副作用、无 JSX）。
 */
import type { DecorateModule, ModuleFrameLike } from '../types';
import { urlFormat } from '@/lib/link';

type AnyRecord = Record<string, any>;

export interface ContractRenderPlan {
  /** CONTRACT_COMPONENTS（modules.tsx）中的渲染器键名 */
  component: string;
  /** 传给渲染器的 module props，frame 已按原契约模块处理 */
  module: AnyRecord;
}

export type ContractAdapter = (item: DecorateModule) => ContractRenderPlan;

// ---------------------------------------------------------------------------
// 通用工具
// ---------------------------------------------------------------------------

function asArray(value: any): any[] {
  return Array.isArray(value) ? value : [];
}

/** 内嵌复用现有渲染器时，抵消其自带 Frame 的默认内边距/背景。 */
export const FLAT_FRAME: ModuleFrameLike = {
  boxPadding: 0,
  boxPaddingTop: 0,
  boxPaddingBottom: 0,
  boxRadius: 0,
  backgroundColor: 'transparent',
};

/** 契约链接归一：字符串 / {link,title} / {data}（原版 CustomAd2 用 picLink.data）→ url 字符串，空返回 ''。 */
export function linkHref(link: any): string {
  if (!link) return '';
  if (link.path === 'list') return urlFormat(link);
  if (typeof link === 'string') return link;
  if (typeof link === 'object') return String(link.link || link.data || '');
  return '';
}

/**
 * 原版标题归一：旧装修是 string；新契约是 defaultTitle 对象（{showTitle,titleText,descText,...}）。
 * 统一为 C 端渲染器消费的 {titleText, descText}；showTitle===0 时视为不显示标题（返回空对象）。
 * 注意：ShopTitle 以 Number(title.showTitle) !== 1 判定是否渲染，因此可渲染的标题必须带 showTitle: 1，
 * 否则所有契约模块的标题都会被静默丢弃（历史缺陷）。
 */
export function toTitle(value: any): { showTitle?: number; titleText?: string; descText?: string } & AnyRecord {
  if (typeof value === 'string') {
    return value ? { showTitle: 1, titleText: value } : {};
  }
  if (value && typeof value === 'object') {
    if (Number(value.showTitle ?? 1) === 0) return {};
    return {
      showTitle: 1,
      titleText: value.titleText || value.title || '',
      descText: value.descText || value.subTitle || '',
      // 以下视觉字段 ShopTitle 均可消费，契约有值就透传，缺省undefined不影响
      titleStyle: value.titleStyle,
      titleAlign: value.titleAlign,
      titleColor: value.titleColor,
      descColor: value.descColor,
      moreColor: value.moreColor,
      showMore: value.showMore,
      moreLink: value.moreLink,
      titleRadius: value.titleRadius,
      titleBackground: value.titleBackground,
      titleBackground2: value.titleBackground2,
      titleBackgroundPic: value.titleBackgroundPic,
    };
  }
  return {};
}

/** 契约 ModulePic 列表兜底。 */
function picList(module: AnyRecord, key: string): any[] {
  return asArray(module?.[key]);
}

/** 契约 frame：模块自带 frame 直接透传。 */
function frameOf(module: AnyRecord): ModuleFrameLike | undefined {
  return module?.frame || undefined;
}

// ---------------------------------------------------------------------------
// 店铺装修（camelCase type，旧版 pages/shop/src/ShopHomepage.vue）
// ---------------------------------------------------------------------------

/**
 * 店铺装修适配器组。
 *
 * 背景：旧版店铺首页（pages/shop/src/ShopHomepage.vue）遍历 moduleList 渲染
 * components/shop/** 的 11 个组件，type 为 camelCase：
 *   shopInfo / notice / coupon / imageSquareAd / whiteBlank / whiteLine /
 *   titleAd / imageNav / imageAd / imageHotarea / product
 * 新版 PC_MODULE_REGISTRY 只注册了 kebab-case 的 pc-* 类型，导致店铺装修整体降级
 * （ShopHomepageClient 自建 switch，modules.tsx 里已写好的组件全闲置）。
 *
 * 这里把旧 camelCase type 映射到 modules.tsx 现有渲染器：字段结构本就一致
 * （picList / picType / isFluxWidth / frame / title），无需重复实现。
 */

/**
 * shopInfo：店铺信息卡。
 *
 * 注意：旧版 ShopInfo.vue 消费的是整个 shopInfo 对象（logo / 名称 / 评分 / 资质 / 客服 / 关注按钮），
 * 而不是 module 内的字段；新版这些信息由 ShopRefHeaderBlock（店铺装修模块列表之前独立渲染）
 * 承担，参见 src/components/ShopHomepageClient.tsx。
 * 因此这里返回空计划，由 ShopHomepageClient 跳过该 type，避免重复渲染两张店铺信息卡。
 */
function adaptShopInfo(item: DecorateModule): ContractRenderPlan {
  return { component: 'ShopInfoCard', module: {} };
}

/**
 * notice：店铺公告。
 * 旧版 ShopNotice.vue 读 module.text（文本）+ module.icoPic（图标）+ module.frame，
 * 而非新版 Notice 组件期望的 noticeList —— 此前读 noticeList 导致公告恒空。
 */
function adaptShopNotice(item: DecorateModule): ContractRenderPlan {
  const m = (item.module || {}) as AnyRecord;
  const text = m.text || m.noticeTitle || '';
  const icoPic = m.icoPic || {};
  return {
    component: 'Notice',
    module: {
      // 旧版单条公告：文本 + 图标，转成新版 noticeList 结构
      noticeList: text
        ? [
            {
              picTitle: text,
              picUrl: icoPic.picUrl || icoPic.picThumb || '',
              picLink: m.link || m.picLink,
            },
          ]
        : [],
      icoPic,
      text,
      frame: {
        ...frameOf(m),
        itemHeight: m.frame?.itemHeight,
        itemRadius: m.frame?.itemRadius,
        itemBackgroundColor: m.frame?.itemBackgroundColor,
        textColor: m.frame?.textColor,
      },
    },
  };
}

/** imageAd：图片广告。picType 决定版式，isFluxWidth=1 为通栏。 */
function adaptShopImageAd(item: DecorateModule): ContractRenderPlan {
  const m = (item.module || {}) as AnyRecord;
  return {
    component: 'ImageAd',
    module: {
      picList: picList(m, 'picList'),
      picType: m.picType,
      isFluxWidth: m.isFluxWidth,
      title: m.title,
      frame: m.frame || { boxPaddingTop: m.boxPaddingTop, boxPaddingBottom: m.boxPaddingBottom },
    },
  };
}

/** imageNav：图片导航（横向图片链接列表）。 */
function adaptShopImageNav(item: DecorateModule): ContractRenderPlan {
  const m = (item.module || {}) as AnyRecord;
  return {
    component: 'ImageNav',
    module: {
      picList: picList(m, 'picList'),
      items: asArray(m.items),
      title: m.title,
      frame: frameOf(m),
    },
  };
}

/** imageSquareAd：图片宫格。 */
function adaptShopImageSquareAd(item: DecorateModule): ContractRenderPlan {
  const m = (item.module || {}) as AnyRecord;
  return {
    component: 'ImageSquareAd',
    module: {
      picList: picList(m, 'picList'),
      picType: m.picType,
      title: m.title,
      frame: frameOf(m),
    },
  };
}

/** imageHotarea：热区图（图片上叠加可点击热区）。 */
function adaptShopImageHotarea(item: DecorateModule): ContractRenderPlan {
  const m = (item.module || {}) as AnyRecord;
  return {
    component: 'ImageHotarea',
    module: {
      picList: picList(m, 'picList'),
      title: m.title,
      frame: frameOf(m),
    },
  };
}

/** whiteBlank：空白间隔。 */
function adaptShopWhiteBlank(item: DecorateModule): ContractRenderPlan {
  const m = (item.module || {}) as AnyRecord;
  return {
    component: 'Spacer',
    module: {
      blankHeight: m.blankHeight ?? m.frame?.itemHeight ?? 20,
      frame: frameOf(m),
    },
  };
}

/** whiteLine：分割线。 */
function adaptShopWhiteLine(item: DecorateModule): ContractRenderPlan {
  const m = (item.module || {}) as AnyRecord;
  return {
    component: 'Divider',
    module: {
      lineType: m.lineType,
      lineStyle: m.lineStyle,
      frame: m.frame,
    },
  };
}

/** titleAd：标题条。 */
function adaptShopTitleAd(item: DecorateModule): ContractRenderPlan {
  const m = (item.module || {}) as AnyRecord;
  return {
    component: 'TitleAd',
    module: {
      title: m.title || {},
      titleText: m.titleText,
      frame: frameOf(m),
    },
  };
}

/** coupon：店铺优惠券（展示 + 领取）。 */
function adaptShopCoupon(item: DecorateModule): ContractRenderPlan {
  const m = (item.module || {}) as AnyRecord;
  return {
    component: 'Coupon',
    module: {
      title: toTitle(m.title),
      frame: frameOf(m),
      ...m,
    },
  };
}

/** product：店铺商品楼层（7 种 picType 版式）。 */
function adaptShopProduct(item: DecorateModule): ContractRenderPlan {
  const m = (item.module || {}) as AnyRecord;
  return {
    component: 'Product',
    module: {
      style: m.style,
      goodsPadding: m.goodsPadding,
      products: m.products || {
        productSelectType: m.productSelectType ?? 2,
        productCategoryId: m.categoryId ?? 0,
        productNumber: m.productNumber ?? 8,
        picType: m.picType,
      },
      title: toTitle(m.title),
      frame: frameOf(m),
    },
  };
}

// ---------------------------------------------------------------------------
// 注册表：店铺装修 camelCase type → 适配器（ShopHomepageClient 先查
// PC_MODULE_REGISTRY，再查这里；PC 首页装修只走 kebab 注册表，不经本表）
// ---------------------------------------------------------------------------

export const CONTRACT_ADAPTERS: Record<string, ContractAdapter> = {
  shopInfo: adaptShopInfo,
  notice: adaptShopNotice,
  coupon: adaptShopCoupon,
  imageAd: adaptShopImageAd,
  imageNav: adaptShopImageNav,
  imageSquareAd: adaptShopImageSquareAd,
  imageHotarea: adaptShopImageHotarea,
  whiteBlank: adaptShopWhiteBlank,
  whiteLine: adaptShopWhiteLine,
  titleAd: adaptShopTitleAd,
  product: adaptShopProduct,
};
