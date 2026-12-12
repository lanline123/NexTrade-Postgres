import request from "@/utils/request";

export const getOrderList = (params: any) => request({ url: "order/order/list", method: "GET", params });
// action: cancelDeliver / cancelOrder / confirmReceipt / delOrder
export const orderAction = (action: string, data: any) => request({ url: "order/order/" + action, method: "POST", data });
export const getOrderStatusCount = () => request({ url: "order/order/statusCount", method: "GET" });
export const setOrderAdminNote = (data: any) => request({ url: "order/order/setAdminNote", method: "POST", data });
export const deliverOrder = (data: any) => request({ url: "order/order/deliver", method: "POST", data });
export const remindDeliver = (data: { id: number | string }) => request({ url: `order/order/remindDeliver?id=${encodeURIComponent(data.id)}`, method: "POST" });
export const writeOffOrder = (data: { pickupSn: string }) => request({ url: `order/order/writeOff?pickupSn=${encodeURIComponent(data.pickupSn)}`, method: "POST" });
export const getOrderDetail = (params: any) => request({ url: "order/order/detail", method: "GET", params });
// 原产物 order 模块内 detail 重复定义两份（导出 c/d），保留别名
export const getOrderDetail2 = getOrderDetail;
