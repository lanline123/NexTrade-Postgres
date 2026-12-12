import { ADMIN_TYPE_KEY } from "@/utils/storage";

export interface OrderAction {
    label: string;
    value: string;
    type: string;
}

// 订单动作构建（照抄原产物 orderActions chunk 的 j 函数，含其无副作用残留调用的等价省略）
export function buildOrderActions(order: Record<string, any>): OrderAction[] {
    const available = order.availableActions;
    if (!available) return [];
    const actions: OrderAction[] = [];
    const isPickup = !!order.isPickup;
    const shippingTypeId = order.shippingTypeId;
    const orderType = Number(order.orderType);
    const productType = order.items?.[0]?.productType;
    const isReservation = orderType === 9 || orderType === 10;
    const adminType = uni.getStorageSync(ADMIN_TYPE_KEY);
    const vendorId = Number(order.vendorId) || 0;

    if (available.cancelOrder || (order.isChangeOrderStatus && available.deliver)) {
        actions.push({ label: "取消订单", value: "cancelOrder", type: "default" });
    }
    if (available.delOrder) {
        actions.push({ label: "删除订单", value: "delOrder", type: "default" });
    }
    if (available.deliver && !order.isChangeOrderStatus && !isReservation && !isPickup && shippingTypeId !== 3) {
        if ((adminType !== "vendor" && !vendorId) || adminType === "vendor") {
            actions.push({ label: "去发货", value: "deliver", type: "primary" });
        }
    }
    // 原产物：confirmReceipt && (isPickup || shippingTypeId===3 && push) —— 自提时短路不 push，仅配送方式 3 时出现
    if (available.confirmReceipt && !isPickup && shippingTypeId === 3) {
        actions.push({ label: "完成配送", value: "confirmReceipt", type: "primary" });
    }
    if (order.isChangeOrderStatus && available.confirmReceipt) {
        const label = isPickup && productType === 5 ? "取消备货" : "取消发货";
        actions.push({ label, value: "cancelDeliver", type: "default" });
    }
    return actions;
}
