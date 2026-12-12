<template>
    <view class="empty-box-wrap empty-shell-kseller0008" :style="{ minHeight: height, background: background }">
        <up-empty :mode="mode" :text="text" :icon="icon" :width="iconSize" :height="iconSize"></up-empty>
    </view>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ mode?: string; height?: string; background?: string; text?: string; icon?: string; iconSize?: number }>(), {
    mode: "search",
    height: "300rpx",
    background: "#fff",
    text: "暂无数据",
    icon: "",
    iconSize: 120
});
</script>

<style scoped>
.empty-box-wrap {
    display:flex;
    align-items:center;
    justify-content:center;
    box-sizing:border-box;
    padding:40rpx 0;
    overflow:visible;
}
</style>
