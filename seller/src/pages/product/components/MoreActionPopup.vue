<template>
    <view v-if="modelValue" class="more-mask" catchtouchmove @click="close"></view>
    <view v-if="modelValue" class="more-popup">
        <view class="popup-header">
            <view class="popup-title">更多操作</view>
            <image class="popup-close" :src="closeIcon" mode="aspectFit" @click="close"></image>
        </view>
        <view v-if="product" class="product-info">
            <image class="product-pic" :src="imageUrl(product.picThumb || defaultPic)" mode="aspectFill"></image>
            <view class="product-meta">
                <view class="product-name">{{ product.productName }}</view>
                <view class="product-id-row">
                    <text class="product-id-text">编码 {{ product.productSn || "--" }}</text>
                    <view class="id-action" @click="copySn">
                        <view class="iconfont icon-fuzhi"></view>
                        <text>复制编码</text>
                    </view>
                    <view class="id-action" @click="copyLink">
                        <view class="iconfont icon-fuzhi"></view>
                        <text>复制链接</text>
                    </view>
                </view>
            </view>
        </view>
        <view class="divider"></view>
        <view class="action-grid">
            <view v-for="action in actions" :key="action.value" class="action-item" @click="onAction(action.value)">{{ action.label }}</view>
        </view>
    </view>
</template>

<script setup lang="ts">
import { imageUrl, staticResource } from "@/utils/index";

const props = withDefaults(
    defineProps<{ modelValue?: boolean; product?: Record<string, any> | null; actions?: any[]; shareUrl?: string }>(),
    {
        actions: () => [
            { label: "改标题", value: "edit-title" },
            { label: "改编码", value: "edit-sn" },
            { label: "分享", value: "share" },
            { label: "移入回收站", value: "recycle" }
        ],
        shareUrl: ""
    }
);
const emit = defineEmits(["update:modelValue", "action"]);

const closeIcon = staticResource("order/close.svg");
const defaultPic = staticResource("common/default-product.svg");

const close = () => emit("update:modelValue", false);
const copySn = () => {
    if (!props.product) return;
    const sn = props.product.productSn;
    if (sn) uni.setClipboardData({ data: sn, success: () => uni.showToast({ title: "已复制编码", icon: "none" }) });
    else uni.showToast({ title: "暂无商品编码", icon: "none" });
};
const copyLink = () => {
    if (!props.product) return;
    if (props.shareUrl) uni.setClipboardData({ data: props.shareUrl, success: () => uni.showToast({ title: "已复制链接", icon: "none" }) });
    else uni.showToast({ title: "未配置分享链接域名", icon: "none" });
};
const onAction = (value: string) => {
    if (props.product) emit("action", { action: value, product: props.product });
};
</script>

<style scoped>
.more-mask {
    position:fixed;
    top:0;
    right:0;
    bottom:0;
    left:0;
    background:rgba(0,0,0,.5);
    z-index:2000;
}
.more-popup {
    position:fixed;
    left:0;
    right:0;
    bottom:0;
    z-index:2001;
    background:#fff;
    border-radius:24rpx 24rpx 0 0;
    padding:24rpx 32rpx calc(40rpx + env(safe-area-inset-bottom));
    box-sizing:border-box;
}
.popup-header {
    position:relative;
    display:flex;
    align-items:center;
    justify-content:center;
    height:80rpx;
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
.product-info {
    display:flex;
    align-items:flex-start;
    gap:20rpx;
    padding:16rpx 0 24rpx;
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
    gap:12rpx;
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
.product-info .product-id-row {
    display:flex;
    align-items:center;
    gap:24rpx;
    font-size:22rpx;
    color:#888;
}
.product-info .id-action {
    display:flex;
    align-items:center;
    gap:4rpx;
    color:#666;
}
.product-info .id-action .iconfont {
    font-size:22rpx;
    color:#888;
}
.divider {
    height:1rpx;
    background:#f0f0f0;
    margin:0 -32rpx;
}
.action-grid {
    display:grid;
    grid-template-columns:repeat(3,1fr);
    gap:24rpx;
    padding:32rpx 0 50rpx;
}
.action-grid .action-item {
    height:84rpx;
    display:flex;
    align-items:center;
    justify-content:center;
    background:#f5f6f8;
    border-radius:12rpx;
    font-size:28rpx;
    color:#1a1a1a;
}
.action-grid .action-item:active {
    background:#eaecef;
}
</style>
