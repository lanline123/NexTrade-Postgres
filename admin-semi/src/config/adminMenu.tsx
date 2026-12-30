import type { ReactNode } from 'react';
import {
  IconApartment, IconApps, IconArticle, IconBarChartVStroked, IconBell, IconBook, IconBox, IconBriefcase, IconCalendar, IconCart, IconCoinMoney, IconColorPalette, IconComment, IconCreditCard, IconCrown, IconCustomerSupport, IconDesktop, IconFile, IconFlag, IconGift, IconGlobe, IconHistogram, IconHistory, IconHome, IconIdCard, IconImage, IconLanguage, IconLayers, IconLive, IconLock, IconMapPin, IconMember, IconMonitorStroked, IconNoteMoney, IconOrderedList, IconPieChartStroked, IconPriceTag, IconSafe, IconSend, IconServer, IconSetting, IconShare, IconShareMoneyStroked, IconShoppingBag, IconSmartphoneStroked, IconTaskMoneyStroked, IconUndo, IconUser, IconUserGroup, IconUserSetting, IconVerify, IconVideo,
} from '@douyinfe/semi-icons';

export interface NavItem {
  key: string;
  label: string;
  /** 二级菜单图标（Semi 图标节点）；三级菜单不配图标。 */
  icon?: ReactNode;
  /**
   * 旧版 meta.blank：点击在新标签打开独立页（客服工作台 /im），见旧
   * asyncRoutes/common/customerService.ts。这类入口不作为所在分组的落地页，
   * 一级菜单点击时按旧版 resolveAccessibleRedirect 语义跳过。
   */
  blank?: boolean;
  children?: NavItem[];
}

export interface NavGroup {
  key: string;
  label: string;
  icon: ReactNode;
  items: NavItem[];
}

/** 用户既有定制菜单树为基线；新版 Java 的新增页面/分组按增量并入，任何旧入口不删除。
 * 2026-12-16 用户令【我方新增口径】：一级菜单「面板」（概览所在组）重命名为「商城」，
 * 原一级组「订单」「商品」的二级栏整体并入商城（概览→订单管理/售后管理→商品六栏），
 * item/child key 全保留，路由、权限过滤、角标（询价 enquiryManage 等）不变。
 * 2026-12-16 退款审核对齐原版 v6【原版有】：refundApplyManage 从财务「退款管理」
 * 挪到商城 › 售后管理（售后申请之后）改名「退款审核」；财务「退款管理」分组去掉，
 * 交易日志改名「交易对账」，退款日志改名「退款流水」并入交易对账页签（菜单隐藏）。 */
export const navGroups: NavGroup[] = [
  {
    "key": "customerService",
    "label": "客服",
    "icon": <IconComment />,
    "items": [
      {
        "key": "customerService0",
        "label": "客服工作台",
        "icon": <IconCustomerSupport />,
        "blank": true
      },
      {
        "key": "kefuH5",
        "label": "客服工作台（移动端）",
        "icon": <IconCustomerSupport />,
        "blank": true
      },
      {
        "key": "customerService1",
        "label": "历史会话",
        "icon": <IconHistory />,
        "children": [
          {
            "key": "kefuHistoryList",
            "label": "历史会话列表"
          }
        ]
      },
      {
        "key": "customerService3",
        "label": "客服管理",
        "icon": <IconUserSetting />,
        "children": [
          {
            "key": "kefuManageList",
            "label": "客服列表"
          }
        ]
      },
      {
        "key": "customerService2",
        "label": "个人设置",
        "icon": <IconUser />,
        "children": [
          {
            "key": "kefuQuickReply",
            "label": "快捷回复"
          },
          {
            "key": "kefuAccountInfo",
            "label": "账户信息"
          }
        ]
      },
      {
        "key": "customerService4",
        "label": "系统设置",
        "icon": <IconSetting />,
        "children": [
          {
            "key": "kefuSetting",
            "label": "客服设置"
          },
          {
            "key": "kefuAccessSetting",
            "label": "接入规则"
          }
        ]
      },
      {
        "key": "kefuAi",
        "label": "智能客服",
        "icon": <IconCustomerSupport />,
        "children": [
          {
            "key": "aiKefuSetting",
            "label": "接待设置"
          },
          {
            "key": "aiKnowledgeList",
            "label": "知识库"
          },
          {
            "key": "aiReceptionRecord",
            "label": "接待记录"
          }
        ]
      }
    ]
  },
  {
    "key": "pos",
    "label": "收银",
    "icon": <IconShoppingBag />,
    "items": [
      {
        "key": "pos0",
        "label": "收银工作台",
        "icon": <IconDesktop />
      },
      {
        "key": "pos1",
        "label": "收银设置",
        "icon": <IconSetting />,
        "children": [
          {
            "key": "posOrderSetting",
            "label": "收银设置"
          },
          {
            "key": "posCashierDeviceList",
            "label": "设备管理"
          },
          {
            "key": "posReceiptPrint",
            "label": "小票打印"
          },
          {
            "key": "printDesignerManage",
            "label": "打印设计器"
          }
        ]
      },
      {
        "key": "pos2",
        "label": "收银员管理",
        "icon": <IconUserGroup />,
        "children": [
          {
            "key": "posCashierList",
            "label": "收银员列表"
          }
        ]
      }
    ]
  },
  {
    "key": "panel",
    "label": "商城",
    "icon": <IconHome />,
    "items": [
      {
        "key": "dashboard",
        "label": "概览",
        "icon": <IconHome />
      },
      {
        "key": "order0",
        "label": "订单管理",
        "icon": <IconOrderedList />,
        "children": [
          {
            "key": "orders",
            "label": "全部订单"
          },
          {
            "key": "cycleBuyManage",
            "label": "周期购订单"
          },
          {
            "key": "deliverManage",
            "label": "发货管理"
          },
          {
            "key": "kitchenBoard",
            "label": "后厨出单"
          },
          {
            "key": "exchangeOrderManage",
            "label": "积分订单"
          },
          {
            "key": "orderExportManage",
            "label": "订单导出"
          },
          {
            "key": "proxyShoppingManage",
            "label": "代客下单"
          },
          {
            "key": "proxyHallManage",
            "label": "接单大厅"
          }
        ]
      },
      {
        "key": "order1",
        "label": "售后管理",
        "icon": <IconUndo />,
        "children": [
          {
            "key": "aftersalesManage",
            "label": "售后申请"
          },
          {
            "key": "refundApplyManage",
            "label": "退款审核"
          }
        ]
      }
    ,
      {
        "key": "product0",
        "label": "商品管理",
        "icon": <IconShoppingBag />,
        "children": [
          {
            "key": "products",
            "label": "商品列表"
          },
          {
            "key": "productOverviewManage",
            "label": "商品概览"
          },
          {
            "key": "productAuditManage",
            "label": "商品审核"
          },
          {
            "key": "categoryManage",
            "label": "商品类目"
          },
          {
            "key": "brandManage",
            "label": "商品品牌"
          },
          {
            "key": "productGroupManage",
            "label": "商品分组"
          },
          {
            "key": "commentManage",
            "label": "商品评价"
          },
          {
            "key": "productAttributesTplManage",
            "label": "属性模板"
          },
          {
            "key": "productServicesManage",
            "label": "商品服务"
          },
          {
            "key": "afterSalesServiceManage",
            "label": "售后说明"
          }
        ]
      },
      {
        "key": "product1",
        "label": "批量操作",
        "icon": <IconLayers />,
        "children": [
          {
            "key": "productBatchExportManage",
            "label": "批量导出"
          },
          {
            "key": "productBatchAddManage",
            "label": "批量上传"
          },
          {
            "key": "productBatchEditManage",
            "label": "批量修改"
          }
        ]
      },
      {
        "key": "product2",
        "label": "库存管理",
        "icon": <IconBox />,
        "children": [
          {
            "key": "storeInventoryCalendarManage",
            "label": "库存日历"
          },
          {
            "key": "inventoryQueryManage",
            "label": "库存查询"
          },
          {
            "key": "inventoryGoodsArePutIntoStorageManage",
            "label": "商品入库"
          },
          {
            "key": "inventoryGoodsArePutOutOfStorageManage",
            "label": "商品出库"
          },
          {
            "key": "inventoryAdjustmentManage",
            "label": "库存调整"
          },
          {
            "key": "storeInventoryTransferManage",
            "label": "库存调拨"
          },
          {
            "key": "productInventoryLogManage",
            "label": "库存日志"
          },
          {
            "key": "stockWarningManage",
            "label": "库存预警"
          }
        ]
      },
      {
        "key": "product3",
        "label": "询价管理",
        "icon": <IconPriceTag />,
        "children": [
          {
            "key": "enquiryManage",
            "label": "商品询价"
          }
        ]
      },
      {
        "key": "product4",
        "label": "拍卖",
        "icon": <IconCoinMoney />,
        "children": [
          {
            "key": "auctionItemManage",
            "label": "拍卖商品"
          },
          {
            "key": "auctionSessionManage",
            "label": "拍卖场次"
          },
          {
            "key": "auctionDepositManage",
            "label": "拍卖保证金流水"
          },
          {
            "key": "auctionBreachManage",
            "label": "拍卖违约处理"
          },
          {
            "key": "auctionSettings",
            "label": "拍卖设置"
          }
        ]
      },
      {
        "key": "product5",
        "label": "商品对接",
        "icon": <IconLayers />,
        "children": [
          {
            "key": "upstreamSourceManage",
            "label": "上游货源"
          },
          {
            "key": "fulfillmentTemplateManage",
            "label": "填单模板"
          }
        ]
      }
    
    ]
  },
  {
    "key": "data",
    "label": "数据",
    "icon": <IconBarChartVStroked />,
    "items": [
      {
        "key": "panel1",
        "label": "销售统计",
        "icon": <IconHistogram />,
        "children": [
          {
            "key": "statisticsOrder",
            "label": "销售概览"
          },
          {
            "key": "statisticsSale",
            "label": "销售明细"
          },
          {
            "key": "saleTargets",
            "label": "销售指标"
          },
          {
            "key": "statisticsGoods",
            "label": "销售排行"
          }
        ]
      },
      {
        "key": "panel2",
        "label": "用户统计",
        "icon": <IconPieChartStroked />,
        "children": [
          {
            "key": "statisticsUser",
            "label": "用户概览"
          },
          {
            "key": "statisticsAccess",
            "label": "访问统计"
          },
          {
            "key": "consumerRanking",
            "label": "消费排行"
          },
          {
            "key": "newMembers",
            "label": "新增会员"
          }
        ]
      }
    ]
  },
  {
    "key": "organize",
    "label": "组织",
    "icon": <IconApartment />,
    "items": [
      {
        "key": "organize0",
        "label": "店铺管理",
        "icon": <IconApartment />,
        "children": [
          {
            "key": "shopManage",
            "label": "店铺列表"
          },
          {
            "key": "adCampaignManage",
            "label": "投流管理"
          },
          {
            "key": "shopGroupManage",
            "label": "店铺分组"
          },
          {
            "key": "shopSettingsManage",
            "label": "店铺设置"
          },
          {
            "key": "shopTipManage",
            "label": "标签管理"
          },
          {
            "key": "shopLabelManage",
            "label": "店铺标签"
          },
          {
            "key": "shopMiniProgramManage",
            "label": "店铺小程序"
          },
          {
            "key": "ShopInfoManage",
            "label": "店铺信息"
          },
          {
            "key": "ShopTeamManage",
            "label": "团队管理"
          },
          {
            "key": "EmployeeManagement",
            "label": "商家员工"
          },
          {
            "key": "EmployeeLogManagement",
            "label": "员工日志"
          }
        ]
      },
      {
        "key": "organize1",
        "label": "供应商管理",
        "icon": <IconBriefcase />,
        "children": [
          {
            "key": "vendorProductManage",
            "label": "供应商商品（平台）"
          },
          {
            "key": "vendorOrderManage",
            "label": "供应商订单"
          },
          {
            "key": "vendorListManage",
            "label": "供应商列表"
          },
          {
            "key": "vendorSettingManage",
            "label": "供应商设置"
          },
          {
            "key": "vendorUserManage",
            "label": "供应商员工"
          },
          {
            "key": "bindShopManager",
            "label": "绑定店铺"
          }
        ]
      },
      {
        "key": "organize2",
        "label": "门店管理",
        "icon": <IconMapPin />,
        "children": [
          {
            "key": "storeListManage",
            "label": "门店列表"
          },
          {
            "key": "storeMapManage",
            "label": "门店分布图"
          },
          {
            "key": "storeSettingsManage",
            "label": "门店设置"
          },
          {
            "key": "storeAreaManage",
            "label": "区域管理"
          },
          {
            "key": "storeTipManage",
            "label": "标签管理"
          }
        ]
      },
      {
        "key": "organize3",
        "label": "自提点管理",
        "icon": <IconFlag />,
        "children": [
          {
            "key": "storeSelfPackListManage",
            "label": "自提点列表"
          }
        ]
      },
      {
        "key": "organize4",
        "label": "员工管理",
        "icon": <IconUserGroup />,
        "children": [
          {
            "key": "deliverymanList",
            "label": "配送员管理"
          },
          {
            "key": "servicemanList",
            "label": "服务员管理"
          },
          {
            "key": "staffApplyManage",
            "label": "入驻审核"
          },
          {
            "key": "deliveryOrderManage",
            "label": "派送单管理"
          },
          {
            "key": "riderTrackManage",
            "label": "骑手定位轨迹"
          }
        ]
      },
      {
        "key": "organize5",
        "label": "商户管理",
        "icon": <IconIdCard />,
        "children": [
          {
            "key": "applyManage",
            "label": "入驻申请"
          },
          {
            "key": "adminMerchantManage",
            "label": "商户管理"
          },
          {
            "key": "investmentManage",
            "label": "招商内容"
          },
          {
            "key": "adminMerchantSettingsManage",
            "label": "商户设置"
          }
        ]
      },
      {
        "key": "organize6",
        "label": "万象互联",
        "icon": <IconGlobe />,
        "children": [
          {
            "key": "orgOverview",
            "label": "组织概览"
          },
          {
            "key": "hubLinks",
            "label": "成员连接"
          },
          {
            "key": "hubPairing",
            "label": "配对审批"
          },
          {
            "key": "myLinks",
            "label": "我的连接"
          },
          {
            "key": "hubCredentials",
            "label": "API 凭证"
          },
          {
            "key": "hubAggregation",
            "label": "联邦商品聚合"
          },
          {
            "key": "hubMembers",
            "label": "会员联邦"
          },
          {
            "key": "hubOrders",
            "label": "订单上行"
          },
          {
            "key": "hubSso",
            "label": "登录互认"
          },
          {
            "key": "hubConfig",
            "label": "配置分发"
          },
          {
            "key": "hubXOrders",
            "label": "跨店订单"
          },
          {
            "key": "hubWallet",
            "label": "中央账本"
          },
          {
            "key": "hubSettlement",
            "label": "联邦结算"
          }
        ]
      },
      {
        "key": "organize7",
        "label": "商品流通",
        "icon": <IconLayers />,
        "children": [
          {
            "key": "feedKeyManage",
            "label": "对接 API 管理"
          }
        ]
      }
    ]
  },
  {
    "key": "live",
    "label": "直播",
    "icon": <IconLive />,
    "items": [
      {
        "key": "live0",
        "label": "小程序直播",
        "icon": <IconLive />,
        "children": [
          {
            "key": "wechatLive",
            "label": "小程序直播"
          },
          {
            "key": "wechatLiveProduct",
            "label": "直播商品"
          }
        ]
      },
      {
        "key": "live1",
        "label": "视频号",
        "icon": <IconVideo />,
        "children": [
          {
            "key": "videoNumber",
            "label": "视频号列表"
          }
        ]
      }
    ]
  },
  {
    "key": "promotion",
    "label": "营销",
    "icon": <IconGift />,
    "items": [
      {
        "key": "promotion0",
        "label": "营销概览",
        "icon": <IconBarChartVStroked />
      },
      {
        "key": "promotion1",
        "label": "营销管理",
        "icon": <IconGift />,
        "children": [
          {
            "key": "couponManage",
            "label": "优惠券"
          },
          {
            "key": "seckillManage",
            "label": "限时秒杀"
          },
          {
            "key": "productActivityNotes",
            "label": "商品活动说明"
          },
          {
            "key": "fullReductionManage",
            "label": "满减活动"
          },
          {
            "key": "rewardGiftManage",
            "label": "满赠活动"
          },
          {
            "key": "limitdiscountManage",
            "label": "限时折扣"
          },
          {
            "key": "grouponPromotionManage",
            "label": "拼团活动"
          },
          {
            "key": "productGiftManage",
            "label": "活动赠品"
          },
          {
            "key": "pointsExchangeManage",
            "label": "积分商品"
          },
          {
            "key": "signInSettingManage",
            "label": "积分签到"
          },
          {
            "key": "rechargeSettingManage",
            "label": "余额充值"
          },
          {
            "key": "rechargeGiftRecordManage",
            "label": "充值赠品记录"
          },
          {
            "key": "marketingDistributionManage",
            "label": "活动下发"
          },
          {
            "key": "liveManage",
            "label": "微信直播"
          },
          {
            "key": "eCardManage",
            "label": "电子卡券"
          },
          {
            "key": "buyerShowManage",
            "label": "买家秀"
          },
          {
            "key": "giftCardManage",
            "label": "礼品卡"
          },
          {
            "key": "lotteryManage",
            "label": "抽奖"
          }
        ]
      },
      {
        "key": "promotion2",
        "label": "营销样式",
        "icon": <IconColorPalette />,
        "children": [
          {
            "key": "promotionStyleManage",
            "label": "营销配图"
          }
        ]
      }
    ]
  },
  {
    "key": "supplyChain",
    "label": "供应链",
    "icon": <IconServer />,
    "items": [
      {
        "key": "supplyChain0",
        "label": "采购管理",
        "icon": <IconCart />,
        "children": [
          {
            "key": "purchaseOrderManage",
            "label": "采购订单"
          },
          {
            "key": "purchaseReceiptManage",
            "label": "采购入库单"
          },
          {
            "key": "purchaseReturnManage",
            "label": "采购退货单"
          },
          {
            "key": "purchaseReconciliationManage",
            "label": "采购对账单"
          }
        ]
      },
      {
        "key": "supplyChain1",
        "label": "供应商管理",
        "icon": <IconBriefcase />,
        "children": [
          {
            "key": "selfVendorManage",
            "label": "供应商资料"
          },
          {
            "key": "selfVendorCategoryManage",
            "label": "供应商分类"
          },
          {
            "key": "selfVendorProductManage",
            "label": "采购商品关联"
          }
        ]
      },
      {
        "key": "supplyChain2",
        "label": "设置",
        "icon": <IconSetting />,
        "children": [
          {
            "key": "purchaseSettingManage",
            "label": "采购设置"
          }
        ]
      }
    ]
  },
  {
    "key": "decorate",
    "label": "装修",
    "icon": <IconApps />,
    "items": [
      {
        "key": "decorate0",
        "label": "主题风格",
        "icon": <IconColorPalette />
      },
      {
        "key": "personalizedManage",
        "label": "个性化设置",
        "icon": <IconUserSetting />
      },
      {
        "key": "decorate1",
        "label": "移动端装修",
        "icon": <IconSmartphoneStroked />,
        "children": [
          {
            "key": "mobileDecorateManage",
            "label": "页面管理"
          },
          {
            "key": "mobileNavManage",
            "label": "主导航栏"
          },
          {
            "key": "mobileSplashAdManage",
            "label": "开屏广告"
          },
          {
            "key": "mobileCatNavManage",
            "label": "分类导航"
          }
        ]
      },
      {
        "key": "decorate2",
        "label": "PC端装修",
        "icon": <IconMonitorStroked />,
        "children": [
          {
            "key": "pcDecorateManage",
            "label": "首页装修"
          },
          {
            "key": "pcDecorateCustomManage",
            "label": "自定义页装修"
          },
          {
            "key": "pcProductStyleManage",
            "label": "商品页风格"
          },
          {
            "key": "pcSearchStyleManage",
            "label": "搜索页风格"
          },
          {
            "key": "pcSearchDecorateManage",
            "label": "搜索页装修"
          },
          {
            "key": "pcLoginDecorateManage",
            "label": "登录页装修"
          },
          {
            "key": "pcDecorateOtherManage",
            "label": "其它页面"
          },
          {
            "key": "pcNavigationManage",
            "label": "导航栏"
          },
          {
            "key": "pcCatFloorManage",
            "label": "分类抽屉"
          }
        ]
      }
    ]
  },
  {
    "key": "salesman",
    "label": "分销",
    "icon": <IconShare />,
    "items": [
      {
        "key": "salesman0",
        "label": "分销概览",
        "icon": <IconShare />
      },
      {
        "key": "salesman1",
        "label": "分销设置",
        "icon": <IconSetting />,
        "children": [
          {
            "key": "promoteModeManage",
            "label": "分销模式"
          }
        ]
      },
      {
        "key": "salesman2",
        "label": "分销商品",
        "icon": <IconShoppingBag />,
        "children": [
          {
            "key": "salesmanProductManage",
            "label": "商品佣金管理"
          },
          {
            "key": "analysisTableManage",
            "label": "成交分析"
          }
        ]
      },
      {
        "key": "salesman3",
        "label": "分销员",
        "icon": <IconUserGroup />,
        "children": [
          {
            "key": "promoterManage",
            "label": "分销员管理"
          },
          {
            "key": "salesmanShopManage",
            "label": "分销小店"
          },
          {
            "key": "customerTransactionsManage",
            "label": "客户成交"
          },
          {
            "key": "subgroupManage",
            "label": "分销员分组"
          },
          {
            "key": "rankingTableManage",
            "label": "分销员排行"
          },
          {
            "key": "salesmanDetailedManage",
            "label": "分销员明细"
          }
        ]
      },
      {
        "key": "salesman4",
        "label": "分销结算",
        "icon": <IconCoinMoney />,
        "children": [
          {
            "key": "performanceSettlementSettingManage",
            "label": "结算方案设置"
          },
          {
            "key": "performanceSettlementManage",
            "label": "业绩结算"
          }
        ]
      },
      {
        "key": "salesman5",
        "label": "内容管理",
        "icon": <IconArticle />,
        "children": [
          {
            "key": "salesmanNoticeManage",
            "label": "分销攻略"
          },
          {
            "key": "materialCategoryManage",
            "label": "素材分类"
          },
          {
            "key": "materialManage",
            "label": "素材管理"
          }
        ]
      }
    ]
  },
  {
    "key": "content",
    "label": "内容",
    "icon": <IconFile />,
    "items": [
      {
        "key": "content0",
        "label": "素材管理",
        "icon": <IconImage />,
        "children": [
          {
            "key": "materialCenter",
            "label": "素材中心"
          }
        ]
      },
      {
        "key": "content1",
        "label": "文章管理",
        "icon": <IconArticle />,
        "children": [
          {
            "key": "content",
            "label": "文章列表"
          },
          {
            "key": "articleCategoryManage",
            "label": "文章分类"
          }
        ]
      },
      {
        "key": "content2",
        "label": "协议管理",
        "icon": <IconFile />,
        "children": [
          {
            "key": "serviceAgreement",
            "label": "服务协议"
          },
          {
            "key": "privacyAgreement",
            "label": "隐私政策"
          },
          {
            "key": "afterSaleService",
            "label": "售后服务"
          }
        ]
      }
    ]
  },
  {
    "key": "finance",
    "label": "财务",
    "icon": <IconCreditCard />,
    "items": [
      {
        "key": "finance0",
        "label": "会员资金管理",
        "icon": <IconMember />,
        "children": [
          {
            "key": "accountPanelManage",
            "label": "资金总览"
          },
          {
            "key": "distributionCommissionManage",
            "label": "分销佣金"
          },
          {
            "key": "userWithdrawApplyManage",
            "label": "提现管理"
          },
          {
            "key": "userRechargeOrderManage",
            "label": "充值管理"
          },
          {
            "key": "integralLogManage",
            "label": "积分日志"
          }
        ]
      },
      {
        "key": "finance1",
        "label": "分账管理",
        "icon": <IconShareMoneyStroked />,
        "children": [
          {
            "key": "profitsharingSettingManage",
            "label": "分账设置"
          },
          {
            "key": "withdrawalSettingManage",
            "label": "提现设置"
          },
          {
            "key": "categoryFeeRuleManage",
            "label": "服务费率"
          },
          {
            "key": "merchantApplicationManage",
            "label": "进件管理"
          },
          {
            "key": "subMerchantManage",
            "label": "子商户管理"
          },
          {
            "key": "profitSharingSettlementManage",
            "label": "分账结算"
          }
        ]
      },
      {
        "key": "finance2",
        "label": "店铺资金管理",
        "icon": <IconNoteMoney />,
        "children": [
          {
            "key": "shopAccountManage",
            "label": "资金概览"
          },
          {
            "key": "shopFundsManage",
            "label": "店铺资金"
          },
          {
            "key": "statementDownload",
            "label": "对账单下载"
          },
          {
            "key": "statementDetails",
            "label": "对账单明细"
          },
          {
            "key": "shopWithdrawApplyManage",
            "label": "提现管理"
          },
          {
            "key": "shopWithdrawApplySummary",
            "label": "提现汇总"
          },
          {
            "key": "financialLogManage",
            "label": "资金日志"
          }
        ]
      },
      {
        "key": "finance3",
        "label": "供应商资金管理",
        "icon": <IconCoinMoney />,
        "children": [
          {
            "key": "vendorAccountManage",
            "label": "资金概览"
          },
          {
            "key": "vendorFundsManage",
            "label": "供应商资金"
          },
          {
            "key": "vendorStatementDownload",
            "label": "对账单下载"
          },
          {
            "key": "vendorStatementDetails",
            "label": "对账单明细"
          },
          {
            "key": "vendorSettlementManage",
            "label": "供应商结算单"
          },
          {
            "key": "vendorWithdrawApplyManage",
            "label": "提现管理"
          },
          {
            "key": "vendorWithdrawApplySummary",
            "label": "提现汇总"
          },
          {
            "key": "vendorFinancialLogManage",
            "label": "资金日志"
          }
        ]
      },
      {
        "key": "financeOrderAudit",
        "label": "订单审核",
        "icon": <IconVerify />,
        "children": [
          {
            "key": "offlinePaymentClaimManage",
            "label": "线下收款审核"
          }
        ]
      },
      {
        "key": "finance4",
        "label": "账期支付",
        "icon": <IconCalendar />,
        "children": [
          {
            "key": "termOrderManage",
            "label": "账期支付订单"
          },
          {
            "key": "termPayManage",
            "label": "账期结算"
          },
          {
            "key": "termMemberManage",
            "label": "授信客户"
          }
        ]
      },
      {
        "key": "finance5",
        "label": "发票管理",
        "icon": <IconBook />,
        "children": [
          {
            "key": "userInvoiceManage",
            "label": "资质审核"
          },
          {
            "key": "orderInvoiceManage",
            "label": "发票申请"
          },
          {
            "key": "invoiceCorrectionManage",
            "label": "更正审核"
          },
          {
            "key": "invoiceSubjectManage",
            "label": "开票主体"
          }
        ]
      },
      {
        "key": "finance6",
        "label": "保证金管理",
        "icon": <IconSafe />,
        "children": [
          {
            "key": "depositSettingManage",
            "label": "保证金设置"
          },
          {
            "key": "depositRuleManage",
            "label": "保证金规则"
          },
          {
            "key": "depositPayeeAccountManage",
            "label": "保证金账户"
          },
          {
            "key": "depositAccountManage",
            "label": "保证金查询"
          },
          {
            "key": "depositPaymentAuditManage",
            "label": "款项审核"
          },
          {
            "key": "depositLogManage",
            "label": "交易明细"
          }
        ]
      },
      {
        "key": "finance8",
        "label": "交易管理",
        "icon": <IconCreditCard />,
        "children": [
          {
            "key": "payLogManage",
            "label": "交易对账"
          },
          {
            "key": "userBalanceLogManage",
            "label": "余额日志"
          },
          {
            "key": "userCashLogManage",
            "label": "现金日志"
          }
        ]
      },
      {
        "key": "finance9",
        "label": "员工收益管理",
        "icon": <IconTaskMoneyStroked />,
        "children": [
          {
            "key": "deliveryFundSettingsManage",
            "label": "配送设置"
          },
          {
            "key": "serverFundSettingsManage",
            "label": "服务设置"
          },
          {
            "key": "staffFundWalletManage",
            "label": "资金总览"
          },
          {
            "key": "staffFundWalletLogManage",
            "label": "资金日志"
          },
          {
            "key": "deliveryStaffWithdrawManage",
            "label": "配送员提现管理"
          },
          {
            "key": "serverStaffWithdrawManage",
            "label": "服务员提现管理"
          }
        ]
      }
    ]
  },
  {
    "key": "user",
    "label": "会员",
    "icon": <IconUser />,
    "items": [
      {
        "key": "user0",
        "label": "会员管理",
        "icon": <IconUser />,
        "children": [
          {
            "key": "members",
            "label": "会员列表"
          },
          {
            "key": "customerBlacklistManage",
            "label": "客户黑名单"
          },
          {
            "key": "userLevelProManage",
            "label": "会员等级设置"
          },
          {
            "key": "levelManageManage",
            "label": "会员等级设置"
          },
          {
            "key": "shopMemberSettingManage",
            "label": "会员设置"
          },
          {
            "key": "shopMemberCustomerManage",
            "label": "店铺客户"
          },
          {
            "key": "feedbackManage",
            "label": "会员留言"
          },
          {
            "key": "memberTagManage",
            "label": "会员标签"
          }
        ]
      },
      {
        "key": "user1",
        "label": "实名认证",
        "icon": <IconIdCard />,
        "children": [
          {
            "key": "userAuthenticationManage",
            "label": "认证设置"
          },
          {
            "key": "userCertificationManage",
            "label": "会员认证"
          }
        ]
      },
      {
        "key": "user2",
        "label": "消息管理",
        "icon": <IconBell />,
        "children": [
          {
            "key": "messageLogManage",
            "label": "站内信"
          },
          {
            "key": "pushLogManage",
            "label": "推送日志"
          }
        ]
      },
      {
        "key": "user3",
        "label": "付费会员",
        "icon": <IconCrown />,
        "children": [
          {
            "key": "premiumMemberManage",
            "label": "付费会员"
          },
          {
            "key": "premiumMemberRightManage",
            "label": "权益中心"
          }
        ]
      }
    ]
  },
  {
    "key": "authority",
    "label": "权限",
    "icon": <IconIdCard />,
    "items": [
      {
        "key": "authority0",
        "label": "管理员",
        "icon": <IconUserSetting />,
        "children": [
          {
            "key": "adminUserManage",
            "label": "管理员列表"
          },
          {
            "key": "adminRoleManage",
            "label": "角色列表"
          },
          {
            "key": "accountManage",
            "label": "账号管理"
          },
          {
            "key": "adminLogManage",
            "label": "操作日志"
          }
        ]
      },
      {
        "key": "authority1",
        "label": "系统权限",
        "icon": <IconLock />,
        "children": [
          {
            "key": "authorityManage",
            "label": "权限目录"
          }
        ]
      }
    ]
  },
  {
    "key": "wholesale",
    "label": "批发",
    "icon": <IconBox />,
    "items": [
      {
        "key": "wholesale0",
        "label": "批发商",
        "icon": <IconBriefcase />,
        "children": [
          {
            "key": "wholesalerManage",
            "label": "批发商列表"
          },
          {
            "key": "wholesalerGradeManage",
            "label": "等级管理"
          },
          {
            "key": "wholesaleSettingManage",
            "label": "批发设置"
          }
        ]
      },
      {
        "key": "wholesale1",
        "label": "批发商品",
        "icon": <IconBox />,
        "children": [
          {
            "key": "wholesaleProductManage",
            "label": "批发商品列表"
          },
          {
            "key": "wholesaleSummaryManage",
            "label": "批发汇总"
          }
        ]
      }
    ]
  },
  {
    "key": "setting",
    "label": "设置",
    "icon": <IconSetting />,
    "items": [
      {
        "key": "setting0",
        "label": "商城设置",
        "icon": <IconSetting />,
        "children": [
          {
            "key": "baseBasicManage",
            "label": "基础信息"
          },
          {
            "key": "baseProductManage",
            "label": "商品设置"
          },
          {
            "key": "baseShoppingManage",
            "label": "交易设置"
          },
          {
            "key": "invoiceSettingManage",
            "label": "开票设置"
          },
          {
            "key": "baseOrderManage",
            "label": "订单设置"
          },
          {
            "key": "afterSalesTemplateManage",
            "label": "售后说明"
          },
          {
            "key": "baseReceiptManage",
            "label": "小票打印"
          },
          {
            "key": "printLogManage",
            "label": "打印日志"
          },
          {
            "key": "priceDisplaySettings",
            "label": "价格显示"
          },
          {
            "key": "paidCancelRefundSettings",
            "label": "买家取消退款"
          },
          {
            "key": "giftOrderSettings",
            "label": "送礼物设置"
          },
          {
            "key": "buyStyleSettings",
            "label": "购买按钮样式"
          },
          {
            "key": "fontSettings",
            "label": "网站字体"
          },
          {
            "key": "systemMode",
            "label": "系统模式"
          },
          {
            "key": "platformMode",
            "label": "平台模式"
          },
          {
            "key": "federationSettings",
            "label": "万象互联"
          },
          {
            "key": "siteClone",
            "label": "站点搬家"
          },
          {
            "key": "takeoutManage",
            "label": "外卖聚合"
          },
          {
            "key": "adSettingsManage",
            "label": "投流定价"
          },
          {
            "key": "taxRateManage",
            "label": "税率管理"
          },
          {
            "key": "imageSearchManage",
            "label": "图像搜索"
          },
          {
            "key": "wechatLiveMiniAppSetting",
            "label": "小程序设置"
          },
          {
            "key": "storeEntryRuleSetting",
            "label": "进店规则"
          }
        ]
      },
      {
        "key": "setting1",
        "label": "配送设置组",
        "icon": <IconSend />,
        "children": [
          {
            "key": "logisticsManage",
            "label": "配送设置"
          },
          {
            "key": "storePickupSettingManage",
            "label": "自提设置"
          },
          {
            "key": "storeAppointmentTplManage",
            "label": "预约模板"
          },
          {
            "key": "intraCityDeliveryManage",
            "label": "同城配送"
          },
          {
            "key": "storeAmapSetting",
            "label": "地图设置"
          },
          {
            "key": "homeServiceManage",
            "label": "上门服务"
          },
          {
            "key": "logisticsCompanyManage",
            "label": "物流公司"
          },
          {
            "key": "shippingTypeManage",
            "label": "配送类型"
          },
          {
            "key": "shippingTplManage",
            "label": "运费模板"
          },
          {
            "key": "logisticsCompanyConfigManage",
            "label": "物流设置"
          }
        ]
      },
      {
        "key": "setting2",
        "label": "系统设置",
        "icon": <IconServer />,
        "children": [
          {
            "key": "globalSetting",
            "label": "全局设置"
          },
          {
            "key": "loginSetting",
            "label": "登录设置"
          },
          {
            "key": "accountSecuritySettings",
            "label": "账号安全"
          },
          {
            "key": "paymentSetting",
            "label": "支付设置"
          },
          {
            "key": "appVersionManage",
            "label": "APP版本"
          },
          {
            "key": "systemUpdate",
            "label": "系统更新"
          },
          {
            "key": "delayedTaskManage",
            "label": "延迟任务"
          },
          {
            "key": "logisticsApiLogManage",
            "label": "物流接口日志"
          },
          {
            "key": "clientReleaseManage",
            "label": "客户端发版登记"
          },
          {
            "key": "regionManage",
            "label": "地区管理"
          },
          {
            "key": "licensed",
            "label": "授权信息"
          }
        ]
      },
      {
        "key": "setting6",
        "label": "SEO",
        "icon": <IconGlobe />,
        "children": [
          {
            "key": "seoSettings",
            "label": "SEO设置"
          },
          {
            "key": "seoTdkManage",
            "label": "TDK与分享"
          },
          {
            "key": "seoCheckManage",
            "label": "收录与内容检查"
          },
          {
            "key": "opsCodeSettings",
            "label": "运营代码与验证"
          },
          {
            "key": "friendLinksManage",
            "label": "友情链接"
          }
        ]
      },
      {
        "key": "setting3",
        "label": "多语言管理",
        "icon": <IconLanguage />,
        "children": [
          {
            "key": "languagesListManage",
            "label": "语言管理"
          },
          {
            "key": "aiImageSettingManage",
            "label": "图片智能处理"
          },
          {
            "key": "translationContentManage",
            "label": "翻译内容维护"
          },
          {
            "key": "currencyManagementManage",
            "label": "币种管理"
          },
          {
            "key": "areaCodeManage",
            "label": "区号管理"
          },
          {
            "key": "verbalAssociationManage",
            "label": "语言关联设置"
          }
        ]
      },
      {
        "key": "setting4",
        "label": "消息设置",
        "icon": <IconBell />,
        "children": [
          {
            "key": "baseNoticeManage",
            "label": "通知设置"
          },
          {
            "key": "mailTemplateManage",
            "label": "邮件模板"
          },
          {
            "key": "messageTypeManage",
            "label": "消息管理"
          },
          {
            "key": "platformAnnouncement",
            "label": "平台公告"
          },
          {
            "key": "voiceBroadcastManage",
            "label": "语音播报"
          }
        ]
      },
      {
        "key": "setting5",
        "label": "微信公众号",
        "icon": <IconComment />,
        "children": [
          {
            "key": "wechatMenu",
            "label": "公众号菜单"
          },
          {
            "key": "wechatKeywordReply",
            "label": "关键字回复"
          },
          {
            "key": "wechatAutoReply",
            "label": "自动回复设置"
          }
        ]
      }
    ]
  },
  {
    "key": "ai",
    "label": "AI",
    "icon": <IconApps />,
    "items": [
      {
        "key": "aiAssistantManage",
        "label": "AI 助手",
        "children": [
          {
            "key": "aiAssistant",
            "label": "AI 助手对话"
          },
          {
            "key": "aiUsage",
            "label": "用量记录"
          },
          {
            "key": "aiGuideSettings",
            "label": "导购配置"
          }
        ]
      },
      {
        "key": "aiMcpManage",
        "label": "MCP 管理",
        "children": [
          {
            "key": "aiMcpSettings",
            "label": "MCP 设置"
          },
          {
            "key": "aiMcpApprovals",
            "label": "审批中心"
          },
          {
            "key": "aiMcpLogs",
            "label": "操作日志"
          }
        ]
      },
      {
        "key": "aiSetting",
        "label": "AI 设置",
        "icon": <IconApps />,
        "children": [
          {
            "key": "aiChannels",
            "label": "渠道与模型"
          },
          {
            "key": "aiFeatures",
            "label": "功能开关"
          },
          {
            "key": "aiSafety",
            "label": "内容安全"
          }
        ]
      }
    ]
  }
];

export const pageTitles: Record<string, string> = {
  "aiAssistantManage": "AI 助手",
  "aiAssistant": "AI 助手对话",
  "aiChannels": "渠道与模型",
  "aiUsage": "用量记录",
  "aiGuideSettings": "导购配置",
  "aiMcpManage": "MCP 管理",
  "aiMcpSettings": "MCP 设置",
  "aiMcpApprovals": "审批中心",
  "aiMcpLogs": "操作日志",
  "customerService0": "客服工作台",
  "imWorkbench": "客服工作台",
  "kefuH5": "客服工作台（移动端）",
  "kefuHistoryList": "历史会话列表",
  "kefuQuickReply": "快捷回复",
  "kefuAccountInfo": "账户信息",
  "kefuManageList": "客服列表",
  "aiKnowledgeList": "AI知识库",
  "kefuSetting": "客服设置",
  "kefuAccessSetting": "接入规则",
  "pos0": "收银工作台",
  "posOrderSetting": "收银设置",
  "posCashierDeviceList": "设备管理",
  "posReceiptPrint": "小票打印",
  "printDesignerManage": "打印设计器",
  "posCashierList": "收银员列表",
  "dashboard": "概览",
  "statisticsOrder": "销售概览",
  "statisticsSale": "销售明细",
  "saleTargets": "销售指标",
  "statisticsGoods": "销售排行",
  "statisticsUser": "用户概览",
  "statisticsAccess": "访问统计",
  "consumerRanking": "消费排行",
  "newMembers": "新增会员",
  "shopManage": "店铺列表",
  "adCampaignManage": "投流管理",
  "shopGroupManage": "店铺分组",
  "shopTipManage": "标签管理",
  "shopLabelManage": "店铺标签",
  "shopMiniProgramManage": "店铺小程序",
  "offlinePaymentClaimManage": "线下收款审核",
  "imageSearchManage": "图像搜索",
  "vendorAccountManage": "资金概览",
  "vendorFundsManage": "供应商资金",
  "vendorFinancialLogManage": "资金日志",
  "shopSettingsManage": "店铺设置",
  "vendorProductManage": "供应商商品（平台）",
  "vendorOrderManage": "供应商订单",
  "vendorListManage": "供应商列表",
  "vendorSettingManage": "供应商设置",
  "storeListManage": "门店列表",
  "storeMapManage": "门店分布图",
  "storeSettingsManage": "门店设置",
  "storeAreaManage": "区域管理",
  "storeTipManage": "标签管理",
  "storeSelfPackListManage": "自提点列表",
  "deliverymanList": "配送员管理",
  "staffApplyManage": "入驻审核",
  "deliveryOrderManage": "派送单管理",
  "riderTrackManage": "骑手定位轨迹",
  "servicemanList": "服务员管理",
  "applyManage": "入驻申请",
  "adminMerchantManage": "商户管理",
  "investmentManage": "招商内容",
  "adminMerchantSettingsManage": "商户设置",
  "wechatLive": "小程序直播",
  "wechatLiveProduct": "直播商品",
  "videoNumber": "视频号列表",
  "products": "商品列表",
  "productAuditManage": "商品审核",
  "upstreamSourceManage": "上游货源",
  "fulfillmentTemplateManage": "填单模板",
  "categoryManage": "商品类目",
  "brandManage": "商品品牌",
  "productGroupManage": "商品分组",
  "commentManage": "商品评价",
  "productAttributesTplManage": "属性模板",
  "productServicesManage": "商品服务",
  "afterSalesServiceManage": "售后说明",
  "productBatchExportManage": "批量导出",
  "productBatchAddManage": "批量上传",
  "productBatchEditManage": "批量修改",
  "storeInventoryCalendarManage": "库存日历",
  "inventoryQueryManage": "库存查询",
  "inventoryGoodsArePutIntoStorageManage": "商品入库",
  "inventoryGoodsArePutOutOfStorageManage": "商品出库",
  "inventoryAdjustmentManage": "库存调整",
  "storeInventoryTransferManage": "库存调拨",
  "productInventoryLogManage": "库存日志",
  "stockWarningManage": "库存预警",
  "enquiryManage": "商品询价",
  "promotion0": "营销概览",
  "couponManage": "优惠券",
  "seckillManage": "限时秒杀",
  "auctionItemManage": "拍卖商品",
  "auctionSessionManage": "拍卖场次",
  "auctionDepositManage": "拍卖保证金流水",
  "auctionBreachManage": "拍卖违约处理",
  "auctionSettings": "拍卖设置",
  "productActivityNotes": "商品活动说明",
  "fullReductionManage": "满减活动",
  "rewardGiftManage": "满赠活动",
  "limitdiscountManage": "限时折扣",
  "grouponPromotionManage": "拼团活动",
  "productGiftManage": "活动赠品",
  "pointsExchangeManage": "积分商品",
  "signInSettingManage": "积分签到",
  "rechargeSettingManage": "余额充值",
  "rechargeGiftRecordManage": "充值赠品记录",
  "marketingDistributionManage": "活动下发",
  "eCardManage": "电子卡券",
  "buyerShowManage": "买家秀",
  "giftCardManage": "礼品卡",
  "lotteryManage": "抽奖",
  "promotion2": "营销样式",
  "promotionStyleManage": "营销配图",
  "orders": "全部订单",
  "cycleBuyManage": "周期购订单",
  "deliverManage": "发货管理",
  "kitchenBoard": "后厨出单",
  "exchangeOrderManage": "积分订单",
  "orderExportManage": "订单导出",
  "proxyShoppingManage": "代客下单",
  "proxyHallManage": "接单大厅",
  "aftersalesManage": "售后申请",
  "purchaseOrderManage": "采购订单",
  "purchaseReceiptManage": "采购入库单",
  "purchaseReturnManage": "采购退货单",
  "purchaseReconciliationManage": "采购对账单",
  "selfVendorManage": "供应商资料",
  "selfVendorCategoryManage": "供应商分类",
  "selfVendorProductManage": "采购商品关联",
  "purchaseSettingManage": "采购设置",
  "decorate": "装修",
  "decorate0": "主题风格",
  "decorate1": "移动端装修",
  "decorate2": "PC端装修",
  "mobileDecorateManage": "页面管理",
  "mobileSplashAdManage": "开屏广告",
  "mobileSplashAdManage2": "开屏广告",
  "mobileuserUserOverseasManage": "会员首页",
  "mobileSearchStyleManage": "搜索风格",
  "mobileNavManage": "主导航栏",
  "classifyManage": "分类页",
  "mobileUserManage": "会员首页",
  "mobileCatNavManage": "分类导航",
  "pcDecorate": "首页装修",
  "pcDecorateManage": "首页装修",
  "pcDecorateEdit": "PC可视化装修设计器",
  "pcNavigationManage": "导航栏",
  "pcCatFloorManage": "分类抽屉",
  "pcDecorateCustomManage": "自定义页装修",
  "pcProductStyleManage": "商品页风格",
  "pcSearchDecorateManage": "搜索页装修",
  "pcSearchStyleManage": "搜索页风格",
  "pcDecorateOtherManage": "其它页面",
  "pcLoginDecorateManage": "登录页装修",
  "salesman0": "分销概览",
  "promoteModeManage": "分销模式",
  "salesmanProductManage": "商品佣金管理",
  "analysisTableManage": "成交分析",
  "promoterManage": "分销员管理",
  "salesmanShopManage": "分销小店",
  "customerTransactionsManage": "客户成交",
  "subgroupManage": "分销员分组",
  "rankingTableManage": "分销员排行",
  "salesmanDetailedManage": "分销员明细",
  "performanceSettlementSettingManage": "结算方案设置",
  "performanceSettlementManage": "业绩结算",
  "salesmanNoticeManage": "分销攻略",
  "materialCategoryManage": "素材分类",
  "materialManage": "素材管理",
  "materialCenter": "素材中心",
  "content": "文章列表",
  "articleCategoryManage": "文章分类",
  "serviceAgreement": "服务协议",
  "privacyAgreement": "隐私政策",
  "afterSaleService": "售后服务",
  "accountPanelManage": "资金总览",
  "distributionCommissionManage": "分销佣金",
  "userWithdrawApplyManage": "提现管理",
  "userRechargeOrderManage": "充值管理",
  "integralLogManage": "积分日志",
  "profitsharingSettingManage": "分账设置",
  "withdrawalSettingManage": "提现设置",
  "categoryFeeRuleManage": "服务费率",
  "merchantApplicationManage": "进件管理",
  "subMerchantManage": "子商户管理",
  "profitSharingSettlementManage": "分账结算",
  "statementDownload": "对账单下载",
  "statementDetails": "对账单明细",
    "ShopInfoManage": "店铺信息",
  "ShopTeamManage": "团队管理",
  "EmployeeManagement": "商家员工",
  "EmployeeLogManagement": "员工日志",
  "vendorUserManage": "供应商员工",
  "bindShopManager": "绑定店铺",
"shopAccountManage": "资金概览",
  "shopFundsManage": "店铺资金",
  "financialLogManage": "资金日志",
  "dashboardManage": "资产总览",
  "balanceManage": "余额明细",
  "withdrawManage": "提现管理",
  "accountListManage": "收款账户",
  "shopDepositManage": "店铺保证金",
  "vendorDepositManage": "供应商保证金",
  "merchantApplyManage": "商户进件",
  "shopProductCategoryManage": "店铺商品分类",
  "adPromotionManage": "我的推广",
  "vendorInfoManage": "供应商信息",
  "vendorProductStockManage": "商品库存",
  "vendorStockLogManage": "库存流水",
  "licensed": "授权信息",
  "shopWithdrawApplyManage": "提现管理",
  "shopWithdrawApplySummary": "提现汇总",
  "vendorWithdrawApplySummary": "提现汇总",
  "vendorStatementDownload": "对账单下载",
  "vendorStatementDetails": "对账单明细",
  "vendorWithdrawApplyManage": "提现管理",
  "termOrderManage": "账期支付订单",
  "termPayManage": "账期结算",
  "termMemberManage": "授信客户",
  "userInvoiceManage": "资质审核",
  "orderInvoiceManage": "发票申请",
  "invoiceCorrectionManage": "更正审核",
  "invoiceSubjectManage": "开票主体",
  "pushLogManage": "推送日志",
  "printLogManage": "打印日志",
  "mailTemplateManage": "邮件模板",
  "depositSettingManage": "保证金设置",
  "depositRuleManage": "保证金规则",
  "depositPayeeAccountManage": "保证金账户",
  "depositAccountManage": "保证金查询",
  "depositPaymentAuditManage": "款项审核",
  "depositLogManage": "交易明细",
  "refundApplyManage": "退款审核",
  "refundLogManage": "退款流水",
  "payLogManage": "交易对账",
  "userBalanceLogManage": "余额日志",
  "userCashLogManage": "现金日志",
  "vendorSettlementManage": "供应商结算单",
  "deliveryFundSettingsManage": "配送设置",
  "serverFundSettingsManage": "服务设置",
  "staffFundWalletManage": "资金总览",
  "staffFundWalletLogManage": "资金日志",
  "deliveryStaffWithdrawManage": "配送员提现管理",
  "serverStaffWithdrawManage": "服务员提现管理",
  "members": "会员列表",
  "customerBlacklistManage": "客户黑名单",
  "userLevelProManage": "会员等级设置",
  "levelManageManage": "会员等级设置",
  "shopMemberSettingManage": "会员设置",
  "shopMemberCustomerManage": "店铺客户",
  "feedbackManage": "会员留言",
  "memberTagManage": "会员标签",
  "userAuthenticationManage": "认证设置",
  "userCertificationManage": "会员认证",
  "messageLogManage": "站内信",
  "premiumMemberManage": "付费会员",
  "premiumMemberRightManage": "权益中心",
  "adminUserManage": "管理员列表",
  "adminRoleManage": "角色列表",
  "accountManage": "账号管理",
  "adminLogManage": "操作日志",
  "authorityManage": "权限目录",
  "wholesalerManage": "批发商列表",
  "wholesalerGradeManage": "等级管理",
  "wholesaleSettingManage": "批发设置",
  "wholesaleProductManage": "批发商品列表",
  "wholesaleSummaryManage": "批发汇总",
  "baseBasicManage": "基础信息",
  "baseProductManage": "商品设置",
  "baseShoppingManage": "交易设置",
  "baseOrderManage": "订单设置",
  "afterSalesTemplateManage": "售后说明",
  "baseReceiptManage": "小票打印",
  "personalizedManage": "个性化设置",
  "priceDisplaySettings": "价格显示",
  "paidCancelRefundSettings": "买家取消退款",
  "giftOrderSettings": "送礼物设置",
  "buyStyleSettings": "购买按钮样式",
  "fontSettings": "网站字体",
  "systemMode": "系统模式",
  "platformMode": "平台模式",
  "orgOverview": "组织概览",
  "hubLinks": "成员连接",
  "hubPairing": "配对审批",
  "myLinks": "我的连接",
  "hubCredentials": "API 凭证",
  "hubAggregation": "联邦商品聚合",
  "hubMembers": "会员联邦",
  "hubOrders": "订单上行",
  "hubSso": "登录互认",
  "hubConfig": "配置分发",
  "hubXOrders": "跨店订单",
  "hubWallet": "中央账本",
  "hubSettlement": "联邦结算",
  "feedKeyManage": "对接 API 管理",
  "federationSettings": "万象互联",
  "siteClone": "站点搬家",
  "takeoutManage": "外卖聚合",
  "adSettingsManage": "投流定价",
  "taxRateManage": "税率管理",
  "wechatLiveMiniAppSetting": "小程序设置",
  "storeEntryRuleSetting": "进店规则",
  "logisticsManage": "配送设置",
  "storePickupSettingManage": "自提设置",
  "storeAppointmentTplManage": "预约模板",
  "intraCityDeliveryManage": "同城配送",
  "storeAmapSetting": "地图设置",
  "homeServiceManage": "上门服务",
  "logisticsCompanyManage": "物流公司",
  "shippingTypeManage": "配送类型",
  "shippingTplManage": "运费模板",
  "logisticsCompanyConfigManage": "物流设置",
  "globalSetting": "全局设置",
  "seoSettings": "SEO设置",
  "seoTdkManage": "TDK与分享",
  "opsCodeSettings": "运营代码与验证",
  "seoCheckManage": "收录与内容检查",
  "loginSetting": "登录设置",
  "accountSecuritySettings": "账号安全",
  "storeWorkbench": "门店工作台",
  "paymentSetting": "支付设置",
  "appVersionManage": "APP版本",
  "systemUpdate": "系统更新",
  "delayedTaskManage": "延迟任务",
  "logisticsApiLogManage": "物流接口日志",
  "clientReleaseManage": "客户端发版登记",
  "regionManage": "地区管理",
  "friendLinksManage": "友情链接",
  "languagesListManage": "语言管理",
  "aiImageSettingManage": "图片智能处理",
  "translationContentManage": "翻译内容维护",
  "currencyManagementManage": "币种管理",
  "areaCodeManage": "区号管理",
  "verbalAssociationManage": "语言关联设置",
  "baseNoticeManage": "通知设置",
  "messageTypeManage": "消息管理",
  "platformAnnouncement": "平台公告",
  "voiceBroadcastManage": "语音播报",
  "wechatMenu": "公众号菜单",
  "wechatKeywordReply": "关键字回复",
  "wechatAutoReply": "自动回复设置",
  "productOverviewManage": "商品概览",
  "liveManage": "微信直播",
  "aiKefuSetting": "接待设置",
  "aiReceptionRecord": "接待记录",
  "aiFeatures": "功能开关",
  "aiSafety": "内容安全",
  "invoiceSettingManage": "开票设置"
};
