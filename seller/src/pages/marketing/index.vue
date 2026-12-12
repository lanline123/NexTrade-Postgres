<template>
    <tig-layout :need-safe-top="false">
        <view class="page">
            <view class="marketing-navbar">
                <Navbar :fixed="true" height="100rpx" background="#fff">
                    <view class="marketing-navbar-content">
                        <view class="header-title">营销</view>
                    </view>
                </Navbar>
            </view>
            <view class="section">
                <view class="section-head" hover-class="section-head--hover" :hover-stay-time="80" @click="goAllFunctions">
                    <text class="section-title">营销工具</text>
                </view>
                <view class="card-grid">
                    <view v-for="(item, index) in items" :key="item.key" class="card" hover-class="card--hover" :hover-stay-time="80" @click="onItemClick(item)">
                        <image class="card-icon" :src="staticResource(item.icon)" mode="widthFix"></image>
                        <view class="card-body">
                            <view class="card-title-row">
                                <text class="card-tag">{{ tagLabel(index) }}</text>
                                <text class="card-name">{{ item.name }}</text>
                            </view>
                            <text class="card-desc">{{ descOf(item) }}</text>
                        </view>
                    </view>
                </view>
            </view>
        </view>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed } from "vue";
import Navbar from "@/components/navbar/index.vue";
import { useAuthorityStore } from "@/store/authority";
import { navigate, openAdminPath, staticResource } from "@/utils/index";
import { menuGroups } from "@/utils/menu";

const authorityStore = useAuthorityStore();
const items = computed(() => {
    const group = menuGroups.find((item) => item.title === "营销");
    return group ? group.items.filter((item) => authorityStore.hasFuncAuth(item.authSn)) : [];
});
const tags = [
    { label: "转化", color: "#FF6B2C" },
    { label: "推广", color: "#9F47FF" },
    { label: "客单", color: "#FF8A1F" },
    { label: "拉新", color: "#3D7EFB" },
    { label: "复购", color: "#FF3D70" }
];
const tagLabel = (index: number) => tags[index % tags.length].label;
const descMap: Record<string, string> = {
    coupon: "面向会员发放优惠券促进下单",
    seckill: "限时低价拉爆单品销量",
    fullReduce: "满指定金额自动减免",
    buyGift: "满额随单赠送指定商品",
    timeLimitDiscount: "时段内商品自动打折",
    groupBuy: "拼团带动社交裂变",
    freeGift: "结算时附赠活动赠品",
    ecoupon: "线上线下通用核销卡券",
    giftCard: "面值卡片自由购卡赠送"
};
const descOf = (item: any) => descMap[item.key] || "点击进入活动管理";
const goAllFunctions = () => {
    navigate({ url: "/pages/allFunctions/index", param: { anchor: "marketing" } });
};
const onItemClick = (item: any) => {
    if (item.path) navigate({ url: item.path });
    else if (item.adminPath) openAdminPath(item.adminPath, item.name);
    else uni.showToast({ title: "功能开发中", icon: "none" });
};
</script>

<style scoped>
.page {
    min-height:calc(100vh - var(--tabbar-height));
    background-color:#fff;
    border-bottom:1rpx solid #eee;
}
.marketing-navbar {
    position:relative;
}
.marketing-navbar :deep(.navbar-box) {
    z-index:1001;
}
.marketing-navbar-content {
    position:relative;
    width:100%;
    height:100%;
    padding:0 20rpx;
    box-sizing:border-box;
    display:flex;
    align-items:center;
    justify-content:center;
}
.marketing-navbar-content .header-title {
    position:absolute;
    left:0;
    right:0;
    top:0;
    bottom:0;
    display:flex;
    align-items:center;
    justify-content:center;
    pointer-events:none;
    text-align:center;
    font-size:34rpx;
    font-weight:600;
    color:#333;
}
.section {
    padding:20rpx;
    background:#fff;
}
.section-head {
    display:flex;
    align-items:center;
    margin-bottom:24rpx;
}
.section-head--hover {
    opacity:.7;
}
.section-title {
    flex:1;
    font-size:30rpx;
    font-weight:500;
    color:#1a1a1a;
}
.section-arrow {
    flex-shrink:0;
    font-size:28rpx;
    color:#b5b8bd;
    margin-left:8rpx;
}
.card-grid {
    display:flex;
    flex-wrap:wrap;
    gap:20rpx;
}
.card {
    display:flex;
    align-items:center;
    width:calc((100% - 20rpx)/2);
    box-sizing:border-box;
    padding:32rpx 24rpx;
    background:#fff;
    border-radius:16rpx;
    position:relative;
    overflow:hidden;
    border:1rpx solid #eee;
}
.card--hover {
    background:#f4f5f7;
}
.card-icon {
    width:65rpx;
    height:70rpx;
    flex-shrink:0;
    margin-right:16rpx;
}
.card-body {
    flex:1;
    min-width:0;
    display:flex;
    flex-direction:column;
    justify-content:center;
}
.card-title-row {
    display:flex;
    align-items:baseline;
    margin-bottom:8rpx;
    overflow:hidden;
}
.card-tag {
    font-size:28rpx;
    font-weight:400;
    line-height:1.2;
    margin-right:10rpx;
    flex-shrink:0;
    color:#fca235;
}
.card-name {
    font-size:28rpx;
    color:#1a1a1a;
    font-weight:500;
    line-height:1.2;
    overflow:hidden;
    white-space:nowrap;
    text-overflow:ellipsis;
}
.card-desc {
    font-size:22rpx;
    color:#8d8e92;
    line-height:1.3;
    overflow:hidden;
    white-space:nowrap;
    text-overflow:ellipsis;
}
</style>
