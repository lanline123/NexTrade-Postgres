<template>
    <view v-if="modelValue" class="handle-mask" catchtouchmove @click="close"></view>
    <view v-if="modelValue" class="handle-popup">
        <view class="popup-header">
            <view class="popup-title">{{ title }}</view>
            <image class="popup-close" :src="closeIcon" mode="aspectFit" @click="close"></image>
        </view>
        <template v-if="mode === 'agree'">
            <view class="field">
                <view class="field-label">退款金额</view>
                <view class="field-input-row">
                    <text class="field-prefix">{{ dollarSign }}</text>
                    <input v-model="refundAmount" class="field-input" type="digit" placeholder="请输入退款金额" placeholder-class="field-placeholder" />
                </view>
                <view class="field-extra"> 最大可退款金额 {{ dollarSign }}{{ maxRefundAmount }}</view>
            </view>
            <view v-if="aftersaleType === 1" class="field">
                <view class="field-label">退货地址</view>
                <view class="field-textarea-box">
                    <textarea v-model="returnAddress" class="field-textarea" placeholder="请输入退货地址" placeholder-class="field-placeholder" maxlength="200" :show-confirm-bar="false" :auto-height="false"></textarea>
                </view>
            </view>
        </template>
        <view v-else class="field">
            <view class="field-label">拒绝说明</view>
            <view class="field-textarea-box">
                <textarea v-model="reply" class="field-textarea" placeholder="请输入拒绝说明" placeholder-class="field-placeholder" maxlength="200" :show-confirm-bar="false" :auto-height="false"></textarea>
                <view class="field-count">{{ reply.length }}/200</view>
            </view>
            <view v-if="refuseReasons && refuseReasons.length" class="reason-tags">
                <view v-for="(reason, index) in refuseReasons" :key="index" class="reason-tag" @click="reply = reason">{{ reason }}</view>
            </view>
        </view>
        <view class="popup-actions">
            <tig-button2 class="popup-btn cancel" @click="close">取消</tig-button2>
            <tig-button2 theme class="popup-btn submit" :loading="submitting" @click="submit">确认</tig-button2>
        </view>
    </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useConfigStore } from "@/store/config";
import { staticResource } from "@/utils/index";

const props = withDefaults(
    defineProps<{
        modelValue?: boolean;
        mode?: string;
        aftersaleType?: number;
        suggestRefundAmount?: number | string;
        defaultReturnAddress?: string;
        refuseReasons?: string[];
        submitting?: boolean;
    }>(),
    { aftersaleType: 0, defaultReturnAddress: "", refuseReasons: () => [], submitting: false }
);
const emit = defineEmits(["update:modelValue", "submit"]);

const closeIcon = staticResource("order/close.svg");
const configStore = useConfigStore();
const dollarSign = computed(() => configStore.dollarSign || "¥");
const refundAmount = ref("");
const returnAddress = ref("");
const reply = ref("");
const title = computed(() =>
    props.mode === "agree" ? (props.aftersaleType === 1 ? "同意退货退款" : "同意仅退款") : props.aftersaleType === 1 ? "拒绝退款" : "拒绝仅退款"
);
const maxRefundAmount = computed(() => {
    const amount = Number(props.suggestRefundAmount);
    return Number.isFinite(amount) ? amount.toFixed(2) : "0.00";
});

watch(
    () => props.modelValue,
    (value) => {
        if (value) {
            const amount = Number(props.suggestRefundAmount);
            refundAmount.value = Number.isFinite(amount) && amount > 0 ? String(amount) : "";
            returnAddress.value = props.defaultReturnAddress?.trim() || "";
            reply.value = "";
        }
    }
);

const close = () => emit("update:modelValue", false);
const submit = () => {
    if (props.mode === "agree") {
        const amount = Number(refundAmount.value);
        if (!refundAmount.value || Number.isNaN(amount) || amount <= 0) {
            uni.showToast({ title: "请输入正确的退款金额", icon: "none" });
            return;
        }
        const max = Number(props.suggestRefundAmount);
        if (Number.isFinite(max) && amount > max) {
            uni.showToast({ title: "退款金额不能大于最大可退款金额", icon: "none" });
            return;
        }
        if (props.aftersaleType === 1 && !returnAddress.value.trim()) {
            uni.showToast({ title: "请输入退货地址", icon: "none" });
            return;
        }
        emit("submit", { refundAmount: refundAmount.value, returnAddress: returnAddress.value.trim() });
        return;
    }
    if (reply.value.trim()) {
        emit("submit", { reply: reply.value.trim() });
    } else {
        uni.showToast({ title: "请输入拒绝说明", icon: "none" });
    }
};
</script>

<style scoped>
.handle-mask {
    position:fixed;
    top:0;
    right:0;
    bottom:0;
    left:0;
    background:rgba(0,0,0,.5);
    z-index:2000;
}
.handle-popup {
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
.field {
    margin-bottom:32rpx;
}
.field-label {
    font-size:28rpx;
    color:#000;
    margin-bottom:20rpx;
}
.field-input-row {
    display:flex;
    align-items:center;
    background:#f7f8fa;
    border-radius:12rpx;
    padding:0 24rpx;
    height:88rpx;
}
.field-input-row .field-prefix {
    font-size:30rpx;
    color:#1d2129;
    margin-right:8rpx;
}
.field-input-row .field-input {
    flex:1;
    font-size:30rpx;
    color:#1d2129;
    height:88rpx;
}
.field-extra {
    margin-top:12rpx;
    font-size:22rpx;
    color:#86909c;
}
.field-textarea-box {
    position:relative;
    background:#f7f8fa;
    border-radius:12rpx;
    padding:20rpx 24rpx 44rpx;
}
.field-textarea {
    width:100%;
    height:180rpx;
    font-size:26rpx;
    color:#333;
    line-height:1.5;
    background:transparent;
}
.field-placeholder {
    color:#c0c4cc;
    font-size:26rpx;
}
.field-count {
    position:absolute;
    right:24rpx;
    bottom:16rpx;
    font-size:22rpx;
    color:#999;
}
.reason-tags {
    display:flex;
    flex-wrap:wrap;
    gap:16rpx;
    margin-top:20rpx;
}
.reason-tag {
    padding:10rpx 24rpx;
    background:#f2f3f5;
    border-radius:28rpx;
    font-size:24rpx;
    color:#4e5969;
}
.popup-actions {
    display:flex;
    gap:24rpx;
    margin-top:8rpx;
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
