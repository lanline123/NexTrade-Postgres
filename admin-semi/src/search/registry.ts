/**
* 功能检索登记表（页签 / 设置项三级直达）。
*
* 对齐 v6.0.1 admin `src/search/` 登记制：页面目录由当前账号可见菜单
* 生成（见 catalog.ts），本表只登记菜单之下的页签与设置项。
* 登记制形态；条目按 NexTrade 现行页面登记。
*
* 维护纪律：
* - 本文件是登记的唯一落点，新增页签/设置项往这里加，不要散写到页面里。
* - `page` 必须是菜单树（config/adminMenu.tsx / selfServiceMenu）里真实
* 存在的页面 key；所在页不在当前账号可见菜单里时条目自动不出现
* （权限/角色/系统模式过滤跟菜单走，见 catalog.ts）。
* - 页签条目要求目标页已接 `useSearchTab`（search/navigation.ts）消费
* `?tab=`；设置项条目要求目标元素挂 `data-search-target="<anchor>"`
* （AutoConfigPage 字段座位统一挂 `config:<字段键>`）。
* - 防漂移校验：scripts/verify-search-registry.cjs 核对 page key 存在、
* anchor 唯一、页签目标页已接 useSearchTab。
*/

export interface SearchTabEntry {
kind: 'tab';
/** 全局唯一 id */
id: string;
/** 所在页面 key（菜单叶子） */
page: string;
/** 页签名（中文原文键，走 t() 翻译） */
title: string;
/** 页签值，写进地址?tab= */
tab: string;
keywords?: string[];
}

export interface SearchSettingEntry {
kind: 'setting';
/** 全局唯一 id */
id: string;
/** 所在页面 key（菜单叶子） */
page: string;
/** 设置项名称（中文原文键，走 t() 翻译） */
title: string;
/** 所在页签值（目标页有页签时填，跳转先切页签再定位） */
tab?: string;
/** 锚点：目标元素 data-search-target 的值 */
anchor: string;
/** 所在分组（卡片标题），补进结果路径 */
section?: string;
keywords?: string[];
}

export type SearchRegistryEntry = SearchTabEntry | SearchSettingEntry;

const paymentTabs: Array<[string, string, string[]?]> = [
['base', '基础设置'],
['wechat', '微信支付'],
['alipay', '支付宝'],
['offline', '线下支付'],
['applepay', 'Apple Pay'],
['payPal', 'PayPal'],
['huifu', '汇付天下'],
['lakala', '拉卡拉支付'],
['yeepay', '易宝支付'],
['epay', '易支付'],
['codepay', '码支付'],
['alipayF2f', '支付宝当面付'],
];

export const SEARCH_REGISTRY: SearchRegistryEntry[] = [
// ---- 页签：支付设置（PaymentSettings 已接 useSearchTab） ----
...paymentTabs.map(
([tab, title]): SearchTabEntry => ({
kind: 'tab',
id: `tab:paymentSetting:${tab}`,
page: 'paymentSetting',
title,
tab,
keywords: ['支付设置', '支付渠道'],
}),
),
// ---- 页签：账号管理（AccountManage 已接 useSearchTab） ----
{ kind: 'tab', id: 'tab:accountManage:accounts', page: 'accountManage', title: '账号管理', tab: 'accounts'},
{
kind: 'tab',
id: 'tab:accountManage:apiToken',
page: 'accountManage',
title: 'API Token',
tab: 'apiToken',
keywords: ['令牌', '开放接口'],
},
// ---- 页签：买家秀（BuyerShow 已接 useSearchTab） ----
{ kind: 'tab', id: 'tab:buyerShowManage:list', page: 'buyerShowManage', title: '买家秀', tab: 'list'},
{ kind: 'tab', id: 'tab:buyerShowManage:groups', page: 'buyerShowManage', title: '分组', tab: 'groups', keywords: ['买家秀']},
{ kind: 'tab', id: 'tab:buyerShowManage:comments', page: 'buyerShowManage', title: '评论', tab: 'comments', keywords: ['买家秀']},
{ kind: 'tab', id: 'tab:buyerShowManage:settings', page: 'buyerShowManage', title: '设置', tab: 'settings', keywords: ['买家秀设置']},

// ---- 设置项：支付基础设置（AutoConfigPage 字段锚点 config:<key>） ----
{
kind: 'setting',
id: 'setting:payment:useSurplus',
page: 'paymentSetting',
tab: 'base',
title: '余额支付',
anchor: 'config:useSurplus',
section: '基础支付设置',
},
{
kind: 'setting',
id: 'setting:payment:usePoints',
page: 'paymentSetting',
tab: 'base',
title: '积分抵扣',
anchor: 'config:usePoints',
section: '基础支付设置',
},
{
kind: 'setting',
id: 'setting:payment:useCoupon',
page: 'paymentSetting',
tab: 'base',
title: '优惠券',
anchor: 'config:useCoupon',
section: '基础支付设置',
keywords: ['结算优惠券开关'],
},
{
kind: 'setting',
id: 'setting:payment:useCredit',
page: 'paymentSetting',
tab: 'base',
title: '账期支付',
anchor: 'config:useCredit',
section: '基础支付设置',
keywords: ['授信'],
},
{
kind: 'setting',
id: 'setting:payment:paymentOrder',
page: 'paymentSetting',
tab: 'base',
title: '支付顺序',
anchor: 'config:paymentOrder',
section: '支付顺序',
},
{
kind: 'setting',
id: 'setting:payment:useWechat',
page: 'paymentSetting',
tab: 'wechat',
title: '微信支付开关',
anchor: 'config:useWechat',
section: '微信支付设置',
},
{
kind: 'setting',
id: 'setting:payment:wechatPayMchid',
page: 'paymentSetting',
tab: 'wechat',
title: '微信商户号',
anchor: 'config:wechatPayMchid',
section: '微信支付设置',
keywords: ['mchid'],
},
{
kind: 'setting',
id: 'setting:payment:wechatMiniProgramAppId',
page: 'paymentSetting',
tab: 'wechat',
title: '微信小程序 AppId',
anchor: 'config:wechatMiniProgramAppId',
section: '微信小程序支付',
},

// ---- 设置项：全局设置 ----
{
kind: 'setting',
id: 'setting:global:storageType',
page: 'globalSetting',
title: '存储方式',
anchor: 'config:storageType',
keywords: ['OSS', '云存储', '本地存储'],
},
{
kind: 'setting',
id: 'setting:global:navTheme',
page: 'globalSetting',
title: '外观',
anchor: 'config:navTheme',
keywords: ['深色模式', '浅色'],
},
{
kind: 'setting',
id: 'setting:global:primaryColor',
page: 'globalSetting',
title: '主题色',
anchor: 'config:primaryColor',
},
{
kind: 'setting',
id: 'setting:global:layout',
page: 'globalSetting',
title: '布局',
anchor: 'config:layout',
keywords: ['顶部菜单', '混合菜单'],
},
{
kind: 'setting',
id: 'setting:global:selectSearchType',
page: 'globalSetting',
title: '搜索方式',
anchor: 'config:selectSearchType',
keywords: ['Elasticsearch', '搜索引擎'],
},

// ---- 设置项：SEO 设置 ----
{
kind: 'setting',
id: 'setting:seo:seoCategoryEnable',
page: 'seoSettings',
title: '商品类目链接使用',
anchor: 'config:seoCategoryEnable',
keywords: ['SEO链接'],
},
{
kind: 'setting',
id: 'setting:seo:seoProductEnable',
page: 'seoSettings',
title: '商品链接使用',
anchor: 'config:seoProductEnable',
keywords: ['SEO链接'],
},

// ---- 设置项：买家秀设置页签 ----
{
kind: 'setting',
id: 'setting:buyerShow:publishNeedOrder',
page: 'buyerShowManage',
tab: 'settings',
title: '发布是否要求用户已下单',
anchor: 'config:buyerShowPublishNeedOrder',
keywords: ['买家秀'],
},
];
