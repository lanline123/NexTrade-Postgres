/**
* 装修模块注册表：module.type → React 组件。
* 模块按迁移批次陆续补入（对应旧 modules/index.vue 的 40+ 分支），
* 未注册的类型渲染 null（DevTools 可见 TODO 日志），不影响其余模块。
*
*
* 原版 uni+Vite 经 @uni-ku/bundle-optimizer 把装修模块下沉为异步分块，首页壳
* 分块仅 2.9KB gz；我方原静态全量导入使全部模块打进页面分块（首页 568 号
* 分块原始 829KB，串行第二轮才到）。此处改为 React.lazy + 动态 import：
* 每个模块独立成块、按需并行加载，页面分块只剩分发壳。渲染侧
* （DecorateModules / ShopModules）以 <Suspense fallback={null}> 包裹，
* 与「未注册渲染 null」的既有口径一致，模块到达即上屏。
*/
import { createElement, lazy, useMemo } from "react";
import { advancedConfig, advancedContentKey } from "./advancedConfig";
import { promotionConfig } from "./promotionConfig";
import { memberConfig } from "@/pages/member/decorateConfig";
import type { ComponentType} from "react";

export interface DecorateModuleProps {
module: any;
moduleIndex?: number;
index?: number;
scrollTop?: number;
needStatusBar?: boolean;
onChangeCatNav?: (data: any) => void;
onIsCut?: (val: boolean) => void;
/** 店铺上下文（原版店铺页分发口径）：SHOP_ID 类模块与 shopInfo 模块才收到 */
shopId?: number;
shopInfo?: import("@/types/shop/shop").ShopDetailItem;
onRefreshShopDetail?: (shopId?: number) => void;
/** 会员页沉浸式（原版会员页分发口径）：仅 userInfo3 收到，分发器按 pageModule.immersive + 首个可见模块判定 */
immersive?: boolean;
/** 贴附标题条独立分发（我方新增口径）：仅 commonTitle 被分发器按 type 顶层分发时为 true；各模块内嵌直引（module.title）不传。独立形态才消费 titleAlign/titleWeight 并允许编辑器占位 */
standaloneTitle?: boolean;
/** 编辑器嵌入预览态（我方新增口径）：仅编辑器嵌入预览页（decoratePreview）经分发器透传为 true；真实店面恒不传。commonTitle 独立形态据此在 showTitle 关闭时出占位条而非零输出 */
editorPreview?: boolean;
/** 首页频道上下文（自 Java useDecorateChannel 精简等价）：仅首页分频道时由首页经分发器下发，其余页面恒不传 */
channelKey?: string;
channelBarColor?: string;
channelBarEdge?: { color: string; gradient: string } | null;
channelPageBg?: string;
/** 频道栏底边到视口顶部的 px 距离（Java channelStickyTop），ceiling 固定搜索行定位用 */
channelStickyTop?: number;
/** 首焦A2整块吸顶（Java stickyHead）：频道首个可见、跟随频道栏且无轮播图的 ceiling 模块 */
stickyHead?: boolean;
/** 本模块是否当前频道第一个显示的模块（bannerA2「跟随频道栏」判定用） */
isFirstVisible?: boolean;
}

type ModuleLoader = () => Promise<{ default: ComponentType<DecorateModuleProps>}>;

const lazyModule = (loader: ModuleLoader): ComponentType<DecorateModuleProps> =>
lazy(loader) as unknown as ComponentType<DecorateModuleProps>;

function advancedModule(type: string, loader: ModuleLoader): ComponentType<DecorateModuleProps> {
    const Component = lazyModule(loader);
    return function AdvancedModule(props) {
        const module = useMemo(() => advancedConfig(type, props.module), [props.module]);
        const key = useMemo(() => advancedContentKey(type, module, props.shopId), [module, props.shopId]);
        return createElement(Component, { ...props, module, key });
    };
}

function promotionModule(type: string, loader: ModuleLoader): ComponentType<DecorateModuleProps> {
    const Component = lazyModule(loader);
    return function PromotionModule(props) {
        const module = useMemo(() => promotionConfig(type, props.module), [props.module]);
        return createElement(Component, { ...props, module });
    };
}

function memberModule(type: string, loader: ModuleLoader): ComponentType<DecorateModuleProps> {
    const Component = lazyModule(loader);
    return function MemberModule(props) {
        const module = useMemo(() => memberConfig(type, props.module), [props.module]);
        return createElement(Component, { ...props, module });
    };
}

// 会员中心模块的懒加载组件（camelCase 与 kebab-case 别名共用同一实例，见 MODULE_REGISTRY 会员段注释）
const MEMBER_USER_INFO = memberModule("userInfo", () => import(/* webpackChunkName: "mod-userInfo" */ "./userInfo/index"));
const MEMBER_USER_INFO_V2 = memberModule("userInfoV2", () => import(/* webpackChunkName: "mod-userInfoV2" */ "./userInfoV2/index"));
const MEMBER_USER_INFO_3 = memberModule("userInfo3", () => import(/* webpackChunkName: "mod-userInfo3" */ "./userInfo3/index"));
const MEMBER_ORDER_ENTRY = memberModule("orderEntry", () => import(/* webpackChunkName: "mod-orderEntry" */ "./orderEntry/index"));
const MEMBER_ORDER_ENTRY_V2 = memberModule("orderEntryV2", () => import(/* webpackChunkName: "mod-orderEntryV2" */ "./orderEntryV2/index"));
const MEMBER_MY_WALLET = memberModule("myWallet", () => import(/* webpackChunkName: "mod-myWallet" */ "./myWallet/index"));
const MEMBER_MY_WALLET_V2 = memberModule("myWalletV2", () => import(/* webpackChunkName: "mod-myWalletV2" */ "./myWalletV2/index"));
const MEMBER_AD_IMAGE = memberModule("adImage", () => import(/* webpackChunkName: "mod-adImage" */ "./adImage/index"));
const MEMBER_MY_SERVICE = memberModule("myService", () => import(/* webpackChunkName: "mod-myService" */ "./myService/index"));
const MEMBER_ACCOUNT = memberModule("account", () => import(/* webpackChunkName: "mod-account" */ "./account/index"));
const MEMBER_FIXED_FUNCTIONAL_AREA = memberModule("fixedFunctionalArea", () => import(/* webpackChunkName: "mod-fixedFunctionalArea" */ "./fixedFunctionalArea/index"));

export const MODULE_REGISTRY: Record<string, ComponentType<DecorateModuleProps>> = {
auroraHeader: lazyModule(() => import(/* webpackChunkName: "mod-auroraHeader" */ "./auroraHeader/index")),
navbar: lazyModule(() => import(/* webpackChunkName: "mod-navbar" */ "./navbar/index")),
searchBar: lazyModule(() => import(/* webpackChunkName: "mod-searchBar" */ "./searchBar/index")),
searchBar2: lazyModule(() => import(/* webpackChunkName: "mod-searchBar2" */ "./searchBar2/index")),
notice: lazyModule(() => import(/* webpackChunkName: "mod-notice" */ "./notice/index")),
noticeA2: advancedModule("noticeA2", () => import(/* webpackChunkName: "mod-noticeA2" */ "./noticeA2/index")),
noticeA3: advancedModule("noticeA3", () => import(/* webpackChunkName: "mod-noticeA3" */ "./noticeA3/index")),
mixedNotice: advancedModule("mixedNotice", () => import(/* webpackChunkName: "mod-mixedNotice" */ "./mixedNotice/index")),
shopTips: advancedModule("shopTips", () => import(/* webpackChunkName: "mod-shopTips" */ "./shopTips/index")),
tagNav: advancedModule("tagNav", () => import(/* webpackChunkName: "mod-tagNav" */ "./tagNav/index")),
whiteBlank: lazyModule(() => import(/* webpackChunkName: "mod-whiteBlank" */ "./whiteBlank/index")),
whiteLine: lazyModule(() => import(/* webpackChunkName: "mod-whiteLine" */ "./whiteLine/index")),
commonTitle: lazyModule(() => import(/* webpackChunkName: "mod-commonTitle" */ "./commonTitle/index")),
catNav: lazyModule(() => import(/* webpackChunkName: "mod-catNav" */ "./catNav/index")),
titleAd: lazyModule(() => import(/* webpackChunkName: "mod-titleAd" */ "./titleAd/index")),
imageAd: lazyModule(() => import(/* webpackChunkName: "mod-imageAd" */ "./imageAd/index")),
imageNav: lazyModule(() => import(/* webpackChunkName: "mod-imageNav" */ "./imageNav/index")),
imageSquareAd: lazyModule(() => import(/* webpackChunkName: "mod-imageSquareAd" */ "./imageSquareAd/index")),
imageHotarea: lazyModule(() => import(/* webpackChunkName: "mod-imageHotarea" */ "./imageHotarea/index")),
product: lazyModule(() => import(/* webpackChunkName: "mod-product" */ "./product/index")),
product2: lazyModule(() => import(/* webpackChunkName: "mod-product2" */ "./product2/index")),
goodsShowcase: lazyModule(() => import(/* webpackChunkName: "mod-goodsShowcase" */ "./goodsShowcase/index")),
starPicks: lazyModule(() => import(/* webpackChunkName: "mod-starPicks" */ "./starPicks/index")),
newcomerBenefits: lazyModule(() => import(/* webpackChunkName: "mod-newcomerBenefits" */ "./newcomerBenefits/index")),
promoTrio: lazyModule(() => import(/* webpackChunkName: "mod-promoTrio" */ "./promoTrio/index")),
productA2: advancedModule("productA2", () => import(/* webpackChunkName: "mod-productA2" */ "./productA2/index")),
banner: advancedModule("banner", () => import(/* webpackChunkName: "mod-banner" */ "./banner/index")),
bannerA2: advancedModule("bannerA2", () => import(/* webpackChunkName: "mod-bannerA2" */ "./bannerA2/index")),
imageAd2: lazyModule(() => import(/* webpackChunkName: "mod-imageAd2" */ "./imageAd2/index")),
slidingImage: advancedModule("slidingImage", () => import(/* webpackChunkName: "mod-slidingImage" */ "./slidingImage/index")),
slideLargeImage: advancedModule("slideLargeImage", () => import(/* webpackChunkName: "mod-slideLargeImage" */ "./slideLargeImage/index")),
imageShowcase: advancedModule("imageShowcase", () => import(/* webpackChunkName: "mod-imageShowcase" */ "./imageShowcase/index")),
productSlide: advancedModule("productSlide", () => import(/* webpackChunkName: "mod-productSlide" */ "./productSlide/index")),
productCarousel: advancedModule("productCarousel", () => import(/* webpackChunkName: "mod-productCarousel" */ "./productCarousel/index")),
limitedSpecial: advancedModule("limitedSpecial", () => import(/* webpackChunkName: "mod-limitedSpecial" */ "./limitedSpecial/index")),
specialOffer: advancedModule("specialOffer", () => import(/* webpackChunkName: "mod-specialOffer" */ "./specialOffer/index")),
coupon: promotionModule("coupon", () => import(/* webpackChunkName: "mod-coupon" */ "./coupon/index")),
seckill: promotionModule("seckill", () => import(/* webpackChunkName: "mod-seckill" */ "./seckill/index")),
seckill2: promotionModule("seckill2", () => import(/* webpackChunkName: "mod-seckill2" */ "./seckill2/index")),
countdown: advancedModule("countdown", () => import(/* webpackChunkName: "mod-countdown" */ "./countdown/index")),
groupSliding: advancedModule("groupSliding", () => import(/* webpackChunkName: "mod-groupSliding" */ "./groupSliding/index")),
productGrouping: advancedModule("productGrouping", () => import(/* webpackChunkName: "mod-productGrouping" */ "./productGrouping/index")),
comboSuggestions: advancedModule("comboSuggestions", () => import(/* webpackChunkName: "mod-comboSuggestions" */ "./comboSuggestions/index")),
mixedProductDisplay: advancedModule("mixedProductDisplay", () => import(/* webpackChunkName: "mod-mixedProductDisplay" */ "./mixedProductDisplay/index")),
newcomerCombo: advancedModule("newcomerCombo", () => import(/* webpackChunkName: "mod-newcomerCombo" */ "./newcomerCombo/index")),
groupon: promotionModule("groupon", () => import(/* webpackChunkName: "mod-groupon" */ "./groupon/index")),
categoryNav: advancedModule("categoryNav", () => import(/* webpackChunkName: "mod-categoryNav" */ "./categoryNav/index")),
categoryNavA1: advancedModule("categoryNavA1", () => import(/* webpackChunkName: "mod-categoryNavA1" */ "./categoryNavA1/index")),
categoryNavA2: advancedModule("categoryNavA2", () => import(/* webpackChunkName: "mod-categoryNavA2" */ "./categoryNavA2/index")),
categoryNavA3: advancedModule("categoryNavA3", () => import(/* webpackChunkName: "mod-categoryNavA3" */ "./categoryNavA3/index")),
categoryRec: advancedModule("categoryRec", () => import(/* webpackChunkName: "mod-categoryRec" */ "./categoryRec/index")),
categoryRecA1: advancedModule("categoryRecA1", () => import(/* webpackChunkName: "mod-categoryRecA1" */ "./categoryRecA1/index")),
imageTextComponent: advancedModule("imageTextComponent", () => import(/* webpackChunkName: "mod-imageTextComponent" */ "./imageTextComponent/index")),
// 仅微信小程序端生效（旧 #ifdef MP-WEIXIN，非 weapp 渲染 null）
videoNumber: promotionModule("videoNumber", () => import(/* webpackChunkName: "mod-videoNumber" */ "./videoNumber/index")),
live: promotionModule("live", () => import(/* webpackChunkName: "mod-live" */ "./live/index")),
shopInfo: promotionModule("shopInfo", () => import(/* webpackChunkName: "mod-shopInfo" */ "./shopInfo/index")),
// 三个模块均有原版编辑器源契约（article 在 mobile 组，余二者在 mobilePro 组）；
// 2026-11-18 补齐：编辑器侧已全部可放置（storeNav/storeOrderCard 解放置死锁），
// storeNav/storeOrderCard 渲染器按原版编辑器契约重建（原版 uniapp 从未有这
// 两个渲染器），契约见各自模块文件头。同批补齐的 customProduct（个性商品）
// 已于 2026-11-21 经用户拍板彻底移除（原版注册 visible:false、仅供老数据
// 渲染），存量数据走本表未注册类型渲染 null 的既有口径。
article: lazyModule(() => import(/* webpackChunkName: "mod-article" */ "./article/index")),
storeNav: advancedModule("storeNav", () => import(/* webpackChunkName: "mod-storeNav" */ "./storeNav/index")),
storeOrderCard: advancedModule("storeOrderCard", () => import(/* webpackChunkName: "mod-storeOrderCard" */ "./storeOrderCard/index")),
// 会员中心模块【原版有】（2026-11-19 补齐，与首页 10020 同一分发方案）：
// 此前会员模块只在会员页的 MemberDecorate 分发器里，通用分发器未注册，
// 编辑器真实渲染（decoratePreview 走通用分发器）整页跳过——个人中心页
// 10012 中间画布空白。现与 MemberDecorate 同映射注册进本表（渲染器本体
// 仍是会员页同一批组件，经各 type 目录下的适配器转接 {module}→{data}），
// decoratePreview 的槽位计算（visibleSlotIndices 查本表）随之自动对齐。
// kebab-case 别名与 MemberDecorate 的 switch 口径一致，兼容存量数据两种命名。
userInfo: MEMBER_USER_INFO,
"user-info": MEMBER_USER_INFO,
userInfoV2: MEMBER_USER_INFO_V2,
"user-info-v2": MEMBER_USER_INFO_V2,
userInfo3: MEMBER_USER_INFO_3,
"user-info3": MEMBER_USER_INFO_3,
orderEntry: MEMBER_ORDER_ENTRY,
"order-entry": MEMBER_ORDER_ENTRY,
orderEntryV2: MEMBER_ORDER_ENTRY_V2,
"order-entry-v2": MEMBER_ORDER_ENTRY_V2,
myWallet: MEMBER_MY_WALLET,
"my-wallet": MEMBER_MY_WALLET,
myWalletV2: MEMBER_MY_WALLET_V2,
"my-wallet-v2": MEMBER_MY_WALLET_V2,
adImage: MEMBER_AD_IMAGE,
"ad-image": MEMBER_AD_IMAGE,
myService: MEMBER_MY_SERVICE,
"my-service": MEMBER_MY_SERVICE,
account: MEMBER_ACCOUNT,
fixedFunctionalArea: MEMBER_FIXED_FUNCTIONAL_AREA,
"fixed-functional-area": MEMBER_FIXED_FUNCTIONAL_AREA
};

/** 挂载在 catNav 分支之外的 sticky 变体（旧 catNav/sticky.vue） */
export const STICKY_REGISTRY: Record<string, ComponentType<DecorateModuleProps>> = {
catNav: lazyModule(() => import(/* webpackChunkName: "mod-catNavSticky" */ "./catNav/Sticky"))
};
