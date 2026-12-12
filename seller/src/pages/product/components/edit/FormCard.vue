<template>
    <view class="form-card form-shell-kseller0014">
        <view v-if="title || $slots.title" class="fc-head">
            <slot name="title">
                <text class="fc-title">{{ title }}</text>
            </slot>
            <view class="fc-head-right">
                <slot name="titleRight"></slot>
            </view>
        </view>
        <slot></slot>
    </view>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ title?: string }>(), { title: "" });
</script>

<style scoped>
.form-card {
    margin:20rpx 24rpx;
    padding:8rpx 24rpx;
    background-color:#fff;
    border-radius:20rpx;
}
.fc-head {
    display:flex;
    align-items:center;
    justify-content:space-between;
    padding:24rpx 0 8rpx;
}
.fc-title {
    font-size:30rpx;
    font-weight:600;
    color:#1d2129;
}
.fc-head-right {
    display:flex;
    align-items:center;
}
</style>
