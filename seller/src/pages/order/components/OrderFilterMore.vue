<template>
    <view v-if="modelValue" class="more-popup">
        <scroll-view scroll-y class="more-popup-scroll">
            <view class="popup-section-title">支付状态</view>
            <view class="grid-list">
                <view v-for="item in payStatusOptions" :key="item.value" :class="['grid-item', { active: selectedPayStatus === item.value }]" @click="togglePayStatus(item.value)">{{ item.label }}</view>
            </view>
            <view class="popup-section-title">支付方式</view>
            <view class="grid-list">
                <view v-for="item in payCodeOptions" :key="item.value" :class="['grid-item', { active: selectedPayCode === item.value }]" @click="togglePayCode(item.value)">{{ item.label }}</view>
            </view>
            <view class="popup-section-title">发货状态</view>
            <view class="grid-list">
                <view v-for="item in shippingStatusOptions" :key="item.value" :class="['grid-item', { active: selectedShippingStatus === item.value }]" @click="toggleShippingStatus(item.value)">{{ item.label }}</view>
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
import { computed, ref, watch } from "vue";

const props = withDefaults(defineProps<{ modelValue?: boolean; payStatus?: number; shippingStatus?: number; payCode?: string }>(), {
    payStatus: -1,
    shippingStatus: -1,
    payCode: ""
});
const emit = defineEmits(["update:modelValue", "confirm", "reset"]);

const payStatusOptions = [
    { label: "未付款", value: 0 },
    { label: "支付中", value: 1 },
    { label: "已付款", value: 2 },
    { label: "退款中", value: 3 },
    { label: "已退款", value: 4 }
];
const payCodeOptions = computed(() => [
    { label: "余额支付", value: "balance" },
    { label: "微信支付", value: "wechat" },
    { label: "支付宝", value: "alipay" },
    { label: "PayPal", value: "paypal" },
    { label: "Apple Pay", value: "applepay" },
    { label: "汇付-微信支付", value: "huifuWechat" },
    { label: "汇付-支付宝", value: "huifuAlipay" },
    { label: "拉卡拉-微信支付", value: "lakalaWechat" },
    { label: "拉卡拉-支付宝", value: "lakalaAlipay" },
    { label: "现金", value: "cash" }
]);
const shippingStatusOptions = computed(() => [
    { label: "待发货", value: 0 },
    { label: "已发货", value: 1 },
    { label: "已收货", value: 2 },
    { label: "配送中", value: 3 },
    { label: "配送失败", value: 4 }
]);
const selectedPayStatus = ref(props.payStatus);
const selectedShippingStatus = ref(props.shippingStatus);
const selectedPayCode = ref(props.payCode);
watch(
    () => [props.payStatus, props.shippingStatus, props.payCode],
    ([payStatus, shippingStatus, payCode]) => {
        selectedPayStatus.value = payStatus as number;
        selectedShippingStatus.value = shippingStatus as number;
        selectedPayCode.value = payCode as string;
    }
);
const togglePayStatus = (value: number) => {
    selectedPayStatus.value = selectedPayStatus.value === value ? -1 : value;
};
const togglePayCode = (value: string) => {
    selectedPayCode.value = selectedPayCode.value === value ? "" : value;
};
const toggleShippingStatus = (value: number) => {
    selectedShippingStatus.value = selectedShippingStatus.value === value ? -1 : value;
};
const close = () => emit("update:modelValue", false);
const onReset = () => {
    selectedPayStatus.value = -1;
    selectedShippingStatus.value = -1;
    selectedPayCode.value = "";
    emit("reset");
    close();
};
const onConfirm = () => {
    emit("confirm", { payStatus: selectedPayStatus.value, shippingStatus: selectedShippingStatus.value, payCode: selectedPayCode.value });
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
    max-height:55vh;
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
