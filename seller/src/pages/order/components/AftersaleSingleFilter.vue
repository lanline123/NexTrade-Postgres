<template>
    <view v-if="modelValue" class="more-popup">
        <scroll-view scroll-y class="more-popup-scroll">
            <view class="popup-section-title">{{ title }}</view>
            <view class="grid-list">
                <view
                    v-for="item in options"
                    :key="String(item.value)"
                    :class="['grid-item', { active: String(selectedValue) === String(item.value) }]"
                    @click="toggleValue(item.value)"
                >
                    {{ item.label }}
                </view>
            </view>
        </scroll-view>
        <view class="popup-actions">
            <tig-button2 class="popup-btn reset" @click="onReset">重置</tig-button2>
            <tig-button2 theme class="popup-btn confirm" @click="onConfirm">确定</tig-button2>
        </view>
    </view>
    <view v-if="modelValue" class="more-popup-mask" catchtouchmove @click="close"></view>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";

const props = defineProps<{ modelValue?: boolean; title?: string; options?: any[]; value?: any }>();
const emit = defineEmits(["update:modelValue", "confirm", "reset"]);

const selectedValue = ref(props.value);
watch(
    () => props.value,
    (value) => {
        selectedValue.value = value;
    }
);
const toggleValue = (value: any) => {
    selectedValue.value = String(selectedValue.value) === String(value) ? "" : value;
};
const close = () => emit("update:modelValue", false);
const onReset = () => {
    selectedValue.value = "";
    emit("reset");
    close();
};
const onConfirm = () => {
    emit("confirm", { value: selectedValue.value });
    close();
};
</script>

<style scoped>
.more-popup-mask {
    position:fixed;
    top:0;
    right:0;
    bottom:0;
    left:0;
    background:rgba(0,0,0,.4);
    z-index:999;
}
.more-popup {
    position:relative;
    z-index:1000;
    margin-top:-2rpx;
    background:#fff;
    border-radius:0 0 20rpx 20rpx;
    display:flex;
    flex-direction:column;
    max-height:70vh;
    box-sizing:border-box;
    width:100%;
}
.more-popup-scroll {
    flex:1;
    min-height:0;
    width:100%;
    box-sizing:border-box;
    padding:32rpx 32rpx 0;
}
.popup-section-title {
    font-size:28rpx;
    font-weight:600;
    color:#000;
    margin-bottom:20rpx;
}
.grid-list {
    display:grid;
    grid-template-columns:repeat(3,minmax(0,1fr));
    gap:16rpx;
    margin-bottom:24rpx;
    width:100%;
    box-sizing:border-box;
}
.grid-item {
    height:72rpx;
    line-height:72rpx;
    text-align:center;
    font-size:24rpx;
    color:#333;
    background:#f5f6f8;
    border-radius:12rpx;
    border:2rpx solid transparent;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
    box-sizing:border-box;
    min-width:0;
}
.grid-item.active {
    color:var(--general);
    background:#fff;
    border-color:var(--general);
}
.popup-actions {
    display:flex;
    gap:24rpx;
    padding:24rpx 32rpx 40rpx;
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
