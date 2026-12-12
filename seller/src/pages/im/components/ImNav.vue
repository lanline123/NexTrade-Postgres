<template>
    <view class="im-navbar">
        <view class="navbar-box" :style="{ background: background }">
            <view class="navbar">
                <view class="navbar-content" :style="contentStyle">
                    <view class="left" @click="onBack">
                        <text class="iconfont icon-houtui" :style="{ color: iconColor }"></text>
                    </view>
                    <view class="middle">
                        <text class="title line1" :style="{ color: titleColor }">{{ title }}</text>
                    </view>
                    <view class="right" :style="rightStyle" @click="onReadAll">
                        <view class="read-all">
                            <image class="clear-icon" :src="staticResource('im/clear.png')" mode="aspectFill"></image>
                            <text class="clear-text">全部已读</text>
                        </view>
                    </view>
                </view>
            </view>
        </view>
        <view class="placeholder" :style="{ paddingTop: placeholderTop }"></view>
    </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useConfigStore } from "@/store/config";
import { staticResource } from "@/utils/index";

withDefaults(
    defineProps<{
        title?: string;
        background?: string;
        titleColor?: string;
        iconColor?: string;
    }>(),
    { title: "消息", background: "#f6f6f6", titleColor: "#333", iconColor: "#333" }
);
const emit = defineEmits(["readAll", "update:modelValue"]);

const configStore = useConfigStore();
computed(() => configStore.menuButtonInfo);
const top = computed(() => configStore.saveTop + 10);
const placeholderTop = computed(() => `${configStore.saveTop + 50}px`);
const contentStyle = computed(() => ({ top: `${top.value}px`, height: "44px" }));
const rightStyle = computed(() => ({ marginRight: "16rpx" }));

const onBack = () => {
    history.back();
};
const onReadAll = () => {
    emit("readAll");
};
</script>

<style scoped>
.im-navbar .navbar-box {
    position:fixed;
    left:0;
    top:0;
    width:100%;
    z-index:200;
}
.im-navbar .navbar-box .navbar {
    position:relative;
    width:100%;
}
.im-navbar .navbar-box .navbar .navbar-content {
    position:absolute;
    left:0;
    display:flex;
    align-items:center;
    width:100%;
}
.im-navbar .navbar-box .navbar .navbar-content .left {
    width:100rpx;
    height:100%;
    display:flex;
    justify-content:center;
    align-items:center;
    flex-shrink:0;
}
.im-navbar .navbar-box .navbar .navbar-content .left .icon-houtui {
    font-size:38rpx;
    font-weight:700;
}
.im-navbar .navbar-box .navbar .navbar-content .middle {
    flex:1;
    display:flex;
    justify-content:center;
    align-items:center;
    overflow:hidden;
    padding:0 20rpx;
}
.im-navbar .navbar-box .navbar .navbar-content .middle .title {
    font-size:32rpx;
    font-weight:500;
    white-space:nowrap;
    overflow:hidden;
    text-overflow:ellipsis;
}
.im-navbar .navbar-box .navbar .navbar-content .right {
    flex-shrink:0;
    display:flex;
    align-items:center;
    justify-content:flex-end;
}
.im-navbar .navbar-box .navbar .navbar-content .right .read-all {
    display:flex;
    flex-direction:column;
    align-items:center;
    justify-content:center;
    padding:0 10rpx;
}
.im-navbar .navbar-box .navbar .navbar-content .right .read-all .clear-icon {
    width:28rpx;
    height:28rpx;
    margin-bottom:4rpx;
}
.im-navbar .navbar-box .navbar .navbar-content .right .read-all .clear-text {
    font-size:20rpx;
    color:#666;
    white-space:nowrap;
}
.im-navbar .placeholder {
    width:100%;
    height:0;
}
</style>
