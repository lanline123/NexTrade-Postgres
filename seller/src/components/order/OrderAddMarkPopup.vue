<template>
    <view v-if="modelValue" class="add-mark-mask" catchtouchmove @click="close"></view>
    <view v-if="modelValue" class="add-mark-popup">
        <view class="popup-header">
            <view class="popup-title">添加标记</view>
            <image class="popup-close" :src="closeIcon" mode="aspectFit" @click="close"></image>
        </view>
        <view class="section-title">标记</view>
        <view class="mark-grid">
            <view v-for="item in markOptions" :key="item.value" class="mark-item">
                <tig-checkbox shape="circle" size="18" :checked="mark === item.value" @change="toggleMark(item.value)"></tig-checkbox>
                <view class="mark-flag" :style="{ background: item.color }" @click="toggleMark(item.value)"></view>
            </view>
        </view>
        <view class="section-title with-action">
            <text>备注</text>
            <text class="section-action" @click="remark = ''">清除</text>
        </view>
        <view class="remark-box">
            <textarea
                v-model="remark"
                class="remark-input"
                placeholder="请输入备注"
                placeholder-class="remark-placeholder"
                maxlength="200"
                :show-confirm-bar="false"
                :auto-height="false"
            ></textarea>
            <view class="remark-count">{{ remark.length }}/200</view>
        </view>
        <view class="popup-actions">
            <tig-button2 class="popup-btn cancel" @click="close">取消</tig-button2>
            <tig-button2 theme class="popup-btn submit" @click="submit">提交</tig-button2>
        </view>
    </view>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";
import { staticResource } from "@/utils/index";

const props = withDefaults(defineProps<{ modelValue?: boolean; initialMark?: number; initialRemark?: string }>(), {
    modelValue: false,
    initialMark: 0,
    initialRemark: ""
});
const emit = defineEmits(["update:modelValue", "submit"]);

const closeIcon = staticResource("order/close.svg");
const markOptions = [
    { value: 1, color: "#ff5050" },
    { value: 2, color: "#ffba1f" },
    { value: 3, color: "#2ecf92" },
    { value: 4, color: "#16afff" },
    { value: 5, color: "#792dff" }
];
const mark = ref(props.initialMark);
const remark = ref(props.initialRemark);

watch(
    () => props.modelValue,
    (value) => {
        if (value) {
            mark.value = props.initialMark;
            remark.value = props.initialRemark;
        }
    }
);

const toggleMark = (value: number) => {
    mark.value = mark.value === value ? 0 : value;
};
const close = () => emit("update:modelValue", false);
const submit = () => {
    emit("submit", { mark: mark.value, adminNote: remark.value });
    close();
};
</script>

<style scoped>
.add-mark-mask {
    position:fixed;
    top:0;
    right:0;
    bottom:0;
    left:0;
    background:rgba(0,0,0,.5);
    z-index:2000;
}
.add-mark-popup {
    position:fixed;
    left:0;
    right:0;
    bottom:0;
    z-index:2001;
    background:#fff;
    border-radius:24rpx 24rpx 0 0;
    padding:32rpx 32rpx calc(40rpx + env(safe-area-inset-bottom));
    box-sizing:border-box;
}
.popup-header {
    position:relative;
    display:flex;
    align-items:center;
    justify-content:center;
    height:64rpx;
    margin-bottom:32rpx;
}
.popup-header .popup-title {
    font-size:32rpx;
    font-weight:600;
    color:#000;
}
.popup-header .popup-close {
    position:absolute;
    right:0;
    top:50%;
    transform:translateY(-50%);
    width:34rpx;
    height:34rpx;
}
.section-title {
    font-size:28rpx;
    color:#000;
    margin-bottom:24rpx;
}
.section-title.with-action {
    display:flex;
    justify-content:space-between;
    align-items:center;
}
.section-title .section-action {
    font-size:24rpx;
    color:#999;
    font-weight:400;
    padding:8rpx 0 8rpx 16rpx;
}
.mark-grid {
    display:grid;
    grid-template-columns:repeat(4,1fr);
    row-gap:28rpx;
    -moz-column-gap:16rpx;
    column-gap:16rpx;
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
.remark-box {
    position:relative;
    background:#f7f8fa;
    border-radius:12rpx;
    padding:20rpx 24rpx 44rpx;
    margin-bottom:40rpx;
}
.remark-input {
    width:100%;
    height:200rpx;
    font-size:26rpx;
    color:#333;
    line-height:1.5;
    background:transparent;
}
.remark-placeholder {
    color:#c0c4cc;
    font-size:26rpx;
}
.remark-count {
    position:absolute;
    right:24rpx;
    bottom:16rpx;
    font-size:22rpx;
    color:#999;
}
.popup-actions {
    display:flex;
    gap:24rpx;
}
.popup-btn {
    flex:1;
    width:auto;
    margin:0;
    height:70rpx;
    padding:0;
    border-radius:42rpx;
    border:none;
    font-size:26rpx;
}
.popup-btn:after {
    border:none;
}
.popup-btn.cancel {
    background:#f5f6f8;
    color:#333;
}
.popup-btn.submit {
    background:var(--general);
    color:#fff;
}
</style>
