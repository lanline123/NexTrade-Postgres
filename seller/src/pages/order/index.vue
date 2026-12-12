<template>
    <tig-layout :show-left="false" :need-safe-top="false">
        <view class="order-navbar">
            <Navbar :fixed="true" height="100rpx" background="#fff">
                <view class="order-navbar-content">
                    <view class="header-tabs">
                        <view v-for="tab in visibleTabs" :key="tab.value" :class="['header-tab', { active: activeTab === tab.value }]" @click="activeTab = tab.value">{{ tab.label }}</view>
                    </view>
                    <view class="header-actions">
                        <image class="header-action-icon header-action-search-icon" :src="searchIcon" mode="aspectFit" @click="openSearch"></image>
                        <image v-if="activeTab === 'order' && showScanIcon()" class="header-action-icon" :src="scanIcon" mode="aspectFit" @click="goVerify"></image>
                    </view>
                </view>
            </Navbar>
        </view>
        <view v-if="activeTab === 'order'" class="sticky-header" :style="{ top: `${navbarHeight}px` }">
            <view class="status-bar">
                <scroll-view scroll-x class="status-scroll" :show-scrollbar="false" :scroll-left="statusScrollLeft" scroll-with-animation>
                    <view class="status-list">
                        <view
                            v-for="item in statusTabs"
                            :id="`status-item-${item.value}`"
                            :key="item.value"
                            :class="['status-item', { active: activeStatus === item.value }]"
                            @click="onSelectStatus(item.value)"
                        >
                            <view class="status-label-wrap">
                                <text class="status-label">{{ item.label }}</text>
                                <text v-if="item.count" class="status-badge">{{ item.count > 99 ? "99+" : String(item.count) }}</text>
                            </view>
                        </view>
                    </view>
                </scroll-view>
                <view class="status-fixed-mask"></view>
                <view :class="['status-item status-fixed', { active: activeStatus === allStatusTab.value }]" @click="onSelectStatus(allStatusTab.value)">{{ allStatusTab.label }}</view>
            </view>
            <view class="filter-bar">
                <view class="filter-left">
                    <view :class="['filter-item', { active: timeFilterShow }]" @click="toggleTimeFilter">
                        <text>{{ timeFilterLabel }}</text>
                        <image class="filter-arrow" :src="timeFilterShow ? ascIcon : descIcon" mode="aspectFit"></image>
                    </view>
                    <view :class="['filter-item', { active: markFilterShow }]" @click="toggleMarkFilter">
                        <text>{{ markFilterLabel }}</text>
                        <image class="filter-arrow" :src="markFilterShow ? ascIcon : descIcon" mode="aspectFit"></image>
                    </view>
                    <view v-if="keyword" class="search-chip" @click.stop="clearKeyword">
                        <text class="search-chip-text">{{ keyword }}</text>
                        <text class="iconfont icon-guanbi search-chip-close"></text>
                    </view>
                </view>
                <view class="filter-right">
                    <view :class="['filter-action', { active: moreFilterShow }]" @click="toggleMoreFilter">
                        <text>筛选</text>
                        <image class="filter-action-icon" :src="moreFilterShow ? searchActiveIcon : filterIcon" mode="aspectFit"></image>
                    </view>
                    <view :class="['filter-action', { active: batchMode }]" @click="toggleBatch">
                        <text>{{ batchMode ? "取消批量" : "批量" }}</text>
                        <image v-if="!batchMode" class="filter-action-icon filter-action-batch-icon" :src="batchIcon" mode="aspectFit"></image>
                    </view>
                </view>
            </view>
            <OrderTimeFilter v-model="timeFilterShow" :start-date="startDate" :end-date="endDate" @confirm="onTimeConfirm" @reset="onTimeReset"></OrderTimeFilter>
            <OrderMarkFilter v-model="markFilterShow" :mark="mark" @confirm="onMarkConfirm" @reset="onMarkReset"></OrderMarkFilter>
            <OrderFilterMore v-model="moreFilterShow" :pay-status="payStatus" :shipping-status="shippingStatus" :pay-code="payCode" @confirm="onMoreConfirm" @reset="onMoreReset"></OrderFilterMore>
        </view>
        <AftersaleView v-if="activeTab === 'aftersale'" ref="aftersaleRef" :keyword="aftersaleKeyword" :navbar-height="navbarHeight" @clear-keyword="clearAftersaleKeyword"></AftersaleView>
        <view v-if="activeTab === 'order'" :class="['order-list', { 'has-batch-bar': batchMode }]" data-list-rev="dv-seller-0018">
            <view v-if="isLoading && cards.length === 0" class="first-loading">
                <image class="first-loading-icon" :src="loadingIcon" mode="aspectFit"></image>
            </view>
            <OrderCard
                v-for="card in cards"
                :key="card.id"
                :order="card"
                :selectable="batchMode"
                :selected="selectedIds.includes(card.id)"
                @action="onCardAction"
                @toggle-select="toggleSelect"
                @click-detail="goDetail"
            ></OrderCard>
            <empty-box v-if="!isLoading && cards.length === 0" text="暂无订单" :icon="staticResource('common/empty.png')" background="transparent"></empty-box>
            <loading-box :model-value="isLoadMore" :page="cards.length ? 2 : 1" :length="cards.length"></loading-box>
        </view>
        <view v-if="batchMode && activeTab === 'order'" class="batch-bar">
            <view class="batch-check">
                <tig-checkbox shape="circle" size="22" checked-text="全选" :checked="allSelected" @change="toggleSelectAll"></tig-checkbox>
            </view>
            <view class="batch-info">
                已选
                <text class="batch-info-num">{{ selectedIds.length }}</text>
                件
            </view>
            <tig-button2 theme :class="['batch-btn', { disabled: selectedIds.length === 0 }]" :disabled="selectedIds.length === 0" @click="openBatchMark">添加标记</tig-button2>
        </view>
        <OrderAddMarkPopup v-model="batchMarkShow" @submit="onBatchMarkSubmit"></OrderAddMarkPopup>
        <OrderCancelPopup v-model="cancelShow" :submitting="cancelSubmitting" @submit="onCancelSubmit"></OrderCancelPopup>
        <tig-confirm ref="confirmRef"></tig-confirm>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { onShow, onUnload } from "@dcloudio/uni-app";
import Navbar from "@/components/navbar/index.vue";
import OrderCard from "@/components/order/OrderCard.vue";
import OrderAddMarkPopup from "@/components/order/OrderAddMarkPopup.vue";
import OrderCancelPopup from "@/components/order/OrderCancelPopup.vue";
import OrderTimeFilter from "./components/OrderTimeFilter.vue";
import OrderMarkFilter from "./components/OrderMarkFilter.vue";
import OrderFilterMore from "./components/OrderFilterMore.vue";
import AftersaleView from "./components/AftersaleView.vue";
import { deliverOrder, getOrderList, getOrderStatusCount, orderAction, remindDeliver, setOrderAdminNote } from "@/api/order";
import { useList } from "@/hooks/useList";
import { useAuthorityStore } from "@/store/authority";
import { useConfigStore } from "@/store/config";
import { ORDER_INITIAL_STATUS_KEY, ORDER_INITIAL_TAB_KEY } from "@/utils/menu";
import { buildOrderActions } from "@/utils/orderActions";
import { navigate, staticResource } from "@/utils/index";

const ORDER_SEARCH_EVENT = "seller-order:apply-search-keyword";
const AFTERSALE_SEARCH_EVENT = "seller-aftersale:apply-search-keyword";

const configStore = useConfigStore();
const authorityStore = useAuthorityStore();
const navbarHeight = computed(() => {
    const menuButton = configStore.menuButtonInfo;
    return menuButton.top ? menuButton.top - 2 + menuButton.height + 4 : configStore.safeAreaInsets.top + uni.upx2px(100);
});
const ascIcon = staticResource("order/asc.svg");
const descIcon = staticResource("order/desc.svg");
const filterIcon = staticResource("order/filter.svg");
const searchActiveIcon = staticResource("order/search_active.svg");
const batchIcon = staticResource("order/batch.svg");
const searchIcon = staticResource("order/search.svg");
const scanIcon = staticResource("order/Vector.svg");
const loadingIcon = staticResource("common/loading.gif");
// 原产物主包 az（RE）为恒假函数，扫码图标实际永不显示，照抄保留
const showScanIcon = () => false;
const tabs = [
    { label: "订单", value: "order", authSns: ["orderManagement", "orderManage"] },
    { label: "售后", value: "aftersale", authSns: ["aftersaleManagement", "aftersalesManage"] }
];
const visibleTabs = computed(() => tabs.filter((tab) => authorityStore.hasAnyAuth(tab.authSns)));
const activeTab = ref(visibleTabs.value[0]?.value || "order");
const statusCountKeys: Record<string, string> = {
    pending_pay: "pendingCount",
    pending_ship: "confirmedCount",
    shipped: "processingCount",
    finished: "completedCount",
    cancelled: "cancelledCount",
    deleted: "deletedCount"
};
const statusCounts = ref<Record<string, any>>({});
const statusTabs = computed(() =>
    [
        { label: "待支付", value: "pending_pay" },
        { label: "待发货", value: "pending_ship" },
        { label: "已发货", value: "shipped" },
        { label: "已完成", value: "finished" },
        { label: "已取消", value: "cancelled" },
        { label: "已删除", value: "deleted" }
    ].map((item) => {
        const key = statusCountKeys[item.value];
        return { ...item, count: key ? statusCounts.value[key] : undefined };
    })
);
const allStatusTab = computed(() => ({ label: "全部", value: "all", count: statusCounts.value.allCount }));
const activeStatus = ref("all");
const statusScrollLeft = ref(0);
const instance = getCurrentInstance();
const onSelectStatus = (value: string) => {
    activeStatus.value = value;
    refreshList();
    nextTick(() => {
        const query = uni.createSelectorQuery().in(instance);
        query.select(`#status-item-${value}`).boundingClientRect();
        query.select(".status-scroll").boundingClientRect();
        query.select(".status-scroll").scrollOffset();
        query.exec((result: any) => {
            const [itemRect, scrollRect, scrollOffset] = result;
            if (!itemRect || !scrollRect || !scrollOffset) return;
            const left = scrollOffset.scrollLeft + (itemRect.left - scrollRect.left) - (scrollRect.width - itemRect.width) / 2;
            statusScrollLeft.value = Math.max(0, left);
        });
    });
};
const timeFilterLabel = ref("下单时间");
const markFilterLabel = ref("订单标记");
const timeFilterShow = ref(false);
const startDate = ref("");
const endDate = ref("");
const markFilterShow = ref(false);
const mark = ref(-1);
const moreFilterShow = ref(false);
const payStatus = ref(-1);
const shippingStatus = ref(-1);
const payCode = ref("");
const keyword = ref("");
const aftersaleKeyword = ref("");
const refreshList = () => {
    resetState();
    getList({ page: 1, ...buildParams() });
    loadStatusCounts();
};
const loadStatusCounts = async () => {
    try {
        const result = await getOrderStatusCount();
        statusCounts.value = result || {};
    } catch {}
};
const onTimeConfirm = (payload: any) => {
    startDate.value = payload.start;
    endDate.value = payload.end;
    refreshList();
};
const onTimeReset = () => {
    startDate.value = "";
    endDate.value = "";
    refreshList();
};
const onMarkConfirm = (payload: any) => {
    mark.value = payload.mark;
    refreshList();
};
const onMarkReset = () => {
    mark.value = -1;
    refreshList();
};
const onMoreConfirm = (payload: any) => {
    payStatus.value = payload.payStatus;
    shippingStatus.value = payload.shippingStatus;
    payCode.value = payload.payCode;
    refreshList();
};
const onMoreReset = () => {
    payStatus.value = -1;
    shippingStatus.value = -1;
    payCode.value = "";
    refreshList();
};
const closeFilters = () => {
    timeFilterShow.value = false;
    markFilterShow.value = false;
    moreFilterShow.value = false;
};
const anyFilterShow = computed(() => timeFilterShow.value || markFilterShow.value || moreFilterShow.value);
const setBodyOverflow = (hidden: boolean) => {
    if (typeof document !== "undefined") document.body.style.overflow = hidden ? "hidden" : "";
};
watch(anyFilterShow, (value) => setBodyOverflow(value));
onUnmounted(() => setBodyOverflow(false));
const openSearch = () => {
    if (activeTab.value !== "aftersale") {
        navigate({
            url: "/pages/search/common",
            param: {
                scene: "order",
                keyWords: keyword.value || "",
                title: "搜索订单",
                placeholder: "输入订单号 / 收货人 / 手机号",
                historyKey: "sellerOrderSearchHistory",
                event: "seller-order:apply-search-keyword"
            }
        });
    } else {
        navigate({
            url: "/pages/search/common",
            param: {
                scene: "aftersale",
                keyWords: aftersaleKeyword.value || "",
                title: "搜索售后",
                placeholder: "输入订单号 / 售后编号",
                historyKey: "sellerAftersaleSearchHistory",
                event: "seller-aftersale:apply-search-keyword"
            }
        });
    }
};
const goDetail = (order: any) => {
    navigate({ url: "/pages/order/info", param: { id: order.id } });
};
const clearKeyword = () => {
    if (keyword.value) {
        keyword.value = "";
        refreshList();
    }
};
const clearAftersaleKeyword = () => {
    if (aftersaleKeyword.value) {
        aftersaleKeyword.value = "";
        nextTick(() => aftersaleRef.value?.refresh?.());
    }
};
const onOrderSearchKeyword = (value: any) => {
    keyword.value = typeof value === "string" ? value.trim() : "";
};
const onAftersaleSearchKeyword = (value: any) => {
    aftersaleKeyword.value = typeof value === "string" ? value.trim() : "";
};
uni.$on(ORDER_SEARCH_EVENT, onOrderSearchKeyword);
uni.$on(AFTERSALE_SEARCH_EVENT, onAftersaleSearchKeyword);
const goVerify = () => {
    navigate({ url: "/pages/order/verify/index" });
};
const exitBatch = () => {
    if (batchMode.value) {
        batchMode.value = false;
        selectedIds.value = [];
    }
};
const toggleTimeFilter = () => {
    const next = !timeFilterShow.value;
    closeFilters();
    exitBatch();
    timeFilterShow.value = next;
};
const toggleMarkFilter = () => {
    const next = !markFilterShow.value;
    closeFilters();
    exitBatch();
    markFilterShow.value = next;
};
const toggleMoreFilter = () => {
    const next = !moreFilterShow.value;
    closeFilters();
    exitBatch();
    moreFilterShow.value = next;
};
const batchMode = ref(false);
const selectedIds = ref<any[]>([]);
const toggleBatch = () => {
    closeFilters();
    batchMode.value = !batchMode.value;
    selectedIds.value = [];
};
const toggleSelect = (order: any) => {
    const index = selectedIds.value.indexOf(order.id);
    if (index >= 0) selectedIds.value.splice(index, 1);
    else selectedIds.value.push(order.id);
};
const allSelected = computed(() => cards.value.length > 0 && selectedIds.value.length === cards.value.length);
const toggleSelectAll = () => {
    selectedIds.value = allSelected.value ? [] : cards.value.map((card: any) => card.id);
};
const batchMarkShow = ref(false);
const openBatchMark = () => {
    if (selectedIds.value.length !== 0) batchMarkShow.value = true;
};
const onBatchMarkSubmit = async (payload: any) => {
    if (selectedIds.value.length === 0) return;
    try {
        await setOrderAdminNote({ mark: payload.mark, adminNote: payload.adminNote, ids: selectedIds.value.join(",") });
        uni.showToast({ title: "操作成功", icon: "success" });
        batchMode.value = false;
        selectedIds.value = [];
        refreshList();
    } catch (err: any) {
        uni.showToast({ title: err?.message || "操作失败", icon: "none" });
    }
};
const statusValueMap: Record<string, number> = {
    all: -1,
    pending_pay: 0,
    pending_ship: 1,
    shipped: 2,
    cancelled: 3,
    invalid: 4,
    finished: 5,
    deleted: -2
};
const buildParams = () => {
    const params: Record<string, any> = {
        sortField: "orderId",
        sortOrder: "desc",
        orderStatus: statusValueMap[activeStatus.value] ?? -1,
        mark: mark.value
    };
    if (startDate.value) params.addStartTime = startDate.value;
    if (endDate.value) params.addEndTime = endDate.value;
    if (payStatus.value !== -1) params.payStatus = payStatus.value;
    if (shippingStatus.value !== -1) params.shippingStatus = shippingStatus.value;
    if (payCode.value) params.payCode = payCode.value;
    if (keyword.value) {
        if (/^1\d{2,10}$/.test(keyword.value)) params.mobile = keyword.value;
        else params.keyword = keyword.value;
    }
    return params;
};
const { data, getList, isLoading, isLoadMore, resetState } = useList(getOrderList, {
    immediate: false,
    needReachBottom: true,
    params: buildParams(),
    path: { dataKey: "records", totalKey: "total" }
});
const statusTypeOf = (value: number) => {
    switch (value) {
        case 0:
        case 1:
            return "warning";
        case 2:
            return "default";
        case 5:
            return "success";
        case 3:
        case 4:
        case -2:
            return "danger";
        default:
            return "default";
    }
};
const cards = computed(() =>
    (data.value || []).map((record: any) => {
        const items = (record.items || []).map((item: any) => ({
            image: item.picThumb || item.productPicThumb || "",
            title: item.productName || "",
            spec: item.skuValue || "",
            price: item.price ?? 0,
            count: item.quantity ?? 1
        }));
        const totalCount = items.reduce((sum: number, item: any) => sum + (item.count || 0), 0);
        return {
            id: record.orderId ?? record.orderSn ?? "",
            customer: record.user?.nickname || record.username || record.consignee || "",
            customerAvatar: record.user?.avatar,
            time: record.addTime || "",
            statusLabel: record.orderStatusName || record.preOrderStatusDesc || "",
            statusType: statusTypeOf(record.orderStatus),
            orderNo: record.orderSn || "",
            totalCount,
            total: record.totalAmount ?? 0,
            freight: record.shippingFee ?? 0,
            items,
            actions: buildOrderActions(record),
            mark: record.mark,
            postscript: record.postscript,
            shippingTypeName: record.shippingTypeName,
            logisticsName: record.logisticsName,
            trackingNo: record.trackingNo
        };
    })
);
const cancelShow = ref(false);
const cancelSubmitting = ref(false);
const cancelOrderId = ref<any>(0);
const confirmRef = ref<any>(null);
const findRecord = (id: any) => (data.value || []).find((record: any) => (record.orderId ?? record.orderSn) === id);
const confirmAction = async (options: Record<string, any>) => {
    return await confirmRef.value?.showModal({ confirmText: "确认", cancelText: "取消", type: "warning", ...options });
};
const onCardAction = (payload: any) => {
    const id = payload.order.id;
    switch (payload.action) {
        case "cancelOrder":
            cancelOrderId.value = id;
            cancelShow.value = true;
            return;
        case "stockUp":
            (async () => {
                const confirmed = await confirmAction({
                    title: "确认该订单备货完成吗？",
                    content: "确认后将为顾客生成提货码，请确保商品已备齐。"
                });
                if (!confirmed) return;
                const record = findRecord(id);
                if (!record || !record.orderId) {
                    uni.showToast({ title: "订单数据异常", icon: "none" });
                    return;
                }
                const deliverData = (record.items || []).map((item: any) => ({ itemId: item.itemId, toDeliveryQuantity: item.quantity }));
                try {
                    await deliverOrder({ id: record.orderId, shippingMethod: 3, deliverData, LogisticsId: 0, trackingNo: "" });
                    uni.showToast({ title: "备货完成", icon: "success" });
                    refreshList();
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
                const confirmed = await confirmAction({
                    title: "确认完成该订单核销吗？",
                    content: "确认后订单将标记为已核销，请确保顾客已提货。"
                });
                if (!confirmed) return;
                try {
                    await orderAction("confirmReceipt", { id });
                    uni.showToast({ title: "核销成功", icon: "success" });
                    refreshList();
                } catch (err: any) {
                    uni.showToast({ title: err?.message || "操作失败", icon: "none" });
                }
            })();
            return;
        case "writeOffStockUp":
            (async () => {
                const confirmed = await confirmAction({
                    title: "确认完成该订单核销吗？",
                    content: "确认后订单将标记为已核销，请确保顾客已提货。"
                });
                if (!confirmed) return;
                const record = findRecord(id);
                if (!record || !record.orderId) {
                    uni.showToast({ title: "订单数据异常", icon: "none" });
                    return;
                }
                const deliverData = (record.items || []).map((item: any) => ({ itemId: item.itemId, toDeliveryQuantity: item.quantity }));
                try {
                    await deliverOrder({ id: record.orderId, shippingMethod: 3, deliverData, LogisticsId: 0, trackingNo: "" });
                    uni.showToast({ title: "核销成功", icon: "success" });
                    refreshList();
                } catch (err: any) {
                    uni.showToast({ title: err?.message || "操作失败", icon: "none" });
                }
            })();
            return;
        case "confirmReceipt":
            (async () => {
                const confirmed = await confirmAction({
                    title: "确认完成该订单配送吗？",
                    content: "确认后订单将标记为已完成，请确保商品已送达顾客。"
                });
                if (!confirmed) return;
                try {
                    await orderAction("confirmReceipt", { id });
                    uni.showToast({ title: "操作成功", icon: "success" });
                    refreshList();
                } catch (err: any) {
                    uni.showToast({ title: err?.message || "操作失败", icon: "none" });
                }
            })();
            return;
        case "delOrder":
            (async () => {
                const confirmed = await confirmAction({
                    title: "确认删除订单吗？",
                    content: "删除后订单将移入已删除列表，可通过筛选查找并还原。"
                });
                if (!confirmed) return;
                try {
                    await orderAction("delOrder", { id });
                    uni.showToast({ title: "操作成功", icon: "success" });
                    refreshList();
                } catch (err: any) {
                    uni.showToast({ title: err?.message || "操作失败", icon: "none" });
                }
            })();
            return;
        case "remindDeliver":
            (async () => {
                const confirmed = await confirmAction({ title: "确认催发货该订单吗？" });
                if (!confirmed) return;
                try {
                    await remindDeliver({ id });
                    uni.showToast({ title: "操作成功", icon: "success" });
                    refreshList();
                } catch (err: any) {
                    uni.showToast({ title: err?.message || "操作失败", icon: "none" });
                }
            })();
            return;
    }
};
const onOrderRefresh = () => {
    if (activeTab.value === "order") refreshList();
};
onMounted(() => {
    uni.$on("order:refresh", onOrderRefresh);
});
const aftersaleRef = ref<any>(null);
onShow(() => {
    const initialTab = uni.getStorageSync(ORDER_INITIAL_TAB_KEY);
    const initialStatus = uni.getStorageSync(ORDER_INITIAL_STATUS_KEY);
    if (initialTab) {
        uni.removeStorageSync(ORDER_INITIAL_TAB_KEY);
        if (visibleTabs.value.some((tab) => tab.value === initialTab)) activeTab.value = initialTab;
    }
    (() => {
        const tabsList = visibleTabs.value;
        if (tabsList.length && !tabsList.some((tab) => tab.value === activeTab.value)) activeTab.value = tabsList[0].value;
    })();
    const hasInitialStatus = initialStatus !== "" && initialStatus != null;
    if (hasInitialStatus) uni.removeStorageSync(ORDER_INITIAL_STATUS_KEY);
    if (activeTab.value === "order") {
        if (hasInitialStatus) onSelectStatus(String(initialStatus));
        else refreshList();
    } else {
        nextTick(() => {
            if (hasInitialStatus) aftersaleRef.value?.applyStatus?.(initialStatus);
            else aftersaleRef.value?.refresh?.();
        });
    }
});
onUnload(() => {
    uni.$off("order:refresh", onOrderRefresh);
    uni.$off(ORDER_SEARCH_EVENT, onOrderSearchKeyword);
    uni.$off(AFTERSALE_SEARCH_EVENT, onAftersaleSearchKeyword);
});
watch(activeTab, (value) => {
    if (value !== "order") {
        batchMode.value = false;
        selectedIds.value = [];
        timeFilterShow.value = false;
        markFilterShow.value = false;
        moreFilterShow.value = false;
    }
});
const onCancelSubmit = async (payload: any) => {
    if (!cancelOrderId.value) return;
    try {
        cancelSubmitting.value = true;
        await orderAction("cancelOrder", { id: cancelOrderId.value, description: payload.description });
        uni.showToast({ title: "操作成功", icon: "success" });
        cancelShow.value = false;
        refreshList();
    } catch (err: any) {
        uni.showToast({ title: err?.message || "操作失败", icon: "none" });
    } finally {
        cancelSubmitting.value = false;
    }
};
</script>

<style scoped>
.order-navbar {
    position:relative;
}
.order-navbar :deep(.navbar-box) {
    z-index:1001;
}
.order-navbar-content {
    position:relative;
    width:100%;
    height:100%;
    padding:0 20rpx;
    box-sizing:border-box;
    display:flex;
    align-items:center;
    justify-content:flex-end;
}
.order-navbar-content .header-tabs {
    position:absolute;
    left:0;
    right:0;
    top:0;
    bottom:0;
    display:flex;
    align-items:center;
    justify-content:center;
    gap:60rpx;
    pointer-events:none;
}
.order-navbar-content .header-tabs .header-tab {
    pointer-events:auto;
    font-size:32rpx;
    color:#999;
    line-height:1;
    padding:8rpx 0;
}
.order-navbar-content .header-tabs .header-tab.active {
    color:#000;
}
.order-navbar-content .header-actions {
    position:relative;
    z-index:2;
    display:flex;
    align-items:center;
    gap:32rpx;
    flex-shrink:0;
}
.order-navbar-content .header-actions .header-action-icon {
    display:block;
    width:36rpx;
    height:36rpx;
    flex-shrink:0;
}
.order-navbar-content .header-actions .header-action-search-icon {
    width:40rpx;
    height:40rpx;
}
.sticky-header {
    position:fixed;
    left:0;
    right:0;
    z-index:1000;
    background:#fff;
}
.order-list {
    padding-top:140rpx;
}
.order-list.has-batch-bar {
    padding-bottom:calc(var(--tabbar-height, 110rpx) + 110rpx);
}
.first-loading {
    display:flex;
    justify-content:center;
    align-items:center;
    padding:80rpx 0;
}
.first-loading .first-loading-icon {
    width:60rpx;
    height:60rpx;
}
.batch-bar {
    position:fixed;
    left:0;
    right:0;
    bottom:var(--tabbar-height, 110rpx);
    z-index:1002;
    height:110rpx;
    padding:0 24rpx;
    background:#fff;
    border-top:1rpx solid #eee;
    display:flex;
    align-items:center;
    justify-content:space-between;
    font-size:26rpx;
    color:#333;
}
.batch-bar .batch-check {
    display:flex;
    align-items:center;
}
.batch-bar .batch-check :deep(.check) {
    gap:12rpx;
}
.batch-bar .batch-info {
    flex:1;
    text-align:center;
    color:#666;
}
.batch-bar .batch-info .batch-info-num {
    color:var(--general);
    font-weight:600;
}
.batch-bar .batch-btn {
    width:auto;
    margin:0;
    min-width:200rpx;
    height:76rpx;
    padding:0 32rpx;
    border-radius:38rpx;
    border:none;
    background:var(--general);
    color:#fff;
    font-size:28rpx;
    font-weight:600;
}
.batch-bar .batch-btn:after {
    border:none;
}
.batch-bar .batch-btn.disabled {
    background:#d7d7d7;
    color:#fff;
}
.status-bar {
    position:relative;
    z-index:1001;
    margin-top:-2rpx;
    background:#fff;
    display:flex;
    align-items:center;
    height:80rpx;
    padding-right:110rpx;
}
.status-bar .status-scroll {
    flex:1;
    min-width:0;
    white-space:nowrap;
}
.status-bar .status-list {
    display:inline-flex;
    align-items:center;
    padding:0 24rpx;
    height:80rpx;
}
.status-bar .status-item {
    display:inline-flex;
    align-items:center;
    justify-content:center;
    flex-shrink:0;
    white-space:nowrap;
    font-size:26rpx;
    color:#333;
    padding:0 20rpx;
    height:80rpx;
    position:relative;
}
.status-bar .status-item .status-label-wrap {
    position:relative;
    display:inline-block;
    white-space:nowrap;
}
.status-bar .status-item .status-badge {
    position:absolute;
    top:-15rpx;
    left:100%;
    transform:translate(-20%);
    min-width:28rpx;
    height:28rpx;
    padding:0 6rpx;
    background-color:#ea3c2d;
    color:#fff;
    font-size:18rpx;
    border-radius:28rpx;
    display:flex;
    align-items:center;
    justify-content:center;
    white-space:nowrap;
    box-sizing:border-box;
    z-index:10;
}
.status-bar .status-item.active {
    color:var(--general);
    font-weight:600;
}
.status-bar .status-item.active:after {
    content:"";
    position:absolute;
    left:50%;
    bottom:8rpx;
    transform:translate(-50%);
    width:40rpx;
    height:4rpx;
    background:var(--general);
    border-radius:2rpx;
}
.status-bar .status-fixed-mask {
    position:absolute;
    right:110rpx;
    top:0;
    bottom:0;
    width:40rpx;
    background:linear-gradient(to right,rgba(255,255,255,0),#fff);
    pointer-events:none;
}
.status-bar .status-fixed {
    position:absolute;
    right:24rpx;
    top:0;
    background:#fff;
    padding-left:20rpx;
}
.filter-bar {
    position:relative;
    z-index:1001;
    margin-top:-2rpx;
    background:#fff;
    display:flex;
    align-items:center;
    justify-content:space-between;
    height:64rpx;
    padding:0 24rpx;
    box-sizing:border-box;
    font-size:26rpx;
    color:#333;
}
.filter-bar .filter-left {
    flex:1;
    min-width:0;
    display:flex;
    align-items:center;
    gap:40rpx;
}
.filter-bar .search-chip {
    display:inline-flex;
    align-items:center;
    gap:8rpx;
    flex-shrink:1;
    min-width:0;
    max-width:320rpx;
    height:44rpx;
    padding:0 12rpx 0 16rpx;
    background:rgba(98,95,245,.08);
    border-radius:22rpx;
    font-size:22rpx;
    color:var(--general);
}
.filter-bar .search-chip .search-chip-text {
    max-width:220rpx;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.filter-bar .search-chip .search-chip-close {
    font-size:20rpx;
    color:var(--general);
    padding:4rpx;
}
.filter-bar .filter-item {
    display:flex;
    align-items:center;
    gap:6rpx;
    flex-shrink:0;
    white-space:nowrap;
}
.filter-bar .filter-item uni-text {
    white-space:nowrap;
}
.filter-bar .filter-item .filter-arrow {
    width:24rpx;
    height:24rpx;
    flex-shrink:0;
}
.filter-bar .filter-item.active {
    color:var(--general);
}
.filter-bar .filter-item.active uni-text {
    color:var(--general);
}
.filter-bar .filter-right {
    display:flex;
    align-items:center;
    gap:32rpx;
}
.filter-bar .filter-action {
    display:flex;
    align-items:center;
    gap:6rpx;
}
.filter-bar .filter-action .filter-action-icon {
    width:30rpx;
    height:30rpx;
    flex-shrink:0;
}
.filter-bar .filter-action .filter-action-batch-icon {
    width:22rpx;
    height:22rpx;
}
.filter-bar .filter-action.active {
    color:var(--general);
}
.filter-bar .filter-action.active uni-text {
    color:var(--general);
}
</style>
