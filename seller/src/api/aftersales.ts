import request from "@/utils/request";

export const getAftersalesList = (params: any) => request({ url: "order/aftersales/list", method: "GET", params });
export const getAftersalesApplyType = () => request({ url: "order/aftersales/applyType", method: "GET" });
export const getAftersalesReturnGoodsStatus = () => request({ url: "order/aftersales/returnGoodsStatus", method: "GET" });
export const getAftersalesDetail = (params: any) => request({ url: "order/aftersales/detail", method: "GET", params });
export const updateAftersales = (data: any) => request({ url: "order/aftersales/update", method: "POST", data });
export const recordAftersales = (data: any) => request({ url: "order/aftersales/record", method: "POST", data });
export const receiveAftersales = (data: any) => request({ url: "order/aftersales/receive", method: "POST", data });
export const completeAftersales = (data: any) => request({ url: "order/aftersales/complete", method: "POST", data });
