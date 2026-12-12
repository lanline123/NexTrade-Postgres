<template>
    <tig-layout :show-left="false" :need-safe-top="false">
        <view class="product-navbar">
            <Navbar :fixed="true" height="100rpx" background="#fff">
                <view class="product-navbar-content">
                    <view class="header-title">商品</view>
                    <view class="header-actions">
                        <image class="header-action-icon header-action-search-icon" :src="searchIcon" mode="aspectFit" @click="openSearch"></image>
                    </view>
                </view>
            </Navbar>
        </view>

        <view class="sticky-header" :style="{ top: stickyTop + 'px' }">
            <view class="status-bar">
                <view
                    v-for="tab in statusTabs"
                    :key="tab.value"
                    :class="['status-item', { active: activeStatus === tab.value }]"
                    @click="switchStatus(tab.value)"
                >
                    <text>{{ tab.label }}</text>
                    <text v-if="tab.count !== undefined">({{ tab.count > 99 ? "99+" : String(tab.count) }})</text>
                </view>
            </view>
            <view class="filter-bar">
                <view class="filter-left">
                    <view :class="['filter-item', { active: typePopupVisible }]" @click="toggleTypePopup">
                        <text>{{ productTypeLabel }}</text>
                        <image class="filter-arrow" :src="typePopupVisible ? ascIcon : descIcon" mode="aspectFit"></image>
                    </view>
                    <view v-if="keyword" class="search-chip" @click.stop="clearKeyword">
                        <text class="search-chip-text">{{ keyword }}</text>
                        <text class="iconfont icon-guanbi search-chip-close"></text>
                    </view>
                </view>
                <view class="filter-right">
                    <view :class="['filter-action', { active: filterVisible }]" @click="toggleFilter">
                        <text>筛选</text>
                        <image class="filter-action-icon" :src="filterVisible ? searchActiveIcon : filterIcon" mode="aspectFit"></image>
                    </view>
                    <view :class="['filter-action', { active: batchMode }]" @click="toggleBatch">
                        <text>{{ batchMode ? "取消批量" : "批量" }}</text>
                        <image v-if="!batchMode" class="filter-action-icon filter-action-batch-icon" :src="batchIcon" mode="aspectFit"></image>
                    </view>
                </view>
            </view>
            <view v-if="typePopupVisible" class="type-popup">
                <view class="type-popup-header">
                    <text class="type-popup-title">商品类型</text>
                    <view class="type-popup-close iconfont icon-close" @click="clearProductType"></view>
                </view>
                <view class="type-list">
                    <view
                        v-for="item in productTypes"
                        :key="String(item.value)"
                        :class="['type-item', { active: productType === item.value }]"
                        @click="selectProductType(item.value)"
                    >
                        <text>{{ item.label }}</text>
                    </view>
                </view>
            </view>
            <view v-if="typePopupVisible" class="type-popup-mask" catchtouchmove @click="typePopupVisible = false"></view>
            <ProductFilterPopup
                v-model="filterVisible"
                :product-type="productType"
                :intro-type="introType"
                :price-min="priceMin"
                :price-max="priceMax"
                :sales-min="salesMin"
                :sales-max="salesMax"
                @confirm="onFilterConfirm"
                @reset="onFilterReset"
            ></ProductFilterPopup>
        </view>

        <view :class="['product-list', { 'has-batch-bar': batchMode }]" data-list-rev="dv-seller-0006">
            <view v-if="isLoading && productList.length === 0" class="first-loading">
                <image class="first-loading-icon" :src="loadingIcon" mode="aspectFit"></image>
            </view>
            <ProductCard
                v-for="item in productList"
                :key="item.productId"
                :product="item"
                :actions="cardActions()"
                :selectable="batchMode"
                :selected="selectedIds.includes(item.productId)"
                @action="onCardAction"
                @toggle-select="toggleSelect"
                @click-card="onCardClick"
            ></ProductCard>
            <empty-box v-if="!isLoading && productList.length === 0" text="暂无数据" :icon="staticResource('common/empty.png')" background="transparent"></empty-box>
            <loading-box :model-value="isLoadMore" :page="productList.length ? 2 : 1" :length="productList.length"></loading-box>
        </view>

        <view v-if="batchMode" class="batch-bar">
            <view class="batch-check">
                <tig-checkbox shape="circle" size="22" checked-text="全选" :checked="allSelected" @change="toggleSelectAll"></tig-checkbox>
            </view>
            <view class="batch-info">
                已选
                <text class="batch-info-num">{{ selectedIds.length }}</text>
                件
            </view>
            <view class="batch-actions">
                <tig-button2
                    v-for="(action, index) in batchActions"
                    :key="index"
                    :theme="action.type === 'primary'"
                    :class="['batch-btn', { disabled: selectedIds.length === 0 }]"
                    :disabled="selectedIds.length === 0"
                    @click="onBatchAction(action.value)"
                >
                    {{ action.label }}
                </tig-button2>
            </view>
        </view>

        <view v-if="!batchMode && (canSelfBuild || canImportVendor())" class="footer-bar">
            <tig-button2 v-if="canImportVendor()" class="footer-btn footer-btn--default" @click="vendorVisible = true">导入供应商商品</tig-button2>
            <tig-button2 v-if="canSelfBuild" theme class="footer-btn footer-btn--primary" @click="typePickerVisible = true">添加商品</tig-button2>
        </view>

        <ProductTypePicker v-model:show="typePickerVisible" @confirm="onTypeConfirm"></ProductTypePicker>
        <MoreActionPopup
            v-model="moreVisible"
            :product="moreProduct"
            :actions="moreActions"
            :share-url="shareUrl"
            @action="onMoreAction"
        ></MoreActionPopup>
        <ProductAuditPopup v-model="auditVisible" :product="auditProductItem" :submitting="auditSubmitting" @submit="onAuditSubmit"></ProductAuditPopup>
        <ProductFieldEditPopup
            v-model="fieldVisible"
            :title="fieldTitle"
            :default-value="fieldDefaultValue"
            :placeholder="fieldPlaceholder"
            :maxlength="fieldMaxlength"
            :textarea="fieldTextarea"
            :submitting="fieldSubmitting"
            @submit="onFieldSubmit"
        ></ProductFieldEditPopup>
        <SelectProductPopup
            v-model:show="vendorVisible"
            title="导入供应商商品"
            :is-multiple="true"
            :api-list="vendorApiList"
            :params="vendorParams"
            :selected="[]"
            @confirm="onVendorConfirm"
        ></SelectProductPopup>
        <tig-confirm ref="confirmRef" :z-index="2000"></tig-confirm>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from "vue";
import { onShow } from "@dcloudio/uni-app";
import Navbar from "@/components/navbar/index.vue";
import ProductCard from "./components/ProductCard.vue";
import MoreActionPopup from "./components/MoreActionPopup.vue";
import ProductFieldEditPopup from "./components/ProductFieldEditPopup.vue";
import ProductAuditPopup from "./components/ProductAuditPopup.vue";
import ProductFilterPopup from "./components/ProductFilterPopup.vue";
import ProductTypePicker from "@/components/product/ProductTypePicker.vue";
import SelectProductPopup from "@/components/product/SelectProductPopup.vue";
import { auditProduct, batchProduct, getProductList, getWaitingCheckedCount, recycleProduct, updateProductField } from "@/api/product";
import { getVendorProductPage, vendorProductImport } from "@/api/productVendor";
import { useList } from "@/hooks/useList";
import { useConfigStore } from "@/store/config";
import { useShopSettingStore } from "@/store/shopSetting";
import { useUserStore } from "@/store/user";
import { navigate, openWebview, productH5Url, staticResource } from "@/utils/index";

const configStore = useConfigStore();
const shopSettingStore = useShopSettingStore();
const userStore = useUserStore();
const isAdmin = computed(() => userStore.adminType === "admin");
const isShop = computed(() => userStore.adminType === "shop");
const canSelfBuild = computed(() => shopSettingStore.canSelfBuild);
// 原产物主包 FE 恒为 false：供应商导入入口不可达，照抄
const canImportVendor = () => false;
const stickyTop = computed(() => {
    const menu = configStore.menuButtonInfo;
    return menu.top ? menu.top - 2 + menu.height + 4 : configStore.safeAreaInsets.top + uni.upx2px(100);
});

const ascIcon = staticResource("order/asc.svg");
const descIcon = staticResource("order/desc.svg");
const batchIcon = staticResource("order/batch.svg");
const filterIcon = staticResource("order/filter.svg");
const searchActiveIcon = staticResource("order/search_active.svg");
const searchIcon = staticResource("order/search.svg");
const loadingIcon = staticResource("common/loading.gif");

const waitingCount = ref(0);
const statusTabs = computed(() => {
    const tabs: { label: string; value: number; count?: number }[] = [
        { label: "出售中", value: 1 },
        { label: "已下架", value: 4 }
    ];
    tabs.push({ label: "待审核", value: 5, count: waitingCount.value });
    if (isShop.value) tabs.push({ label: "审核失败", value: 6 });
    tabs.push({ label: "回收站", value: 7 });
    return tabs;
});
const activeStatus = ref(1);

const productTypes = computed(() => {
    const list = [
        { label: "普通商品", value: 1 },
        { label: "虚拟商品", value: 2 },
        { label: "卡密商品", value: 3 },
        { label: "付费内容", value: 4 }
    ];
    list.push({ label: "实体礼品卡", value: 7 }, { label: "电子礼品卡", value: 8 });
    return list;
});
const productType = ref<number | undefined>(undefined);
const introType = ref("");
const keyword = ref("");
const priceMin = ref("");
const priceMax = ref("");
const salesMin = ref("");
const salesMax = ref("");
const productTypeLabel = computed(() => productTypes.value.find((item) => item.value === productType.value)?.label || "商品类型");

const typePopupVisible = ref(false);
const toggleTypePopup = () => {
    filterVisible.value = false;
    typePopupVisible.value = !typePopupVisible.value;
};
const clearProductType = () => {
    productType.value = undefined;
    typePopupVisible.value = false;
    reload();
};
const selectProductType = (value: number) => {
    productType.value = productType.value === value ? undefined : value;
    typePopupVisible.value = false;
    reload();
};

const buildParams = () => {
    const params: Record<string, any> = { sortField: "", sortOrder: "", keyword: keyword.value || "", searchShop: 0 };
    const status = activeStatus.value;
    if (status === 1) {
        params.productStatus = 1;
        params.checkStatus = 1;
        params.type = 1;
        params.isDelete = 0;
    } else if (status === 4) {
        params.productStatus = 0;
        params.checkStatus = 1;
        params.isDelete = 0;
    } else if (status === 5) {
        params.checkStatus = 0;
        params.type = 2;
        params.isDelete = 0;
    } else if (status === 6) {
        params.checkStatus = 2;
        params.isDelete = 0;
    } else if (status === 7) {
        params.isDelete = 1;
    }
    if (productType.value !== undefined) params.productType = productType.value;
    if (introType.value) params.introType = introType.value;
    if (priceMin.value !== "") params.minPrice = priceMin.value;
    if (priceMax.value !== "") params.maxPrice = priceMax.value;
    if (salesMin.value !== "") params.minSales = salesMin.value;
    if (salesMax.value !== "") params.maxSales = salesMax.value;
    return params;
};

const { data, getList, isLoading, isLoadMore, resetState } = useList(getProductList, {
    immediate: false,
    needReachBottom: true,
    params: { page: 1, size: 10 },
    path: { dataKey: "records", totalKey: "total" }
});
const productList = computed(() => data.value || []);
const reload = () => {
    resetState();
    getList({ page: 1, ...buildParams() });
};
const loadWaitingCount = async () => {
    try {
        waitingCount.value = Number(await getWaitingCheckedCount()) || 0;
    } catch {}
};

onShow(() => {
    shopSettingStore.fetchStoreSetting();
    if (!statusTabs.value.some((tab) => tab.value === activeStatus.value)) activeStatus.value = 1;
    reload();
    loadWaitingCount();
});

const switchStatus = (value: number) => {
    if (activeStatus.value === value) return;
    activeStatus.value = value;
    selectedIds.value = [];
    batchMode.value = false;
    reload();
};

const cardActions = () => {
    const actions: { label: string; value: string; type: string }[] = [];
    if (activeStatus.value === 1) {
        actions.push({ label: "更多", value: "more", type: "default" });
        actions.push({ label: "下架", value: "down", type: "default" });
        actions.push({ label: "编辑", value: "edit", type: "primary" });
    } else if (activeStatus.value === 4) {
        actions.push({ label: "更多", value: "more", type: "default" });
        actions.push({ label: "上架", value: "up", type: "default" });
        actions.push({ label: "编辑", value: "edit", type: "primary" });
    } else if (activeStatus.value === 5) {
        if (isAdmin.value) {
            actions.push({ label: "详情", value: "detail", type: "default" });
            actions.push({ label: "审核", value: "audit", type: "primary" });
        } else {
            actions.push({ label: "详情", value: "detail", type: "primary" });
        }
    } else if (activeStatus.value === 6) {
        actions.push({ label: "重新审核", value: "again", type: "primary" });
    } else if (activeStatus.value === 7) {
        actions.push({ label: "删除", value: "del", type: "default" });
        actions.push({ label: "还原", value: "restore", type: "primary" });
    }
    return actions;
};

const confirmRef = ref<any>(null);
const openDetail = (product: any, examine = false) => {
    const param: Record<string, any> = { act: "detail", id: product.productId };
    if (examine) param.examine = 1;
    navigate({ url: "/pages/product/edit", param });
};
const openAgain = (product: any) => {
    navigate({ url: "/pages/product/edit", param: { act: "again", id: product.productId } });
};

const auditVisible = ref(false);
const auditProductItem = ref<any>(null);
const auditSubmitting = ref(false);
const onAuditSubmit = async (payload: any) => {
    const product = auditProductItem.value;
    if (!product) return;
    try {
        auditSubmitting.value = true;
        await auditProduct({ id: product.productId, checkStatus: payload.checkStatus, checkReason: payload.checkReason });
        uni.showToast({ title: "操作成功", icon: "success" });
        auditVisible.value = false;
        auditProductItem.value = null;
        reload();
        loadWaitingCount();
    } catch (error: any) {
        uni.showToast({ title: error?.message || "操作失败", icon: "none" });
    } finally {
        auditSubmitting.value = false;
    }
};

const onCardAction = async ({ action, product }: any) => {
    switch (action) {
        case "edit":
            openDetail(product, false);
            break;
        case "detail":
            openDetail(product, true);
            break;
        case "again":
            openAgain(product);
            break;
        case "audit":
            auditProductItem.value = product;
            auditVisible.value = true;
            break;
        case "more":
            openMore(product);
            break;
        case "up":
            await changeStatus(product, 1);
            break;
        case "down":
            await changeStatus(product, 0);
            break;
        case "restore":
            await restoreProduct(product);
            break;
        case "del":
            await deleteProduct(product);
            break;
    }
};

const changeStatus = async (product: any, status: number) => {
    const confirmed = await confirmRef.value?.showModal({
        title: status === 1 ? "确认上架该商品吗？" : "确认下架该商品吗？",
        confirmText: "确认",
        cancelText: "取消",
        type: "warning"
    });
    if (!confirmed) return;
    try {
        await updateProductField({ id: product.productId, field: "productStatus", val: status });
        uni.showToast({ title: "操作成功", icon: "success" });
        reload();
    } catch (error: any) {
        uni.showToast({ title: error?.message || "操作失败", icon: "none" });
    }
};
const restoreProduct = async (product: any) => {
    const confirmed = await confirmRef.value?.showModal({
        title: "确定还原该商品吗？",
        confirmText: "确认",
        cancelText: "取消",
        type: "warning"
    });
    if (!confirmed) return;
    try {
        await updateProductField({ id: product.productId, field: "isDelete", val: 0 });
        uni.showToast({ title: "操作成功", icon: "success" });
        reload();
    } catch (error: any) {
        uni.showToast({ title: error?.message || "操作失败", icon: "none" });
    }
};
const deleteProduct = async (product: any) => {
    const confirmed = await confirmRef.value?.showModal({
        title: "确定彻底删除该商品吗？",
        confirmText: "确认",
        cancelText: "取消",
        type: "warning"
    });
    if (!confirmed) return;
    try {
        await updateProductField({ id: product.productId, field: "del", val: 0 });
        uni.showToast({ title: "操作成功", icon: "success" });
        reload();
    } catch (error: any) {
        uni.showToast({ title: error?.message || "操作失败", icon: "none" });
    }
};

const moreVisible = ref(false);
const moreProduct = ref<any>(null);
const openMore = (product: any) => {
    moreProduct.value = product;
    moreVisible.value = true;
};
const moreActions = computed(() => {
    const actions = [
        { label: "改标题", value: "edit-title" },
        { label: "改编码", value: "edit-sn" },
        { label: "分享", value: "share" }
    ];
    if (!moreProduct.value?.productStatus) actions.push({ label: "移入回收站", value: "recycle" });
    return actions;
});
const shareUrl = computed(() => (moreProduct.value ? productH5Url(moreProduct.value.productId) : ""));

const onCardClick = (product: any) => {
    if (activeStatus.value === 1) {
        const url = productH5Url(product.productId);
        if (!url) {
            uni.showToast({ title: "未配置 H5 域名", icon: "none" });
            return;
        }
        openWebview(url, product.productName || "商品详情");
    } else if (activeStatus.value === 5) {
        openDetail(product, true);
    } else if (activeStatus.value === 6) {
        openAgain(product);
    } else {
        openDetail(product, false);
    }
};

const fieldVisible = ref(false);
const fieldTitle = ref("");
const fieldDefaultValue = ref("");
const fieldPlaceholder = ref("");
const fieldMaxlength = ref(100);
const fieldTextarea = ref(false);
const fieldSubmitting = ref(false);
const fieldName = ref("");
const fieldProduct = ref<any>(null);
const openFieldEdit = (product: any, options: any) => {
    fieldProduct.value = product;
    fieldName.value = options.field;
    fieldTitle.value = options.title;
    fieldDefaultValue.value = options.defaultValue || "";
    fieldPlaceholder.value = options.placeholder || "请输入";
    fieldMaxlength.value = options.maxlength ?? 100;
    fieldTextarea.value = !!options.textarea;
    fieldVisible.value = true;
};
const onFieldSubmit = async (value: string) => {
    const product = fieldProduct.value;
    if (!product || !fieldName.value) return;
    try {
        fieldSubmitting.value = true;
        await updateProductField({ id: product.productId, field: fieldName.value, val: value });
        uni.showToast({ title: "操作成功", icon: "success" });
        fieldVisible.value = false;
        fieldProduct.value = null;
        reload();
    } catch (error: any) {
        uni.showToast({ title: error?.message || "操作失败", icon: "none" });
    } finally {
        fieldSubmitting.value = false;
    }
};

const onMoreAction = async ({ action, product }: any) => {
    moreVisible.value = false;
    switch (action) {
        case "edit-title":
            openFieldEdit(product, {
                title: "改标题",
                field: "productName",
                defaultValue: product.productName || "",
                placeholder: "请输入商品标题",
                maxlength: 100,
                textarea: true
            });
            break;
        case "edit-sn":
            openFieldEdit(product, {
                title: "改编码",
                field: "productSn",
                defaultValue: product.productSn || "",
                placeholder: "请输入商品编码",
                maxlength: 50
            });
            break;
        case "share": {
            const url = productH5Url(product.productId);
            if (url) uni.setClipboardData({ data: url, success: () => uni.showToast({ title: "链接已复制，可粘贴分享", icon: "none" }) });
            else uni.showToast({ title: "未配置分享链接域名", icon: "none" });
            break;
        }
        case "recycle":
            await recycleOne(product);
            break;
    }
};
const recycleOne = async (product: any) => {
    const confirmed = await confirmRef.value?.showModal({
        title: "确定把该商品移入回收站吗？",
        confirmText: "确认",
        cancelText: "取消",
        type: "warning"
    });
    if (!confirmed) return;
    try {
        await recycleProduct({ id: product.productId, isDelete: 1 });
        uni.showToast({ title: "操作成功", icon: "success" });
        reload();
    } catch (error: any) {
        uni.showToast({ title: error?.message || "操作失败", icon: "none" });
    }
};

const batchMode = ref(false);
const selectedIds = ref<any[]>([]);
const toggleBatch = () => {
    batchMode.value = !batchMode.value;
    selectedIds.value = [];
};
const toggleSelect = (product: any) => {
    const index = selectedIds.value.indexOf(product.productId);
    if (index >= 0) selectedIds.value.splice(index, 1);
    else selectedIds.value.push(product.productId);
};
const allSelected = computed(() => productList.value.length > 0 && selectedIds.value.length === productList.value.length);
const toggleSelectAll = () => {
    selectedIds.value = allSelected.value ? [] : productList.value.map((item: any) => item.productId);
};
const batchActions = computed(() =>
    activeStatus.value === 1
        ? [{ label: "批量下架", value: "down", type: "default" }]
        : activeStatus.value === 4
          ? [
                { label: "批量上架", value: "up", type: "default" },
                { label: "批量移入回收站", value: "recycle", type: "default" }
            ]
          : activeStatus.value === 7
            ? [
                { label: "批量删除", value: "del", type: "default" },
                { label: "批量还原", value: "restore", type: "primary" }
            ]
            : []
);
const batchConfirmTitles: Record<string, string> = {
    up: "确认批量上架所选商品吗？",
    down: "确认批量下架所选商品吗？",
    recycle: "确认批量移入回收站吗？",
    restore: "确认批量还原所选商品吗？",
    del: "确认批量删除所选商品吗？"
};
const onBatchAction = async (action: string) => {
    if (selectedIds.value.length === 0) return;
    const confirmed = await confirmRef.value?.showModal({
        title: batchConfirmTitles[action] || "确认执行该批量操作吗？",
        confirmText: "确认",
        cancelText: "取消",
        type: "warning"
    });
    if (!confirmed) return;
    try {
        await batchProduct(action, { ids: [...selectedIds.value] });
        uni.showToast({ title: "操作成功", icon: "success" });
        batchMode.value = false;
        selectedIds.value = [];
        reload();
    } catch (error: any) {
        uni.showToast({ title: error?.message || "操作失败", icon: "none" });
    }
};

const openSearch = () => {
    navigate({ url: "/pages/search/common", param: { scene: "product", keyWords: keyword.value || "" } });
};
const clearKeyword = () => {
    if (keyword.value) {
        keyword.value = "";
        reload();
    }
};
const onApplyKeyword = (value: any) => {
    const word = typeof value === "string" ? value.trim() : "";
    if (word !== keyword.value) {
        keyword.value = word;
        reload();
    }
};
uni.$on("seller-product:apply-search-keyword", onApplyKeyword);
onUnmounted(() => {
    uni.$off("seller-product:apply-search-keyword", onApplyKeyword);
});

const filterVisible = ref(false);
const anyPopupVisible = computed(() => typePopupVisible.value || filterVisible.value);
const setBodyOverflow = (locked: boolean) => {
    if (typeof document !== "undefined") document.body.style.overflow = locked ? "hidden" : "";
};
watch(anyPopupVisible, (value) => setBodyOverflow(value));
onUnmounted(() => setBodyOverflow(false));
const toggleFilter = () => {
    typePopupVisible.value = false;
    filterVisible.value = !filterVisible.value;
};
const onFilterConfirm = (payload: any) => {
    productType.value = payload.productType;
    introType.value = payload.introType;
    priceMin.value = payload.priceMin;
    priceMax.value = payload.priceMax;
    salesMin.value = payload.salesMin;
    salesMax.value = payload.salesMax;
    reload();
};
const onFilterReset = () => {
    productType.value = undefined;
    introType.value = "";
    priceMin.value = "";
    priceMax.value = "";
    salesMin.value = "";
    salesMax.value = "";
    reload();
};

const typePickerVisible = ref(false);
const onTypeConfirm = (type: number) => {
    navigate({ url: "/pages/product/edit", param: { act: "add", productType: type } });
};

const vendorVisible = ref(false);
const vendorParams = {};
const vendorApiList = async (params: any) => {
    const result: any = await getVendorProductPage(params);
    const records = (result?.records || []).map((item: any) => ({
        ...item,
        productId: Number(item.id),
        productPrice: item.supplyPrice ?? item.productPrice
    }));
    return { records, total: result?.total ?? records.length };
};
const onVendorConfirm = async (items: any[]) => {
    if (!items || items.length === 0) {
        uni.showToast({ title: "请先选择商品", icon: "none" });
        return;
    }
    const ids = items.map((item) => Number(item.productId)).filter((id) => id > 0);
    if (ids.length === 0) {
        uni.showToast({ title: "无可导入的商品", icon: "none" });
        return;
    }
    try {
        uni.showLoading({ title: "导入中..." });
        await vendorProductImport({ vendorProductIds: ids });
        uni.hideLoading();
        uni.showToast({ title: "导入成功", icon: "success" });
        vendorVisible.value = false;
        reload();
    } catch (error: any) {
        uni.hideLoading();
        uni.showToast({ title: error?.message || "导入失败", icon: "none" });
    }
};
</script>

<style scoped>
.product-navbar {
    position:relative;
}
.product-navbar :deep(.navbar-box) {
    z-index:1001;
}
.product-navbar-content {
    position:relative;
    width:100%;
    height:100%;
    padding:0 20rpx;
    box-sizing:border-box;
    display:flex;
    align-items:center;
    justify-content:flex-end;
}
.product-navbar-content .header-title {
    position:absolute;
    left:0;
    right:0;
    top:0;
    bottom:0;
    display:flex;
    align-items:center;
    justify-content:center;
    pointer-events:none;
    text-align:center;
    font-size:32rpx;
    font-weight:600;
    color:#000;
}
.product-navbar-content .header-actions {
    position:relative;
    z-index:2;
    display:flex;
    align-items:center;
    gap:32rpx;
    flex-shrink:0;
}
.product-navbar-content .header-actions .header-action-icon {
    display:block;
    width:36rpx;
    height:36rpx;
}
.product-navbar-content .header-actions .header-action-search-icon {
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
.status-bar {
    position:relative;
    z-index:1001;
    display:flex;
    align-items:center;
    height:84rpx;
    padding:0 24rpx;
    background:#fff;
    overflow-x:auto;
    white-space:nowrap;
}
.status-item {
    display:inline-flex;
    align-items:center;
    justify-content:center;
    flex-shrink:0;
    padding:0 28rpx;
    height:84rpx;
    font-size:28rpx;
    color:#1a1a1a;
    position:relative;
}
.status-item.active {
    color:var(--general);
    font-weight:600;
}
.status-item.active:after {
    content:"";
    position:absolute;
    left:50%;
    bottom:12rpx;
    transform:translate(-50%);
    width:40rpx;
    height:4rpx;
    background:var(--general);
    border-radius:2rpx;
}
.filter-bar {
    position:relative;
    z-index:1001;
    display:flex;
    align-items:center;
    justify-content:space-between;
    padding:16rpx 24rpx;
    background:#fff;
    font-size:26rpx;
    color:#333;
    transform:translateY(-2rpx);
}
.filter-left, .filter-right {
    display:flex;
    align-items:center;
    gap:32rpx;
    min-width:0;
}
.filter-left {
    flex:1;
    min-width:0;
}
.search-chip {
    display:inline-flex;
    align-items:center;
    gap:8rpx;
    max-width:320rpx;
    height:44rpx;
    padding:0 12rpx 0 16rpx;
    background:rgba(98,95,245,.08);
    border-radius:22rpx;
    font-size:22rpx;
    color:var(--general);
}
.search-chip .search-chip-text {
    max-width:220rpx;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.search-chip .search-chip-close {
    font-size:20rpx;
    color:var(--general);
    padding:4rpx;
}
.filter-item, .filter-action {
    display:flex;
    align-items:center;
    gap:6rpx;
}
.filter-item .filter-arrow, .filter-item .filter-action-icon, .filter-action .filter-arrow, .filter-action .filter-action-icon {
    width:24rpx;
    height:24rpx;
    flex-shrink:0;
}
.filter-item .filter-action-batch-icon, .filter-action .filter-action-batch-icon {
    width:22rpx;
    height:22rpx;
}
.filter-item.active, .filter-action.active {
    color:var(--general);
}
.filter-item.active uni-text, .filter-action.active uni-text {
    color:var(--general);
}
.type-popup-mask {
    position:fixed;
    top:0;
    right:0;
    bottom:0;
    left:0;
    background:rgba(0,0,0,.4);
    z-index:999;
}
.type-popup {
    position:relative;
    z-index:1000;
    margin-top:-2rpx;
    background:#fff;
    padding:24rpx 32rpx 32rpx;
    border-radius:0 0 20rpx 20rpx;
}
.type-popup-header {
    display:flex;
    align-items:center;
    justify-content:space-between;
    margin-bottom:16rpx;
}
.type-popup-header .type-popup-title {
    font-size:28rpx;
    color:var(--general);
    font-weight:500;
}
.type-popup-header .type-popup-close {
    font-size:32rpx;
    color:#999;
    padding:8rpx;
}
.type-list .type-item {
    padding:22rpx 0;
    font-size:28rpx;
    color:#333;
}
.type-list .type-item.active {
    color:var(--general);
    font-weight:500;
}
.product-list {
    padding-top:154rpx;
    padding-bottom:calc(var(--tabbar-height, 110rpx) + 30rpx + env(safe-area-inset-bottom));
}
.product-list.has-batch-bar {
    padding-bottom:calc(var(--tabbar-height, 110rpx) + 130rpx + env(safe-area-inset-bottom));
}
.first-loading {
    display:flex;
    justify-content:center;
    padding:80rpx 0;
}
.first-loading .first-loading-icon {
    width:60rpx;
    height:60rpx;
}
.footer-bar {
    position:fixed;
    left:0;
    right:0;
    bottom:var(--tabbar-height, 110rpx);
    z-index:500;
    display:flex;
    align-items:center;
    gap:24rpx;
    padding:20rpx 24rpx;
    background:#fff;
    box-shadow:0 -4rpx 12rpx rgba(0,0,0,.04);
}
.footer-btn {
    flex:1;
    width:auto;
    margin:0;
    height:80rpx;
    border-radius:40rpx;
    font-size:28rpx;
}
.footer-btn:after {
    border:none;
}
.footer-btn--default {
    background:#f5f6fa;
    color:#333;
}
.footer-btn--primary {
    background:var(--general);
    color:#fff;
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
    flex-shrink:0;
    margin:0 16rpx;
    color:#666;
}
.batch-bar .batch-info .batch-info-num {
    color:var(--general);
    font-weight:600;
}
.batch-bar .batch-actions {
    display:flex;
    gap:16rpx;
}
.batch-bar .batch-btn {
    width:auto;
    margin:0;
    min-width:0;
    height:70rpx;
    padding:0 24rpx;
    border-radius:35rpx;
    border:none;
    font-size:26rpx;
    font-weight:500;
}
.batch-bar .batch-btn:after {
    border:none;
}
.batch-bar .batch-btn.disabled {
    opacity:.5;
}
</style>
