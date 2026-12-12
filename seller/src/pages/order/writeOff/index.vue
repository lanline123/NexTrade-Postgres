<template>
    <tig-layout :show-left="false" :need-safe-top="false">
        <tig-navbar title="订单核销" :border-bottom="false"></tig-navbar>
        <view class="writeoff-page">
            <view v-if="!loading" class="goods-list">
                <view v-for="item in items" :key="item.itemId" class="goods-item">
                    <image class="goods-image" :src="imageUrl(item.picThumb || '')" mode="aspectFill"></image>
                    <view class="goods-info">
                        <view class="goods-name line2">{{ item.productName }}</view>
                        <view v-if="item.skuValue" class="goods-spec">{{ item.skuValue }}</view>
                        <view v-if="item.extraSkuData && item.extraSkuData.length" class="goods-extra">
                            <view v-for="(extra, index) in item.extraSkuData" :key="index" class="goods-extra-item">
                                <text>{{ extra.attrName }}{{ extra.attrValue }}</text>
                                <format-price v-if="extra.totalAttrPrice != null" :price-data="extra.totalAttrPrice" :font-style="extraPriceStyle" :currency-style="extraCurrencyStyle"></format-price>
                            </view>
                        </view>
                    </view>
                    <view class="goods-count">x{{ item.quantity }}</view>
                </view>
            </view>
            <view v-else class="page-loading">
                <image class="page-loading-icon" :src="loadingIcon" mode="aspectFit"></image>
            </view>
            <view class="bottom-placeholder"></view>
        </view>
        <view class="footer-bar">
            <tig-button2 class="footer-btn footer-btn--cancel" @click="onCancel">取消</tig-button2>
            <tig-button2 theme class="footer-btn footer-btn--submit" :loading="submitting" @click="onConfirm">确认</tig-button2>
        </view>
        <tig-confirm ref="confirmRef"></tig-confirm>
    </tig-layout>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { getOrderDetail, orderAction } from "@/api/order";
import { imageUrl, staticResource } from "@/utils/index";

const loadingIcon = staticResource("common/loading.gif");
const orderId = ref<any>(0);
const loading = ref(true);
const submitting = ref(false);
const items = ref<any[]>([]);
const confirmRef = ref<any>(null);
const extraPriceStyle = { fontSize: "22rpx", color: "#999" };
const extraCurrencyStyle = { fontSize: "20rpx", color: "#999" };

const goBack = (refresh = false) => {
    if (getCurrentPages().length > 1) {
        if (refresh) uni.$emit("order:refresh");
        uni.navigateBack();
        return;
    }
    uni.reLaunch({ url: "/pages/order/index" });
};

onLoad((options: any) => {
    if (options?.id) {
        orderId.value = options.id;
        loadDetail();
    } else {
        uni.showToast({ title: "缺少订单 id", icon: "none" });
    }
});

const loadDetail = async () => {
    try {
        loading.value = true;
        const detail = await getOrderDetail({ id: orderId.value });
        items.value = detail.items || [];
    } catch (err: any) {
        uni.showToast({ title: err?.message || "获取订单详情失败", icon: "none" });
        setTimeout(() => goBack(), 1200);
    } finally {
        loading.value = false;
    }
};
const onCancel = () => {
    goBack();
};
const onConfirm = async () => {
    const confirmed = await confirmRef.value?.showModal({
        title: "确认完成该订单核销吗？",
        content: "确认后订单将标记为已核销，请确保顾客已提货。",
        confirmText: "确认",
        cancelText: "取消",
        type: "warning"
    });
    if (!confirmed) return;
    try {
        submitting.value = true;
        await orderAction("confirmReceipt", { id: orderId.value });
        uni.showToast({ title: "操作成功", icon: "success" });
        setTimeout(() => goBack(true), 800);
    } catch (err: any) {
        uni.showToast({ title: err?.message || "操作失败", icon: "none" });
    } finally {
        submitting.value = false;
    }
};
</script>

<style scoped>
.writeoff-page {
    min-height:100vh;
    background:#fff;
    padding:24rpx;
    padding-bottom:calc(140rpx + env(safe-area-inset-bottom));
}
.tip-card {
    padding:10rpx;
    background:#f3f5f9;
    border-radius:8rpx;
    font-size:24rpx;
    color:#000;
    line-height:1.5;
}
.goods-list {
    margin-top:24rpx;
}
.goods-item {
    display:flex;
    align-items:flex-start;
    padding:24rpx;
    background:#fff;
    border-radius:10rpx;
    margin-bottom:20rpx;
    border:1rpx solid #f0f1f3;
}
.goods-item .goods-image {
    width:120rpx;
    height:120rpx;
    border-radius:8rpx;
    flex-shrink:0;
    background:#f5f6fa;
}
.goods-item .goods-info {
    flex:1;
    margin:0 16rpx;
    min-width:0;
}
.goods-item .goods-info .goods-name {
    font-size:26rpx;
    color:#1a1a1a;
    line-height:1.4;
    margin-bottom:10rpx;
}
.goods-item .goods-info .goods-spec {
    font-size:22rpx;
    color:#999;
    margin-bottom:8rpx;
}
.goods-item .goods-info .goods-extra .goods-extra-item {
    display:flex;
    align-items:center;
    gap:8rpx;
    font-size:22rpx;
    color:#999;
    line-height:1.6;
}
.goods-item .goods-count {
    flex-shrink:0;
    font-size:24rpx;
    color:#595959;
}
.line2 {
    display:-webkit-box;
    -webkit-line-clamp:2;
    -webkit-box-orient:vertical;
    overflow:hidden;
}
.page-loading {
    text-align:center;
    margin-top:200rpx;
}
.page-loading .page-loading-icon {
    width:60rpx;
    height:60rpx;
}
.bottom-placeholder {
    height:40rpx;
}
.footer-bar {
    position:fixed;
    left:0;
    right:0;
    bottom:0;
    display:flex;
    align-items:center;
    gap:24rpx;
    padding:20rpx 30rpx calc(20rpx + env(safe-area-inset-bottom));
    background:#fff;
    box-shadow:0 -4rpx 12rpx rgba(0,0,0,.04);
    z-index:100;
}
.footer-bar .footer-btn {
    flex:1;
    height:80rpx;
    border-radius:40rpx;
    font-size:28rpx;
}
.footer-bar .footer-btn--cancel {
    background:#f5f6fa;
    color:#595959;
}
</style>
