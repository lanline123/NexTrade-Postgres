import {
  IconApartment, IconBell, IconBox, IconBriefcase, IconCart, IconCreditCard, IconExport, IconFile, IconHistogram, IconLink, IconList, IconMapPin, IconMenu, IconNoteMoney, IconPriceTag, IconSafe, IconSend, IconSetting, IconUserGroup, IconVolume2,
} from '@douyinfe/semi-icons';
import { navGroups, type NavGroup } from './adminMenu';

/**
 * 角色专属菜单组（旧版 asyncRoutes 按角色加载的页面集，报告 §5 四大孤儿域）。
 * 平台端（admin）沿用 navGroups；商户端（shop）/供应商端（vendor）在平台组后
 * 追加自己的自助页面组 —— 这些页面在旧版平台端没有对应物，正是此前整块缺失的
 * 「资产中心 / 财务中心 / 设置与库存」。AdminLayout 按 localStorage.adminType 合并。
 */

/** 商户端（adminType=shop）：资产中心 + 店铺设置（旧 merchant/capitalfund + merchant/setting）。 */
export const shopNavGroups: NavGroup[] = [
  {
    key: 'shopWorkbench',
    label: '门店工作台',
    icon: <IconBriefcase />,
    items: [
      { key: 'storeWorkbench', label: '工作台', icon: <IconBox /> },
      { key: 'platformAnnouncement', label: '平台公告', icon: <IconBell /> },
    ],
  },
  {
    key: 'shopCapital',
    label: '资产中心',
    icon: <IconNoteMoney />,
    items: [
      { key: 'dashboardManage', label: '资产总览', icon: <IconHistogram /> },
      { key: 'balanceManage', label: '余额明细', icon: <IconList /> },
      { key: 'shopDepositManage', label: '店铺保证金', icon: <IconSafe /> },
      { key: 'withdrawManage', label: '提现管理', icon: <IconExport /> },
      { key: 'accountListManage', label: '收款账户', icon: <IconCreditCard /> },
      { key: 'financialLogManage', label: '资金流水', icon: <IconNoteMoney /> },
      { key: 'merchantApplyManage', label: '商户进件', icon: <IconFile /> },
    ],
  },
  {
    key: 'shopPromotion',
    label: '推广中心',
    icon: <IconVolume2 />,
    items: [{ key: 'adPromotionManage', label: '我的推广' }],
  },
  {
    key: 'shopSetting',
    label: '店铺设置',
    icon: <IconApartment />,
    items: [
      { key: 'ShopInfoManage', label: '店铺信息', icon: <IconApartment /> },
      { key: 'shopProductCategoryManage', label: '店铺商品分类', icon: <IconMenu /> },
      { key: 'ShopTeamManage', label: '店铺团队', icon: <IconUserGroup /> },
      { key: 'shippingTplManage', label: '配送模板', icon: <IconSend /> },
      { key: 'baseReceiptManage', label: '收货设置', icon: <IconMapPin /> },
      { key: 'enquiryManage', label: '询价管理', icon: <IconPriceTag /> },
    ],
  },
];

/** 供应商端（adminType=vendor）：财务中心 + 设置与自有库存（旧 vendor/finance + vendor/setting|stock）。 */
export const vendorNavGroups: NavGroup[] = [
  {
    key: 'vendorCapital',
    label: '财务中心',
    icon: <IconNoteMoney />,
    items: [
      { key: 'dashboardManage', label: '资产总览', icon: <IconHistogram /> },
      { key: 'balanceManage', label: '余额明细', icon: <IconList /> },
      { key: 'vendorDepositManage', label: '供应商保证金', icon: <IconSafe /> },
      { key: 'withdrawManage', label: '提现管理', icon: <IconExport /> },
      { key: 'accountListManage', label: '收款账户', icon: <IconCreditCard /> },
      { key: 'financialLogManage', label: '财务日志', icon: <IconNoteMoney /> },
      { key: 'vendorSettlementManage', label: '结算单', icon: <IconNoteMoney /> },
    ],
  },
  {
    key: 'vendorSetting',
    label: '供应商设置',
    icon: <IconSetting />,
    items: [
      { key: 'vendorInfoManage', label: '供应商信息', icon: <IconBriefcase /> },
      { key: 'vendorUserManage', label: '员工管理', icon: <IconUserGroup /> },
      { key: 'bindShopManager', label: '绑定店铺', icon: <IconLink /> },
    ],
  },
  {
    // FIX2-B 双模式供应商端：采购订单/对账/退货（059 authority 种子
    // vendorPurchase*Manage 承接面，复用采购页+后端本家作用域）。
    key: 'vendorPurchase',
    label: '采购进货',
    icon: <IconCart />,
    items: [
      { key: 'vendorPurchaseOrderManage', label: '采购订单', icon: <IconList /> },
      { key: 'vendorPurchaseReconciliationManage', label: '采购对账', icon: <IconCreditCard /> },
      { key: 'vendorPurchaseReturnManage', label: '采购退货', icon: <IconExport /> },
    ],
  },
  {
    key: 'vendorStock',
    label: '自有库存',
    icon: <IconBox />,
    items: [
      { key: 'vendorProductStockManage', label: '商品库存', icon: <IconBox /> },
      { key: 'vendorStockLogManage', label: '库存流水', icon: <IconList /> },
    ],
  },
];

/** 平台端：原菜单不变。 */
export const adminNavGroups: NavGroup[] = navGroups;

/** 按角色取有效菜单（AdminLayout 使用）。 */
export function navGroupsForRole(adminType: string | null): NavGroup[] {
  if (!adminType || adminType === 'admin') return navGroups;
  // 商品活动说明由平台统一维护，和服务端 platform_only 保持一致。
  const groups = navGroups.map(group => group.key !== 'promotion' ? group : {
    ...group,
    items: group.items.map(item => item.key !== 'promotion1' ? item : {
      ...item,
      children: item.children?.filter(child => child.key !== 'productActivityNotes'),
    }),
  });
  if (adminType === 'shop') return [...groups, ...shopNavGroups];
  if (adminType === 'vendor') return [...groups, ...vendorNavGroups];
  return groups;
}
