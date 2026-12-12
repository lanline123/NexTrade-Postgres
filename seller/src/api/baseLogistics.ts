import request from "@/utils/request";

export const getShippingSettings = () => request({ url: "setting/config/shippingSettings", method: "get" });
export const saveShipping = (data: any) => request({ url: "setting/config/saveShipping", method: "post", data });
