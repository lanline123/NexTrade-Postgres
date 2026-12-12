<template>
    <view :class="['tig-navbar', { 'tig-navbar--immersive': immersive }]">
        <view :class="['navbar-box navbar-shell-kseller0002', { 'border-bottom': borderBottom }]" :style="`background: ${background};`">
            <view class="navbar">
                <view class="navbar-content navbar-inner-kseller0003">
                    <view class="left">
                        <slot v-if="showLeft" name="left">
                            <view class="iconfont icon-houtui" @click="onBack"></view>
                        </slot>
                    </view>
                    <view class="middle">
                        <slot name="title">
                            <view class="title line1" :style="`color: ${color};`">{{ $t(title) }}</view>
                        </slot>
                    </view>
                    <view class="right">
                        <slot name="right"></slot>
                    </view>
                </view>
            </view>
        </view>
        <view class="placeholder"></view>
    </view>
</template>

<script setup lang="ts">
const props = withDefaults(
    defineProps<{
        title?: string;
        background?: string;
        showLeft?: boolean;
        customBack?: boolean;
        borderBottom?: boolean;
        color?: string;
        immersive?: boolean;
    }>(),
    { title: "", background: "#fff", showLeft: true, customBack: false, borderBottom: false, color: "#000", immersive: false }
);
const emit = defineEmits(["back"]);

let backing = false;
const onBack = () => {
    if (backing) return;
    backing = true;
    setTimeout(() => {
        backing = false;
    }, 400);
    getCurrentPages();
    if (props.customBack) emit("back");
    else history.back();
};
</script>

<style scoped>
.tig-navbar .navbar-box {
    position:fixed;
    left:0;
    top:0;
    width:100%;
    height:var(--nav-height);
    z-index:200;
    background-color:#fff;
}
.tig-navbar .navbar-box.border-bottom {
    border-bottom:1px solid #f0f1f2;
}
.tig-navbar .navbar-box .navbar {
    position:relative;
    height:100%;
}
.tig-navbar .navbar-box .navbar .navbar-content {
    position:absolute;
    height:100rpx;
    bottom:0;
    left:0;
    display:flex;
    align-items:center;
    width:100%;
}
.tig-navbar .navbar-box .navbar .navbar-content .left {
    width:100rpx;
    height:100%;
    display:flex;
    justify-content:center;
    align-items:center;
}
.tig-navbar .navbar-box .navbar .navbar-content .left .icon-houtui {
    font-size:40rpx;
}
.tig-navbar .navbar-box .navbar .navbar-content .middle {
    flex:1;
    display:flex;
    justify-content:center;
    align-items:center;
    color:#000;
    overflow:hidden;
}
.tig-navbar .navbar-box .navbar .navbar-content .middle .title {
    font-size:32rpx;
}
.tig-navbar .navbar-box .navbar .navbar-content .right {
    padding-right:16rpx;
    width:100rpx;
}
.placeholder {
    width:100%;
    height:0;
    padding-top:var(--nav-height);
}
.tig-navbar--immersive .placeholder {
    padding-top:0;
}
</style>
