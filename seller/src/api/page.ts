import request from "@/utils/request";

// 原产物中定义在页面 chunk 内的接口，按域归档于此（批2-7 页面直接引用）
export const getCaptcha = (params: any = {}) => request({ url: "common/verification/captcha", method: "get", params });
export const checkCaptcha = (data: any) => request({ url: "common/verification/check", method: "post", data });

export const getGalleryList = (params: any) => request({ url: "setting/gallery/list", method: "get", params });
export const getGalleryPicList = (params: any) => request({ url: "setting/galleryPic/list", method: "get", params });
export const getGalleryVideoList = (params: any) => request({ url: "setting/galleryVideo/list", method: "get", params });
export const createGalleryVideoInfo = (data: any) => request({ url: "setting/galleryVideoInfo/create", method: "post", data });
export const getGalleryVideoInfoList = (params: any) => request({ url: "setting/galleryVideoInfo/list", method: "get", params });
export const getLogisticsCompanyList = (params: any) => request({ url: "setting/logisticsCompanyConfig/list", method: "get", params });
export const getAllRegionTree = (params: any) => request({ url: "setting/region/getAllRegionTree", method: "get", params });

export const getLocalDeliveryConfig = (params: any) => request({ url: "o2o/localDelivery/getConfig", method: "get", params });
export const getShopPickupTpl = (params: any) => request({ url: "o2o/shopPickupConfig/getShopPickupTpl", method: "get", params });
export const getServerFundSettings = (params: any) => request({ url: "finance/serverFundManagement/settings/detail", method: "get", params });

export const getAdminMsgHomeSummary = (params: any) => request({ url: "msg/adminMsg/homeSummary", method: "get", params, noSkipLogin: true });
export const getAdminMsgList = (params: any) => request({ url: "msg/adminMsg/list", method: "get", params, noSkipLogin: true });
export const getAdminMsgTypeArr = (params: any) => request({ url: "msg/adminMsg/msgTypeArr", method: "get", params, noSkipLogin: true });
export const setAllAdminMsgReaded = (data: any) => request({ url: "msg/adminMsg/setAllReaded", method: "post", data, noSkipLogin: true });
export const setAdminMsgReaded = (data: any) => request({ url: "msg/adminMsg/setReaded", method: "post", data, noSkipLogin: true });

export const updateAllMessageRead = (data: any) => request({ url: "user/message/updateAllRead", method: "post", data });
export const updateOrderMessageRead = (data: any) => request({ url: "user/message/updateOrderMessageRead", method: "post", data });
export const getShopDetailById = (shopId: number | string) => request({ url: `shop/shop/detail?shopId=${shopId}`, method: "get" });

export const searchAggregate = (params: any) =>
    request({ url: "search/aggregate", method: "get", params, cancelPrevious: true, requestKey: "searchAggregate" });
export const searchProduct = (params: any) =>
    request({ url: "search/product", method: "get", params, cancelPrevious: true, requestKey: "searchProduct" });

export const getSalesDetail = (params: any) => request({ url: "panel/salesStatistics/salesDetail", method: "get", params });
