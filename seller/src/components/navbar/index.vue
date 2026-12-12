<template>
    <view class="navbar-box nav-content-kseller0005" :style="{ position: fixed ? 'fixed' : 'static', background: background }">
        <view v-if="needStatusBar" class="status-bar" :style="{ paddingTop: statusBarTop + 'px' }"></view>
        <view v-if="needStatusBar" class="navbar flex" :style="{ height: navbarHeightValue + 'px', paddingRight: menuButtonWidth + 'px' }">
            <slot></slot>
        </view>
        <view v-else class="navbar flex" :style="{ height: navbarHeightValue + 'px' }">
            <slot></slot>
        </view>
    </view>
    <view v-if="fixed && placeholder" class="placeholder" :style="{ paddingTop: `calc(${needStatusBar ? statusBarTop : 0}px + ${navbarHeightValue}px)` }"></view>
</template>

<script setup lang="ts">
import { computed, onMounted } from "vue";
import { useConfigStore } from "@/store/config";

// 共享小件定性：原产物 index.DujdqpvW.js（__name "index"），order/product/marketing/message 页共用的导航栏壳
const props = withDefaults(
    defineProps<{
        height?: number | string;
        fixed?: boolean;
        background?: string;
        placeholder?: boolean;
        needStatusBar?: boolean;
    }>(),
    { height: 45, fixed: false, background: "transparent", placeholder: true, needStatusBar: true }
);

const configStore = useConfigStore();
const statusBarTop = computed(() => (configStore.menuButtonInfo.top ? configStore.menuButtonInfo.top - 2 : configStore.safeAreaInsets.top));
const navbarHeightValue = computed(() => {
    // 原产物高度换算（主包 qE）：数字直用、rpx/upx 字符串走 upx2px、其余 parseInt
    let height =
        typeof props.height === "number" && !isNaN(props.height)
            ? Number(props.height)
            : typeof props.height === "string" && /(rpx|upx)$/.test(props.height)
              ? Number(uni.upx2px(parseInt(props.height)))
              : parseInt(String(props.height));
    if (configStore.menuButtonInfo.top) height = configStore.menuButtonInfo.height + 4;
    return height;
});
const menuButtonWidth = computed(() => (configStore.menuButtonInfo.width ? configStore.menuButtonInfo.width + 5 : 0));

onMounted(() => {
    configStore.getMenuButtonInfo();
    configStore.getWindowInfo();
});

defineExpose({ navbarHeight: navbarHeightValue });
</script>

<style scoped>
.placeholder {
    width: 100%;
    height: 0;
}
.navbar-box {
    top: 0;
    z-index: 999000;
    width: 100%;
}
.navbar-box .status-bar {
    width: 100%;
    height: 0;
}
.navbar-box .navbar {
    width: 100%;
    align-items: center;
    justify-content: center;
}
</style>
