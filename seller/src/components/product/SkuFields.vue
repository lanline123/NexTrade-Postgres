<template>
    <view class="sf-grid">
        <view v-if="showSupplyPrice" class="sf-field">
            <text class="sf-label disabled">供货价</text>
            <text class="sf-readonly">{{ supplyPriceText }}</text>
        </view>
        <view class="sf-field" @click="!priceDisabled && priceRef?.focus?.()">
            <text :class="['sf-label', { disabled: priceDisabled }]"><text class="req">*</text>一口价</text>
            <tig-input
                ref="priceRef"
                v-model="sku.skuPrice"
                number-mode="decimal"
                :min="0"
                :max="maxPrice"
                input-align="right"
                placeholder="0.00"
                :disabled="priceDisabled"
                @focus="emit('priceFocus')"
                @blur="emit('priceBlur')"
            ></tig-input>
        </view>
        <view v-if="showStock" class="sf-field" @click="!stockDisabled && stockRef?.focus?.()">
            <text :class="['sf-label', { disabled: stockDisabled }]"><text class="req">*</text>库存</text>
            <tig-input ref="stockRef" v-model="sku.skuStock" number-mode="integer" :min="0" input-align="right" placeholder="0" :disabled="stockDisabled"></tig-input>
        </view>
        <view class="sf-field" @click="!marketDisabledValue && marketRef?.focus?.()">
            <text :class="['sf-label', { disabled: marketDisabledValue }]">市场价</text>
            <tig-input ref="marketRef" v-model="sku.marketPrice" number-mode="decimal" :min="0" input-align="right" placeholder="0.00" :disabled="marketDisabledValue"></tig-input>
        </view>
        <view v-if="showCost" class="sf-field" @click="!costDisabledValue && costRef?.focus?.()">
            <text :class="['sf-label', { disabled: costDisabledValue }]">成本价</text>
            <tig-input ref="costRef" v-model="sku.costPrice" number-mode="decimal" :min="0" input-align="right" placeholder="0.00" :disabled="costDisabledValue"></tig-input>
        </view>
        <view v-if="showSnFields" class="sf-field" @click="!snDisabled && snRef?.focus?.()">
            <text :class="['sf-label', { disabled: snDisabled }]">规格编码</text>
            <tig-input ref="snRef" v-model="sku.skuSn" input-align="right" placeholder="选填" :disabled="snDisabled"></tig-input>
        </view>
        <view v-if="showSnFields" class="sf-field" @click="!snDisabled && tsnRef?.focus?.()">
            <text :class="['sf-label', { disabled: snDisabled }]">规格条码</text>
            <tig-input ref="tsnRef" v-model="sku.skuTsn" input-align="right" placeholder="选填" :disabled="snDisabled"></tig-input>
        </view>
    </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

const props = withDefaults(
    defineProps<{
        sku: Record<string, any>;
        showStock?: boolean;
        showSnFields?: boolean;
        showCost?: boolean;
        showSupplyPrice?: boolean;
        priceDisabled?: boolean;
        stockDisabled?: boolean;
        marketDisabled?: boolean;
        costDisabled?: boolean;
        snDisabled?: boolean;
    }>(),
    {
        showStock: true,
        showSnFields: true,
        showCost: true,
        showSupplyPrice: false,
        priceDisabled: false,
        stockDisabled: false,
        marketDisabled: undefined,
        costDisabled: undefined,
        snDisabled: false
    }
);
const emit = defineEmits(["priceBlur", "priceFocus"]);

const marketDisabledValue = computed(() => (props.marketDisabled === undefined ? props.stockDisabled : props.marketDisabled));
const costDisabledValue = computed(() => (props.costDisabled === undefined ? props.stockDisabled : props.costDisabled));
const supplyPriceText = computed(() => {
    const value = props.sku.supplyPrice;
    return value === "" || value == null ? "-" : String(value);
});
const maxPrice = computed(() => {
    const value = Number(props.sku.maxPrice);
    return Number.isFinite(value) && value > 0 ? value : undefined;
});

const priceRef = ref<any>(null);
const stockRef = ref<any>(null);
const marketRef = ref<any>(null);
const costRef = ref<any>(null);
const snRef = ref<any>(null);
const tsnRef = ref<any>(null);
</script>

<style scoped>
.sf-grid {
    display:flex;
    flex-direction:column;
}
.sf-field {
    display:flex;
    align-items:center;
    justify-content:space-between;
    min-height:72rpx;
    border-bottom:1rpx solid #eef0f3;
}
.sf-field:last-child {
    border-bottom:none;
}
.sf-label {
    flex-shrink:0;
    width:160rpx;
    font-size:26rpx;
    color:#4e5969;
}
.sf-label .req {
    color:#f5222d;
    margin-right:4rpx;
}
.sf-label.disabled,.sf-label.disabled .req {
    color:#c0c4cc;
}
.sf-readonly {
    flex:1;
    font-size:28rpx;
    color:#86909c;
    text-align:right;
}
</style>
