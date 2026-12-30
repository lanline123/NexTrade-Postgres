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
* - 设置项主体由 scripts/gen-search-registry.cjs 从设置定义静态生成
* （registry.generated.ts，463 条量级），本文件只手写页签与带别名
* 关键词的设置项；手写条目与生成条目同 page+anchor 时手写优先。
* - fallbackAnchor：目标字段被开关 visibleWhen 隐藏时闪烁的开关锚点
* （照 v6 fallback 口径：闪开关 + 提示，绝不自动打开开关）。
* - 防漂移校验：scripts/verify-search-registry.cjs 核对生成物最新、
* page key 存在、id 唯一、页签目标页已接 useSearchTab、fallback 同页存在。
*/

import { GENERATED_SETTING_ENTRIES } from './registry.generated';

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
/** 被开关隐藏时闪烁的开关锚点（data-search-target 值） */
fallbackAnchor?: string;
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

const MANUAL_REGISTRY: SearchRegistryEntry[] = [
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

// ---- 页签：账号管理两步验证（AccountManage 已接 useSearchTab） ----
{ kind: 'tab', id: 'tab:accountManage:twoFactor', page: 'accountManage', title: '两步验证', tab: 'twoFactor', keywords: ['双因素认证', 'TOTP'] },
// ---- 页签：通知设置（NoticeSettings 已接 useSearchTab） ----
{ kind: 'tab', id: 'tab:baseNoticeManage:msg', page: 'baseNoticeManage', title: '短信通知设置', tab: 'msg', keywords: ['短信', 'SMS'] },
{ kind: 'tab', id: 'tab:baseNoticeManage:email', page: 'baseNoticeManage', title: '邮件通知设置', tab: 'email', keywords: ['邮件', 'SMTP'] },
{ kind: 'tab', id: 'tab:baseNoticeManage:ding', page: 'baseNoticeManage', title: '钉钉通知设置', tab: 'ding', keywords: ['钉钉'] },
{ kind: 'tab', id: 'tab:baseNoticeManage:wxwork', page: 'baseNoticeManage', title: '企业微信通知设置', tab: 'wxwork', keywords: ['企业微信'] },
// ---- 页签：SEO 收录与内容检查（SeoCheckPage 已接 useSearchTab） ----
{ kind: 'tab', id: 'tab:seoCheckManage:indexing', page: 'seoCheckManage', title: '收录检查', tab: 'indexing', keywords: ['SEO'] },
{ kind: 'tab', id: 'tab:seoCheckManage:issues', page: 'seoCheckManage', title: '内容排查', tab: 'issues', keywords: ['SEO'] },
// ---- 页签：权限目录（Authorities 已接 useSearchTab） ----
{ kind: 'tab', id: 'tab:authorityManage:admin', page: 'authorityManage', title: '管理后台', tab: 'admin', keywords: ['权限'] },
{ kind: 'tab', id: 'tab:authorityManage:shop', page: 'authorityManage', title: '店铺后台', tab: 'shop', keywords: ['权限'] },
// ---- 页签：内容管理（Content 已接 useSearchTab） ----
{ kind: 'tab', id: 'tab:content:articles', page: 'content', title: '文章管理', tab: 'articles' },
{ kind: 'tab', id: 'tab:content:categories', page: 'content', title: '文章分类', tab: 'categories' },
// ---- 页签：品牌管理（Brands 已接 useSearchTab） ----
{ kind: 'tab', id: 'tab:brandManage:manage', page: 'brandManage', title: '品牌管理', tab: 'manage' },
{ kind: 'tab', id: 'tab:brandManage:audit', page: 'brandManage', title: '品牌审核', tab: 'audit' },
// ---- 页签：商品评价（Comments 已接 useSearchTab） ----
{ kind: 'tab', id: 'tab:commentManage:all', page: 'commentManage', title: '全部评价', tab: 'all' },
{ kind: 'tab', id: 'tab:commentManage:pics', page: 'commentManage', title: '有晒单', tab: 'pics' },
// ---- 页签：广告投放（AdCampaignManage 已接 useSearchTab） ----
{ kind: 'tab', id: 'tab:adCampaignManage:pending', page: 'adCampaignManage', title: '待审核', tab: 'pending', keywords: ['广告投放'] },
{ kind: 'tab', id: 'tab:adCampaignManage:all', page: 'adCampaignManage', title: '全部投放', tab: 'all', keywords: ['广告投放'] },

{
kind: 'setting',
id: 'setting:systemMode:isGuestCheckout',
page: 'systemMode',
title: '允许游客下单',
anchor: 'config:isGuestCheckout',
keywords: ['isGuestCheckout', '游客购买模式', '游客可以购买', '免登录购买', '游客结算'],
},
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

{
kind: 'setting',
id: 'setting:seo:seoTemplates',
page: 'seoSettings',
title: 'TDK 模板',
anchor: 'config:seoTemplates',
keywords: ['SEO模板', '标题模板', '网站名称', '分享图'],
},

// ---- 设置项：交易设置金财自动开票专区（AutoConfigPage 字段锚点） ----
{
kind: 'setting',
id: 'setting:shopping:invoiceAutoEnabled',
page: 'baseShoppingManage',
title: '金财自动开票开关',
anchor: 'config:invoiceAutoEnabled',
section: '金财自动开票',
keywords: ['金财', '自动开票', '电子发票'],
},
{
kind: 'setting',
id: 'setting:kefu:botName',
page: 'kefuAccessSetting',
title: 'AI 客服形象',
anchor: 'config:botName',
section: 'AI 自动接待',
keywords: ['AI客服', '客服头像', '欢迎语', '服务时间'],
},
{
kind: 'setting',
id: 'setting:shopping:invoiceJcskBaseUrl',
page: 'baseShoppingManage',
title: '金财接口地址',
anchor: 'config:invoiceJcskBaseUrl',
section: '金财自动开票',
},
{
kind: 'setting',
id: 'setting:shopping:invoiceJcskUsername',
page: 'baseShoppingManage',
title: '金财账号',
anchor: 'config:invoiceJcskUsername',
section: '金财自动开票',
},
{
kind: 'setting',
id: 'setting:shopping:invoiceJcskPassword',
page: 'baseShoppingManage',
title: '金财密码',
anchor: 'config:invoiceJcskPassword',
section: '金财自动开票',
},
{
kind: 'setting',
id: 'setting:shopping:invoiceJcskAppKey',
page: 'baseShoppingManage',
title: '金财 AppKey',
anchor: 'config:invoiceJcskAppKey',
section: '金财自动开票',
},
{
kind: 'setting',
id: 'setting:shopping:invoiceJcskAppSecret',
page: 'baseShoppingManage',
title: '金财 AppSecret（16字节）',
anchor: 'config:invoiceJcskAppSecret',
section: '金财自动开票',
},
{
kind: 'setting',
id: 'setting:shopping:invoiceJcskApiVersion',
page: 'baseShoppingManage',
title: '金财接口版本',
anchor: 'config:invoiceJcskApiVersion',
section: '金财自动开票',
},
{
kind: 'setting',
id: 'setting:shopping:invoiceJcskDigitalAccountId',
page: 'baseShoppingManage',
title: '金财数电账号ID',
anchor: 'config:invoiceJcskDigitalAccountId',
section: '金财自动开票',
},
{
kind: 'setting',
id: 'setting:shopping:invoiceSellerName',
page: 'baseShoppingManage',
title: '开票销售方名称',
anchor: 'config:invoiceSellerName',
section: '金财自动开票',
},
{
kind: 'setting',
id: 'setting:shopping:invoiceSellerTaxNo',
page: 'baseShoppingManage',
title: '开票销售方税号',
anchor: 'config:invoiceSellerTaxNo',
section: '金财自动开票',
},
{
kind: 'setting',
id: 'setting:shopping:invoiceTaxCode',
page: 'baseShoppingManage',
title: '开票税收分类编码',
anchor: 'config:invoiceTaxCode',
section: '金财自动开票',
},
{
kind: 'setting',
id: 'setting:shopping:invoiceTaxName',
page: 'baseShoppingManage',
title: '开票税收分类名称',
anchor: 'config:invoiceTaxName',
section: '金财自动开票',
},
{
kind: 'setting',
id: 'setting:shopping:invoiceTaxRate',
page: 'baseShoppingManage',
title: '开票税率',
anchor: 'config:invoiceTaxRate',
section: '金财自动开票',
},
{
kind: 'setting',
id: 'setting:shopping:invoiceMaker',
page: 'baseShoppingManage',
title: '开票人',
anchor: 'config:invoiceMaker',
section: '金财自动开票',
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

const manualSettingKeys = new Set(
  MANUAL_REGISTRY.filter((e) => e.kind === 'setting').map((e) => `${e.page}|${e.anchor}`),
);

export const SEARCH_REGISTRY: SearchRegistryEntry[] = [
  ...MANUAL_REGISTRY,
  ...GENERATED_SETTING_ENTRIES.filter((e) => !manualSettingKeys.has(`${e.page}|${e.anchor}`)),
];
