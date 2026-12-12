<template>
    <tig-layout title="订单详情" :custom-back="true" @back="onBack">
        <view v-if="loading" class="page-loading">
            <image class="page-loading-icon" :src="loadingIcon" mode="aspectFit"></image>
        </view>
        <view v-else-if="detail" class="order-detail">
            <view class="status-card">
                <view class="status-title">{{ statusTitle }}</view>
                <view v-if="statusSubtitle" class="status-subtitle">{{ statusSubtitle }}</view>
            </view>
            <view v-if="showShippingSection" class="section">
                <view class="section-title">发货信息</view>
                <view class="row">
                    <text class="row-label">卖家备注</text>
                    <view class="row-value row-value-right">
                        <text v-if="detail.adminNote" class="row-value-text">{{ detail.adminNote }}</text>
                        <text class="row-value-link" @click="openMark">{{ detail.adminNote ? "修改" : "添加" }}</text>
                    </view>
                </view>
                <view v-if="showContact && (detail.consignee || detail.mobile)" class="row">
                    <text class="row-label">收货信息</text>
                    <view class="row-value row-value-right contact-row-kseller0016">
                        <text v-if="detail.consignee">{{ detail.consignee }}</text>
                        <mobile-toggle v-if="detail.mobile" :mobile="detail.mobile"></mobile-toggle>
                        <view v-if="canContact" class="contact-action phone-action-kseller0017" @click.stop="openPhoneSheet">
                            <image class="action-icon" :src="staticResource('order/Telephone.svg')" mode="aspectFit"></image>
                        </view>
                    </view>
                </view>
                <view v-if="showContact && detail.userAddress" class="row row-address address-row-kseller0018">
                    <text class="row-address-text">{{ detail.userAddress }}</text>
                    <view v-if="canContact" class="address-action address-action-kseller0019" @click="openLocation">
                        <image class="action-icon" :src="staticResource('order/Navigation.svg')" mode="aspectFit"></image>
                    </view>
                </view>
                <view v-if="detail.shippingTypeName || detail.logisticsName || detail.trackingNo || detail.shippingTime" class="row-stack">
                    <view v-if="detail.shippingTypeName" class="row">
                        <text class="row-label">配送方式</text>
                        <text class="row-value row-value-right">{{ detail.shippingTypeName }}</text>
                    </view>
                    <view v-if="detail.logisticsName" class="row">
                        <text class="row-label">物流公司</text>
                        <text class="row-value row-value-right">{{ detail.logisticsName }}</text>
                    </view>
                    <view v-if="detail.trackingNo" class="row">
                        <text class="row-label">物流单号</text>
                        <text class="row-value row-value-right">{{ detail.trackingNo }}</text>
                    </view>
                    <view v-if="detail.shippingTime" class="row">
                        <text class="row-label">发货时间</text>
                        <text class="row-value row-value-right">{{ detail.shippingTime }}</text>
                    </view>
                </view>
            </view>
            <view v-if="isPickupSection" class="section">
                <view class="section-title">自提信息</view>
                <view class="row">
                    <text class="row-label">卖家备注</text>
                    <view class="row-value row-value-right">
                        <text v-if="detail.adminNote" class="row-value-text">{{ detail.adminNote }}</text>
                        <text class="row-value-link" @click="openMark">{{ detail.adminNote ? "修改" : "添加" }}</text>
                    </view>
                </view>
                <view class="row">
                    <text class="row-label">配送方式</text>
                    <text class="row-value row-value-right">{{ detail.shippingTypeName || "到店自提" }}</text>
                </view>
                <view v-if="detail.pickupDetail?.shopTitle" class="row">
                    <text class="row-label">自提点</text>
                    <text class="row-value row-value-right">{{ detail.pickupDetail.shopTitle }}</text>
                </view>
                <view v-if="pickupAddress" class="row row-address">
                    <text class="row-label">自提地址</text>
                    <text class="row-address-text">{{ pickupAddress }}</text>
                    <view v-if="canContact" class="address-action" @click="openLocation">
                        <image class="action-icon" :src="staticResource('order/Navigation.svg')" mode="aspectFit"></image>
                    </view>
                </view>
                <view v-if="detail.expectPickupTime" class="row">
                    <text class="row-label">自提时间</text>
                    <text class="row-value row-value-right">{{ detail.expectPickupTime }}</text>
                </view>
                <view v-if="detail.buyerNote" class="row">
                    <text class="row-label">订单备注</text>
                    <text class="row-value row-value-right">{{ detail.buyerNote }}</text>
                </view>
            </view>
            <view v-if="isReservationSection" class="section">
                <view class="section-title">预约信息</view>
                <view class="row">
                    <text class="row-label">卖家备注</text>
                    <view class="row-value row-value-right">
                        <text v-if="detail.adminNote" class="row-value-text">{{ detail.adminNote }}</text>
                        <text class="row-value-link" @click="openMark">{{ detail.adminNote ? "修改" : "添加" }}</text>
                    </view>
                </view>
                <view v-if="reservationName" class="row">
                    <text class="row-label">预约人</text>
                    <text class="row-value row-value-right">{{ reservationName }}</text>
                </view>
                <view v-if="reservationMobile" class="row">
                    <text class="row-label">手机号</text>
                    <view class="row-value row-value-right">
                        <mobile-toggle :mobile="reservationMobile"></mobile-toggle>
                    </view>
                </view>
                <view v-if="firstProductType === 5 && detail.userAddress" class="row row-address">
                    <text class="row-label">地址</text>
                    <text class="row-address-text">{{ detail.userAddress }}</text>
                </view>
                <view v-if="reservationTime" class="row">
                    <text class="row-label">预约时间</text>
                    <text class="row-value row-value-right">{{ reservationTime }}</text>
                </view>
                <view v-if="detail.deliveryOrderInfo?.pickupTime" class="row">
                    <text class="row-label">服务开始时间</text>
                    <text class="row-value row-value-right">{{ detail.deliveryOrderInfo.pickupTime }}</text>
                </view>
                <view v-if="detail.deliveryOrderInfo?.completeTime" class="row">
                    <text class="row-label">服务截止时间</text>
                    <text class="row-value row-value-right">{{ detail.deliveryOrderInfo.completeTime }}</text>
                </view>
                <view v-if="detail.buyerNote" class="row">
                    <text class="row-label">订单备注</text>
                    <text class="row-value row-value-right">{{ detail.buyerNote }}</text>
                </view>
            </view>
            <view v-if="buyerName || detail.telephone" class="section">
                <view class="section-title">买家信息</view>
                <view v-if="buyerName" class="row">
                    <text class="row-label">买家昵称</text>
                    <text class="row-value row-value-right">{{ buyerName }}</text>
                </view>
                <view v-if="detail.telephone" class="row">
                    <text class="row-label">联系手机</text>
                    <view class="row-value row-value-right">
                        <mobile-toggle :mobile="detail.telephone"></mobile-toggle>
                    </view>
                </view>
            </view>
            <view v-if="detail.items && detail.items.length" class="section">
                <view class="section-title">商品信息</view>
                <view v-for="(item, index) in detail.items" :key="index" class="goods-item">
                    <image class="goods-pic" :src="imageUrl(item.picThumb || item.productPicThumb || '')" mode="aspectFill"></image>
                    <view class="goods-main">
                        <view class="goods-head">
                            <text class="goods-name">{{ item.productName }}</text>
                            <format-price :price-data="item.price ?? 0" :font-style="goodsPriceStyle" :currency-style="goodsCurrencyStyle"></format-price>
                        </view>
                        <text v-if="item.skuValue" class="goods-sku">{{ item.skuValue }}</text>
                        <view class="goods-foot">
                            <text class="goods-qty">x{{ item.quantity ?? 1 }}</text>
                        </view>
                        <view v-if="goodsStatusChip" class="goods-status-row">
                            <view class="goods-status-chip">{{ goodsStatusChip }}</view>
                        </view>
                    </view>
                </view>
                <view class="amount-block" data-content-rev="dv-seller-0020">
                    <view v-if="detail.shippingFee !== undefined && detail.shippingFee !== null" class="amount-row">
                        <text>运费:</text>
                        <format-price :price-data="detail.shippingFee" :font-style="freightPriceStyle" :currency-style="freightCurrencyStyle"></format-price>
                    </view>
                    <view v-if="detail.totalAmount !== undefined" class="amount-row amount-row-total">
                        <text>共{{ totalQuantity }}件 </text>
                        <text class="amount-total-label">实收:</text>
                        <format-price :price-data="detail.totalAmount" :font-style="totalPriceStyle" :currency-style="totalCurrencyStyle"></format-price>
                    </view>
                </view>
            </view>
            <view class="section">
                <view class="section-title">订单信息</view>
                <view class="row">
                    <text class="row-label">订单编号</text>
                    <view class="row-value row-value-right">
                        <text>{{ detail.orderSn }}</text>
                        <text class="row-value-link" @click="copyOrderSn">复制</text>
                    </view>
                </view>
                <view v-if="detail.paySn" class="row">
                    <text class="row-label">支付交易号</text>
                    <text class="row-value row-value-right">{{ detail.paySn }}</text>
                </view>
                <view v-if="detail.addTime" class="row">
                    <text class="row-label">创建时间</text>
                    <text class="row-value row-value-right">{{ detail.addTime }}</text>
                </view>
                <view v-if="detail.payTime" class="row">
                    <text class="row-label">付款时间</text>
                    <text class="row-value row-value-right">{{ detail.payTime }}</text>
                </view>
                <view v-if="detail.deliveryOrderInfo?.staffEarnings" class="row">
                    <text class="row-label">员工预计收益</text>
                    <view class="row-value row-value-right">
                        <format-price :price-data="detail.deliveryOrderInfo.staffEarnings" :font-style="earningsPriceStyle" :currency-style="earningsCurrencyStyle"></format-price>
                    </view>
                </view>
            </view>
            <view class="section">
                <view class="section-title">买家备注</view>
                <text class="buyer-note">{{ detail.buyerNote || "买家暂无备注" }}</text>
            </view>
            <view class="page-bottom-safe"></view>
        </view>
        <view v-else class="empty-tip">订单不存在或已被删除</view>
        <view v-if="detail" class="footer-bar">
            <view class="footer-btn footer-btn--theme" @click="openMark">备注</view>
            <view
                v-for="(action, index) in actions"
                :key="index"
                :class="['footer-btn', action.type === 'primary' ? 'footer-btn--primary' : 'footer-btn--default']"
                @click="onAction(action.value)"
            >
                {{ actionLabels[action.value] || action.label }}
            </view>
        </view>
        <OrderAddMarkPopup v-model="markShow" :initial-mark="detail?.mark || 0" :initial-remark="detail?.adminNote || ''" @submit="onMarkSubmit"></OrderAddMarkPopup>
        <OrderCancelPopup v-model="cancelShow" :submitting="cancelSubmitting" @submit="onCancelSubmit"></OrderCancelPopup>
        <up-action-sheet :actions="phoneActions" :show="phoneShow" close-on-click-overlay cancel-text="取消" @close="phoneShow = false" @select="onPhoneSelect"></up-action-sheet>
        <tig-confirm ref="confirmRef"></tig-confirm>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad, onShow } from "@dcloudio/uni-app";
import OrderAddMarkPopup from "@/components/order/OrderAddMarkPopup.vue";
import OrderCancelPopup from "@/components/order/OrderCancelPopup.vue";
import { deliverOrder, getOrderDetail2, orderAction, remindDeliver, setOrderAdminNote } from "@/api/order";
import { buildOrderActions } from "@/utils/orderActions";
import { imageUrl, staticResource } from "@/utils/index";

function maskMobile(value: string): string {
    if (!value) return "";
    if (value.includes("*")) return value;
    const digits = value.replace(/\D/g, "");
    if (digits.length <= 7) return value.replace(/\d/g, "*");
    if (/^0\d{2,3}-\d{7,8}$/.test(value)) {
        const [area, number] = value.split("-");
        if (number.length > 4) {
            const hidden = number.length - 4;
            return `${area}-${number.slice(0, 2)}${"*".repeat(hidden)}${number.slice(-2)}`;
        }
        return value;
    }
    let count = 0;
    let result = "";
    for (const ch of value) {
        if (/\d/.test(ch)) {
            count++;
            result += count > 3 && count <= digits.length - 4 ? "*" : ch;
        } else {
            result += ch;
        }
    }
    return result;
}

const loadingIcon = staticResource("common/loading.gif");
const orderId = ref<any>("");
const loading = ref(true);
const detail = ref<Record<string, any> | null>(null);
const phoneShow = ref(false);

// 原产物主包 az（RE）为恒假函数，电话/导航入口实际永不显示，照抄保留
const canContact = computed(() => {
    void detail.value?.shippingTypeId;
    return false;
});
const phoneActions = computed(() => {
    const mobile = detail.value?.mobile;
    return mobile ? [{ name: maskMobile(mobile) }] : [];
});
const openPhoneSheet = () => {
    if (canContact.value) phoneShow.value = true;
};
const buyerName = computed(() => detail.value?.user?.nickname || detail.value?.user?.username || detail.value?.username || "");
const totalQuantity = computed(() => (detail.value?.items || []).reduce((sum: number, item: any) => sum + Number(item.quantity || 0), 0));
const firstProductType = computed(() => detail.value?.items?.[0]?.productType);
const isReservationProduct = computed(() => firstProductType.value === 5 || firstProductType.value === 6);
const isPickupSection = computed(() => !!detail.value?.isPickup && !isReservationProduct.value);
const isReservationSection = computed(() => !!detail.value?.isPickup && isReservationProduct.value);
const showContact = computed(() => !detail.value?.isPickup || detail.value?.shippingTypeId === 3);
const showShippingSection = computed(() => !isPickupSection.value && !isReservationSection.value);
const pickupAddress = computed(() => {
    const pickup = detail.value?.pickupDetail;
    if (!pickup) return "";
    return `${Array.isArray(pickup.shopRegionNames) ? pickup.shopRegionNames.join("") : ""}${pickup.address || ""}`.trim();
});
const useUserPickupInfo = computed(() => {
    const order = detail.value;
    return !!order && (order.orderType === 9 || (order.orderType === 2 && !!order.isPickup && !order.pickupDetail));
});
const reservationName = computed(() => {
    if (!detail.value) return "";
    return useUserPickupInfo.value ? detail.value.userPickupInfo?.consignee || "" : detail.value.consignee || "";
});
const reservationMobile = computed(() => {
    if (!detail.value) return "";
    return useUserPickupInfo.value ? detail.value.userPickupInfo?.mobile || "" : detail.value.mobile || "";
});
const onPhoneSelect = () => {
    phoneShow.value = false;
    void detail.value?.mobile;
    if (canContact.value) uni.showToast({ title: "无权限", icon: "none" });
};
const openLocation = () => {
    if (!canContact.value) return;
    const order = detail.value;
    const isPickup = isPickupSection.value;
    const location = isPickup ? order?.pickupDetail : order?.addressData;
    const address = isPickup ? pickupAddress.value : order?.userAddress;
    const name = isPickup ? order?.pickupDetail?.shopTitle || "自提点" : order?.consignee || "收货地址";
    const latitude = Number(location?.latitude);
    const longitude = Number(location?.longitude);
    if (address && location?.latitude != null && location?.longitude != null && Number.isFinite(latitude) && Number.isFinite(longitude)) {
        uni.openLocation({ latitude, longitude, name, address, scale: 18 });
    } else {
        uni.showToast({ title: "暂无可用的地址坐标", icon: "none" });
    }
};
const reservationTime = computed(() => {
    const order = detail.value;
    if (!order || ![9, 10].includes(order.orderType ?? -1)) return "";
    const date = order.orderReservation?.reservationDate;
    const slot = order.orderReservation?.timeSlotDescription;
    return date && slot ? `${date} ${slot}` : "";
});
const statusTitle = computed(() => {
    const order = detail.value;
    if (!order) return "";
    if (order.orderStatusName) return order.orderStatusName;
    switch (order.orderStatus) {
        case 0:
            return "等待买家付款";
        case 1:
            return "已确认，待发货";
        case 2:
            return "已发货";
        case 3:
            return "已取消";
        case 4:
            return "无效";
        case 5:
            return "已完成";
        case -2:
            return "已删除";
    }
    const available = order.availableActions;
    if (available?.confirmReceipt && order.isPickup) return "订单待核销";
    if (available?.confirmReceipt) return "订单待收货";
    if (available?.deliver) return "订单待发货";
    return order.payStatus === 0 ? "等待买家付款" : "订单进行中";
});
const statusSubtitle = computed(() => {
    const order = detail.value;
    if (!order) return "";
    const available = order.availableActions;
    if (available?.confirmReceipt && order.isPickup) return "如需立即核销请点击下方核销按钮";
    if (available?.deliver) return "请尽快安排发货";
    if (available?.confirmReceipt) return "等待买家确认收货";
    if (order.payStatus === 0) return "等待买家付款";
    if (order.orderStatus === 2) return "若买家存在恶意购买行为，可进行投诉";
    return "";
});
const goodsStatusChip = computed(() => {
    const order = detail.value;
    return order && order.availableActions?.confirmReceipt && order.isPickup ? "等待核销" : "";
});
const goodsPriceStyle = { fontSize: "28rpx", fontWeight: "600", color: "#1d2129" };
const goodsCurrencyStyle = { fontSize: "22rpx", fontWeight: "600", color: "#1d2129" };
const freightPriceStyle = { fontSize: "24rpx", color: "#4e5969" };
const freightCurrencyStyle = { fontSize: "22rpx", color: "#4e5969" };
const totalPriceStyle = { fontSize: "32rpx", fontWeight: "700", color: "#f53f3f" };
const totalCurrencyStyle = { fontSize: "26rpx", fontWeight: "700", color: "#f53f3f" };
const earningsPriceStyle = { fontSize: "26rpx", color: "#1d2129" };
const earningsCurrencyStyle = { fontSize: "22rpx", color: "#1d2129" };

const loadDetail = async () => {
    if (!orderId.value) return;
    loading.value = true;
    try {
        const result = await getOrderDetail2({ id: orderId.value });
        detail.value = result || null;
    } catch (err: any) {
        uni.showToast({ title: err?.message || "加载失败", icon: "none" });
        detail.value = null;
    } finally {
        loading.value = false;
    }
};
onLoad((options: any) => {
    orderId.value = options?.id || "";
    loadDetail();
});
const firstShow = ref(true);
onShow(() => {
    if (firstShow.value) firstShow.value = false;
    else if (orderId.value) loadDetail();
});

const copyOrderSn = () => {
    const orderSn = detail.value?.orderSn;
    if (orderSn) {
        uni.setClipboardData({
            data: String(orderSn),
            success: () => uni.showToast({ title: "已复制", icon: "success" })
        });
    }
};
const markShow = ref(false);
const openMark = () => {
    markShow.value = true;
};
const onMarkSubmit = async (payload: any) => {
    if (!detail.value?.orderId) return;
    try {
        await setOrderAdminNote({ id: detail.value.orderId, mark: payload.mark, adminNote: payload.adminNote });
        uni.showToast({ title: "操作成功", icon: "success" });
        markShow.value = false;
        loadDetail();
        uni.$emit("order:refresh");
    } catch (err: any) {
        uni.showToast({ title: err?.message || "操作失败", icon: "none" });
    }
};
const actions = computed(() => (detail.value ? buildOrderActions(detail.value) : []));
const actionLabels: Record<string, string> = {
    writeOff: "立即核销",
    writeOffStockUp: "立即核销",
    deliver: "立即发货",
    stockUp: "立即备货",
    remindDeliver: "催发货"
};
const cancelShow = ref(false);
const cancelSubmitting = ref(false);
const confirmRef = ref<any>(null);
const onActionSuccess = (title = "操作成功") => {
    uni.showToast({ title, icon: "success" });
    loadDetail();
    uni.$emit("order:refresh");
};
const onCancelSubmit = async (payload: any) => {
    if (!detail.value?.orderId) return;
    try {
        cancelSubmitting.value = true;
        await orderAction("cancelOrder", { id: detail.value.orderId, description: payload.description });
        cancelShow.value = false;
        onActionSuccess();
    } catch (err: any) {
        uni.showToast({ title: err?.message || "操作失败", icon: "none" });
    } finally {
        cancelSubmitting.value = false;
    }
};
const confirmAction = async (options: Record<string, any>) => {
    return await confirmRef.value?.showModal({ confirmText: "确认", cancelText: "取消", type: "warning", ...options });
};
const onAction = (value: string) => {
    const id = detail.value?.orderId;
    if (!id) return;
    switch (value) {
        case "cancelOrder":
            cancelShow.value = true;
            return;
        case "stockUp":
            (async () => {
                const order = detail.value;
                if (!order?.orderId) return;
                const confirmed = await confirmAction({
                    title: "确认该订单备货完成吗？",
                    content: "确认后将为顾客生成提货码，请确保商品已备齐。"
                });
                if (!confirmed) return;
                const deliverData = (order.items || []).map((item: any) => ({ itemId: item.itemId, toDeliveryQuantity: item.quantity }));
                try {
                    await deliverOrder({ id: order.orderId, shippingMethod: 3, deliverData, LogisticsId: 0, trackingNo: "" });
                    onActionSuccess("备货完成");
                } catch (err: any) {
                    uni.showToast({ title: err?.message || "操作失败", icon: "none" });
                }
            })();
            return;
        case "deliver":
            uni.navigateTo({ url: `/pages/order/deliver/index?id=${id}` });
            return;
        case "writeOff":
            (async () => {
                if (!detail.value?.orderId) return;
                const confirmed = await confirmAction({
                    title: "确认完成该订单核销吗？",
                    content: "确认后订单将标记为已核销，请确保顾客已提货。"
                });
                if (!confirmed) return;
                try {
                    await orderAction("confirmReceipt", { id: detail.value.orderId });
                    onActionSuccess("核销成功");
                } catch (err: any) {
                    uni.showToast({ title: err?.message || "操作失败", icon: "none" });
                }
            })();
            return;
        case "writeOffStockUp":
            (async () => {
                const order = detail.value;
                if (!order?.orderId) return;
                const confirmed = await confirmAction({
                    title: "确认完成该订单核销吗？",
                    content: "确认后订单将标记为已核销，请确保顾客已提货。"
                });
                if (!confirmed) return;
                const deliverData = (order.items || []).map((item: any) => ({ itemId: item.itemId, toDeliveryQuantity: item.quantity }));
                try {
                    await deliverOrder({ id: order.orderId, shippingMethod: 3, deliverData, LogisticsId: 0, trackingNo: "" });
                    onActionSuccess("核销成功");
                } catch (err: any) {
                    uni.showToast({ title: err?.message || "操作失败", icon: "none" });
                }
            })();
            return;
        case "confirmReceipt":
            (async () => {
                if (!detail.value?.orderId) return;
                const confirmed = await confirmAction({
                    title: "确认完成该订单配送吗？",
                    content: "确认后订单将标记为已完成，请确保商品已送达顾客。"
                });
                if (!confirmed) return;
                try {
                    await orderAction("confirmReceipt", { id: detail.value.orderId });
                    onActionSuccess();
                } catch (err: any) {
                    uni.showToast({ title: err?.message || "操作失败", icon: "none" });
                }
            })();
            return;
        case "delOrder":
            (async () => {
                if (!detail.value?.orderId) return;
                const confirmed = await confirmAction({
                    title: "确认删除订单吗？",
                    content: "删除后订单将移入已删除列表，可通过筛选查找并还原。"
                });
                if (!confirmed) return;
                try {
                    await orderAction("delOrder", { id: detail.value.orderId });
                    uni.showToast({ title: "操作成功", icon: "success" });
                    uni.$emit("order:refresh");
                    setTimeout(() => uni.navigateBack(), 400);
                } catch (err: any) {
                    uni.showToast({ title: err?.message || "操作失败", icon: "none" });
                }
            })();
            return;
        case "remindDeliver":
            (async () => {
                if (!detail.value?.orderId) return;
                const confirmed = await confirmAction({ title: "确认催发货该订单吗？" });
                if (!confirmed) return;
                try {
                    await remindDeliver({ id: detail.value.orderId });
                    onActionSuccess();
                } catch (err: any) {
                    uni.showToast({ title: err?.message || "操作失败", icon: "none" });
                }
            })();
            return;
        case "cancelDeliver":
            (async () => {
                if (!detail.value?.orderId) return;
                const confirmed = await confirmAction({ title: "确认取消发货吗？" });
                if (!confirmed) return;
                try {
                    await orderAction("cancelDeliver", { id: detail.value.orderId });
                    onActionSuccess();
                } catch (err: any) {
                    uni.showToast({ title: err?.message || "操作失败", icon: "none" });
                }
            })();
            return;
    }
};
const onBack = () => {
    if (getCurrentPages().length > 1) uni.navigateBack();
    else uni.switchTab({ url: "/pages/order/index" });
};
</script>

<style scoped>
.page-loading {
    display:flex;
    justify-content:center;
    padding:200rpx 0;
}
.page-loading .page-loading-icon {
    width:60rpx;
    height:60rpx;
}
.empty-tip {
    text-align:center;
    padding:200rpx 0;
    color:#999;
    font-size:26rpx;
}
.order-detail {
    background:#f5f6f8;
    padding:16rpx;
    box-sizing:border-box;
}
.status-card {
    background:#fff;
    padding:36rpx 32rpx 32rpx;
    margin-bottom:16rpx;
}
.status-title {
    font-size:38rpx;
    font-weight:700;
    color:#1d2129;
    line-height:52rpx;
}
.status-subtitle {
    margin-top:18rpx;
    font-size:26rpx;
    color:#4e5969;
    line-height:38rpx;
}
.section {
    background:#fff;
    padding:32rpx;
    margin-bottom:16rpx;
}
.section-title {
    font-size:30rpx;
    font-weight:600;
    color:#1d2129;
    margin-bottom:24rpx;
}
.row {
    display:flex;
    align-items:flex-start;
    justify-content:space-between;
    padding:14rpx 0;
    font-size:26rpx;
    color:#1d2129;
}
.row .row-label {
    flex-shrink:0;
    color:#86909c;
    margin-right:24rpx;
}
.row-value {
    flex:1;
    text-align:right;
    word-break:break-all;
    color:#1d2129;
}
.row-value-right {
    display:flex;
    align-items:center;
    justify-content:flex-end;
    flex-wrap:wrap;
    gap:16rpx;
}
.buyer-note {
    display:block;
    font-size:26rpx;
    line-height:40rpx;
    color:#86909c;
    text-align:left;
    white-space:pre-wrap;
    word-break:break-word;
    overflow-wrap:break-word;
}
.contact-action, .address-action {
    display:inline-flex;
    align-items:center;
    justify-content:center;
    width:56rpx;
    height:56rpx;
    flex-shrink:0;
    box-sizing:border-box;
    border:1rpx solid #f0f0f0;
    border-radius:50%;
    background-color:#fff;
}
.action-icon {
    width:32rpx;
    height:32rpx;
}
.contact-action {
    margin-left:-4rpx;
}
.row-value-sub {
    color:#1d2129;
}
.row-value-text {
    max-width:380rpx;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
    color:#86909c;
}
.row-value-link {
    position:relative;
    color:var(--general);
    font-size:26rpx;
}
.row-value-link:after {
    content:"";
    position:absolute;
    top:-30rpx;
    bottom:-30rpx;
    left:-30rpx;
    right:-30rpx;
}
.row-address {
    padding-top:4rpx;
    align-items:flex-start;
}
.row-address .row-address-text {
    flex:1;
    text-align:right;
    font-size:26rpx;
    color:#4e5969;
    line-height:40rpx;
    word-break:break-all;
}
.row-address .address-action {
    margin-left:16rpx;
    align-self:center;
}
.row-stack {
    border-top:1rpx solid #f2f3f5;
    margin-top:12rpx;
    padding-top:4rpx;
}
.goods-item {
    display:flex;
    align-items:flex-start;
    padding:16rpx 0;
}
.goods-pic {
    width:160rpx;
    height:160rpx;
    border-radius:12rpx;
    background:#f5f6f8;
    flex-shrink:0;
}
.goods-main {
    flex:1;
    min-width:0;
    margin-left:20rpx;
    display:flex;
    flex-direction:column;
}
.goods-head {
    display:flex;
    align-items:flex-start;
    justify-content:space-between;
    gap:16rpx;
}
.goods-name {
    flex:1;
    font-size:26rpx;
    color:#1d2129;
    line-height:36rpx;
    display:-webkit-box;
    -webkit-line-clamp:2;
    line-clamp:2;
    -webkit-box-orient:vertical;
    overflow:hidden;
    word-break:break-all;
}
.goods-sku {
    margin-top:8rpx;
    font-size:22rpx;
    color:#86909c;
    line-height:32rpx;
}
.goods-foot {
    margin-top:12rpx;
    display:flex;
    align-items:center;
    justify-content:flex-end;
}
.goods-price {
    flex-shrink:0;
    font-size:28rpx;
    color:#1d2129;
    font-weight:600;
}
.goods-qty {
    font-size:24rpx;
    color:#86909c;
}
.goods-status-row {
    margin-top:16rpx;
    display:flex;
    justify-content:flex-end;
}
.goods-status-chip {
    padding:0 24rpx;
    height:52rpx;
    line-height:50rpx;
    border-radius:26rpx;
    background:#eaf2ff;
    color:#4080ff;
    font-size:24rpx;
}
.amount-block {
    margin-top:16rpx;
    padding-top:16rpx;
    border-top:1rpx solid #f2f3f5;
    text-align:right;
}
.amount-row {
    font-size:24rpx;
    color:#4e5969;
    line-height:40rpx;
}
.amount-row-total {
    color:#1d2129;
    font-size:26rpx;
    margin-top:8rpx;
}
.amount-row-total .amount-total-label {
    font-weight:600;
    margin-left:4rpx;
}
.amount-row-total .amount-total {
    color:#f53f3f;
    font-weight:700;
    font-size:32rpx;
    margin-left:4rpx;
}
.page-bottom-safe {
    height:calc(180rpx + env(safe-area-inset-bottom));
}
.footer-bar {
    position:fixed;
    left:0;
    right:0;
    bottom:0;
    z-index:100;
    display:flex;
    align-items:center;
    gap:16rpx;
    padding:16rpx 32rpx calc(16rpx + env(safe-area-inset-bottom));
    background:#fff;
    box-shadow:0 -4rpx 12rpx rgba(0,0,0,.04);
}
.footer-btn {
    height:70rpx;
    padding:0 32rpx;
    border-radius:40rpx;
    font-size:28rpx;
    box-sizing:border-box;
    display:flex;
    align-items:center;
    justify-content:center;
    flex-shrink:0;
}
.footer-btn--theme {
    background:#fff;
    color:var(--general);
    border:1rpx solid var(--general);
    min-width:140rpx;
}
.footer-btn--default {
    background:#fff;
    color:#4e5969;
    border:1rpx solid #e5e6eb;
    min-width:140rpx;
}
.footer-btn--primary {
    background:var(--general);
    color:#fff;
    border:1rpx solid var(--general);
    flex:1;
    min-width:0;
}
</style>
