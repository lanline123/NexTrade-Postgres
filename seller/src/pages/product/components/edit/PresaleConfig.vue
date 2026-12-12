<template>
    <view class="presale">
        <template v-if="state.saleMode === 2">
            <FormRow label="定金方式" column>
                <view class="ps-radio-col">
                    <view :class="['ps-radio', { active: state.depositType === 1, disabled: locked }]" @click="setDepositType(1)">
                        <text class="ps-dot"></text>
                        <text class="ps-radio-label">按比例</text>
                    </view>
                    <view v-if="state.depositType === 1" class="ps-inline">
                        <text class="ps-text">按</text>
                        <tig-input
                            v-model="state.depositRatio"
                            number-mode="integer"
                            :min="1"
                            :max="99"
                            input-align="center"
                            placeholder="1-99"
                            :disabled="locked"
                            :custom-style="{ flex: 'none', width: '140rpx' }"
                            @blur="checkDepositRatio()"
                        ></tig-input>
                        <text class="ps-text">% 收取定金</text>
                    </view>
                    <view v-if="state.depositType === 1" class="ps-check">
                        <tig-checkbox shape="square" size="18" :checked="state.isRoundDown === 1" @change="toggleRoundDown"></tig-checkbox>
                        <text class="ps-text" @click="toggleRoundDown">向下取整数</text>
                    </view>
                    <view :class="['ps-radio', { active: state.depositType === 2, disabled: locked }]" @click="setDepositType(2)">
                        <text class="ps-dot"></text>
                        <text class="ps-radio-label">按固定金额</text>
                    </view>
                    <view v-if="state.depositType === 2" class="ps-inline">
                        <tig-input
                            v-model="state.depositFixedAmount"
                            number-mode="decimal"
                            :min="0"
                            input-align="center"
                            placeholder="金额"
                            :disabled="locked"
                            :custom-style="{ flex: 'none', width: '180rpx' }"
                            @blur="checkDepositAmount()"
                        ></tig-input>
                        <text class="ps-text">元收取定金</text>
                    </view>
                </view>
            </FormRow>
            <FormRow label="尾款支付" column>
                <view class="ps-radio-col">
                    <view :class="['ps-radio', { active: state.finalPaymentType === 1, disabled: locked }]" @click="setFinalPaymentType(1)">
                        <text class="ps-dot"></text>
                        <text class="ps-radio-label">相对时间</text>
                    </view>
                    <view v-if="state.finalPaymentType === 1" class="ps-inline ps-wrap">
                        <text class="ps-text">付定金后</text>
                        <tig-input
                            v-model="state.finalPaymentRelativeDays"
                            number-mode="integer"
                            :min="0"
                            input-align="center"
                            :disabled="locked"
                            :custom-style="smallInputStyle"
                            @blur="checkFinalPayment()"
                        ></tig-input>
                        <text class="ps-text">天开始，限</text>
                        <tig-input
                            v-model="state.finalPaymentDurationDays"
                            number-mode="integer"
                            :min="0"
                            input-align="center"
                            :disabled="locked"
                            :custom-style="smallInputStyle"
                            @blur="checkFinalPayment()"
                        ></tig-input>
                        <text class="ps-text">天</text>
                        <tig-input
                            v-model="state.finalPaymentDurationHours"
                            number-mode="integer"
                            :min="0"
                            :max="23"
                            input-align="center"
                            :disabled="locked"
                            :custom-style="smallInputStyle"
                            @blur="checkFinalPayment()"
                        ></tig-input>
                        <text class="ps-text">时内付清</text>
                    </view>
                    <view :class="['ps-radio', { active: state.finalPaymentType === 2, disabled: locked }]" @click="setFinalPaymentType(2)">
                        <text class="ps-dot"></text>
                        <text class="ps-radio-label">固定时间</text>
                    </view>
                    <template v-if="state.finalPaymentType === 2">
                        <view :class="['ps-date-row', { disabled: locked }]" @click="openPicker('finalStart')">
                            <text class="ps-text">开始</text>
                            <text :class="['ps-date', { ph: !state.finalPaymentStartTime }]">{{ state.finalPaymentStartTime || "请选择" }}</text>
                        </view>
                        <view :class="['ps-date-row', { disabled: locked }]" @click="openPicker('finalEnd')">
                            <text class="ps-text">结束</text>
                            <text :class="['ps-date', { ph: !state.finalPaymentEndTime }]">{{ state.finalPaymentEndTime || "请选择" }}</text>
                        </view>
                    </template>
                </view>
            </FormRow>
        </template>
        <FormRow label="发货时间" column no-border>
            <view class="ps-radio-col">
                <view :class="['ps-radio', { active: state.deliveryType === 1, disabled: locked }]" @click="setDeliveryType(1)">
                    <text class="ps-dot"></text>
                    <text class="ps-radio-label">相对时间</text>
                </view>
                <view v-if="state.deliveryType === 1" class="ps-inline ps-wrap">
                    <text class="ps-text">付全款后</text>
                    <tig-input
                        v-model="state.deliveryRelativeDays"
                        number-mode="integer"
                        :min="0"
                        input-align="center"
                        :disabled="locked"
                        :custom-style="smallInputStyle"
                        @blur="checkDelivery()"
                    ></tig-input>
                    <text class="ps-text">天</text>
                    <tig-input
                        v-model="state.deliveryRelativeHours"
                        number-mode="integer"
                        :min="0"
                        :max="23"
                        input-align="center"
                        :disabled="locked"
                        :custom-style="smallInputStyle"
                        @blur="checkDelivery()"
                    ></tig-input>
                    <text class="ps-text">时后发货</text>
                </view>
                <view :class="['ps-radio', { active: state.deliveryType === 2, disabled: locked }]" @click="setDeliveryType(2)">
                    <text class="ps-dot"></text>
                    <text class="ps-radio-label">指定日期</text>
                </view>
                <view v-if="state.deliveryType === 2" :class="['ps-date-row', { disabled: locked }]" @click="openPicker('delivery')">
                    <text class="ps-text">发货日期</text>
                    <text :class="['ps-date', { ph: !state.deliveryDate }]">{{ state.deliveryDate || "请选择" }}</text>
                </view>
            </view>
        </FormRow>
        <u-datetime-picker
            v-model="pickerValue"
            :show="pickerVisible"
            :mode="pickerMode"
            cancel-text="取消"
            confirm-text="确定"
            @confirm="onPickerConfirm"
            @cancel="pickerVisible = false"
            @close="pickerVisible = false"
        ></u-datetime-picker>
    </view>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from "vue";
import FormRow from "./FormRow.vue";
import { useExamine } from "./examine";

const props = withDefaults(
    defineProps<{ modelValue?: Record<string, any>; productList?: any[]; disabled?: boolean }>(),
    { modelValue: () => ({ saleMode: 1, deliveryType: 1 }), productList: () => [], disabled: false }
);
const emit = defineEmits(["update:modelValue"]);

const { isExamine } = useExamine();
const locked = computed(() => props.disabled || isExamine.value);
const smallInputStyle = { flex: "none", width: "110rpx" };
const state = reactive<any>(Object.assign({ saleMode: 1, deliveryType: 1 }, props.modelValue));
const minSkuPrice = computed(() => {
    const prices = (props.productList || []).map((item) => Number(item.skuPrice || 0)).filter((price) => price > 0);
    return prices.length > 0 ? Math.min(...prices) : 0;
});

let syncingFromProps = false;
watch(
    () => props.modelValue,
    (value) => {
        if (!value) return;
        syncingFromProps = true;
        Object.assign(state, value);
        nextTick(() => {
            syncingFromProps = false;
        });
    },
    { deep: true }
);
watch(
    state,
    () => {
        if (!syncingFromProps) emit("update:modelValue", { ...state });
    },
    { deep: true }
);

const setDepositType = (type: number) => {
    if (locked.value) return;
    state.depositType = type;
    if (type === 1) state.depositFixedAmount = undefined;
    else {
        state.depositRatio = undefined;
        state.isRoundDown = undefined;
    }
};
const toggleRoundDown = () => {
    if (!locked.value) state.isRoundDown = state.isRoundDown === 1 ? 0 : 1;
};
const setFinalPaymentType = (type: number) => {
    if (locked.value) return;
    state.finalPaymentType = type;
    if (type === 1) {
        state.finalPaymentStartTime = undefined;
        state.finalPaymentEndTime = undefined;
    } else {
        state.finalPaymentRelativeDays = undefined;
        state.finalPaymentDurationDays = undefined;
        state.finalPaymentDurationHours = undefined;
    }
};
const setDeliveryType = (type: number) => {
    if (locked.value) return;
    state.deliveryType = type;
    if (type === 1) state.deliveryDate = undefined;
    else {
        state.deliveryRelativeDays = undefined;
        state.deliveryRelativeHours = undefined;
    }
};

const pickerVisible = ref(false);
const pickerValue = ref(Date.now());
const pickerMode = ref("datetime");
const pickerTarget = ref("delivery");
const pad = (value: number) => String(value).padStart(2, "0");
const formatDatetime = (timestamp: number) => {
    const date = new Date(timestamp);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
const openPicker = (target: string) => {
    if (locked.value) return;
    pickerTarget.value = target;
    pickerMode.value = target === "delivery" ? "date" : "datetime";
    pickerValue.value = Date.now();
    pickerVisible.value = true;
};
const onPickerConfirm = (event: any) => {
    if (pickerTarget.value === "delivery") {
        state.deliveryDate = formatDate(event.value);
        pickerVisible.value = false;
        checkDelivery();
        return;
    }
    if (pickerTarget.value === "finalStart") state.finalPaymentStartTime = formatDatetime(event.value);
    else state.finalPaymentEndTime = formatDatetime(event.value);
    pickerVisible.value = false;
    checkFinalPayment();
};

const isEmpty = (value: any) => value == null || value === "";
const toastLater = (title: string) => {
    setTimeout(() => uni.showToast({ title, icon: "none" }), 80);
};
const depositRatioError = (value: any) => {
    if (isEmpty(value)) return "请输入定金比例";
    const number = Number(value);
    if (isNaN(number)) return "请输入有效的定金比例";
    if (number === 0) return "定金比例不能为0";
    if (number < 1 || number > 99) return "定金比例必须在1-99%之间";
    return Number.isInteger(number) ? "" : "定金比例必须是整数，不能输入小数点";
};
const depositAmountError = (value: any) => {
    if (isEmpty(value)) return "请输入定金金额";
    const number = Number(value);
    if (isNaN(number)) return "请输入有效的定金金额";
    if (number === 0) return "定金金额不能为0";
    if (number < 0) return "定金金额必须大于0";
    return minSkuPrice.value > 0 && number >= minSkuPrice.value ? "定金金额必须小于商品最低售价" : "";
};
const finalPaymentError = () => {
    if (state.finalPaymentType === 1) {
        const relativeDays = state.finalPaymentRelativeDays;
        if (isEmpty(relativeDays) || (typeof relativeDays === "number" && (isNaN(relativeDays) || relativeDays < 0))) return "请输入支付时间";
        const durationDays = state.finalPaymentDurationDays;
        if (isEmpty(durationDays) || (typeof durationDays === "number" && (isNaN(durationDays) || durationDays < 0)))
            return "请设置支付期限天数";
        const durationHours = state.finalPaymentDurationHours;
        if (Number(durationDays) === 0) {
            if (isEmpty(durationHours)) return "请设置支付期限小时数";
            const hours = Number(durationHours);
            if (isNaN(hours) || hours < 1) return "支付期限小时数至少为1";
        } else {
            if (isEmpty(durationHours)) return "请设置支付期限小时数";
            const hours = Number(durationHours);
            if (isNaN(hours) || hours < 0) return "支付期限小时数不能小于0";
        }
        return "";
    }
    if (state.finalPaymentType === 2) return state.finalPaymentStartTime && state.finalPaymentEndTime ? "" : "请选择尾款支付时间";
    return "请选择尾款支付时间方式";
};
const deliveryError = () => {
    if (state.deliveryType === 1) {
        if (isEmpty(state.deliveryRelativeDays) || (typeof state.deliveryRelativeDays === "number" && isNaN(state.deliveryRelativeDays)))
            return "请输入天数";
        if (isEmpty(state.deliveryRelativeHours) || (typeof state.deliveryRelativeHours === "number" && isNaN(state.deliveryRelativeHours)))
            return "请输入小时数";
        return "";
    }
    if (state.deliveryType === 2) {
        if (!state.deliveryDate) return "请选择发货日期";
        if (state.saleMode === 2 && state.finalPaymentType === 2 && state.finalPaymentStartTime) {
            const startDate = String(state.finalPaymentStartTime).split(" ")[0];
            if (state.deliveryDate < startDate) return "发货时间不能比固定开始时间早";
        }
        return "";
    }
    return "";
};

const checkDepositRatio = (value?: any) => {
    if (locked.value || state.saleMode !== 2) return;
    const error = depositRatioError(value !== undefined ? value : state.depositRatio);
    if (error) toastLater(error);
};
const checkDepositAmount = (value?: any) => {
    if (locked.value || state.saleMode !== 2) return;
    const error = depositAmountError(value !== undefined ? value : state.depositFixedAmount);
    if (error) toastLater(error);
};
const checkFinalPayment = () => {
    if (locked.value || state.saleMode !== 2) return;
    const error = finalPaymentError();
    if (error) toastLater(error);
};
const checkDelivery = () => {
    if (locked.value) return;
    const error = deliveryError();
    if (error) toastLater(error);
};

const validate = () => {
    if (state.saleMode === 2) {
        const depositError =
            state.depositType === 1
                ? depositRatioError(state.depositRatio)
                : state.depositType === 2
                  ? depositAmountError(state.depositFixedAmount)
                  : "请选择定金收取方式";
        if (depositError) {
            toastLater(depositError);
            return false;
        }
        const finalError = finalPaymentError();
        if (finalError) {
            toastLater(finalError);
            return false;
        }
    }
    const error = deliveryError();
    if (error) {
        toastLater(error);
        return false;
    }
    return true;
};
defineExpose({ validate });
</script>

<style scoped>
.ps-radio-col {
    display:flex;
    flex-direction:column;
    gap:16rpx;
    width:100%;
}
.ps-radio {
    display:flex;
    align-items:center;
}
.ps-radio.disabled {
    opacity:.5;
    pointer-events:none;
}
.ps-dot {
    position:relative;
    width:32rpx;
    height:32rpx;
    margin-right:14rpx;
    border:2rpx solid #c9cdd4;
    border-radius:50%;
}
.ps-radio.active .ps-dot {
    border-color:var(--general);
}
.ps-radio.active .ps-dot:after {
    content:"";
    position:absolute;
    top:50%;
    left:50%;
    width:16rpx;
    height:16rpx;
    background-color:var(--general);
    border-radius:50%;
    transform:translate(-50%,-50%);
}
.ps-radio-label {
    font-size:28rpx;
    color:#1d2129;
}
.ps-inline {
    display:flex;
    align-items:center;
    gap:8rpx;
    padding-left:46rpx;
}
.ps-inline.ps-wrap {
    flex-wrap:wrap;
    row-gap:12rpx;
}
.ps-text {
    font-size:26rpx;
    color:#4e5969;
}
.ps-check {
    display:flex;
    align-items:center;
    gap:10rpx;
    padding-left:46rpx;
}
.ps-date-row {
    display:flex;
    align-items:center;
    justify-content:space-between;
    padding:16rpx 24rpx;
    margin-left:46rpx;
    background-color:#f7f8fa;
    border-radius:10rpx;
}
.ps-date-row.disabled {
    opacity:.5;
    pointer-events:none;
}
.ps-date {
    font-size:26rpx;
    color:#1d2129;
}
.ps-date.ph {
    color:#b5b8bd;
}
</style>
