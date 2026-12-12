<template>
    <view v-if="modelValue" class="field-mask" catchtouchmove @click="close"></view>
    <view v-if="modelValue" class="field-popup">
        <view class="popup-header">
            <view class="popup-title">{{ title }}</view>
            <image class="popup-close" :src="closeIcon" mode="aspectFit" @click="close"></image>
        </view>
        <view class="input-box">
            <input
                v-if="!textarea"
                v-model="value"
                class="field-input"
                :placeholder="placeholder"
                :maxlength="maxlength"
                :focus="modelValue"
                :cursor-spacing="20"
                confirm-type="done"
            />
            <textarea
                v-else
                v-model="value"
                class="field-input textarea"
                :placeholder="placeholder"
                :maxlength="maxlength"
                :focus="modelValue"
                :cursor-spacing="20"
                :show-confirm-bar="false"
            ></textarea>
        </view>
        <view class="popup-actions">
            <tig-button2 class="popup-btn cancel" @click="close">取消</tig-button2>
            <tig-button2 theme class="popup-btn submit" :loading="submitting" @click="onSubmit">确定</tig-button2>
        </view>
    </view>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";
import { staticResource } from "@/utils/index";

const props = withDefaults(
    defineProps<{
        modelValue?: boolean;
        title?: string;
        placeholder?: string;
        defaultValue?: string;
        submitting?: boolean;
        maxlength?: number;
        textarea?: boolean;
    }>(),
    { placeholder: "请输入", defaultValue: "", submitting: false, maxlength: 100, textarea: false }
);
const emit = defineEmits(["update:modelValue", "submit"]);

const closeIcon = staticResource("order/close.svg");
const value = ref("");
watch(
    () => props.modelValue,
    (visible) => {
        if (visible) value.value = props.defaultValue || "";
    }
);

const close = () => emit("update:modelValue", false);
const onSubmit = () => {
    const text = (value.value || "").trim();
    if (text) emit("submit", text);
    else uni.showToast({ title: "内容不能为空", icon: "none" });
};
</script>

<style scoped>
.field-mask {
    position:fixed;
    top:0;
    right:0;
    bottom:0;
    left:0;
    background:rgba(0,0,0,.5);
    z-index:2010;
}
.field-popup {
    position:fixed;
    left:0;
    right:0;
    bottom:0;
    z-index:2011;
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
    margin-bottom:24rpx;
}
.popup-header .popup-title {
    font-size:30rpx;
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
.input-box {
    background:#f7f8fa;
    border-radius:12rpx;
    padding:20rpx 24rpx;
    margin-bottom:40rpx;
}
.field-input {
    width:100%;
    font-size:26rpx;
    color:#333;
    background:transparent;
}
.field-input.textarea {
    height:160rpx;
    line-height:1.5;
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
