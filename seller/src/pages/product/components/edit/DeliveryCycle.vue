<template>
    <view class="dc">
        <FormRow label="配送周期" column>
            <view class="dc-chips">
                <view
                    v-for="item in cycleTypes"
                    :key="item.value"
                    :class="['dc-chip', { active: cycleConfig.cycleType === item.value, disabled: locked }]"
                    @click="setCycleType(item.value)"
                >
                    {{ item.label }}
                </view>
            </view>
            <text class="dc-extra">根据不同配送周期，用户端可选项也会变化</text>
        </FormRow>
        <FormRow v-if="isIntervalType" label="单位周期">
            <tig-input
                v-model="cycleConfig.cycleInterval"
                number-mode="integer"
                :min="1"
                input-align="right"
                placeholder="1"
                :disabled="locked"
                :custom-style="inputStyle"
            ></tig-input>
            <text class="dc-suffix">{{ cycleConfig.cycleType === 4 ? "周" : "月" }}</text>
        </FormRow>
        <FormRow v-if="isMultiType" :label="cycleConfig.cycleType === 6 ? '每周期数' : '每月期数'">
            <tig-input
                v-model="cycleConfig.timesPerCycle"
                number-mode="integer"
                :min="1"
                input-align="right"
                placeholder="1"
                :disabled="locked"
                :custom-style="inputStyle"
            ></tig-input>
            <text class="dc-suffix">次</text>
        </FormRow>
        <FormRow v-if="isWeekType" label="可配送星期" column>
            <view class="dc-chips">
                <view
                    v-for="item in weekdays"
                    :key="item.value"
                    :class="['dc-chip', { active: isChecked('deliveryWeekdays', item.value), disabled: locked }]"
                    @click="toggleValue('deliveryWeekdays', item.value)"
                >
                    {{ item.label }}
                </view>
            </view>
        </FormRow>
        <FormRow v-if="isMonthType" label="可配送日期" column>
            <view class="dc-chips">
                <view
                    v-for="day in monthDays"
                    :key="day"
                    :class="['dc-chip dc-chip-sm', { active: isChecked('deliveryDays', day), disabled: locked }]"
                    @click="toggleValue('deliveryDays', day)"
                >
                    {{ day }}
                </view>
            </view>
        </FormRow>
        <FormRow label="截单时间" column no-border>
            <view class="dc-cutoff">
                <text class="dc-text">买家需提前</text>
                <tig-input
                    v-model="cycleConfig.orderCutoffDays"
                    number-mode="integer"
                    :min="0"
                    input-align="center"
                    placeholder="1"
                    :disabled="locked"
                    :custom-style="smallInputStyle"
                ></tig-input>
                <text class="dc-text">天，并在</text>
                <view :class="['dc-time', { disabled: locked }]" @click="openTimePicker">
                    <text :class="{ ph: !cycleConfig.orderCutoffTime }">{{ cycleConfig.orderCutoffTime || "时间" }}</text>
                </view>
                <text class="dc-text">前下单</text>
            </view>
        </FormRow>
        <u-datetime-picker
            v-model="timeValue"
            :show="timeVisible"
            mode="time"
            cancel-text="取消"
            confirm-text="确定"
            @confirm="onTimeConfirm"
            @cancel="timeVisible = false"
            @close="timeVisible = false"
        ></u-datetime-picker>
    </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import FormRow from "./FormRow.vue";
import { useExamine } from "./examine";
import { useShopSettingStore } from "@/store/shopSetting";

const props = defineProps<{ form: Record<string, any> }>();
const shopSettingStore = useShopSettingStore();
const { isExamine } = useExamine();
const isEditing = computed(() => !!props.form.productId);
const locked = computed(() => isExamine.value || shopSettingStore.isAssignExamineLocked(props.form.shopId, isEditing.value));
const inputStyle = { flex: "none", width: "160rpx" };
const smallInputStyle = { flex: "none", width: "110rpx" };
const cycleConfig = computed(() => props.form.cycleConfig || {});

const cycleTypes = [
    { label: "每日一次", value: 1 },
    { label: "每周一次", value: 2 },
    { label: "每月一次", value: 3 },
    { label: "多周一次", value: 4 },
    { label: "多月一次", value: 5 },
    { label: "每周多次", value: 6 },
    { label: "每月多次", value: 7 }
];
const weekdays = [
    { label: "周一", value: 1 },
    { label: "周二", value: 2 },
    { label: "周三", value: 3 },
    { label: "周四", value: 4 },
    { label: "周五", value: 5 },
    { label: "周六", value: 6 },
    { label: "周日", value: 7 }
];
const monthDays = Array.from({ length: 31 }).map((_, index) => index + 1);
const isIntervalType = computed(() => [4, 5].includes(Number(cycleConfig.value.cycleType)));
const isMultiType = computed(() => [6, 7].includes(Number(cycleConfig.value.cycleType)));
const isWeekType = computed(() => [2, 4, 6].includes(Number(cycleConfig.value.cycleType)));
const isMonthType = computed(() => [3, 5, 7].includes(Number(cycleConfig.value.cycleType)));

const isChecked = (field: string, value: number) => {
    const list = cycleConfig.value[field];
    return Array.isArray(list) && list.includes(value);
};
const toggleValue = (field: string, value: number) => {
    if (locked.value) return;
    if (!Array.isArray(props.form.cycleConfig[field])) props.form.cycleConfig[field] = [];
    const list = props.form.cycleConfig[field];
    const index = list.indexOf(value);
    if (index >= 0) list.splice(index, 1);
    else list.push(value);
};
const setCycleType = (value: number) => {
    if (!locked.value) props.form.cycleConfig.cycleType = value;
};
watch(
    () => cycleConfig.value.cycleType,
    () => {
        const config = props.form.cycleConfig;
        if (!config) return;
        if (!isWeekType.value) config.deliveryWeekdays = [];
        if (!isMonthType.value) config.deliveryDays = [];
        if (!isIntervalType.value) config.cycleInterval = 1;
        if (!isMultiType.value) config.timesPerCycle = 1;
    }
);

const timeVisible = ref(false);
const timeValue = ref("08:00");
const openTimePicker = () => {
    if (!locked.value) timeVisible.value = true;
};
const onTimeConfirm = (event: any) => {
    props.form.cycleConfig.orderCutoffTime = event.value;
    timeVisible.value = false;
};

const validate = () => {
    const config = cycleConfig.value;
    if (!config.cycleType) {
        uni.showToast({ title: "请选择配送周期", icon: "none" });
        return false;
    }
    if (isIntervalType.value && (!config.cycleInterval || Number(config.cycleInterval) < 1)) {
        uni.showToast({ title: "请填写单位周期", icon: "none" });
        return false;
    }
    if (isMultiType.value && (!config.timesPerCycle || Number(config.timesPerCycle) < 1)) {
        uni.showToast({ title: "请填写" + (config.cycleType === 6 ? "每周期数" : "每月期数"), icon: "none" });
        return false;
    }
    if (Number(config.cycleType) > 1) {
        const list = isWeekType.value ? config.deliveryWeekdays : config.deliveryDays;
        if (!Array.isArray(list) || !list.length) {
            uni.showToast({ title: "请选择可配送时间段", icon: "none" });
            return false;
        }
        if ([6, 7].includes(Number(config.cycleType)) && list.length < Number(config.timesPerCycle || 0)) {
            uni.showToast({ title: `可配送时间段不能少于${config.timesPerCycle}个`, icon: "none" });
            return false;
        }
    }
    if (!config.orderCutoffDays || Number(config.orderCutoffDays) < 1) {
        uni.showToast({ title: "请填写截单提前天数", icon: "none" });
        return false;
    }
    if (!config.orderCutoffTime) {
        uni.showToast({ title: "请选择截单时间", icon: "none" });
        return false;
    }
    return true;
};
defineExpose({ validate });
</script>

<style scoped>
.dc {
    width:100%;
}
.dc-chips {
    display:flex;
    flex-wrap:wrap;
    gap:16rpx;
    width:100%;
}
.dc-chip {
    padding:12rpx 24rpx;
    background-color:#f2f3f5;
    border:1rpx solid transparent;
    border-radius:8rpx;
    font-size:26rpx;
    color:#4e5969;
}
.dc-chip.active {
    background-color:var(--tag-bg);
    border-color:var(--general);
    color:var(--general);
}
.dc-chip.disabled {
    opacity:.5;
    pointer-events:none;
}
.dc-chip-sm {
    min-width:56rpx;
    padding:12rpx 0;
    text-align:center;
}
.dc-extra {
    margin-top:12rpx;
    font-size:24rpx;
    color:#86909c;
}
.dc-suffix {
    margin-left:12rpx;
    font-size:28rpx;
    color:#4e5969;
}
.dc-cutoff {
    display:flex;
    align-items:center;
    flex-wrap:wrap;
    gap:12rpx;
    width:100%;
}
.dc-text {
    font-size:26rpx;
    color:#4e5969;
}
.dc-time {
    min-width:130rpx;
    padding:12rpx 20rpx;
    background-color:#f7f8fa;
    border-radius:8rpx;
    font-size:26rpx;
    color:#1d2129;
    text-align:center;
}
.dc-time .ph {
    color:#b5b8bd;
}
.dc-time.disabled {
    opacity:.5;
    pointer-events:none;
}
</style>
