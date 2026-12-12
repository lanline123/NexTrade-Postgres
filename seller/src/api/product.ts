import request from "@/utils/request";

export const getProductList = (params: any) => request({ url: "product/product/list", method: "get", params });
export const getWaitingCheckedCount = () => request({ url: "product/product/getWaitingCheckedCount", method: "get" });
export const updateProductField = (data: any) => request({ url: "product/product/updateField", method: "post", data });
export const recycleProduct = (data: any) => request({ url: "product/product/recycle", method: "post", data });
export const batchProduct = (type: any, data: any) => request({ url: "product/product/batch", method: "post", data: { type, ...data } });
export const auditProduct = (data: any) => request({ url: "product/product/audit", method: "post", data });
export const getProductDetail = (params: any) => {
    let data: Record<string, any> = {};
    if (typeof params === "object") data = params;
    else data.id = params;
    return request({ url: "product/product/detail", method: "get", params: data });
};
export const getProductPromotion = (data: any) => request({ url: "product/product/promotion", method: "post", data });
