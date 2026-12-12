<template>
    <view v-if="page > 1 && modelValue" class="loading-box">
        <view class="bottomLoading">
            <image lazy-load class="loading" :src="staticResource('common/loading.gif')"></image>
        </view>
    </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { staticResource } from "@/utils/index";

const props = withDefaults(defineProps<{ modelValue: boolean; page: number; length: number; color?: string }>(), {
    modelValue: false,
    page: 1,
    length: 0,
    color: ""
});
defineEmits(["update:modelValue"]);
const loadingColor = computed(() => props.color);
</script>

<style scoped>
.loading-box {
    display: flex;
    justify-content: center;
    height: 60rpx;
    align-items: center;
}
.loading-text {
    color: v-bind(loadingColor);
}
</style>
