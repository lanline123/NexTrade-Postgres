import request from "@/utils/request";

export const getShippingTplList = (params: any) => request({ url: "setting/shippingTpl/list", method: "get", params });
export const getShippingTplDetail = (params: any) => request({ url: "setting/shippingTpl/detail", method: "get", params });
export const createShippingTpl = (data: any) => request({ url: "setting/shippingTpl/create", method: "post", data: { id: 0, ...data } });
export const updateShippingTpl = (data: any) => request({ url: "setting/shippingTpl/update", method: "post", data });
export const delShippingTpl = (data: any) => request({ url: "setting/shippingTpl/del", method: "post", data });
export const setDefaultShippingTpl = (data: { id: number | string }) => request({ url: `setting/shippingTpl/setDefault?id=${data.id}`, method: "post" });
