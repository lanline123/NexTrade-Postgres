<template>
    <view v-if="modelValue" class="mark-popup">
        <view class="popup-section-title">标记</view>
        <view class="mark-grid">
            <view v-for="item in markOptions" :key="item.value" class="mark-item">
                <tig-checkbox shape="circle" size="18" :checked="selectedMark === item.value" @change="toggleMark(item.value)"></tig-checkbox>
                <view class="mark-flag" :style="{ background: item.color }" @click="toggleMark(item.value)"></view>
            </view>
        </view>
        <view class="popup-actions">
            <tig-button2 class="popup-btn reset" @click="onReset">重置</tig-button2>
            <tig-button2 theme class="popup-btn confirm" @click="onConfirm">确定</tig-button2>
        </view>
    </view>
    <view v-if="modelValue" class="mark-popup-mask" catchtouchmove @click="close"></view>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";

const props = withDefaults(defineProps<{ modelValue?: boolean; mark?: number }>(), { mark: -1 });
const emit = defineEmits(["update:modelValue", "confirm", "reset"]);

const markOptions = [
    { value: 1, color: "#ff5050" },
    { value: 2, color: "#ffba1f" },
    { value: 3, color: "#2ecf92" },
    { value: 4, color: "#16afff" },
    { value: 5, color: "#792dff" }
];
const selectedMark = ref(props.mark);
watch(
    () => props.mark,
    (value) => {
        selectedMark.value = value;
    }
);
const toggleMark = (value: number) => {
    selectedMark.value = selectedMark.value === value ? -1 : value;
};
const close = () => emit("update:modelValue", false);
const onReset = () => {
    selectedMark.value = -1;
    emit("reset");
    close();
};
const onConfirm = () => {
    emit("confirm", { mark: selectedMark.value });
    close();
};
</script>

<style scoped>
.mark-popup-mask {
    position:fixed;
    top:0;
    right:0;
    bottom:0;
    left:0;
    background:rgba(0,0,0,.4);
    z-index:999;
}
.mark-popup {
    position:relative;
    z-index:1000;
    margin-top:-2rpx;
    background:#fff;
    padding:32rpx 32rpx 40rpx;
    border-radius:0 0 20rpx 20rpx;
}
.popup-section-title {
    font-size:28rpx;
    color:#000;
    margin-bottom:24rpx;
}
.mark-grid {
    display:grid;
    grid-template-columns:repeat(4,1fr);
    row-gap:32rpx;
    -moz-column-gap:20rpx;
    column-gap:20rpx;
    margin-bottom:32rpx;
}
.mark-item {
    display:flex;
    align-items:center;
    gap:8rpx;
}
.mark-flag {
    width:30rpx;
    height:40rpx;
    -webkit-clip-path:polygon(0 0,100% 0,100% 100%,50% 80%,0 100%);
    clip-path:polygon(0 0,100% 0,100% 100%,50% 80%,0 100%);
}
.popup-actions {
    display:flex;
    gap:24rpx;
}
.popup-btn {
    flex:1;
    width:auto;
    margin:0;
    height:80rpx;
    padding:0;
    border-radius:40rpx;
    border:none;
    font-size:28rpx;
}
.popup-btn:after {
    border:none;
}
.popup-btn.reset {
    background:#f0f1f3;
    color:#333;
}
.popup-btn.confirm {
    background:var(--general);
    color:#fff;
}
</style>
