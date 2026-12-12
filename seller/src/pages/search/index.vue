<template>
    <tig-layout title="搜索" :custom-back="true" @back="onBack">
        <view class="search-bar">
            <view class="search-input-box" data-form-rev="dv-seller-0005">
                <image class="search-icon" :src="searchIcon" mode="aspectFit"></image>
                <input
                    v-model="inputKeyword"
                    class="search-input"
                    type="text"
                    :focus="autoFocus"
                    placeholder="搜索营销、商品、订单"
                    placeholder-class="search-ph"
                    confirm-type="search"
                    @confirm="onSearch"
                />
                <text v-if="inputKeyword" class="iconfont icon-guanbi clear-icon" @click="clearInput"></text>
            </view>
            <view class="search-btn" @click="onSearch">搜索</view>
        </view>
        <view v-if="showTabs" class="tabs">
            <view v-for="tab in visibleTabs" :key="tab.value" :class="['tab', { active: activeTab === tab.value }]" @click="switchTab(tab.value)">
                <text>{{ tab.label }}</text>
                <view v-if="activeTab === tab.value" class="tab-line"></view>
            </view>
        </view>
        <view class="search-body">
            <view v-if="!keyword" class="init-tip">请输入关键字开始搜索</view>
            <template v-else>
                <loading-box v-if="aggregateLoading"></loading-box>
                <template v-else-if="hasAnyResult">
                    <template v-if="activeTab === 'all'">
                        <view v-if="marketingItems.length" class="section">
                            <view class="section-title">营销入口</view>
                            <view class="chip-list">
                                <view v-for="item in marketingItems" :key="item.key" class="chip" @click="openMarketing(item)">{{ item.name }}</view>
                            </view>
                        </view>
                        <view v-if="aggregateProduct.items.length" class="section">
                            <view class="section-title">商品</view>
                            <SearchProductRow
                                v-for="item in aggregateProduct.items"
                                :key="item.productId"
                                :product="item"
                                @click-item="openProduct"
                            ></SearchProductRow>
                            <view v-if="aggregateProduct.total > aggregateProduct.items.length" class="more-row" @click="switchTab('product')">
                                <text>查看全部商品（{{ aggregateProduct.total }}）</text>
                                <text class="iconfont icon-jiantou_you"></text>
                            </view>
                        </view>
                        <view v-if="previewOrders.length" class="section">
                            <view class="section-title">订单</view>
                            <OrderCard v-for="item in previewOrders" :key="item.id" :order="item" @click-detail="openOrder"></OrderCard>
                            <view v-if="previewOrderTotal > previewOrders.length" class="more-row" @click="switchTab('order')">
                                <text>查看全部订单（{{ previewOrderTotal }}）</text>
                                <text class="iconfont icon-jiantou_you"></text>
                            </view>
                        </view>
                    </template>
                    <template v-else-if="activeTab === 'marketing'">
                        <view v-if="marketingItems.length" class="section">
                            <view class="section-title">营销入口</view>
                            <view class="chip-list">
                                <view v-for="item in marketingItems" :key="item.key" class="chip" @click="openMarketing(item)">{{ item.name }}</view>
                            </view>
                        </view>
                        <empty-box v-else text="暂无相关营销入口"></empty-box>
                    </template>
                    <template v-else-if="activeTab === 'product'">
                        <SearchProductRow
                            v-for="item in productList"
                            :key="item.productId"
                            :product="item"
                            @click-item="openProduct"
                        ></SearchProductRow>
                        <loading-box v-if="productLoading"></loading-box>
                        <empty-box v-else-if="productList.length === 0" text="暂无相关商品"></empty-box>
                        <view v-else-if="!productHasMore" class="loadmore">没有更多了</view>
                    </template>
                    <template v-else>
                        <OrderCard v-for="item in orderList" :key="item.id" :order="item" @click-detail="openOrder"></OrderCard>
                        <loading-box v-if="orderLoading"></loading-box>
                        <empty-box v-else-if="orderList.length === 0" text="暂无相关订单"></empty-box>
                        <view v-else-if="!orderHasMore" class="loadmore">没有更多了</view>
                    </template>
                </template>
                <empty-box v-else text="暂无相关内容"></empty-box>
            </template>
        </view>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { onReachBottom } from "@dcloudio/uni-app";
import SearchProductRow from "./components/SearchProductRow.vue";
import OrderCard from "@/components/order/OrderCard.vue";
import { getOrderList } from "@/api/order";
import { searchAggregate, searchProduct } from "@/api/page";
import { useAuthorityStore } from "@/store/authority";
import { menuGroups } from "@/utils/menu";
import { navigate, openAdminPath, openWebview, productH5Url, staticResource } from "@/utils/index";

const searchIcon = staticResource("product/search.png");
const authorityStore = useAuthorityStore();
const canProduct = computed(() => authorityStore.hasAnyAuth(["commodityManage", "productManage"]));
const canOrder = computed(() => authorityStore.hasAnyAuth(["orderManagement", "orderManage"]));
const canMarketing = computed(() =>
    authorityStore.hasAnyAuth([
        "couponManage",
        "seckillManage",
        "fullReductionManage",
        "rewardGiftManage",
        "limitdiscountManage",
        "grouponPromotionManage",
        "productGiftManage",
        "eCardManage",
        "giftCardManage"
    ])
);

const normalizeProduct = (item: any) => ({
    productId: Number(item?.productId ?? item?.id ?? item?.product_id) || 0,
    productName: item?.productName ?? item?.product_name,
    productSn: item?.productSn ?? item?.product_sn,
    picThumb: item?.picThumb ?? item?.pic_thumb,
    productPrice: item?.productPrice ?? item?.product_price,
    productStock: item?.productStock ?? item?.product_stock
});

const activeTab = ref("all");
const inputKeyword = ref("");
const keyword = ref("");
const autoFocus = ref(true);

const marketingItems = computed(() => {
    const word = keyword.value.trim();
    if (!word) return [];
    const group = menuGroups.find((item) => item.title === "营销");
    return group ? group.items.filter((item) => item.name.includes(word) && authorityStore.hasFuncAuth(item.authSn)) : [];
});

const aggregate = reactive<{ product: { total: number; items: any[] } }>({ product: { total: 0, items: [] } });
const aggregateProduct = computed(() => aggregate.product);
const aggregateProductLoading = ref(false);
let aggregateSeq = 0;
const loadAggregate = async () => {
    if (!canProduct.value) {
        aggregate.product = { total: 0, items: [] };
        return;
    }
    const seq = ++aggregateSeq;
    aggregateProductLoading.value = true;
    try {
        const result: any = await searchAggregate({ keyword: keyword.value });
        if (seq !== aggregateSeq) return;
        aggregate.product = { total: result?.total ?? 0, items: (result?.records || []).map(normalizeProduct) };
    } catch {
        if (seq !== aggregateSeq) return;
        aggregate.product = { total: 0, items: [] };
    } finally {
        if (seq === aggregateSeq) aggregateProductLoading.value = false;
    }
};

const orderStatusType = (status: any) => {
    switch (status) {
        case 0:
        case 1:
            return "warning";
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

const normalizeOrder = (order: any) => {
    const items = (order.items || []).map((item: any) => ({
        image: item.picThumb || item.productPicThumb || "",
        title: item.productName || "",
        spec: item.skuValue || "",
        price: item.price ?? 0,
        count: item.quantity ?? 1
    }));
    return {
        id: order.orderId ?? order.orderSn ?? "",
        customer: order.user?.nickname || order.username || order.consignee || "",
        customerAvatar: order.user?.avatar,
        time: order.addTime || "",
        statusLabel: order.orderStatusName || order.preOrderStatusDesc || "",
        statusType: orderStatusType(order.orderStatus),
        orderNo: order.orderSn || "",
        totalCount: items.reduce((sum: number, item: any) => sum + (item.count || 0), 0),
        total: order.totalAmount ?? 0,
        freight: order.shippingFee ?? 0,
        items,
        mark: order.mark,
        postscript: order.postscript,
        shippingTypeName: order.shippingTypeName,
        logisticsName: order.logisticsName,
        trackingNo: order.trackingNo
    };
};

const orderParams = (page: number, size: number) => ({
    keyword: keyword.value,
    page,
    size,
    sortField: "orderId",
    sortOrder: "desc",
    orderStatus: -1
});

const previewOrders = ref<any[]>([]);
const previewOrderTotal = ref(0);
const previewOrderLoading = ref(false);
let previewSeq = 0;
const loadPreviewOrders = async () => {
    if (!canOrder.value) {
        previewOrders.value = [];
        previewOrderTotal.value = 0;
        return;
    }
    const seq = ++previewSeq;
    previewOrderLoading.value = true;
    try {
        const result: any = await getOrderList(orderParams(1, 3));
        if (seq !== previewSeq) return;
        previewOrders.value = (result?.records || []).map(normalizeOrder);
        previewOrderTotal.value = result?.total ?? 0;
    } catch {
        if (seq !== previewSeq) return;
        previewOrders.value = [];
        previewOrderTotal.value = 0;
    } finally {
        if (seq === previewSeq) previewOrderLoading.value = false;
    }
};

const orderList = ref<any[]>([]);
const orderPage = ref(1);
const orderTotal = ref(0);
const orderLoading = ref(false);
const orderLoaded = ref(false);
const orderHasMore = computed(() => orderList.value.length < orderTotal.value);
const loadOrders = async (reset = false) => {
    if (!canOrder.value) {
        orderList.value = [];
        orderTotal.value = 0;
        orderLoaded.value = true;
        return;
    }
    if (orderLoading.value) return;
    if (reset) {
        orderPage.value = 1;
        orderList.value = [];
        orderTotal.value = 0;
    } else if (!orderHasMore.value && orderList.value.length > 0) {
        return;
    }
    orderLoading.value = true;
    try {
        const result: any = await getOrderList(orderParams(orderPage.value, 10));
        const list = (result?.records || []).map(normalizeOrder);
        orderList.value = orderPage.value === 1 ? list : [...orderList.value, ...list];
        orderTotal.value = result?.total ?? orderList.value.length;
        orderPage.value += 1;
    } catch {
    } finally {
        orderLoading.value = false;
        orderLoaded.value = true;
    }
};

const aggregateLoading = computed(() => aggregateProductLoading.value || previewOrderLoading.value);
const hasMarketing = computed(() => marketingItems.value.length > 0);
const hasProduct = computed(() => canProduct.value && aggregate.product.total > 0);
const hasOrder = computed(() => canOrder.value && previewOrderTotal.value > 0);
const hasAnyResult = computed(() => hasMarketing.value || hasProduct.value || hasOrder.value);

const allTabs = [
    { label: "综合", value: "all" },
    { label: "营销", value: "marketing" },
    { label: "商品", value: "product" },
    { label: "订单", value: "order" }
];
const visibleTabs = computed(() => {
    if (!keyword.value) {
        return allTabs.filter((tab) =>
            tab.value === "marketing" ? canMarketing.value : tab.value === "product" ? canProduct.value : tab.value !== "order" || canOrder.value
        );
    }
    if (!hasAnyResult.value) return [];
    const tabs = [{ label: "综合", value: "all" }];
    if (hasMarketing.value) tabs.push({ label: "营销", value: "marketing" });
    if (hasProduct.value) tabs.push({ label: "商品", value: "product" });
    if (hasOrder.value) tabs.push({ label: "订单", value: "order" });
    return tabs;
});
const showTabs = computed(() => !keyword.value || (!aggregateLoading.value && visibleTabs.value.length > 0));

const productList = ref<any[]>([]);
const productPage = ref(1);
const productTotal = ref(0);
const productLoading = ref(false);
const productLoaded = ref(false);
const productHasMore = computed(() => productList.value.length < productTotal.value);
const loadProducts = async (reset = false) => {
    if (!canProduct.value) {
        productList.value = [];
        productTotal.value = 0;
        productLoaded.value = true;
        return;
    }
    if (productLoading.value) return;
    if (reset) {
        productPage.value = 1;
        productList.value = [];
        productTotal.value = 0;
    } else if (!productHasMore.value && productList.value.length > 0) {
        return;
    }
    productLoading.value = true;
    try {
        const result: any = await searchProduct({ keyword: keyword.value, page: productPage.value, size: 10 });
        const list = (result?.records || []).map(normalizeProduct);
        productList.value = productPage.value === 1 ? list : [...productList.value, ...list];
        productTotal.value = result?.total ?? productList.value.length;
        productPage.value += 1;
    } catch {
    } finally {
        productLoading.value = false;
        productLoaded.value = true;
    }
};

const onSearch = () => {
    const word = inputKeyword.value.trim();
    if (!word) {
        uni.showToast({ title: "请输入搜索关键字", icon: "none" });
        return;
    }
    autoFocus.value = false;
    keyword.value = word;
    activeTab.value = "all";
    productList.value = [];
    productPage.value = 1;
    productTotal.value = 0;
    productLoaded.value = false;
    orderList.value = [];
    orderPage.value = 1;
    orderTotal.value = 0;
    orderLoaded.value = false;
    loadAggregate();
    loadPreviewOrders();
};

const switchTab = (value: string) => {
    if (activeTab.value === value) return;
    activeTab.value = value;
    if (!keyword.value) return;
    if (value === "product" && !productLoaded.value) loadProducts(true);
    if (value === "order" && !orderLoaded.value) loadOrders(true);
};

const clearInput = () => {
    inputKeyword.value = "";
    autoFocus.value = true;
};

onReachBottom(() => {
    if (!keyword.value) return;
    if (activeTab.value === "product") {
        if (!productLoading.value && productHasMore.value) loadProducts(false);
    } else if (activeTab.value === "order") {
        if (!orderLoading.value && orderHasMore.value) loadOrders(false);
    }
});

const openMarketing = (item: any) => {
    if (item.path) navigate({ url: item.path });
    else if (item.adminPath) openAdminPath(item.adminPath, item.name);
    else uni.showToast({ title: "功能开发中", icon: "none" });
};

const openProduct = (product: any) => {
    const id = Number(product?.productId) || 0;
    if (!id) return;
    const url = productH5Url(id);
    if (url) openWebview(url, product.productName || "商品详情");
    else navigate({ url: "/pages/product/edit", param: { act: "detail", id } });
};

const openOrder = (order: any) => {
    navigate({ url: "/pages/order/info", param: { id: order.id } });
};

const onBack = () => {
    if (getCurrentPages().length > 1) uni.navigateBack();
    else uni.reLaunch({ url: "/pages/index/index" });
};
</script>

<style scoped>
uni-page-body {
    background-color:#fff!important;
}
body {
    background-color:#fff!important;
}
.search-bar {
    display:flex;
    align-items:center;
    height:88rpx;
    padding:0 24rpx;
}
.search-input-box {
    flex:1;
    display:flex;
    align-items:center;
    height:64rpx;
    padding:0 20rpx;
    background:#f4f5f7;
    border-radius:999rpx;
}
.search-icon {
    width:30rpx;
    height:30rpx;
    margin-right:12rpx;
    flex-shrink:0;
}
.search-input {
    flex:1;
    min-width:0;
    height:100%;
    font-size:var(--main-font-size, 28rpx);
    color:var(--main-font-color, #333);
}
.search-ph {
    color:#b5b8bd;
}
.clear-icon {
    flex-shrink:0;
    padding:0 4rpx 0 10rpx;
    font-size:28rpx;
    color:#c0c4cc;
}
.search-btn {
    flex-shrink:0;
    padding:0 16rpx 0 24rpx;
    font-size:var(--main-font-size, 28rpx);
    color:var(--general);
}
.tabs {
    display:flex;
    align-items:center;
    gap:48rpx;
    padding:4rpx 32rpx 0;
    border-bottom:1rpx solid #f0f1f3;
}
.tab {
    position:relative;
    padding:16rpx 0 20rpx;
    font-size:var(--main-font-size, 28rpx);
    color:var(--vice-font-color, #999);
}
.tab.active {
    color:var(--main-font-color, #333);
    font-weight:600;
}
.tab .tab-line {
    position:absolute;
    left:50%;
    bottom:0;
    transform:translate(-50%);
    width:44rpx;
    height:6rpx;
    background:var(--general);
    border-radius:3rpx;
}
.search-body {
    padding-bottom:calc(env(safe-area-inset-bottom) + 40rpx);
}
.init-tip {
    text-align:center;
    padding-top:180rpx;
    font-size:var(--main-font-size, 28rpx);
    color:var(--vice-font-color, #999);
}
.section {
    padding:8rpx 0 12rpx;
}
.section-title {
    padding:24rpx 28rpx 12rpx;
    font-size:var(--vice-font-size, 24rpx);
    color:var(--vice-font-color, #999);
}
.chip-list {
    display:flex;
    flex-wrap:wrap;
    gap:20rpx;
    padding:8rpx 28rpx 12rpx;
}
.chip {
    padding:12rpx 30rpx;
    background:var(--tag-bg, #f4f5f7);
    border-radius:999rpx;
    font-size:var(--vice-font-size, 24rpx);
    color:var(--tag-text, #333);
}
.more-row {
    display:flex;
    align-items:center;
    justify-content:center;
    padding:28rpx 0;
    font-size:var(--vice-font-size, 24rpx);
    color:var(--vice-font-color, #999);
}
.more-row .iconfont {
    margin-left:4rpx;
    font-size:22rpx;
    color:var(--vice-font-color, #999);
}
.loadmore {
    text-align:center;
    padding:28rpx 0;
    font-size:var(--vice-font-size, 24rpx);
    color:#b5b8bd;
}
:deep(.order-card) {
    border:1rpx solid #eef0f5!important;
    box-shadow:0 4rpx 16rpx rgba(0,0,0,.03)!important;
}
</style>
