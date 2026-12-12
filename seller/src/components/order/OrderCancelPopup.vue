<template>
    <view v-if="modelValue" class="cancel-mask" catchtouchmove @click="close"></view>
    <view v-if="modelValue" class="cancel-popup">
        <view class="popup-header">
            <view class="popup-title">取消订单</view>
            <image class="popup-close" :src="closeIcon" mode="aspectFit" @click="close"></image>
        </view>
        <view class="section-title">备注</view>
        <view class="remark-box">
            <textarea
                v-model="description"
                class="remark-input"
                placeholder="请输入备注"
                placeholder-class="remark-placeholder"
                maxlength="200"
                :show-confirm-bar="false"
                :auto-height="false"
            ></textarea>
            <view class="remark-count">{{ description.length }}/200</view>
        </view>
        <view class="popup-actions">
            <tig-button2 class="popup-btn cancel" @click="close">取消</tig-button2>
            <tig-button2 theme class="popup-btn submit" :loading="submitting" @click="submit">确认</tig-button2>
        </view>
    </view>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";
import { staticResource } from "@/utils/index";

const props = withDefaults(defineProps<{ modelValue?: boolean; submitting?: boolean }>(), { modelValue: false, submitting: false });
const emit = defineEmits(["update:modelValue", "submit"]);

const closeIcon = staticResource("order/close.svg");
const description = ref("");

watch(
    () => props.modelValue,
    (value) => {
        if (!value) description.value = "";
    }
);

const close = () => emit("update:modelValue", false);
const submit = () => emit("submit", { description: description.value });
</script>

<style scoped>
.cancel-mask {
    position:fixed;
    top:0;
    right:0;
    bottom:0;
    left:0;
    background:rgba(0,0,0,.5);
    z-index:2000;
}
.cancel-popup {
    position:fixed;
    left:0;
    right:0;
    bottom:0;
    z-index:2001;
    background:#fff;
    border-radius:24rpx 24rpx 0 0;
    padding:32rpx 32rpx calc(40rpx + env(safe-area-inset-bottom));
    box-sizing:border-box;
}
.popup-header {
    position:relative;
    display:flex;
    align-items:center;
    justify-content:center;
    height:64rpx;
    margin-bottom:32rpx;
}
.popup-header .popup-title {
    font-size:32rpx;
    font-weight:600;
    color:#000;
}
.popup-header .popup-close {
    position:absolute;
    right:0;
    top:50%;
    transform:translateY(-50%);
    width:34rpx;
    height:34rpx;
}
.section-title {
    font-size:28rpx;
    color:#000;
    margin-bottom:24rpx;
}
.remark-box {
    position:relative;
    background:#f7f8fa;
    border-radius:12rpx;
    padding:20rpx 24rpx 44rpx;
    margin-bottom:40rpx;
}
.remark-input {
    width:100%;
    height:200rpx;
    font-size:26rpx;
    color:#333;
    line-height:1.5;
    background:transparent;
}
.remark-placeholder {
    color:#c0c4cc;
    font-size:26rpx;
}
.remark-count {
    position:absolute;
    right:24rpx;
    bottom:16rpx;
    font-size:22rpx;
    color:#999;
}
.popup-actions {
    display:flex;
    gap:24rpx;
}
.popup-btn {
    flex:1;
    width:auto;
    margin:0;
    height:70rpx;
    padding:0;
    border-radius:42rpx;
    border:none;
    font-size:26rpx;
}
.popup-btn:after {
    border:none;
}
.popup-btn.cancel {
    background:#f5f6f8;
    color:#333;
}
.popup-btn.submit {
    background:var(--general);
    color:#fff;
}
</style>
