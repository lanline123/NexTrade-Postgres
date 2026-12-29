import type { ProductDetailParams, ProductAvailabilityParams } from "@/types/product/product";
import request from "@/utils/request";
import { isO2o } from "@/utils";
import { normalizeProductQuery } from "@/utils/productQuery";
import type {
    ProductFilterResult,
    SkuResponse,
    ProductCouponList,
    CommentFilterResult,
    CommentDetailResult,
    ProductConsultationFormState,
    ProductConsultationListParams,
    ProductConsultationList,
    PromotionResponse,
    AddCartResponse,
    ProductAmountResponse,
    SkuAvailabilitysResponse
} from "@/types/product/product.d";

/**
 * @description 获取商品详情
 * @param id 商品ID或包含ID的对象
 * @returns 商品完整信息
 */
/** 交付附件（文件型交付，我方新增）：商品详情/订单详情下发的附件元数据 */
export interface DeliveryFileItem {
    fileId: number;
    productId: number;
    fileName: string;
    fileExt?: string;
    fileSize: number;
    addTime?: number;
}

/** 申领交付附件下载令牌的返回数据（响应包的 data 部分） */
export interface DeliveryDownloadResult {
    downloadUrl: string;
    expiresAt: number;
    fileName: string;
    fileSize: number;
}

/** 响应包（与全仓 request<T extends ResponseData> 惯例一致：T 为整包，返回 T["data"]） */
interface DeliveryDownloadResponse {
    data: DeliveryDownloadResult;
    code: number;
    message: string;
}

/** 申领交付附件下载令牌：服务端强校验已购/订单归属后返回短时效下载地址 */
export const requestDeliveryDownload = (data: { fileId: number; productId?: number; orderId?: number }) => {
    return request<DeliveryDownloadResponse>({
        url: "product/delivery/requestDownload",
        method: "post",
        data
    });
};

export const getProductDetail = (id: number | ProductDetailParams) => {
    let params: ProductDetailParams = {};

    if (typeof id === "object") {
        params = id;
    } else {
        params.id = id;
    }

    return request<ProductFilterResult>({
        url: "product/product/detail",
        method: "get",
        params: normalizeProductQuery(params, isO2o())
    });
};

/**
 * @description 获取商品评价统计
 * @param id 商品ID
 * @returns 评价统计信息
 */
export const getComment = (id: number) => {
    return request<CommentDetailResult>({
        url: "product/product/getComment",
        method: "get",
        params: { id }
    });
};

/**
 * @description 获取商品评价列表
 * @param id 商品ID
 * @param params 筛选条件
 * @returns 评价列表
 */
export const getCommentList = (id: number, params: object) => {
    return request<CommentFilterResult>({
        url: "product/product/getCommentList",
        method: "get",
        params: normalizeProductQuery({ id, ...params }, isO2o())
    });
};

/**
 * @description 获取商品SKU库存及价格
 * @param params 包含商品ID及已选规格
 * @returns SKU信息
 */
export const getProductSkuDetail = (params: ProductAvailabilityParams) => {
    return request<SkuResponse>({
        url: "product/product/getProductAvailability",
        method: "get",
        params: normalizeProductQuery(params, isO2o())
    });
};

/**
 * @description 添加商品到购物车
 * @param params 包含商品ID、SKU ID、数量等
 * @returns 添加结果
 */
export const addToCart = (params: AnyObject) => {
    return request<AddCartResponse>({
        url: "cart/cart/addToCart",
        method: "post",
        data: params
    });
};

// 公开问答与会员私密反馈分开存储。
export const publishProductQuestion = (data: { productId: number; questionId?: number; content: string }) =>
    request<{ code: number; message: string; data: number }>({ url: "product/qa/publish", method: "post", data });

export const getProductConsultationList = (params: ProductConsultationListParams) => {
    return request<ProductConsultationList>({
        url: "product/qa/list",
        method: "get",
        params,
        noSkipLogin: true
    });
};

/**
 * @description 提交商品询价留资（询价线第 1/3 期；匿名可提交，登录时后端自动关联 user_id）
 * 契约：mobile + content 必填，companyName / jobTitle / email 可选，
 * skuId / skuValue 为目标型号快照（后端校验 skuId 归属并以库中行为准）。
 */
export const submitPriceInquiry = (data: {
    productId: number;
    mobile: string;
    content: string;
    companyName?: string;
    jobTitle?: string;
    email?: string;
    skuId?: number;
    skuValue?: string;
}) => {
    return request({
        url: "product/product/priceInquiry",
        method: "post",
        data
    });
};

/**
 * @description 提交商品咨询
 * @param data 咨询内容
 * @returns 提交结果
 */
export const addConsultation = (data: ProductConsultationFormState) => {
    return request({
        url: "user/feedback/submit",
        method: "post",
        data
    });
};

/**
 * @description 获取售后服务说明
 * @param id 商品ID
 * @returns 售后政策
 */
export const getAfterSaleService = (id: number) => {
    return request<any>({
        url: "common/config/afterSalesService",
        method: "get"
    });
};

/**
 * @description 检查商品是否已收藏
 * @param params 包含商品ID
 * @returns 收藏状态
 */
export const getCollectProduct = (params: object) => {
    return request<any>({
        url: "product/product/isCollect",
        method: "get",
        params: normalizeProductQuery(params, isO2o()),
        noSkipLogin: true
    });
};

/**
 * @description 取消收藏商品
 * @param data 包含商品ID
 * @returns 操作结果
 */
export const delCollectProduct = (data: object) => {
    return request({
        url: "user/collectProduct/cancel",
        method: "post",
        data
    });
};

/**
 * @description 收藏商品
 * @param data 包含商品ID
 * @returns 操作结果
 */
export const updateCollectProduct = (data: object) => {
    return request({
        url: "user/collectProduct/save",
        method: "post",
        data
    });
};

/**
 * @description 获取商品可领取优惠券列表
 * @param params 包含商品ID
 * @returns 优惠券列表
 */
export const getProductCouponList = (params: object) => {
    return request<ProductCouponList>({
        url: "product/product/getCoupon",
        method: "get",
        params: normalizeProductQuery(params, isO2o())
    });
};

/**
 * @description 获取商品参与的活动信息
 * @param data 包含商品ID、SKU等
 * @returns 活动列表
 */
export const getPromotion = (data: object) => {
    return request<PromotionResponse>({
        url: "product/product/promotion",
        method: "post",
        data
    });
};

/**
 * @description 计算商品实际价格
 * @param data 包含商品ID、数量、SKU等
 * @returns 价格明细
 */
export const getProductAmount = (data: object) => {
    return request<ProductAmountResponse>({
        url: "product/product/getProductAmount",
        method: "post",
        data
    });
};

/**
 * @description 批量获取商品SKU库存
 * @param params 包含多个商品ID
 * @returns 各商品库存信息
 */
export const getBatchProductAvailability = (params: object) => {
    return request<SkuAvailabilitysResponse>({
        url: "product/product/getBatchProductAvailability",
        method: "get",
        params: normalizeProductQuery(params, isO2o())
    });
};
