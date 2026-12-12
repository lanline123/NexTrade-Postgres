<template>
    <view v-if="modelValue" class="time-popup">
        <view class="time-popup-title">下单时间</view>
        <view class="quick-range-list">
            <view v-for="item in quickRanges" :key="item.value" :class="['quick-range-item', { active: quickRange === item.value }]" @click="onQuickRange(item.value)">{{ item.label }}</view>
        </view>
        <view class="date-input-row">
            <view :class="['date-input', { placeholder: !start }]" @click="openPicker('start')">
                <text>{{ start || "开始日期" }}</text>
                <view :class="['iconfont', start ? 'icon-guanbi date-clear' : 'icon-rili']" @click.stop="start && clearDate('start')"></view>
            </view>
            <view :class="['date-input', { placeholder: !end }]" @click="openPicker('end')">
                <text>{{ end || "结束日期" }}</text>
                <view :class="['iconfont', end ? 'icon-guanbi date-clear' : 'icon-rili']" @click.stop="end && clearDate('end')"></view>
            </view>
        </view>
        <view class="popup-actions">
            <tig-button2 class="popup-btn reset" @click="onReset">重置</tig-button2>
            <tig-button2 theme class="popup-btn confirm" @click="onConfirm">确定</tig-button2>
        </view>
    </view>
    <view v-if="modelValue" class="time-popup-mask" catchtouchmove @click="close"></view>
    <u-datetime-picker
        v-model="pickerValue"
        :show="pickerShow"
        mode="date"
        :title="pickerTitle"
        :max-date="maxDate"
        :min-date="minDate"
        cancel-text="取消"
        confirm-text="确定"
        @confirm="onPickerConfirm"
        @cancel="pickerShow = false"
        @close="pickerShow = false"
    ></u-datetime-picker>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";

const props = withDefaults(defineProps<{ modelValue?: boolean; startDate?: string; endDate?: string }>(), { startDate: "", endDate: "" });
const emit = defineEmits(["update:modelValue", "confirm", "reset"]);

const quickRanges = [
    { label: "今日", value: "today" },
    { label: "昨日", value: "yesterday" },
    { label: "近7天", value: "last7" },
    { label: "近30天", value: "last30" }
];
const quickRange = ref("");
const start = ref(props.startDate);
const end = ref(props.endDate);
watch(
    () => [props.startDate, props.endDate],
    ([startDate, endDate]) => {
        start.value = startDate;
        end.value = endDate;
    }
);
const formatDate = (value: number | Date) => {
    const date = typeof value === "number" ? new Date(value) : value;
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const parseDate = (value: string) => {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day).getTime();
};
const pickerShow = ref(false);
const pickerTarget = ref("start");
const pickerValue = ref(Date.now());
const pickerTitle = computed(() => (pickerTarget.value === "start" ? "选择开始日期" : "选择结束日期"));
const minLimit = new Date(new Date().getFullYear() - 5, 0, 1).getTime();
const maxLimit = new Date(new Date().getFullYear() + 5, 11, 31).getTime();
const minDate = computed(() => (pickerTarget.value === "end" && start.value ? parseDate(start.value) : minLimit));
const maxDate = computed(() => (pickerTarget.value === "start" && end.value ? parseDate(end.value) : maxLimit));
const openPicker = (target: string) => {
    pickerTarget.value = target;
    const current = target === "start" ? start.value : end.value;
    let value = current ? parseDate(current) : Date.now();
    if (value < minDate.value) value = minDate.value;
    if (value > maxDate.value) value = maxDate.value;
    pickerValue.value = value;
    pickerShow.value = true;
};
const onPickerConfirm = (event: any) => {
    const date = formatDate(event.value);
    if (pickerTarget.value === "start") start.value = date;
    else end.value = date;
    quickRange.value = "";
    pickerShow.value = false;
};
const clearDate = (target: string) => {
    if (target === "start") start.value = "";
    else end.value = "";
    quickRange.value = "";
};
const onQuickRange = (value: string) => {
    quickRange.value = value;
    const now = new Date();
    const endDate = new Date(now);
    const startDate = new Date(now);
    if (value === "yesterday") {
        startDate.setDate(now.getDate() - 1);
        endDate.setDate(now.getDate() - 1);
    } else if (value === "last7") {
        startDate.setDate(now.getDate() - 6);
    } else if (value === "last30") {
        startDate.setDate(now.getDate() - 29);
    }
    start.value = formatDate(startDate);
    end.value = formatDate(endDate);
};
const close = () => emit("update:modelValue", false);
const onReset = () => {
    quickRange.value = "";
    start.value = "";
    end.value = "";
    emit("reset");
    close();
};
const onConfirm = () => {
    emit("confirm", { start: start.value, end: end.value, quickRange: quickRange.value });
    close();
};
</script>

<style scoped>
.time-popup-mask {
    position:fixed;
    top:0;
    right:0;
    bottom:0;
    left:0;
    background:rgba(0,0,0,.4);
    z-index:999;
}
.time-popup {
    position:relative;
    z-index:1000;
    margin-top:-2rpx;
    background:#fff;
    padding:32rpx 32rpx 40rpx;
    border-radius:0 0 20rpx 20rpx;
}
.time-popup .time-popup-title {
    font-size:30rpx;
    font-weight:600;
    color:#000;
    margin-bottom:24rpx;
}
.time-popup .quick-range-list {
    display:grid;
    grid-template-columns:repeat(4,1fr);
    gap:20rpx;
    margin-bottom:24rpx;
}
.time-popup .quick-range-item {
    height:72rpx;
    line-height:72rpx;
    text-align:center;
    font-size:26rpx;
    color:#333;
    background:#f5f6f8;
    border-radius:12rpx;
    border:2rpx solid transparent;
}
.time-popup .quick-range-item.active {
    color:var(--general);
    background:#fff;
    border-color:var(--general);
}
.time-popup .date-input-row {
    display:grid;
    grid-template-columns:1fr 1fr;
    gap:20rpx;
    margin-bottom:32rpx;
}
.time-popup .date-input {
    height:72rpx;
    background:#f5f6f8;
    border-radius:12rpx;
    padding:0 20rpx;
    display:flex;
    align-items:center;
    justify-content:space-between;
    font-size:26rpx;
    color:#333;
}
.time-popup .date-input.placeholder {
    color:#999;
}
.time-popup .date-input .iconfont {
    font-size:30rpx;
    color:#999;
}
.time-popup .date-input .date-clear {
    font-size:26rpx;
    color:#bbb;
    padding:8rpx;
}
.time-popup .popup-actions {
    display:flex;
    gap:24rpx;
}
.time-popup .popup-btn {
    flex:1;
    width:auto;
    margin:0;
    height:80rpx;
    padding:0;
    border-radius:40rpx;
    border:none;
    font-size:28rpx;
}
.time-popup .popup-btn:after {
    border:none;
}
.time-popup .popup-btn.reset {
    background:#f0f1f3;
    color:#333;
}
.time-popup .popup-btn.confirm {
    background:var(--general);
    color:#fff;
}
</style>
