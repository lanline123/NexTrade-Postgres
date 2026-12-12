<template>
    <view v-if="modelValue" class="audit-mask" catchtouchmove @click="close"></view>
    <view v-if="modelValue" class="audit-popup">
        <view class="popup-header">
            <view class="popup-title">商品审核</view>
            <image class="popup-close" :src="closeIcon" mode="aspectFit" @click="close"></image>
        </view>
        <view v-if="product" class="product-info">
            <image class="product-pic" :src="imageUrl(product.picThumb || defaultPic)" mode="aspectFill"></image>
            <view class="product-meta">
                <view class="product-name">{{ product.productName }}</view>
                <view class="product-sn">编码 {{ product.productSn || "--" }}</view>
            </view>
        </view>
        <view class="section-label">处理申请</view>
        <view class="option-list">
            <view
                v-for="option in options"
                :key="option.value"
                :class="['option-item', { active: checkStatus === option.value }]"
                @click="checkStatus = option.value"
            >
                <view :class="['option-dot', { active: checkStatus === option.value }]"></view>
                <text class="option-text">{{ option.label }}</text>
            </view>
        </view>
        <view v-if="checkStatus === 2" class="reason-box">
            <textarea
                v-model="checkReason"
                class="reason-input"
                placeholder="请输入审核失败原因"
                :maxlength="200"
                :cursor-spacing="20"
                :show-confirm-bar="false"
            ></textarea>
        </view>
        <view class="popup-actions">
            <tig-button2 class="popup-btn cancel" @click="close">取消</tig-button2>
            <tig-button2 theme class="popup-btn submit" :loading="submitting" @click="onSubmit">提交</tig-button2>
        </view>
    </view>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";
import { imageUrl, staticResource } from "@/utils/index";

const props = withDefaults(defineProps<{ modelValue?: boolean; product?: Record<string, any> | null; submitting?: boolean }>(), {
    submitting: false
});
const emit = defineEmits(["update:modelValue", "submit"]);

const closeIcon = staticResource("order/close.svg");
const defaultPic = staticResource("common/default-product.svg");
const options = [
    { label: "审核通过", value: 1 },
    { label: "审核不通过", value: 2 }
];
const checkStatus = ref(1);
const checkReason = ref("");
watch(
    () => props.modelValue,
    (visible) => {
        if (visible) {
            checkStatus.value = 1;
            checkReason.value = "";
        }
    }
);

const close = () => emit("update:modelValue", false);
const onSubmit = () => {
    if (checkStatus.value === 2) {
        const reason = checkReason.value.trim();
        if (!reason) {
            uni.showToast({ title: "请输入审核失败原因", icon: "none" });
            return;
        }
        emit("submit", { checkStatus: 2, checkReason: reason });
        return;
    }
    emit("submit", { checkStatus: 1, checkReason: "" });
};
</script>

<style scoped>
.audit-mask {
    position:fixed;
    top:0;
    right:0;
    bottom:0;
    left:0;
    background:rgba(0,0,0,.5);
    z-index:2010;
}
.audit-popup {
    position:fixed;
    left:0;
    right:0;
    bottom:0;
    z-index:2011;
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
    margin-bottom:24rpx;
}
.popup-header .popup-title {
    font-size:30rpx;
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
.product-info {
    display:flex;
    align-items:flex-start;
    gap:20rpx;
    padding:0 0 24rpx;
}
.product-info .product-pic {
    flex-shrink:0;
    width:96rpx;
    height:96rpx;
    border-radius:12rpx;
    background:#f5f5f5;
}
.product-info .product-meta {
    flex:1;
    min-width:0;
    display:flex;
    flex-direction:column;
    gap:10rpx;
}
.product-info .product-name {
    font-size:28rpx;
    color:#1a1a1a;
    font-weight:500;
    overflow:hidden;
    text-overflow:ellipsis;
    display:-webkit-box;
    -webkit-line-clamp:2;
    -webkit-box-orient:vertical;
}
.product-info .product-sn {
    font-size:22rpx;
    color:#888;
}
.section-label {
    font-size:26rpx;
    color:#666;
    margin-bottom:16rpx;
}
.option-list {
    display:flex;
    gap:24rpx;
    margin-bottom:24rpx;
}
.option-item {
    flex:1;
    display:flex;
    align-items:center;
    gap:12rpx;
    height:80rpx;
    padding:0 24rpx;
    box-sizing:border-box;
    background:#f7f8fa;
    border:1rpx solid transparent;
    border-radius:12rpx;
    font-size:26rpx;
    color:#333;
}
.option-item.active {
    background:rgba(98,95,245,.08);
    border-color:var(--general);
    color:var(--general);
}
.option-dot {
    width:30rpx;
    height:30rpx;
    border-radius:50%;
    border:2rpx solid #c8c9cc;
    box-sizing:border-box;
    flex-shrink:0;
    position:relative;
}
.option-dot.active {
    border-color:var(--general);
}
.option-dot.active:after {
    content:"";
    position:absolute;
    left:50%;
    top:50%;
    transform:translate(-50%,-50%);
    width:14rpx;
    height:14rpx;
    border-radius:50%;
    background:var(--general);
}
.reason-box {
    background:#f7f8fa;
    border-radius:12rpx;
    padding:20rpx 24rpx;
    margin-bottom:24rpx;
}
.reason-input {
    width:100%;
    height:160rpx;
    font-size:26rpx;
    line-height:1.5;
    color:#333;
    background:transparent;
}
.popup-actions {
    display:flex;
    gap:24rpx;
    margin-top:16rpx;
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
