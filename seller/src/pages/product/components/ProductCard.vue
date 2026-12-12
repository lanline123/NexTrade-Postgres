<template>
    <view :class="['product-card-wrap', { 'is-selectable': selectable }]">
        <view v-if="selectable" class="select-slot" @click.stop="() => {}">
            <tig-checkbox shape="circle" size="22" :checked="selected" @change="toggleSelect"></tig-checkbox>
        </view>
        <view class="product-card">
            <view class="card-main" @click="onCardClick">
                <image class="product-image" :src="imageUrl(product.picThumb || '')" mode="aspectFill"></image>
                <view class="product-info">
                    <view class="product-name">{{ product.productName }}</view>
                    <view class="product-meta">
                        <text class="meta-item">库存：{{ product.productStock ?? "-" }}</text>
                        <text class="meta-item">排序：{{ product.sortOrder ?? 0 }}</text>
                    </view>
                    <view v-if="product.checkStatus === 2 && product.checkReason" class="product-reason">失败原因：{{ product.checkReason }}</view>
                    <view class="product-price">
                        <format-price :price-data="product.productPrice ?? 0" :font-style="priceFontStyle" :currency-style="priceCurrencyStyle"></format-price>
                    </view>
                </view>
            </view>
            <view v-if="!selectable && actions && actions.length" class="actions">
                <tig-button2
                    v-for="(action, index) in actions"
                    :key="index"
                    :class="['action-btn', action.type === 'primary' ? 'primary' : 'default', { 'is-more': action.value === 'more' }]"
                    :theme="action.type === 'primary'"
                    @click.stop="emit('action', { action: action.value, product })"
                >
                    {{ action.label }}
                </tig-button2>
            </view>
        </view>
    </view>
</template>

<script setup lang="ts">
import { imageUrl } from "@/utils/index";

const props = withDefaults(
    defineProps<{ product: Record<string, any>; actions?: any[]; selectable?: boolean; selected?: boolean }>(),
    { actions: () => [], selectable: false, selected: false }
);
const emit = defineEmits(["action", "click-card", "update:selected", "toggle-select"]);

const priceFontStyle = { fontSize: "30rpx", fontWeight: "600", color: "#f56b6b" };
const priceCurrencyStyle = { fontSize: "24rpx", fontWeight: "600", color: "#f56b6b" };

const toggleSelect = () => {
    emit("update:selected", !props.selected);
    emit("toggle-select", props.product);
};
const onCardClick = () => {
    if (props.selectable) toggleSelect();
    else emit("click-card", props.product);
};
</script>

<style scoped>
.product-card-wrap {
    display:flex;
    align-items:flex-start;
    gap:12rpx;
    margin:20rpx 24rpx 0;
}
.product-card-wrap.is-selectable {
    margin-left:12rpx;
}
.select-slot {
    flex-shrink:0;
    padding-top:60rpx;
    padding-left:4rpx;
}
.product-card {
    flex:1;
    min-width:0;
    background:#fff;
    border-radius:16rpx;
    padding:24rpx;
}
.card-main {
    display:flex;
    gap:20rpx;
}
.product-image {
    width:160rpx;
    height:160rpx;
    border-radius:12rpx;
    background:#f5f6f8;
    flex-shrink:0;
}
.product-info {
    flex:1;
    min-width:0;
    display:flex;
    flex-direction:column;
    gap:12rpx;
}
.product-name {
    font-size:28rpx;
    color:#1a1a1a;
    line-height:1.4;
    display:-webkit-box;
    -webkit-line-clamp:2;
    line-clamp:2;
    -webkit-box-orient:vertical;
    overflow:hidden;
}
.product-meta {
    display:flex;
    gap:24rpx;
    font-size:22rpx;
    color:#999;
}
.product-meta .meta-item {
    flex-shrink:0;
}
.product-reason {
    font-size:22rpx;
    color:#f56b6b;
    line-height:1.4;
    display:-webkit-box;
    -webkit-line-clamp:2;
    line-clamp:2;
    -webkit-box-orient:vertical;
    overflow:hidden;
}
.product-price {
    margin-top:auto;
}
.actions {
    display:flex;
    flex-wrap:wrap;
    justify-content:flex-end;
    align-items:center;
    gap:16rpx;
    margin-top:20rpx;
    padding-top:20rpx;
    border-top:1rpx solid #f0f1f3;
}
.action-btn {
    width:auto;
    margin:0;
    min-width:0;
    height:56rpx;
    padding:0 28rpx;
    border-radius:28rpx;
    border:none;
    font-size:24rpx;
    font-weight:500;
}
.action-btn:after {
    border:none;
}
.action-btn.default {
    background:#f0f1f3;
    color:#333;
}
.action-btn.primary {
    background:var(--general);
    color:#fff;
}
.action-btn.is-more {
    margin-right:auto;
}
</style>
