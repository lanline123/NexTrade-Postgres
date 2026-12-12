<template>
    <tig-layout :show-left="false" :need-safe-top="false">
        <tig-navbar title="我要核销" :border-bottom="false"></tig-navbar>
        <view class="verify-page">
            <view class="shop-card">
                <image v-if="shopLogo" class="shop-bg" :src="shopLogo" mode="aspectFill"></image>
                <view class="shop-mask"></view>
                <view class="shop-content">
                    <view class="shop-logo-wrap">
                        <image v-if="shopLogo" class="shop-logo" :src="shopLogo" mode="aspectFit"></image>
                        <view v-else class="shop-logo-placeholder">{{ (shopTitle || "店").slice(0, 1) }}</view>
                    </view>
                    <view class="shop-name">{{ shopTitle || fallbackTitle }}</view>
                </view>
            </view>
            <view class="action-card">
                <view class="action-item" @click="openScanner">
                    <image class="action-icon" :src="scanIcon" mode="aspectFit"></image>
                    <view class="action-label">扫码核销</view>
                </view>
                <view class="action-divider"></view>
                <view class="action-item" @click="goManual">
                    <image class="action-icon action-icon-keyboard" :src="keyboardIcon" mode="aspectFit"></image>
                    <view class="action-label">手动核销</view>
                </view>
            </view>
        </view>
        <H5Scanner v-model:show="scannerShow" @success="onScanSuccess"></H5Scanner>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onShow } from "@dcloudio/uni-app";
import H5Scanner from "./components/H5Scanner.vue";
import { writeOffOrder } from "@/api/order";
import { useUserStore } from "@/store/user";
import { imageUrl, shopWord, staticResource } from "@/utils/index";

const userStore = useUserStore();
const shopTitle = computed(() => userStore.shopInfo?.shopTitle || "");
const shopLogo = computed(() => imageUrl(userStore.shopInfo?.shopLogo || ""));
const fallbackTitle = `当前${shopWord()}`;

onShow(() => {
    if (!userStore.shopInfo?.shopTitle) userStore.getShopInfo();
});

const scanIcon = staticResource("order/scanCode.svg");
const keyboardIcon = staticResource("order/Keyboard.svg");
const submitting = ref(false);
const scannerShow = ref(false);

const onScanSuccess = async (code: string) => {
    const pickupSn = (code || "").trim();
    if (!pickupSn) {
        uni.showToast({ title: "无法识别该二维码", icon: "none" });
        return;
    }
    if (submitting.value) return;
    try {
        submitting.value = true;
        uni.showLoading({ title: "核销中..." });
        await writeOffOrder({ pickupSn });
        uni.hideLoading();
        uni.showToast({ title: "核销成功", icon: "success" });
        uni.$emit("order:refresh");
    } catch (err: any) {
        uni.hideLoading();
        uni.showToast({ title: err?.message || "核销失败", icon: "none" });
    } finally {
        submitting.value = false;
    }
};
const openScanner = () => {
    scannerShow.value = true;
};
const goManual = () => {
    uni.navigateTo({ url: "/pages/order/verify/manual" });
};
</script>

<style scoped>
.verify-page {
    min-height:100vh;
    background:#f5f6f8;
    box-sizing:border-box;
}
.shop-card {
    position:relative;
    height:420rpx;
    overflow:hidden;
    background:linear-gradient(135deg,#1f3aa3,#3d4def);
}
.shop-bg {
    position:absolute;
    top:0;
    right:0;
    bottom:0;
    left:0;
    width:100%;
    height:100%;
    filter:blur(40rpx);
}
.shop-mask {
    position:absolute;
    top:0;
    right:0;
    bottom:0;
    left:0;
    background:linear-gradient(180deg,rgba(0,0,0,.2),rgba(0,0,0,.45));
}
.shop-content {
    position:relative;
    z-index:1;
    height:100%;
    display:flex;
    flex-direction:column;
    align-items:center;
    justify-content:center;
    gap:24rpx;
}
.shop-logo-wrap {
    width:140rpx;
    height:140rpx;
    border-radius:50%;
    border:8rpx solid #fff;
    background:#f5f6f8;
    box-sizing:border-box;
    box-shadow:0 4rpx 12rpx rgba(0,0,0,.15);
    display:flex;
    align-items:center;
    justify-content:center;
}
.shop-logo {
    width:70%;
    height:70%;
}
.shop-logo-placeholder {
    color:#3d4def;
    font-size:56rpx;
    font-weight:600;
}
.shop-name {
    font-size:32rpx;
    font-weight:600;
    color:#fff;
    text-shadow:0 2rpx 6rpx rgba(0,0,0,.2);
    max-width:80%;
    text-align:center;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.action-card {
    background:#fff;
    padding:56rpx 0;
    display:flex;
    align-items:center;
}
.action-item {
    flex:1;
    display:flex;
    flex-direction:column;
    align-items:center;
    gap:20rpx;
}
.action-item:active {
    opacity:.7;
}
.action-icon {
    width:80rpx;
    height:80rpx;
}
.action-icon-keyboard {
    width:70rpx;
    height:70rpx;
}
.action-label {
    font-family:PingFang-SC,PingFang-SC;
    font-size:32rpx;
    color:#2a2a2a;
    text-align:center;
    font-style:normal;
    text-transform:none;
}
.action-divider {
    width:3rpx;
    height:130rpx;
    background:#ededed;
}
</style>
