<template>
    <view class="shop-header-bar">
        <view class="shop-row shop-header-kseller0011">
            <view class="shop-info">
                <view class="shop-logo" @click="emit('openShopDrawer')">
                    <image v-if="isAdmin" class="shop-logo-img" :src="adminLogo" mode="aspectFill"></image>
                    <tig-image v-else :src="shopInfo.shopLogo || ''" mode="aspectFill"></tig-image>
                </view>
                <text class="shop-name">{{ shopName }}</text>
            </view>
            <view class="shop-actions">
                <image class="action-icon" :src="staticResource('panel/search.png')" mode="aspectFit" @click="goSearch"></image>
                <image v-if="showScan" class="action-icon" :src="staticResource('panel/scan.png')" mode="aspectFit" @click="goVerify"></image>
                <image class="action-add" :src="staticResource('panel/add.png')" mode="aspectFit" @click="emit('add')"></image>
            </view>
        </view>
    </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useUserStore } from "@/store/user";
import { useAuthorityStore } from "@/store/authority";
import { staticResource } from "@/utils/index";
import { adminLogo } from "@/utils/logo";

const emit = defineEmits(["add", "openShopDrawer"]);
const userStore = useUserStore();
const authorityStore = useAuthorityStore();

const shopInfo = computed(() => userStore.shopInfo);
const isAdmin = computed(() => userStore.adminType === "admin");
const shopName = computed(() => (isAdmin.value ? "管理后台" : shopInfo.value.shopTitle || "商家工作台"));
const hasOrderAuth = computed(() => authorityStore.hasAuth("orderManage"));
// 原产物条件：az 导出为恒假函数（RE=()=>false）且有 orderManage 权限，扫码图标实际永不显示，照抄
const showScan = computed(() => false && hasOrderAuth.value);

const goSearch = () => uni.navigateTo({ url: "/pages/search/index" });
const goVerify = () => uni.navigateTo({ url: "/pages/order/verify/index" });
</script>

<style scoped>
.shop-row {
    display:flex;
    align-items:center;
    justify-content:space-between;
    height:180rpx;
    padding:0 40rpx;
}
.shop-info {
    display:flex;
    align-items:center;
    flex:1;
    overflow:hidden;
    margin-right:16rpx;
}
.shop-logo {
    flex-shrink:0;
    width:70rpx;
    height:70rpx;
    border-radius:50%;
    overflow:hidden;
    background-color:#fff;
}
.shop-logo-img {
    display:block;
    width:100%;
    height:100%;
}
.shop-name {
    margin-left:16rpx;
    font-size:32rpx;
    font-weight:600;
    color:#1a1a1a;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.shop-actions {
    display:flex;
    align-items:center;
    flex-shrink:0;
}
.action-icon {
    width:35rpx;
    height:35rpx;
    margin-left:35rpx;
}
.action-add {
    width:42rpx;
    height:42rpx;
    margin-left:30rpx;
}
</style>
