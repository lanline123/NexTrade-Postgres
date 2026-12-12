<template>
    <tig-popup :show="show" position="bottom" round="24rpx" :show-close="false" :z-index="999" @update:show="onUpdateShow" @close="onClose">
        <view class="sp-popup" :style="themeStore.themeStyle">
            <view class="sp-header">
                <text class="sp-title">{{ title }}</text>
                <view class="sp-close iconfont icon-guanbi" @click="onClose"></view>
            </view>
            <view class="sp-search">
                <image class="sp-search-icon" :src="searchIcon" mode="aspectFit"></image>
                <input
                    v-model="keyword"
                    class="sp-search-input"
                    type="text"
                    placeholder="搜索"
                    placeholder-class="sp-search-ph"
                    confirm-type="search"
                    @input="onKeywordInput"
                    @confirm="onKeywordConfirm"
                />
            </view>
            <view class="sp-tabs">
                <view :class="['sp-tab', { active: activeTab === 'available' }]" @click="activeTab = 'available'">
                    <text>可选</text>
                    <view v-if="activeTab === 'available'" class="sp-tab-line"></view>
                </view>
                <view :class="['sp-tab', { active: activeTab === 'selected' }]" @click="activeTab = 'selected'">
                    <text>已选{{ selectedList.length }}</text>
                    <view v-if="activeTab === 'selected'" class="sp-tab-line"></view>
                </view>
            </view>
            <scroll-view scroll-y class="sp-list" @scrolltolower="onScrollToLower">
                <template v-if="activeTab === 'available'">
                    <view v-for="item in list" :key="item.productId" class="sp-item" @click="toggleSelect(item)">
                        <view :class="['sp-check', { checked: isChecked(item), disabled: isDisabled(item) }]"></view>
                        <view class="sp-thumb">
                            <tig-image :src="item.picThumb" mode="aspectFill"></tig-image>
                        </view>
                        <view class="sp-info">
                            <view class="sp-name">{{ item.productName }}</view>
                            <view class="sp-meta">
                                <text class="sp-sn">编号 {{ item.productSn || "--" }}</text>
                                <text class="sp-stock">库存 {{ item.productStock ?? 0 }}</text>
                            </view>
                            <view class="sp-price">
                                <format-price :price-data="item.productPrice" :font-style="priceFontStyle" :currency-style="priceCurrencyStyle"></format-price>
                            </view>
                        </view>
                    </view>
                    <loading-box v-if="loading"></loading-box>
                    <empty-box v-else-if="list.length === 0" text="暂无商品"></empty-box>
                    <view v-else class="sp-loadmore">{{ loadMoreText }}</view>
                </template>
                <template v-else>
                    <view v-for="item in selectedList" :key="item.productId" class="sp-item" @click="toggleSelect(item)">
                        <view class="sp-check checked"></view>
                        <view class="sp-thumb">
                            <tig-image :src="item.picThumb" mode="aspectFill"></tig-image>
                        </view>
                        <view class="sp-info">
                            <view class="sp-name">{{ item.productName }}</view>
                            <view class="sp-meta">
                                <text class="sp-sn">编号 {{ item.productSn || "--" }}</text>
                                <text class="sp-stock">库存 {{ item.productStock ?? 0 }}</text>
                            </view>
                            <view class="sp-price">
                                <format-price :price-data="item.productPrice" :font-style="priceFontStyle" :currency-style="priceCurrencyStyle"></format-price>
                            </view>
                        </view>
                    </view>
                    <empty-box v-if="selectedList.length === 0" text="暂无已选商品"></empty-box>
                </template>
            </scroll-view>
            <view class="sp-footer">
                <view class="sp-footer-count">已选 <text class="sp-footer-num">{{ selectedList.length }}</text></view>
                <view class="sp-confirm" @click="onConfirm">确认</view>
            </view>
            <view class="sp-safe-bottom"></view>
        </view>
    </tig-popup>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useThemeStore } from "@/store/theme";
import { staticResource } from "@/utils/index";
import { getProductList } from "@/api/product";

const props = withDefaults(
    defineProps<{
        show?: boolean;
        title?: string;
        isMultiple?: boolean;
        max?: number;
        selected?: any[];
        apiList?: ((params: any) => Promise<any>) | null;
        params?: Record<string, any>;
        size?: number;
    }>(),
    { show: false, title: "选择商品", isMultiple: true, max: -1, selected: () => [], apiList: null, params: () => ({}), size: 10 }
);
const emit = defineEmits(["update:show", "confirm"]);

const themeStore = useThemeStore();
const searchIcon = staticResource("product/search.png");
const priceFontStyle = { fontSize: "30rpx", fontWeight: "600", color: "#fa3534" };
const priceCurrencyStyle = { fontSize: "22rpx", fontWeight: "600", color: "#fa3534" };

const activeTab = ref("available");
const keyword = ref("");
const list = ref<any[]>([]);
const page = ref(1);
const total = ref(0);
const loading = ref(false);
const selectedMap = ref(new Map<number, any>());

const selectedList = computed(() => Array.from(selectedMap.value.values()));
const hasMore = computed(() => list.value.length < total.value);
const loadMoreText = computed(() => (hasMore.value ? "上拉加载更多" : "没有更多了"));
const listApi = computed(() => props.apiList || getProductList);

function normalize(item: any): any {
    const result = { ...item };
    if (result.productId === undefined && result.id !== undefined) {
        result.productId = Number(result.id);
        result.productSn = result.skus?.[0]?.skuSn ?? result.productSn ?? "";
        result.productStock = result.sumSkuStock ?? result.productStock ?? 0;
    }
    result.productId = Number(result.productId);
    return result;
}

async function load(reset = false) {
    if (loading.value) return;
    if (reset) {
        page.value = 1;
        list.value = [];
        total.value = 0;
    } else if (!hasMore.value && list.value.length > 0) {
        return;
    }
    loading.value = true;
    try {
        const data = await listApi.value({ page: page.value, size: props.size, keyword: keyword.value, ...props.params });
        const records = (data?.records || []).map(normalize);
        list.value = page.value === 1 ? records : [...list.value, ...records];
        total.value = data?.total ?? list.value.length;
        page.value += 1;
    } catch (err: any) {
        uni.showToast({ title: err?.message || "加载失败", icon: "none" });
    } finally {
        loading.value = false;
    }
}

const onScrollToLower = () => {
    if (activeTab.value === "available" && hasMore.value) load(false);
};

let searchTimer: any = null;
const onKeywordInput = () => {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
        activeTab.value = "available";
        load(true);
    }, 350);
};
const onKeywordConfirm = () => {
    if (searchTimer) clearTimeout(searchTimer);
    activeTab.value = "available";
    load(true);
};

const isChecked = (item: any) => selectedMap.value.has(Number(item.productId));
const isDisabled = (item: any) => !!props.isMultiple && props.max >= 0 && selectedMap.value.size >= props.max && !isChecked(item);
const toggleSelect = (item: any) => {
    const id = Number(item.productId);
    const map = selectedMap.value;
    if (map.has(id)) {
        map.delete(id);
    } else if (props.isMultiple) {
        if (props.max >= 0 && map.size >= props.max) {
            uni.showToast({ title: `最多选择 ${props.max} 个商品`, icon: "none" });
            return;
        }
        map.set(id, item);
    } else {
        map.clear();
        map.set(id, item);
    }
    selectedMap.value = new Map(map);
};

const onUpdateShow = (value: boolean) => emit("update:show", value);
const onClose = () => emit("update:show", false);
const onConfirm = () => {
    emit("confirm", selectedList.value);
    emit("update:show", false);
};

watch(
    () => props.show,
    (value) => {
        if (!value) return;
        activeTab.value = "available";
        keyword.value = "";
        const map = new Map<number, any>();
        (props.selected || []).forEach((item) => {
            if (item && item.productId !== undefined) map.set(Number(item.productId), item);
        });
        selectedMap.value = map;
        load(true);
    }
);
</script>

<style scoped>
.sp-popup {
    display:flex;
    flex-direction:column;
    height:78vh;
    background:#fff;
    border-radius:24rpx 24rpx 0 0;
    overflow:hidden;
}
.sp-header {
    position:relative;
    display:flex;
    align-items:center;
    justify-content:center;
    height:96rpx;
    flex-shrink:0;
}
.sp-header .sp-title {
    font-size:32rpx;
    font-weight:600;
    color:var(--main-font-color, #333);
}
.sp-header .sp-close {
    position:absolute;
    right:28rpx;
    top:50%;
    transform:translateY(-50%);
    font-size:34rpx;
    color:var(--main-font-color, #333);
    padding:8rpx;
}
.sp-search {
    display:flex;
    align-items:center;
    margin:8rpx 28rpx 16rpx;
    padding:0 24rpx;
    height:72rpx;
    background:#f4f5f7;
    border-radius:var(--radius, 16rpx);
    flex-shrink:0;
}
.sp-search .sp-search-icon {
    width:32rpx;
    height:32rpx;
    margin-right:14rpx;
    flex-shrink:0;
}
.sp-search .sp-search-input {
    flex:1;
    font-size:var(--main-font-size, 28rpx);
    color:var(--main-font-color, #333);
}
.sp-tabs {
    display:flex;
    align-items:center;
    gap:48rpx;
    padding:8rpx 28rpx 0;
    border-bottom:1rpx solid #f0f1f3;
    flex-shrink:0;
}
.sp-tabs .sp-tab {
    position:relative;
    padding:16rpx 0 20rpx;
    font-size:var(--main-font-size, 28rpx);
    color:#666;
}
.sp-tabs .sp-tab.active {
    color:var(--main-font-color, #333);
    font-weight:600;
}
.sp-tabs .sp-tab .sp-tab-line {
    position:absolute;
    left:50%;
    bottom:0;
    transform:translate(-50%);
    width:44rpx;
    height:6rpx;
    background:var(--general);
    border-radius:3rpx;
}
.sp-list {
    flex:1;
    min-height:0;
    padding:0 28rpx;
    box-sizing:border-box;
}
.sp-item {
    display:flex;
    align-items:center;
    padding:24rpx 0;
    border-bottom:1rpx solid #f3f4f6;
}
.sp-item .sp-check {
    width:40rpx;
    height:40rpx;
    border-radius:50%;
    border:2rpx solid #ccd0d6;
    box-sizing:border-box;
    flex-shrink:0;
    position:relative;
    background:#fff;
}
.sp-item .sp-check.checked {
    background:var(--general);
    border-color:var(--general);
}
.sp-item .sp-check.checked:after {
    content:"";
    position:absolute;
    left:14rpx;
    top:7rpx;
    width:8rpx;
    height:16rpx;
    border:solid #fff;
    border-width:0 3rpx 3rpx 0;
    transform:rotate(45deg);
}
.sp-item .sp-check.disabled {
    background:#f2f3f5;
    border-color:#e2e4e8;
}
.sp-item .sp-thumb {
    width:120rpx;
    height:120rpx;
    margin:0 20rpx;
    border-radius:var(--radius, 16rpx);
    overflow:hidden;
    background:#f5f5f5;
    flex-shrink:0;
}
.sp-item .sp-info {
    flex:1;
    min-width:0;
    display:flex;
    flex-direction:column;
    justify-content:center;
    gap:8rpx;
}
.sp-item .sp-name {
    font-size:var(--main-font-size, 28rpx);
    color:var(--main-font-color, #333);
    line-height:36rpx;
    display:-webkit-box;
    -webkit-box-orient:vertical;
    -webkit-line-clamp:1;
    line-clamp:1;
    overflow:hidden;
    text-overflow:ellipsis;
}
.sp-item .sp-meta {
    display:flex;
    align-items:center;
    gap:24rpx;
    font-size:var(--vice-font-size, 24rpx);
    color:var(--vice-font-color, #999);
}
.sp-item .sp-meta .sp-stock {
    flex-shrink:0;
}
.sp-item .sp-price {
    display:flex;
    align-items:flex-end;
}
.sp-loadmore {
    text-align:center;
    font-size:var(--vice-font-size, 24rpx);
    color:#b5b8bd;
    padding:24rpx 0;
}
.sp-footer {
    display:flex;
    align-items:center;
    padding:16rpx 28rpx;
    flex-shrink:0;
    border-top:1rpx solid #f0f1f3;
}
.sp-footer .sp-footer-count {
    font-size:26rpx;
    color:#666;
}
.sp-footer .sp-footer-count .sp-footer-num {
    color:var(--main-font-color, #333);
    font-weight:600;
}
.sp-footer .sp-confirm {
    flex:1;
    margin-left:32rpx;
    height:84rpx;
    line-height:84rpx;
    text-align:center;
    border-radius:42rpx;
    background:var(--general);
    color:var(--main-text);
    font-size:30rpx;
    font-weight:600;
}
.sp-safe-bottom {
    height:env(safe-area-inset-bottom);
    flex-shrink:0;
}
</style>
