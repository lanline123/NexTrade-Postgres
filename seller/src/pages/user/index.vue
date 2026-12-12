
<template>
    <view class="page">
        <view class="nav-bar">
            <text class="nav-title">我的</text>
        </view>
        <view class="card">
            <view class="avatar"></view>
            <view class="info">
                <text class="name">商家账号</text>
                <text class="desc">登录后查看{{ shopWord() }}信息</text>
            </view>
        </view>
        <view class="menu">
            <view v-for="item in menuList" :key="item.name" class="menu-item">
                <text class="menu-name">{{ item.name }}</text>
                <text class="menu-arrow">›</text>
            </view>
        </view>
    </view>
</template>

<script setup lang="ts">
import { shopWord } from "@/utils/index";

// 原产物为占位页：菜单项无点击处理，照抄
const menuList = [{ name: `${shopWord()}信息` }, { name: "客服消息" }, { name: "账号安全" }, { name: "设置" }];
</script>

<style scoped>
.page {
    min-height:100vh;
    background-color:#f5f5f5;
}
.nav-bar {
    padding-top:var(--status-bar-height);
    height:calc(var(--status-bar-height) + 88rpx);
    display:flex;
    align-items:center;
    justify-content:center;
    background-color:#fff;
    border-bottom:1rpx solid #eee;
}
.nav-title {
    font-size:34rpx;
    font-weight:600;
    color:#333;
}
.card {
    display:flex;
    align-items:center;
    padding:40rpx 32rpx;
    margin:24rpx;
    background-color:#fff;
    border-radius:16rpx;
}
.avatar {
    width:100rpx;
    height:100rpx;
    border-radius:50%;
    background-color:#eee;
    margin-right:24rpx;
}
.info {
    display:flex;
    flex-direction:column;
}
.name {
    font-size:32rpx;
    font-weight:600;
    color:#333;
    margin-bottom:8rpx;
}
.desc {
    font-size:24rpx;
    color:#999;
}
.menu {
    margin:0 24rpx;
    background-color:#fff;
    border-radius:16rpx;
}
.menu-item {
    display:flex;
    align-items:center;
    justify-content:space-between;
    padding:32rpx;
    border-bottom:1rpx solid #f5f5f5;
}
.menu-item:last-child {
    border-bottom:none;
}
.menu-name {
    font-size:28rpx;
    color:#333;
}
.menu-arrow {
    font-size:32rpx;
    color:#ccc;
}
</style>
