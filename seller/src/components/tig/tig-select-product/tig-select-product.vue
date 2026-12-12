<template>
    <view class="tig-select-product" :style="themeStore.themeStyle">
        <view class="tsp-trigger">
            <slot name="label">
                <text class="tsp-label">{{ label }}</text>
            </slot>
            <slot name="trigger" :open="open" :disabled="addDisabled">
                <view :class="['tsp-add', { disabled: addDisabled }]" @click="open">
                    <text class="tsp-add-icon">+</text>
                    <text>添加</text>
                </view>
            </slot>
        </view>
        <view v-if="selectedItems.length > 0" class="tsp-selected">
            <view v-for="item in selectedItems" :key="item.productId" class="tsp-card">
                <view class="tsp-card-thumb">
                    <tig-image :src="item.picThumb" mode="aspectFill"></tig-image>
                </view>
                <view class="tsp-card-info">
                    <view class="tsp-card-name">{{ item.productName }}</view>
                    <view class="tsp-card-meta">
                        <text class="tsp-card-sn">编号 {{ item.productSn || "--" }}</text>
                        <text>库存 {{ item.productStock ?? 0 }}</text>
                    </view>
                    <view class="tsp-card-price">
                        <format-price :price-data="item.productPrice" :font-style="priceFontStyle" :currency-style="priceCurrencyStyle"></format-price>
                    </view>
                </view>
                <view v-if="!disabled" class="tsp-card-del iconfont icon-guanbi" @click="removeItem(item)"></view>
            </view>
        </view>
        <SelectProductPopup
            :show="popupVisible"
            :title="title"
            :is-multiple="isMultiple"
            :max="max"
            :selected="selectedItems"
            :api-list="apiList"
            :params="params"
            :size="size"
            @update:show="popupVisible = $event"
            @confirm="onConfirm"
        ></SelectProductPopup>
    </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useThemeStore } from "@/store/theme";
import { getProductList } from "@/api/product";
import SelectProductPopup from "@/components/product/SelectProductPopup.vue";

const props = withDefaults(
    defineProps<{
        ids?: number[];
        label?: string;
        title?: string;
        isMultiple?: boolean;
        max?: number;
        disabled?: boolean;
        apiList?: ((params: any) => Promise<any>) | null;
        params?: Record<string, any>;
        size?: number;
    }>(),
    { ids: () => [], label: "选择商品", title: "选择商品", isMultiple: true, max: -1, disabled: false, apiList: null, params: () => ({}), size: 10 }
);
const emit = defineEmits(["update:ids", "change"]);

const themeStore = useThemeStore();
const priceFontStyle = { fontSize: "30rpx", fontWeight: "600", color: "#fa3534" };
const priceCurrencyStyle = { fontSize: "22rpx", fontWeight: "600", color: "#fa3534" };

const popupVisible = ref(false);
const selectedItems = ref<any[]>([]);
const listApi = computed(() => props.apiList || getProductList);
const addDisabled = computed(() => !!props.disabled || (props.max >= 0 && props.ids.length >= props.max));

const open = () => {
    if (!addDisabled.value) popupVisible.value = true;
};
const onConfirm = (items: any[]) => {
    selectedItems.value = items.slice();
    emit(
        "update:ids",
        items.map((item) => Number(item.productId))
    );
    emit("change", selectedItems.value);
};
const removeItem = (item: any) => {
    const id = Number(item.productId);
    selectedItems.value = selectedItems.value.filter((selected) => Number(selected.productId) !== id);
    emit(
        "update:ids",
        selectedItems.value.map((selected) => Number(selected.productId))
    );
    emit("change", selectedItems.value);
};

watch(
    () => props.ids,
    async () => {
        const ids = (props.ids || []).map((id) => Number(id));
        if (ids.length === 0) {
            selectedItems.value = [];
            return;
        }
        const currentIds = selectedItems.value.map((item) => Number(item.productId));
        if (currentIds.length === ids.length && ids.every((id) => currentIds.includes(id))) return;
        try {
            const data = await listApi.value({ ids: ids.join(","), page: 1, size: Math.max(ids.length, props.size) });
            const records = (data?.records || []).map((item: any) => {
                const result = { ...item };
                if (result.productId === undefined && result.id !== undefined) {
                    result.productId = Number(result.id);
                    result.productSn = result.skus?.[0]?.skuSn ?? result.productSn ?? "";
                    result.productStock = result.sumSkuStock ?? result.productStock ?? 0;
                }
                result.productId = Number(result.productId);
                return result;
            });
            selectedItems.value = ids.map((id) => records.find((item: any) => Number(item.productId) === id)).filter(Boolean);
        } catch (err: any) {
            uni.showToast({ title: err?.message || "回显失败", icon: "none" });
        }
    },
    { immediate: true, deep: true }
);

defineExpose({ open, selectedItems });
</script>

<style scoped>
.tig-select-product {
    width:100%;
}
.tsp-trigger {
    display:flex;
    align-items:center;
    justify-content:space-between;
}
.tsp-trigger .tsp-label {
    font-size:var(--main-font-size, 28rpx);
    color:var(--main-font-color, #333);
}
.tsp-trigger .tsp-add {
    display:flex;
    align-items:center;
    gap:6rpx;
    padding:10rpx 24rpx;
    background:var(--tag-bg);
    color:var(--general);
    font-size:26rpx;
    border-radius:var(--radius);
}
.tsp-trigger .tsp-add .tsp-add-icon {
    font-size:30rpx;
    line-height:1;
}
.tsp-trigger .tsp-add.disabled {
    background:#f2f3f5;
    color:#b5b8bd;
}
.tsp-selected {
    margin-top:20rpx;
    display:flex;
    flex-direction:column;
    gap:16rpx;
}
.tsp-card {
    display:flex;
    align-items:center;
    padding:16rpx;
    background:#f7f8fa;
    border-radius:var(--radius, 16rpx);
}
.tsp-card .tsp-card-thumb {
    width:108rpx;
    height:108rpx;
    border-radius:var(--radius, 16rpx);
    overflow:hidden;
    background:#eee;
    flex-shrink:0;
}
.tsp-card .tsp-card-info {
    flex:1;
    min-width:0;
    margin:0 16rpx;
    display:flex;
    flex-direction:column;
    gap:8rpx;
}
.tsp-card .tsp-card-name {
    font-size:26rpx;
    color:var(--main-font-color, #333);
    line-height:34rpx;
    display:-webkit-box;
    -webkit-box-orient:vertical;
    -webkit-line-clamp:1;
    line-clamp:1;
    overflow:hidden;
    text-overflow:ellipsis;
}
.tsp-card .tsp-card-meta {
    display:flex;
    align-items:center;
    gap:20rpx;
    font-size:22rpx;
    color:var(--vice-font-color, #999);
}
.tsp-card .tsp-card-price {
    display:flex;
    align-items:flex-end;
}
.tsp-card .tsp-card-del {
    flex-shrink:0;
    padding:8rpx;
    font-size:var(--main-font-size, 28rpx);
    color:#b5b8bd;
}
</style>
