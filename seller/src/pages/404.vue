
<template>
    <tig-layout>
        <view class="container-404">
            <view class="content-box">
                <image :src="staticResource('common/404.png')" mode="widthFix"></image>
            </view>
            <view class="text-box">{{ $t("很抱歉，您访问的页面不存在") }}</view>
            <view class="btn-404-box">
                <tig-button style="width: 50%; height: 100%" plain @click="goPage('pre')">{{ $t("返回上一页") }}</tig-button>
                <tig-button style="width: 50%; height: 100%" @click="goPage('home')">{{ $t("返回首页") }}</tig-button>
            </view>
        </view>
    </tig-layout>
</template>

<script setup lang="ts">
import { navigate, staticResource } from "@/utils/index";

const goPage = (type: string) => {
    if (type === "home") {
        navigate({ url: "/pages/index/index" });
    } else {
        history.back();
    }
};
</script>

<style scoped>
uni-page-body {
    background-color:#fff;
}
body {
    background-color:#fff;
}
.container-404 {
    padding:50rpx 20rpx 20rpx;
}
.content-box {
    display:flex;
    justify-content:center;
    width:100%;
}
.btn-404-box {
    height:110rpx;
    padding:20rpx 10rpx;
    display:flex;
    justify-content:space-between;
    align-items:center;
    margin-top:20rpx;
    -moz-column-gap:10rpx;
    column-gap:10rpx;
}
.text-box {
    margin-top:20rpx;
    font-size:28rpx;
    color:#999;
    text-align:center;
}
</style>
