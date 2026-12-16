import type { ReactNode } from 'react';
import {
  IconApartment, IconApps, IconArticle, IconBarChartVStroked, IconBell, IconBook, IconBox, IconBriefcase, IconCalendar, IconCart, IconCoinMoney, IconColorPalette, IconComment, IconCreditCard, IconCrown, IconCustomerSupport, IconDesktop, IconFile, IconFlag, IconGift, IconGlobe, IconHistogram, IconHistory, IconHome, IconIdCard, IconImage, IconLanguage, IconLayers, IconLive, IconLock, IconMapPin, IconMember, IconMoneyExchangeStroked, IconMonitorStroked, IconNoteMoney, IconOrderedList, IconPieChartStroked, IconPriceTag, IconSafe, IconSend, IconServer, IconSetting, IconShare, IconShareMoneyStroked, IconShoppingBag, IconSmartphoneStroked, IconTaskMoneyStroked, IconUndo, IconUser, IconUserGroup, IconUserSetting, IconVerify, IconVideo,
} from './AdminMenuGlyphs';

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

/**
 * 对齐新版 Java Admin asyncRoutes 的三级菜单树（14 个一级组）。
 * 标题/分组/顺序以 Java 为准；内部 key 映射到 React 已实现页面，
 * React 尚无对应页面的少量新增三级入口不展示死链。
 */
export const navGroups: NavGroup[] = [
  {
    "key": "product",
    "label": "商城",
    "icon": <IconShoppingBag />,
    "items": [
      {
        "key": "dashboard",
        "label": "概览",
        "icon": <IconHome />
      },
      {
        "key": "orderManagement",
        "label": "订单管理",
        "icon": <IconOrderedList />,
        "children": [
          {
            "key": "orders",
            "label": "全部订单"
          },
          {
            "key": "deliverManage",
            "label": "发货管理"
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
            "key": "baseReceiptManage",
            "label": "小票打印"
          }
        ]
      },
      {
        "key": "aftersaleManagement",
        "label": "售后管理",
        "icon": <IconUndo />,
        "children": [
          {
            "key": "aftersalesManage",
            "label": "售后订单"
          },
          {
            "key": "refundApplyManage",
            "label": "退款审核"
          }
        ]
      },
      {
        "key": "commodityManage",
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
            "key": "shopProductCategoryManage",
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
            "label": "商品售后服务"
          }
        ]
      },
      {
        "key": "productBatch",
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
        "key": "stockControl",
        "label": "库存管理",
        "icon": <IconBox />,
        "children": [
          {
            "key": "productInventoryLogManage",
            "label": "库存日志"
          },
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
            "key": "stockWarningManage",
            "label": "库存预警"
          }
        ]
      },
      {
        "key": "quotationManage",
        "label": "询价管理",
        "icon": <IconPriceTag />,
        "children": [
          {
            "key": "enquiryManage",
            "label": "商品询价"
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
        "key": "promotionStyle",
        "label": "营销样式",
        "icon": <IconColorPalette />,
        "children": [
          {
            "key": "promotion2",
            "label": "营销配图"
          }
        ]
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
      }
    ]
  },
  {
    "key": "organize",
    "label": "组织",
    "icon": <IconApartment />,
    "items": [
      {
        "key": "shopManagement",
        "label": "店铺管理",
        "icon": <IconApartment />,
        "children": [
          {
            "key": "shopManage",
            "label": "店铺列表"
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
          }
        ]
      },
      {
        "key": "adminMerchant",
        "label": "商户管理",
        "icon": <IconIdCard />,
        "children": [
          {
            "key": "adminMerchantManage",
            "label": "商户列表"
          },
          {
            "key": "applyManage",
            "label": "入驻申请"
          },
          {
            "key": "adminMerchantSettingsManage",
            "label": "商户设置"
          },
          {
            "key": "investmentManage",
            "label": "招商内容"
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
        "key": "wholesalerGroup",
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
        "key": "wholesaleProductGroup",
        "label": "批发商品",
        "icon": <IconBox />,
        "children": [
          {
            "key": "wholesaleProductManage",
            "label": "批发商品列表"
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
        "key": "mobileDecorate",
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
        "key": "pcDecorate",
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
        "key": "distributionSettings",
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
        "key": "salesmanProduct",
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
        "key": "salesmanManage",
        "label": "分销员",
        "icon": <IconUserGroup />,
        "children": [
          {
            "key": "promoterManage",
            "label": "分销员管理"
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
          },
          {
            "key": "customerTransactionsManage",
            "label": "客户成交"
          }
        ]
      },
      {
        "key": "performanceSettlement",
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
        "key": "noticeManage",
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
    "key": "live",
    "label": "直播",
    "icon": <IconLive />,
    "items": [
      {
        "key": "wechatLiveManagement",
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
        "key": "videoNumberManagement",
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
    "key": "content",
    "label": "内容",
    "icon": <IconFile />,
    "items": [
      {
        "key": "articleManagement",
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
        "key": "materialManagement",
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
        "key": "protocolManagement",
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
        "key": "userfundsManagement",
        "label": "会员资金管理",
        "icon": <IconMember />,
        "children": [
          {
            "key": "accountPanelManage",
            "label": "资金总览"
          },
          {
            "key": "userWithdrawApplyManage",
            "label": "会员提现"
          },
          {
            "key": "userRechargeOrderManage",
            "label": "充值管理"
          },
          {
            "key": "distributionCommissionManage",
            "label": "分销佣金"
          },
          {
            "key": "integralLogManage",
            "label": "积分日志"
          }
        ]
      },
      {
        "key": "profitsharingManage",
        "label": "分账管理",
        "icon": <IconShareMoneyStroked />,
        "children": [
          {
            "key": "profitsharingSettingManage",
            "label": "分账设置"
          },
          {
            "key": "categoryFeeRuleManage",
            "label": "服务费率"
          },
          {
            "key": "withdrawalSettingManage",
            "label": "提现设置"
          },
          {
            "key": "profitSharingSettlementManage",
            "label": "分账结算"
          },
          {
            "key": "subMerchantManage",
            "label": "子商户管理"
          },
          {
            "key": "merchantApplicationManage",
            "label": "进件管理"
          }
        ]
      },
      {
        "key": "depositManage",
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
            "label": "收支明细"
          }
        ]
      },
      {
        "key": "shopUserfundsManagement",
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
        "key": "termPayManagement",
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
        "key": "userInvoice",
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
          }
        ]
      },
      {
        "key": "transactionManagement",
        "label": "交易管理",
        "icon": <IconCreditCard />,
        "children": [
          {
            "key": "payLogManage",
            "label": "交易对账"
          },
          {
            "key": "refundLogManage",
            "label": "退款流水"
          },
          {
            "key": "userBalanceLogManage",
            "label": "余额日志"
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
        "key": "userManagement",
        "label": "会员管理",
        "icon": <IconUser />,
        "children": [
          {
            "key": "members",
            "label": "客户管理"
          },
          {
            "key": "levelManageManage",
            "label": "等级权益"
          },
          {
            "key": "userLevelProManage",
            "label": "等级权益"
          },
          {
            "key": "memberTagManage",
            "label": "客户标签"
          },
          {
            "key": "shopMemberSettingManage",
            "label": "客户设置"
          },
          {
            "key": "customerBlacklistManage",
            "label": "黑名单管理"
          },
          {
            "key": "feedbackManage",
            "label": "留言反馈"
          }
        ]
      },
      {
        "key": "realNameAuthentication",
        "label": "实名认证",
        "icon": <IconIdCard />,
        "children": [
          {
            "key": "userAuthenticationManage",
            "label": "认证设置"
          },
          {
            "key": "userCertificationManage",
            "label": "客户认证"
          }
        ]
      },
      {
        "key": "messagegManage",
        "label": "消息管理",
        "icon": <IconBell />,
        "children": [
          {
            "key": "messageLogManage",
            "label": "站内信"
          }
        ]
      }
    ]
  },
  {
    "key": "customerService",
    "label": "客服",
    "icon": <IconComment />,
    "items": [
      {
        "key": "customerService0",
        "label": "客服工作台",
        "blank": true,
        "icon": <IconCustomerSupport />
      },
      {
        "key": "kefuHistory",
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
        "key": "kefuManage",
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
        "key": "kefuPersonal",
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
        "key": "kefuSystemSetting",
        "label": "系统设置",
        "icon": <IconSetting />,
        "children": [
          {
            "key": "kefuSetting",
            "label": "客服设置"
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
    "key": "data",
    "label": "数据",
    "icon": <IconBarChartVStroked />,
    "items": [
      {
        "key": "salesOverview",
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
        "key": "userOverview",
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
    "key": "authority",
    "label": "权限",
    "icon": <IconIdCard />,
    "items": [
      {
        "key": "administrator",
        "label": "管理员",
        "icon": <IconUserSetting />,
        "children": [
          {
            "key": "adminUserManage",
            "label": "管理员列表"
          },
          {
            "key": "accountManage",
            "label": "账号管理"
          },
          {
            "key": "adminRoleManage",
            "label": "角色列表"
          },
          {
            "key": "adminLogManage",
            "label": "操作日志"
          }
        ]
      },
      {
        "key": "privilege",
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
    "key": "setting",
    "label": "设置",
    "icon": <IconSetting />,
    "items": [
      {
        "key": "configManage",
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
            "key": "personalizedManage",
            "label": "个性化设置"
          },
          {
            "key": "imageSearchManage",
            "label": "图像搜索"
          },
          {
            "key": "taxRateManage",
            "label": "税率管理"
          }
        ]
      },
      {
        "key": "businessSetting",
        "label": "经营设置",
        "icon": <IconSetting />,
        "children": [
          {
            "key": "baseShoppingManage",
            "label": "交易设置"
          },
          {
            "key": "baseOrderManage",
            "label": "订单设置"
          },
          {
            "key": "invoiceSettingManage",
            "label": "开票设置"
          },
          {
            "key": "paymentSetting",
            "label": "支付设置"
          },
          {
            "key": "platformMode",
            "label": "经营模式"
          }
        ]
      },
      {
        "key": "shipping",
        "label": "配送",
        "icon": <IconSend />,
        "children": [
          {
            "key": "logisticsManage",
            "label": "配送设置"
          },
          {
            "key": "logisticsCompanyManage",
            "label": "物流公司"
          },
          {
            "key": "logisticsCompanyConfigManage",
            "label": "物流设置"
          },
          {
            "key": "shippingTplManage",
            "label": "运费模板"
          }
        ]
      },
      {
        "key": "config",
        "label": "系统设置",
        "icon": <IconSetting />,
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
            "key": "regionManage",
            "label": "地区管理"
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
        "key": "messageSetting",
        "label": "消息设置",
        "icon": <IconBell />,
        "children": [
          {
            "key": "baseNoticeManage",
            "label": "通知设置"
          },
          {
            "key": "messageTypeManage",
            "label": "消息管理"
          }
        ]
      },
      {
        "key": "wechatMp",
        "label": "渠道",
        "icon": <IconSend />,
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
          },
          {
            "key": "wechatLiveMiniAppSetting",
            "label": "小程序设置"
          },
          {
            "key": "appVersionManage",
            "label": "APP版本"
          }
        ]
      },
      {
        "key": "licensedSetting",
        "label": "授权设置",
        "icon": <IconSafe />,
        "children": [
          {
            "key": "licensed",
            "label": "授权信息"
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
            "key": "aiChannels",
            "label": "渠道配置"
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
            "label": "商品 MCP 设置"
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
            "key": "aiServiceManage",
            "label": "模型与功能"
          }
        ]
      }
    ]
  }
];

export const pageTitles: Record<string, string> = {
  "aiAssistantManage": "AI 助手",
  "aiServiceManage": "模型与功能",
  "aiAssistant": "AI 助手对话",
  "aiChannels": "渠道配置",
  "aiUsage": "用量记录",
  "aiGuideSettings": "导购配置",
  "aiMcpManage": "MCP 管理",
  "aiMcpSettings": "商品 MCP 设置",
  "aiMcpApprovals": "审批中心",
  "aiMcpLogs": "操作日志",
  "customerService0": "客服工作台",
  "imWorkbench": "客服工作台",
  "kefuH5": "客服工作台（移动端）",
  "kefuHistoryList": "历史会话列表",
  "kefuQuickReply": "快捷回复",
  "kefuAccountInfo": "账户信息",
  "kefuManageList": "客服列表",
  "aiKnowledgeList": "知识库",
  "aiKefuSetting": "接待设置",
  "aiReceptionRecord": "接待记录",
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
  "adminMerchantManage": "商户列表",
  "investmentManage": "招商内容",
  "adminMerchantSettingsManage": "商户设置",
  "wechatLive": "小程序直播",
  "wechatLiveProduct": "直播商品",
  "videoNumber": "视频号列表",
  "products": "商品列表",
  "productOverviewManage": "商品概览",
  "productAuditManage": "商品审核",
  "upstreamSourceManage": "上游货源",
  "categoryManage": "商品类目",
  "brandManage": "商品品牌",
  "productGroupManage": "商品分组",
  "commentManage": "商品评价",
  "productAttributesTplManage": "属性模板",
  "productServicesManage": "商品服务",
  "afterSalesServiceManage": "商品售后服务",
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
  "promotion2": "营销配图",
  "liveManage": "微信直播",
  "orders": "全部订单",
  "cycleBuyManage": "周期购订单",
  "deliverManage": "发货管理",
  "kitchenBoard": "后厨出单",
  "exchangeOrderManage": "积分订单",
  "orderExportManage": "订单导出",
  "proxyShoppingManage": "代客下单",
  "proxyHallManage": "接单大厅",
  "aftersalesManage": "售后订单",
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
  "userWithdrawApplyManage": "会员提现",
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
  "shopProductCategoryManage": "商品类目",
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
  "depositLogManage": "收支明细",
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
  "members": "客户管理",
  "customerBlacklistManage": "黑名单管理",
  "userLevelProManage": "等级权益",
  "levelManageManage": "等级权益",
  "shopMemberSettingManage": "客户设置",
  "shopMemberCustomerManage": "店铺客户",
  "feedbackManage": "留言反馈",
  "memberTagManage": "客户标签",
  "userAuthenticationManage": "认证设置",
  "userCertificationManage": "客户认证",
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
  "afterSalesTemplateManage": "售后模板设置",
  "baseReceiptManage": "小票打印",
  "personalizedManage": "个性化设置",
  "priceDisplaySettings": "价格显示",
  "paidCancelRefundSettings": "买家取消退款",
  "giftOrderSettings": "送礼物设置",
  "buyStyleSettings": "购买按钮样式",
  "fontSettings": "网站字体",
  "systemMode": "系统模式",
  "platformMode": "经营模式",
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
  "seoSettings": "SEO 设置",
  "opsCodeSettings": "运营代码与验证",
  "seoCheckManage": "收录与内容检查",
  "loginSetting": "登录设置",
  "accountSecuritySettings": "账号安全",
  "storeWorkbench": "门店工作台",
  "paymentSetting": "支付设置",
  "invoiceSettingManage": "开票设置",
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
  "wechatAutoReply": "自动回复设置"
};
