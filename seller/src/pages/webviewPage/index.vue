
<template>
    <view class="wv-h5">
        <view class="wv-header">
            <view class="wv-back" @click="goBack">
                <view class="wv-back-icon"></view>
            </view>
            <text class="wv-title">{{ title }}</text>
        </view>
        <iframe class="wv-frame" :src="url" frameborder="0"></iframe>
    </view>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";

const url = ref("");
const title = ref("详情");

onLoad((options: any) => {
    if (options && options.url) {
        url.value = decodeURIComponent(options.url);
    }
    if (options && options.title) {
        title.value = decodeURIComponent(options.title);
        uni.setNavigationBarTitle({ title: title.value });
    }
});

const goBack = () => {
    uni.navigateBack({ fail: () => {} });
};

// iframe 内嵌页经 postMessage 请求返回（原产物 source/action 约定照抄）
const onMessage = (event: any) => {
    const data = event?.data;
    if (data && data.source === "tigshop-seller-webview" && data.action === "navigateBack") {
        uni.navigateBack({ fail: () => {} });
    }
};

onMounted(() => {
    window.addEventListener("message", onMessage);
});
onUnmounted(() => {
    window.removeEventListener("message", onMessage);
});
</script>

<style scoped>
.wv-h5 {
    display:flex;
    flex-direction:column;
    height:100vh;
    background:#fff;
}
.wv-header {
    position:relative;
    flex-shrink:0;
    height:44px;
    display:flex;
    align-items:center;
    justify-content:center;
    background:#fff;
    border-bottom:1px solid #f0f0f0;
}
.wv-back {
    position:absolute;
    left:0;
    top:0;
    height:100%;
    display:flex;
    align-items:center;
    padding:0 14px;
}
.wv-back-icon {
    width:11px;
    height:11px;
    border-left:2px solid #333;
    border-bottom:2px solid #333;
    transform:rotate(45deg);
}
.wv-title {
    font-size:16px;
    font-weight:500;
    color:#333;
    max-width:60%;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.wv-frame {
    flex:1;
    width:100%;
    border:0;
    display:block;
}
.service {
    width:100%;
    height:calc(100vh - var(--window-top, 0px) - var(--window-bottom, 0px));
}
</style>
