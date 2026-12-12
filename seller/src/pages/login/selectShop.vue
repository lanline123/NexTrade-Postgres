
<template>
    <view class="select-page workspace-shell-kseller0013">
        <view class="status-bar" :style="{ height: statusBarHeight + 'px' }"></view>
        <view class="nav">
            <text class="nav-back iconfont icon-zuojiantou" @click="backToLogin">返回</text>
        </view>
        <view class="intro">
            <view class="intro-title">请选择要进入的工作台</view>
            <view v-if="maskedUsername" class="intro-sub">
                <text class="intro-user">{{ maskedUsername }}</text>
                可进入以下工作台，请选择进入
            </view>
        </view>
        <view v-if="loading" class="state">加载中…</view>
        <view v-else-if="isAdmin || shopList.length" class="shop-list">
            <view v-if="isAdmin" class="shop-item admin-item" @click="enterAdmin">
                <image class="shop-logo" :src="adminLogo" mode="aspectFit"></image>
                <view class="shop-info">
                    <view class="shop-title-row">
                        <text class="shop-label label-admin">平台</text>
                        <text class="shop-title">管理后台<text v-if="maskedUsername">（{{ maskedUsername }}）</text></text>
                    </view>
                </view>
                <text class="shop-arrow">›</text>
            </view>
            <view v-for="shop in shopList" :key="shop.shopId" class="shop-item" @click="enterShop(shop)">
                <image class="shop-logo" :src="shop.shopLogo || shopLogo" mode="aspectFit"></image>
                <view class="shop-info">
                    <view class="shop-title-row">
                        <text :class="['shop-label', 'type-' + shop.shopType]">{{ shopTypeMap[shop.shopType] || "店铺" }}</text>
                        <text class="shop-title">{{ shop.shopTitle }}</text>
                    </view>
                </view>
                <text class="shop-arrow">›</text>
            </view>
        </view>
        <view v-else class="state empty">
            <text class="empty-text">您还没有已绑定的{{ shopWord() }}～</text>
            <button class="empty-btn" @click="backToLogin">返回登录</button>
        </view>
    </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { useUserStore } from "@/store/user";
import { useAuthorityStore } from "@/store/authority";
import { useConfigStore } from "@/store/config";
import { getMyShop } from "@/api/main";
import { shopWord } from "@/utils/index";
import { adminLogo, shopLogo } from "@/utils/logo";
import { IDENTITY_READY_KEY } from "@/utils/storage";

const userStore = useUserStore();
const statusBarHeight = ref(uni.getSystemInfoSync().statusBarHeight || 20);
const loading = ref(true);
const shopList = ref<any[]>([]);
const username = ref("");
const shopTypeMap: Record<number, string> = { 1: "店铺", 2: "门店" };

const maskedUsername = computed(() => {
    const value = username.value;
    if (!value) return "";
    return /^1[3-9]\d{9}$/.test(value) ? value.slice(0, 3) + "****" + value.slice(7) : value;
});
const isAdmin = computed(() => userStore.adminType === "admin");

const enterWorkbench = async () => {
    uni.setStorageSync(IDENTITY_READY_KEY, "1");
    try {
        await userStore.getUserInfo();
        await useAuthorityStore().fetchAuthority();
    } catch {}
    await useConfigStore().getAdminBaseData();
    uni.reLaunch({ url: "/pages/index/index" });
};
const enterShop = async (shop: any) => {
    userStore.setAdminType("shop");
    userStore.setShopId(shop.shopId);
    userStore.setShopType(shop.shopType);
    await enterWorkbench();
};
const enterAdmin = async () => {
    userStore.setAdminType("admin");
    userStore.setShopId("");
    userStore.setShopType(0);
    await enterWorkbench();
};
const backToLogin = () => {
    userStore.clear();
    uni.reLaunch({ url: "/pages/login/index" });
};

onLoad(() => {
    (async () => {
        loading.value = true;
        try {
            const data: any = await getMyShop({ sortField: "lastLoginTime" });
            const records = data?.shop?.records || [];
            shopList.value = records.filter((shop: any) => Number(shop.shopType) === 1 || Number(shop.shopType) === 2);
            username.value = data?.userinfo?.username || "";
            // 只有一个可进入的工作台时自动进入（原产物口径）
            if ((isAdmin.value ? 1 : 0) + shopList.value.length === 1) {
                if (isAdmin.value && shopList.value.length === 0) {
                    await enterAdmin();
                } else if (shopList.value.length === 1) {
                    await enterShop(shopList.value[0]);
                }
            }
        } catch {
        } finally {
            loading.value = false;
        }
    })();
});
</script>

<style scoped>
.select-page {
    min-height:100vh;
    background-color:#f5f5f5;
}
.nav {
    height:88rpx;
    display:flex;
    align-items:center;
    padding:0 32rpx;
}
.nav-back {
    font-size:30rpx;
    color:#333;
    font-weight:600;
}
.intro {
    padding:24rpx 40rpx 32rpx;
}
.intro .intro-title {
    font-size:44rpx;
    font-weight:700;
    color:#333;
}
.intro .intro-sub {
    margin-top:16rpx;
    font-size:26rpx;
    color:#999;
}
.intro .intro-sub .intro-user {
    color:#333;
    font-weight:600;
}
.state {
    padding-top:160rpx;
    text-align:center;
    font-size:28rpx;
    color:#999;
}
.empty {
    display:flex;
    flex-direction:column;
    align-items:center;
}
.empty .empty-btn {
    margin-top:40rpx;
    width:320rpx;
    height:80rpx;
    line-height:80rpx;
    font-size:28rpx;
    color:#fff;
    background:linear-gradient(90deg,#e93323,#ff6034);
    border-radius:40rpx;
    border:none;
}
.empty .empty-btn:after {
    border:none;
}
.shop-list {
    padding:0 32rpx;
}
.shop-item {
    display:flex;
    align-items:center;
    padding:28rpx;
    margin-bottom:24rpx;
    background-color:#fff;
    border-radius:20rpx;
    box-shadow:0 4rpx 16rpx rgba(0,0,0,.04);
}
.shop-item .shop-logo {
    width:96rpx;
    height:96rpx;
    border-radius:50%;
    margin-right:24rpx;
    flex-shrink:0;
}
.shop-item .shop-info {
    flex:1;
    overflow:hidden;
}
.shop-item .shop-title-row {
    display:flex;
    align-items:center;
}
.shop-item .shop-label {
    flex-shrink:0;
    height:32rpx;
    line-height:30rpx;
    padding:0 8rpx;
    margin-right:12rpx;
    font-size:20rpx;
    border-radius:4rpx;
    border:1rpx solid #1456f0;
    color:#1456f0;
}
.shop-item .shop-label.type-2 {
    border-color:#52c41a;
    color:#52c41a;
}
.shop-item .shop-label.label-admin {
    border-color:#ff8f1f;
    color:#ff8f1f;
}
.shop-item .shop-title {
    font-size:30rpx;
    font-weight:600;
    color:#333;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.shop-item .shop-arrow {
    font-size:40rpx;
    color:#ccc;
    margin-left:16rpx;
}
</style>
