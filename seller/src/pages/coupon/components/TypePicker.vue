<template>
    <tig-popup :show="show" position="bottom" round="24rpx" :show-close="false" @update:show="setShow" @close="setShow(false)">
        <view class="type-picker">
            <view class="tp-header">
                <text class="tp-title">选择优惠券类型</text>
                <text class="tp-close iconfont icon-guanbi" @click="setShow(false)"></text>
            </view>
            <scroll-view scroll-y class="tp-body">
                <view v-for="item in couponTypes" :key="item.key" class="tp-item" @click="onSelect(item)">
                    <image class="tp-ic" :src="staticResource('promotion/' + item.icon)" mode="aspectFit"></image>
                    <view class="tp-info">
                        <text class="tp-name">{{ item.title }}</text>
                        <text class="tp-desc">{{ item.desc }}</text>
                    </view>
                    <text class="tp-arrow">›</text>
                </view>
            </scroll-view>
            <view class="bottom-safe"></view>
        </view>
    </tig-popup>
</template>

<script setup lang="ts">
import { couponTypes } from "@/api/coupon";
import { staticResource } from "@/utils/index";

defineProps<{ show?: boolean }>();
const emit = defineEmits(["update:show", "select"]);
const setShow = (value: boolean) => emit("update:show", value);
const onSelect = (item: any) => {
    emit("select", item);
    emit("update:show", false);
};
</script>

<style scoped>
.type-picker {
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
}
.tp-header {
    position:relative;
    display:flex;
    align-items:center;
    justify-content:center;
    height:100rpx;
    border-bottom:1rpx solid #f2f3f5;
}
.tp-title {
    font-size:32rpx;
    font-weight:600;
    color:#1a1a1a;
}
.tp-close {
    position:absolute;
    right:32rpx;
    top:50%;
    transform:translateY(-50%);
    padding:8rpx;
    font-size:34rpx;
    color:#999;
}
.tp-body {
    max-height:60vh;
}
.tp-item {
    display:flex;
    align-items:center;
    padding:24rpx 32rpx;
    border-bottom:1rpx solid #f5f6f8;
}
.tp-ic {
    flex-shrink:0;
    width:80rpx;
    height:80rpx;
    border-radius:16rpx;
}
.tp-info {
    flex:1;
    display:flex;
    flex-direction:column;
    margin-left:24rpx;
    min-width:0;
}
.tp-name {
    font-size:30rpx;
    font-weight:600;
    color:#1a1a1a;
}
.tp-desc {
    margin-top:8rpx;
    font-size:24rpx;
    color:#999;
    line-height:1.4;
}
.tp-arrow {
    flex-shrink:0;
    margin-left:16rpx;
    font-size:40rpx;
    color:#c0c4cc;
}
.bottom-safe {
    height:var(--safe-bottom, 0px);
}
</style>
