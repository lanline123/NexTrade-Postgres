<template>
    <view class="cd">
        <FormRow label="交付方式" column>
            <view class="cd-radio-row">
                <view :class="['cd-radio', { active: deliveryMode === 1, disabled: locked }]" @click="setDeliveryMode(1)">
                    <text class="cd-dot"></text>
                    <text class="cd-radio-label">单次交付</text>
                </view>
                <view v-if="allowMultiple" :class="['cd-radio', { active: deliveryMode === 2, disabled: locked }]" @click="setDeliveryMode(2)">
                    <text class="cd-dot"></text>
                    <text class="cd-radio-label">多次交付</text>
                </view>
            </view>
        </FormRow>
        <template v-if="deliveryMode === 2 && allowMultiple">
            <FormRow label="交付模式" column>
                <view class="cd-mode-list">
                    <view :class="['cd-mode', { active: cycleDeliveryType === 1, disabled: locked }]" @click="setCycleDeliveryType(1)">
                        <view class="cd-mode-head">
                            <text class="cd-dot"></text>
                            <text class="cd-mode-title">按计划配送</text>
                        </view>
                        <text class="cd-mode-desc">用户一次性下单，按预设周期自动按期发货/履约</text>
                    </view>
                    <view :class="['cd-mode', { active: cycleDeliveryType === 2, disabled: locked }]" @click="setCycleDeliveryType(2)">
                        <view class="cd-mode-head">
                            <text class="cd-dot"></text>
                            <text class="cd-mode-title">按需兑换</text>
                        </view>
                        <text class="cd-mode-desc">用户购买固定次数权益，有效期内自主兑换，兑换一次扣一次</text>
                    </view>
                </view>
            </FormRow>
            <template v-if="cycleDeliveryType === 1">
                <CycleSpec ref="cycleSpecRef" :form="form"></CycleSpec>
                <DeliveryCycle ref="deliveryCycleRef" :form="form"></DeliveryCycle>
            </template>
            <RedemptionCard v-else ref="redemptionRef" :form="form"></RedemptionCard>
        </template>
    </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import FormRow from "./FormRow.vue";
import CycleSpec from "./CycleSpec.vue";
import DeliveryCycle from "./DeliveryCycle.vue";
import RedemptionCard from "./RedemptionCard.vue";
import { useExamine } from "./examine";
import { useShopSettingStore } from "@/store/shopSetting";

const props = withDefaults(defineProps<{ form: Record<string, any>; allowMultiple?: boolean }>(), { allowMultiple: true });
const shopSettingStore = useShopSettingStore();
const { isExamine } = useExamine();
const isEditing = computed(() => !!props.form.productId);
const locked = computed(() => isExamine.value || shopSettingStore.isAssignExamineLocked(props.form.shopId, isEditing.value));
const cycleSpecRef = ref<any>(null);
const deliveryCycleRef = ref<any>(null);
const redemptionRef = ref<any>(null);
const deliveryMode = computed(() => Number(props.form.deliveryMode) || 1);
const cycleDeliveryType = computed(() => (Number(props.form.cycleConfig?.deliveryType) === 2 ? 2 : 1));

const plannedConfig = () => ({
    deliveryType: 1,
    settingMode: 1,
    specs: [],
    timesPerPeriod: 1,
    cycleType: 1,
    cycleInterval: 1,
    timesPerCycle: 1,
    deliveryWeekdays: [],
    deliveryDays: [],
    orderCutoffDays: 1,
    orderCutoffTime: ""
});
const setDeliveryMode = (mode: number) => {
    if (locked.value) return;
    props.form.deliveryMode = mode;
    if (mode === 2 && !props.form.cycleConfig) props.form.cycleConfig = plannedConfig();
};
const setCycleDeliveryType = (type: number) => {
    if (locked.value || cycleDeliveryType.value === type) return;
    props.form.cycleConfig =
        type === 1
            ? plannedConfig()
            : { deliveryType: 2, settingMode: 1, specs: [], effectiveType: 1, effectiveDelayUnit: 1, validityType: 1, validityUnit: 1 };
};

const validate = () => {
    if (deliveryMode.value !== 2) return true;
    if (cycleDeliveryType.value === 1) {
        if (cycleSpecRef.value?.validate && !cycleSpecRef.value.validate()) return false;
        if (deliveryCycleRef.value?.validate && !deliveryCycleRef.value.validate()) return false;
        return true;
    }
    return !(redemptionRef.value?.validate && !redemptionRef.value.validate());
};
defineExpose({ validate });
</script>

<style scoped>
.cd {
    width:100%;
}
.cd-radio-row {
    display:flex;
    gap:48rpx;
    width:100%;
}
.cd-radio {
    display:flex;
    align-items:center;
}
.cd-radio.disabled {
    opacity:.5;
    pointer-events:none;
}
.cd-dot {
    position:relative;
    width:32rpx;
    height:32rpx;
    margin-right:14rpx;
    border:2rpx solid #c9cdd4;
    border-radius:50%;
}
.cd-radio.active .cd-dot {
    border-color:var(--general);
}
.cd-radio.active .cd-dot:after {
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
.cd-radio-label {
    font-size:28rpx;
    color:#1d2129;
}
.cd-mode-list {
    display:flex;
    flex-direction:column;
    gap:16rpx;
    width:100%;
}
.cd-mode {
    padding:20rpx 24rpx;
    background-color:#f7f8fa;
    border:1rpx solid transparent;
    border-radius:12rpx;
}
.cd-mode.active {
    background-color:var(--tag-bg);
    border-color:var(--general);
}
.cd-mode.disabled {
    opacity:.5;
    pointer-events:none;
}
.cd-mode-head {
    display:flex;
    align-items:center;
}
.cd-mode.active .cd-dot {
    border-color:var(--general);
}
.cd-mode.active .cd-dot:after {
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
.cd-mode-title {
    font-size:28rpx;
    color:#1d2129;
    font-weight:500;
}
.cd-mode-desc {
    display:block;
    margin-top:8rpx;
    margin-left:46rpx;
    font-size:24rpx;
    color:#86909c;
    line-height:1.4;
}
</style>
