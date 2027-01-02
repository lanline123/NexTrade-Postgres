export interface PageResult<T> {
  records: T[];
  total: number;
  size: number;
  current: number;
  pages: number;
}

export interface DashboardData {
  /** 治理待办（v6 governTodos）：仅治理模式平台账号返回，逐项按
   * 菜单权限出现/缺席；经营模式恒缺席。 */
  governTodos?: {
    pendingProductAudit?: number;
    pendingBrandAudit?: number;
    pendingRefundAudit?: number;
    pendingMerchantApply?: number;
  };
  awaitAfterSale: number;
  awaitComment: number;
  awaitPay: number;
  awaitShip: number;
  buyerGrowthRate: number;
  orderAmountGrowthRate: number;
  orderGrowthRate: number;
  consoleData: {
    awaitAfterSale: number;
    awaitComment: number;
    awaitPay: number;
    awaitShip: number;
    productOnSaleNum: number;
    productTotalNum: number;
    todayBuyerNum: number;
    todayOrderAmount: number;
    todayOrderNum: number;
    todayViewNum: number;
    todayVisitNum: number;
  };
  /** Java PanelIndexVO.realTimeData：概览实时数据的今日/昨日/日环比 */
  realTimeData?: {
    todayOrderAmount: number;
    yesterdayOrderAmount: number;
    orderAmountGrowthRate: number;
    todayVisitNum: number;
    yesterdayVisitNum: number;
    visitGrowthRate: number;
    todayBuyerNum: number;
    yesterdayBuyerNum: number;
    buyerGrowthRate: number;
    todayViewNum: number;
    yesterdayViewNum: number;
    viewGrowthRate: number;
    todayOrderNum: number;
    yesterdayOrderNum: number;
    orderGrowthRate: number;
  };
  panelStatisticalData: {
    buyerGrowthRate: number;
    orderAmountGrowthRate: number;
    orderGrowthRate: number;
    todayBuyerNum: number;
    todayOrderAmount: number;
    todayOrderNum: number;
    todayViewNum: number;
    todayVisitNum: number;
    yesterdayBuyerNum: number;
    yesterdayOrderAmount: number;
    yesterdayOrderNum: number;
    yesterdayViewNum: number;
    yesterdayVisitNum: number;
  };
}

export interface ProductRow {
  sortOrder?: number;
  isDish?: boolean;
  productId: number;
  productType?: number | null;
  productName: string;
  productSn: string;
  productPrice: string;
  marketPrice: string;
  productStock: number;
  productStatus: number;
  /** 在售状态：1 可售 / 0 禁售（v5.8.61 saleStatus） */
  saleStatus?: number;
  checkStatus: number;
  picThumb: string;
  picUrl: string;
  virtualSales: number;
  skuCount: number;
  categoryId: number;
  brandId: number;
  productBrief: string;
  shopId: number;
}

export interface OrderRow {
  orderId: number;
  orderSn: string;
  userId: number;
  orderStatus: number;
  orderStatusName: string;
  payStatus: number;
  payStatusName: string;
  shippingStatus: number;
  shippingStatusName: string;
  consignee: string;
  mobile: string;
  totalAmount: string;
  paidAmount: string;
  addTime: string;
  /** 是否有进行中售后（后端 afterSalesIng）：1 时列表/详情亮「售后中」标记防误发。 */
  afterSalesIng?: number;
  /** 买家取消直退状态（后端 paidCancelRefundStatus，我方新增）：0 待处理 / 1 处理中 / 2 已处理 / 3 已拒绝 / 4 已退回；无申请时缺省。 */
  paidCancelRefundStatus?: number;
  /** 送礼物订单（我方新增）：后端按 order_gift 回填，列表亮「礼物」标记。 */
  isGiftOrder?: boolean;
  /** 礼物子状态：0 待付款 1 待领取 2 已领取 3 已关闭 4 已取消。 */
  giftStatus?: number | null;
  /** 同城送达时段文案（我方新增，论坛帖 467744）：后端按 order_delivery_slot 回填，未选时段为空。 */
  deliveryTimeText?: string | null;
  /** 送达时段开始/结束 Unix 秒。 */
  deliveryTimeStart?: number | null;
  deliveryTimeEnd?: number | null;
  /** 资金模式快照（后端 fundMode/fundModeName）：1 门店入账 / 2 总部统收。 */
  fundMode?: number;
  fundModeName?: string;
  offlinePaymentClaimId?: number | null;
  offlinePaymentClaimStatus?: number | null;
  /** 配送方式：3 为同城配送，列表行操作文案用「完成配送」而非「确认收货」。 */
  shippingTypeId?: number;
  /** 自提订单不展示确认收货入口。 */
  isPickup?: boolean;
  /** 订单商品行（后端 OrderVO.items，列表已全量回填）：字段与后端 OrderItemVO 对齐。 */
  items?: Array<{
    itemId?: number;
    productId?: number;
    productName?: string;
    picThumb?: string;
    skuValue?: string | null;
    price?: string | number;
    quantity?: number;
    isGift?: number;
  }>;
  /** 行级「取消订单/取消发货」入口（旧版 isChangeOrderStatus，1 展示）。 */
  isChangeOrderStatus?: number;
  /** 取消目标状态：3 取消订单 / 1 取消发货（旧版 ChangeStatus preOrderStatus）。 */
  preOrderStatus?: number;
  availableActions?: {
    deliver?: boolean;
    confirmReceipt?: boolean;
    cancelOrder?: boolean;
    /** 确认收款入口【原版有·v5.8.67】：线下支付待付款主订单 */
    confirmOfflinePayment?: boolean;
    /** 供应商订单对当前账号受限（非供应商本人）：改配送/取消置灰 */
    vendorOrderRestricted?: boolean;
    modifyShippingInfo?: boolean;
    [key: string]: boolean | undefined;
  };
}

export interface MemberRow {
  userId: number;
  username: string;
  nickname: string;
  mobile: string;
  email: string;
  avatar: string;
  balance: string;
  points: number;
  orderCount: number;
  orderAmount: string;
  regTime: string;
  rankName: string;
  isSvip: number;
  status?: number;
  fromTag?: number;
  fromTagName?: string;
  isCompanyAuth?: number;
  frozenBalance?: string;
  rankLogo?: string;
  mark?: number;
  adminNote?: string;
  growthPoints?: number;
}

export interface RegionRow {
  regionId: number;
  regionName: string;
  parentId?: number;
  parentName?: string;
  firstWord?: string;
  isHot?: number;
  sortOrder?: number;
}

export interface ProductServiceRow {
  productServiceId: number;
  productServiceName: string;
  productServiceDesc?: string;
  icoImg?: string;
  sortOrder?: number;
  defaultOn?: number;
}

export interface CategoryRow {
  categoryId: number;
  categoryName: string;
  shortName?: string;
  parentId?: number;
  sortOrder?: number;
  measureUnit?: string;
  categoryPic?: string;
  seoTitle?: string;
  seoDescription?: string;
  seoIdentification?: string;
  keywords?: string;
  categoryDesc?: string;
  isShow?: number;
  isHot?: number;
  hasChildren?: number;
  depth?: number;
  children?: CategoryRow[];
}

export interface BrandRow {
  brandId: number;
  brandName: string;
  brandLogo?: string;
  brandDesc?: string;
  firstWord?: string;
  brandIsHot?: number;
  isShow?: number;
  sortOrder?: number;
  status?: number;
  statusText?: string;
  rejectRemark?: string;
  shop?: { shopId: number; shopTitle: string };
}

export interface ArticleRow {
  articleId: number;
  articleTitle: string;
  articleCategoryId: number;
  articleCategoryName?: string;
  articleThumb?: string;
  articleAuthor: string;
  articleSn?: string;
  articleTag?: string;
  articleType?: number;
  articleTypeText?: string;
  description: string;
  isShow: number;
  isHot: number;
  isTop: number;
  clickCount: number;
  addTime: number;
  link?: string;
  keywords?: string;
  seoTitle?: string;
  seoDescription?: string;
  content?: string;
}

export interface ArticleCategoryRow {
  articleCategoryId: number;
  articleCategoryName: string;
  parentId: number;
  categorySn: string;
  sortOrder?: number;
  categoryType?: number;
}
