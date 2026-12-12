<template>
    <view class="sr-item" @click.stop="onClick">
        <view class="sr-thumb">
            <tig-image :src="product.picThumb || ''" mode="aspectFill"></tig-image>
        </view>
        <view class="sr-info">
            <view class="sr-name">{{ product.productName }}</view>
            <view class="sr-meta">
                <text class="sr-sn">编号 {{ product.productSn || "--" }}</text>
                <text class="sr-stock">库存 {{ product.productStock ?? 0 }}</text>
            </view>
            <view class="sr-price">
                <format-price :price-data="product.productPrice ?? 0" :font-style="priceFontStyle" :currency-style="priceCurrencyStyle"></format-price>
            </view>
        </view>
    </view>
</template>

<script setup lang="ts">
const props = defineProps<{ product: Record<string, any> }>();
const emit = defineEmits(["click-item"]);

const priceFontStyle = { fontSize: "30rpx", fontWeight: "600", color: "var(--price, #fa3534)" };
const priceCurrencyStyle = { fontSize: "22rpx", fontWeight: "600", color: "var(--price, #fa3534)" };

const onClick = () => emit("click-item", props.product);
</script>

<style scoped>
.sr-item {
    display:flex;
    align-items:center;
    padding:24rpx 28rpx;
    border-bottom:1rpx solid #f3f4f6;
}
.sr-thumb {
    width:120rpx;
    height:120rpx;
    margin-right:20rpx;
    border-radius:var(--radius, 16rpx);
    overflow:hidden;
    background:#f5f5f5;
    flex-shrink:0;
}
.sr-info {
    flex:1;
    min-width:0;
    display:flex;
    flex-direction:column;
    justify-content:center;
    gap:10rpx;
}
.sr-name {
    font-size:var(--main-font-size, 28rpx);
    color:var(--main-font-color, #333);
    line-height:36rpx;
    overflow:hidden;
    white-space:nowrap;
    text-overflow:ellipsis;
}
.sr-meta {
    display:flex;
    align-items:center;
    gap:24rpx;
    font-size:var(--vice-font-size, 24rpx);
    color:var(--vice-font-color, #999);
}
.sr-meta .sr-stock {
    flex-shrink:0;
}
.sr-price {
    display:flex;
    align-items:flex-end;
}
</style>
