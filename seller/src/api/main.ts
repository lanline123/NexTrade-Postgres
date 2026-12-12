import request from "@/utils/request";

// 主包内定义的接口（登录/商家/面板/配置/微信）
export const getUnreadCount = () => request({ url: "user/message/unreadCount", method: "get" });
export const signin = (data: any, header: Record<string, any> = {}) => request({ url: "login/signin", method: "post", data, header });
export const createCsrf = () => request({ url: "common/csrf/create", method: "get" });
export const sendMobileCode = (data: any) => request({ url: "login/sendMobileCode", method: "post", data });
export const getWxLoginUrl = (params: any) => request({ url: "user/login/getWxLoginUrl", method: "get", params });
export const getWxLoginInfoByCode = (params: any) => request({ url: "user/login/getWxLoginInfoByCode", method: "get", params });
export const getCurrency = () => request({ url: "common/currency/getCurrency", method: "get" });
export const getUserOrderDetail = (params: any) => request({ url: "user/order/detail", method: "get", params });
export const getMyShop = (params: any = {}) => request({ url: "merchant/shop/myShop", method: "get", params, noSkipLogin: true });
export const getCurrentShopDetail = () => request({ url: "merchant/shop/currentDetail", method: "get" });
export const saveShopSetting = (data: any) => request({ url: "merchant/shop/setting", method: "post", data });
export const getShopDetail = (shopId: number | string) => request({ url: "merchant/shop/detail", method: "get", params: { shopId } });
export const getPanelIndex = () => request({ url: "panel/panel/index", method: "get" });
export const getAdminConfig = () => request({ url: "setting/config/getAdmin", method: "get" });
export const getLoginProtocol = () => request({ url: "setting/config/getLoginProtocol", method: "get" });
export const getLoginProtocolContent = (params: any) => request({ url: "setting/config/getLoginProtocolContent", method: "get", params });
export const getAdminBase = () => request({ url: "setting/config/getAdminBase", method: "get" });
