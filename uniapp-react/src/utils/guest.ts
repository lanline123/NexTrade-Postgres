import Taro from "@tarojs/taro";

// 购物车只保存随机会话令牌，订单密码始终留在本次输入表单中。
const CART = "nt.guest.cart";
const GRANT = "nt.guest.grant";
export const guestCart = (): string => Taro.getStorageSync(CART) || "";
export const guestGrant = (): string => Taro.getStorageSync(GRANT) || "";
export const saveGrant = (token: string) => Taro.setStorageSync(GRANT, token);
export const forgetCart = () => Taro.removeStorageSync(CART);
export const guestOrdersPage = "/pages/order/guestOrders";

let opening: Promise<string> | undefined;
export function openCart(start: () => Promise<string>) {
    if (!opening) {
        opening = start().then(token => {
            Taro.setStorageSync(CART, token);
            return token;
        }).finally(() => { opening = undefined; });
    }
    return opening;
}

export function guestRoute(url: string) {
    const path = url.split("?")[0];
    if (/^(cart\/cart|user\/address|order\/check)\//.test(path) || path === "order/pay/paymentList" || path === "o2o/orderPickup/getDeliveryOptions") return "cart";
    if (/^user\/order\/offlinePaymentClaim\/(detail|submit)$/.test(path) || /^order\/pay\/(index|getPayLog|checkStatus|create|createDepositPayment)$/.test(path)) return "pay";
    return "";
}

export function guestPage(path: string) {
    if (path === guestOrdersPage || path === "/pages/order/giftClaim" || path === "/pages/fulfill/index") return true;
    if (["/pages/order/check", "/pages/address/list", "/pages/address/editRegion"].includes(path)) return !!guestCart();
    if (["/pages/order/pay", "/pages/order/cashier", "/pages/order/payStatus", "/pages/order/openPay", "/pages/order/offlinePayment"].includes(path)) return !!guestGrant();
    return false;
}
