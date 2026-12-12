<template>
    <view class="tabbar-box">
        <view class="tabbar-container tabbar-inner-kseller0004">
            <view class="tabbar">
                <view v-for="(item, index) in tabbarStore.tabbarList" :key="index" class="tabbar-item" @click="onTabClick(item, index)">
                    <view
                        :class="[
                            'tabbar-icon',
                            { 'tabbar-icon--animated': tabbarStore.tabbarEnableAnimation, 'tabbar-icon--active': tabbarStore.currentActiveValue === index }
                        ]"
                    >
                        <view class="icon-wrapper">
                            <image v-show="tabbarStore.currentActiveValue === index" class="tabbar-icon-img" :src="item.activeImage"></image>
                            <image v-show="tabbarStore.currentActiveValue !== index" class="tabbar-icon-img" :src="item.image"></image>
                        </view>
                    </view>
                    <view :class="['tabbar-text', { active: tabbarStore.currentActiveValue === index }]">{{ $t(item.text) }}</view>
                </view>
            </view>
        </view>
        <view class="placeholder"></view>
    </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useTabbarStore, TabbarItem } from "@/store/tabbar";
import { formatLink } from "@/utils/index";

const props = withDefaults(defineProps<{ backgroundColor?: string; color?: string; activeColor?: string }>(), {
    backgroundColor: "#fff",
    color: "#888",
    activeColor: "#3D5EFE"
});

const tabbarStore = useTabbarStore();
const containerBackground = computed(() => tabbarStore.tabbarBackground || props.backgroundColor);
const containerRadius = computed(() => tabbarStore.tabbarRadius);
const useCustomIconColor = computed(() => tabbarStore.tabbarIconColorType === 2);
const textColor = computed(() => (useCustomIconColor.value && tabbarStore.tabbarUnselectedTextColor ? tabbarStore.tabbarUnselectedTextColor : props.color));
const activeTextColor = computed(() => (useCustomIconColor.value && tabbarStore.tabbarSelectedTextColor ? tabbarStore.tabbarSelectedTextColor : props.activeColor));

const onTabClick = (item: TabbarItem, index: number) => {
    if (tabbarStore.currentActiveValue !== index && item.link) {
        uni.switchTab({ url: formatLink(item.link) });
    }
};
</script>

<style scoped>
.placeholder {
    width: 100%;
    height: 0;
    padding-bottom: var(--tabbar-height);
}
.tabbar-container {
    background-color: v-bind(containerBackground);
    border-radius: v-bind(containerRadius);
    border-top: 1rpx solid #f0f0f0;
    z-index: 98;
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    box-sizing: border-box;
    height: var(--tabbar-height);
    padding-bottom: var(--safe-bottom);
}
.tabbar-container .tabbar {
    display: flex;
    align-items: center;
    box-sizing: border-box;
    height: 100%;
}
.tabbar-container .tabbar .tabbar-item {
    color: v-bind(textColor);
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    height: inherit;
    padding: 20rpx 0;
}
.tabbar-container .tabbar .tabbar-item .tabbar-icon {
    display: flex;
    align-items: center;
    justify-content: center;
}
.tabbar-container .tabbar .tabbar-item .tabbar-icon .icon-wrapper {
    position: relative;
    display: inline-flex;
}
.tabbar-container .tabbar .tabbar-item .tabbar-icon .tabbar-icon-img {
    height: 42rpx;
    width: 42rpx;
}
.tabbar-container .tabbar .tabbar-item .tabbar-icon.tabbar-icon--animated.tabbar-icon--active .tabbar-icon-img {
    animation: tabbar-icon-scale 0.26s ease-out;
    transform-origin: center center;
}
.tabbar-container .tabbar .tabbar-item .tabbar-icon .cart-badge {
    position: absolute;
    top: -10rpx;
    right: -20rpx;
    min-width: 28rpx;
    height: 28rpx;
    line-height: 28rpx;
    padding: 0 6rpx;
    background-color: #ea3c2d;
    color: #fff;
    font-size: 18rpx;
    border-radius: 28rpx;
    text-align: center;
    white-space: nowrap;
    box-sizing: border-box;
}
.tabbar-container .tabbar .tabbar-item .tabbar-text {
    padding-top: 5rpx;
    font-size: 24rpx;
    display: flex;
    align-items: center;
    justify-content: center;
}
.tabbar-container .tabbar .tabbar-item .tabbar-text.active {
    color: v-bind(activeTextColor);
}
@keyframes tabbar-icon-scale {
    0% {
        transform: scale(0.8);
    }
    60% {
        transform: scale(1.15);
    }
    to {
        transform: scale(1);
    }
}
</style>
