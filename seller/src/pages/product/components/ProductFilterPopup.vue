<template>
    <view v-if="modelValue" class="more-popup">
        <scroll-view scroll-y class="more-popup-scroll">
            <view class="popup-section-title">商品类型</view>
            <view class="grid-list">
                <view
                    v-for="item in productTypes"
                    :key="item.value"
                    :class="['grid-item', { active: localProductType === item.value }]"
                    @click="localProductType = localProductType === item.value ? undefined : item.value"
                >
                    {{ item.label }}
                </view>
            </view>
            <view class="popup-section-title">类型</view>
            <view class="grid-list">
                <view
                    v-for="item in introTypes"
                    :key="item.value"
                    :class="['grid-item', { active: localIntroType === item.value }]"
                    @click="localIntroType = localIntroType === item.value ? '' : item.value"
                >
                    {{ item.label }}
                </view>
            </view>
            <view class="popup-section-title">价格区间</view>
            <view class="range-row">
                <input
                    :value="localPriceMin"
                    class="range-input"
                    type="digit"
                    placeholder="最低价"
                    placeholder-class="range-placeholder"
                    confirm-type="done"
                    :adjust-position="true"
                    @input="onPriceInput($event, 'min')"
                />
                <view class="range-sep">-</view>
                <input
                    :value="localPriceMax"
                    class="range-input"
                    type="digit"
                    placeholder="最高价"
                    placeholder-class="range-placeholder"
                    confirm-type="done"
                    :adjust-position="true"
                    @input="onPriceInput($event, 'max')"
                />
            </view>
            <view class="popup-section-title">销量区间</view>
            <view class="range-row">
                <input
                    :value="localSalesMin"
                    class="range-input"
                    type="number"
                    placeholder="最低销量"
                    placeholder-class="range-placeholder"
                    confirm-type="done"
                    :adjust-position="true"
                    @input="onSalesInput($event, 'min')"
                />
                <view class="range-sep">-</view>
                <input
                    :value="localSalesMax"
                    class="range-input"
                    type="number"
                    placeholder="最高销量"
                    placeholder-class="range-placeholder"
                    confirm-type="done"
                    :adjust-position="true"
                    @input="onSalesInput($event, 'max')"
                />
            </view>
        </scroll-view>
        <view class="popup-actions">
            <tig-button2 class="popup-btn reset" @click="onReset">重置</tig-button2>
            <tig-button2 theme class="popup-btn confirm" @click="onConfirm">确定</tig-button2>
        </view>
    </view>
    <view v-if="modelValue" class="more-popup-mask" catchtouchmove @click="close"></view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";

const props = withDefaults(
    defineProps<{
        modelValue?: boolean;
        productType?: number;
        introType?: string;
        priceMin?: string;
        priceMax?: string;
        salesMin?: string;
        salesMax?: string;
    }>(),
    { productType: undefined, introType: "", priceMin: "", priceMax: "", salesMin: "", salesMax: "" }
);
const emit = defineEmits(["update:modelValue", "confirm", "reset"]);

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
const introTypes = [
    { label: "精品", value: "isBest" },
    { label: "热销", value: "isHot" },
    { label: "新品", value: "isNew" }
];

const localProductType = ref<number | undefined>(props.productType);
const localIntroType = ref(props.introType);
const localPriceMin = ref(props.priceMin);
const localPriceMax = ref(props.priceMax);
const localSalesMin = ref(props.salesMin);
const localSalesMax = ref(props.salesMax);

watch(
    () => [props.productType, props.introType, props.priceMin, props.priceMax, props.salesMin, props.salesMax],
    ([productType, introType, priceMin, priceMax, salesMin, salesMax]: any[]) => {
        localProductType.value = productType;
        localIntroType.value = introType;
        localPriceMin.value = priceMin;
        localPriceMax.value = priceMax;
        localSalesMin.value = salesMin;
        localSalesMax.value = salesMax;
    }
);

const sanitizePrice = (value: any) => {
    let text = String(value ?? "").replace(/[^\d.]/g, "");
    const dot = text.indexOf(".");
    if (dot !== -1) {
        text = text.slice(0, dot + 1) + text.slice(dot + 1).replace(/\./g, "");
        const [integer, decimal = ""] = text.split(".");
        text = integer + "." + decimal.slice(0, 2);
    }
    return text;
};
const onPriceInput = (event: any, which: "min" | "max") => {
    const value = sanitizePrice(event.detail?.value ?? "");
    if (which === "min") localPriceMin.value = value;
    else localPriceMax.value = value;
};
const onSalesInput = (event: any, which: "min" | "max") => {
    const value = String(event.detail?.value ?? "").replace(/\D/g, "");
    if (which === "min") localSalesMin.value = value;
    else localSalesMax.value = value;
};

const close = () => emit("update:modelValue", false);
const onReset = () => {
    localProductType.value = undefined;
    localIntroType.value = "";
    localPriceMin.value = "";
    localPriceMax.value = "";
    localSalesMin.value = "";
    localSalesMax.value = "";
    emit("reset");
    close();
};
const checkRange = (min: string, max: string, label: string) => {
    if (min === "" || max === "" || !(Number(min) > Number(max))) return true;
    uni.showToast({ title: `${label}的最大值需≥最小值`, icon: "none" });
    return false;
};
const onConfirm = () => {
    if (checkRange(localPriceMin.value, localPriceMax.value, "价格") && checkRange(localSalesMin.value, localSalesMax.value, "销量")) {
        emit("confirm", {
            productType: localProductType.value,
            introType: localIntroType.value,
            priceMin: localPriceMin.value,
            priceMax: localPriceMax.value,
            salesMin: localSalesMin.value,
            salesMax: localSalesMax.value
        });
        close();
    }
};
</script>

<style scoped>
.more-popup-mask {
    position:fixed;
    top:0;
    right:0;
    bottom:0;
    left:0;
    background:rgba(0,0,0,.4);
    z-index:999;
}
.more-popup {
    position:relative;
    z-index:1000;
    margin-top:-2rpx;
    background:#fff;
    border-radius:0 0 20rpx 20rpx;
    display:flex;
    flex-direction:column;
    max-height:70vh;
    box-sizing:border-box;
    width:100%;
}
.more-popup-scroll {
    flex:1;
    min-height:0;
    width:100%;
    box-sizing:border-box;
    padding:32rpx 32rpx 0;
}
.popup-section-title {
    font-size:28rpx;
    font-weight:600;
    color:#000;
    margin-bottom:20rpx;
}
.grid-list {
    display:grid;
    grid-template-columns:repeat(3,minmax(0,1fr));
    gap:16rpx;
    margin-bottom:24rpx;
    width:100%;
    box-sizing:border-box;
}
.grid-item {
    height:72rpx;
    line-height:72rpx;
    text-align:center;
    font-size:24rpx;
    color:#333;
    background:#f5f6f8;
    border-radius:12rpx;
    border:2rpx solid transparent;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
    box-sizing:border-box;
    min-width:0;
}
.grid-item.active {
    color:var(--general);
    background:#fff;
    border-color:var(--general);
}
.range-row {
    display:flex;
    align-items:center;
    gap:16rpx;
    margin-bottom:24rpx;
}
.range-input {
    flex:1;
    min-width:0;
    height:72rpx;
    padding:0 20rpx;
    background:#f5f6f8;
    border-radius:12rpx;
    font-size:24rpx;
    color:#333;
    box-sizing:border-box;
}
.range-placeholder {
    color:#b3b3b3;
    font-size:24rpx;
}
.range-sep {
    flex-shrink:0;
    color:#999;
    font-size:24rpx;
}
.popup-actions {
    display:flex;
    gap:24rpx;
    padding:24rpx 32rpx 40rpx;
}
.popup-btn {
    flex:1;
    width:auto;
    margin:0;
    height:80rpx;
    padding:0;
    border-radius:40rpx;
    border:none;
    font-size:28rpx;
}
.popup-btn:after {
    border:none;
}
.popup-btn.reset {
    background:#f0f1f3;
    color:#333;
}
.popup-btn.confirm {
    background:var(--general);
    color:#fff;
}
</style>
