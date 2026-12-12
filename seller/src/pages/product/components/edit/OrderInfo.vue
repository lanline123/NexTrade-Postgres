<template>
    <FormCard title="预约信息">
        <FormRow label="预约模板" @click="openTemplatePopup">
            <view class="oi-trigger" @click.stop="openTemplatePopup">
                <text v-if="selectedTemplateName" class="oi-value">{{ selectedTemplateName }}</text>
                <text v-else class="oi-placeholder">请选择预约模板</text>
                <text v-if="!isExamine" class="oi-arrow iconfont icon-xiangyou"></text>
            </view>
        </FormRow>
        <FormRow label="预约时间段" column no-border>
            <template #labelExtra>
                <view v-if="!isExamine" class="oi-add" @click="addPeriod">
                    <text class="oi-add-text">+ 添加时间段</text>
                    <text class="oi-add-tip">最多 10 个</text>
                </view>
            </template>
            <view class="oi-time-container">
                <view class="oi-periods">
                    <view v-for="(item, index) in periods" :key="index" class="oi-period">
                        <view class="oi-time" @click="openTimePicker(index, 'start')">
                            <text :class="['oi-time-text', { ph: !item.startTime }]">{{ item.startTime || "开始" }}</text>
                        </view>
                        <text class="oi-sep">-</text>
                        <view class="oi-time" @click="openTimePicker(index, 'end')">
                            <text :class="['oi-time-text', { ph: !item.endTime }]">{{ item.endTime || "结束" }}</text>
                        </view>
                        <text
                            v-if="!isExamine && periods.length > 1"
                            class="oi-del iconfont icon-lajitong"
                            @click.stop="removePeriod(index)"
                        ></text>
                    </view>
                </view>
                <text class="oi-tip" @click="openInventoryCalendar">编辑库存日历</text>
            </view>
        </FormRow>
        <tig-popup v-model:show="templateVisible" position="bottom" round="24rpx" :show-close="false" @close="onPopupClose">
            <view class="oi-popup">
                <view class="oi-pop-head">
                    <text class="oi-pop-cancel" @click="templateVisible = false">取消</text>
                    <text class="oi-pop-title">选择预约模板</text>
                    <text class="oi-pop-refresh" @click="loadTemplates">刷新</text>
                </view>
                <scroll-view class="oi-pop-list" scroll-y>
                    <view v-if="loading" class="oi-empty">加载中...</view>
                    <template v-else>
                        <view
                            v-for="item in templates"
                            :key="item.reservationTplId"
                            :class="['oi-option', { active: Number(item.reservationTplId) === Number(form.reservationTplId) }]"
                            @click="selectTemplate(item)"
                        >
                            <text class="oi-option-name">{{ item.templateName }}</text>
                            <text v-if="Number(item.reservationTplId) === Number(form.reservationTplId)" class="oi-check iconfont icon-dagou"></text>
                        </view>
                        <view v-if="!templates.length" class="oi-empty">暂无预约模板，请先到后台创建</view>
                    </template>
                    <view class="oi-safe"></view>
                </scroll-view>
            </view>
        </tig-popup>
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
    </FormCard>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import FormCard from "./FormCard.vue";
import FormRow from "./FormRow.vue";
import { useExamine } from "./examine";
import { getReservationTplList } from "@/utils/specBridge";
import { openAdminPath } from "@/utils/index";
import { SHOP_ID_KEY } from "@/utils/storage";

const props = defineProps<{ form: Record<string, any> }>();
const { isExamine } = useExamine();

const periods = computed({
    get: () => (props.form.reservationTimes?.length ? props.form.reservationTimes : [{ startTime: "", endTime: "" }]),
    set: (value: any[]) => {
        props.form.reservationTimes = value;
    }
});
const addPeriod = () => {
    if (isExamine.value) return;
    if (periods.value.length >= 10) {
        uni.showToast({ title: "最多添加10个时间段", icon: "none" });
        return;
    }
    props.form.reservationTimes = [...periods.value, { startTime: "", endTime: "" }];
};
const removePeriod = (index: number) => {
    if (isExamine.value) return;
    const list = [...periods.value];
    list.splice(index, 1);
    props.form.reservationTimes = list.length ? list : [{ startTime: "", endTime: "" }];
};

const timeVisible = ref(false);
const timeValue = ref("09:00");
const timeIndex = ref(0);
const timeField = ref<"start" | "end">("start");
const openTimePicker = (index: number, field: "start" | "end") => {
    if (isExamine.value) return;
    timeIndex.value = index;
    timeField.value = field;
    timeValue.value = (field === "start" ? periods.value[index].startTime : periods.value[index].endTime) || "09:00";
    timeVisible.value = true;
};
const pad = (value: number) => String(value).padStart(2, "0");
const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const onTimeConfirm = (event: any) => {
    const value = typeof event.value === "number" ? formatTime(event.value) : event.value;
    const list = [...periods.value];
    if (timeField.value === "start") list[timeIndex.value].startTime = value;
    else list[timeIndex.value].endTime = value;
    props.form.reservationTimes = list;
    timeVisible.value = false;
};

const templates = ref<any[]>([]);
const loading = ref(false);
const templateVisible = ref(false);
const selectedTemplateName = computed(
    () => templates.value.find((item) => Number(item.reservationTplId) === Number(props.form.reservationTplId))?.templateName || ""
);
const loadTemplates = async () => {
    loading.value = true;
    try {
        const shopId = Number(uni.getStorageSync(SHOP_ID_KEY)) || 0;
        const result: any = shopId > 0 ? await getReservationTplList({ shopId }) : await getReservationTplList({});
        templates.value = Array.isArray(result) ? result : result?.records || result?.data || [];
    } catch (error: any) {
        uni.showToast({ title: error?.message || "预约模板加载失败", icon: "none" });
    } finally {
        loading.value = false;
    }
};
let closedAt = 0;
const onPopupClose = () => {
    closedAt = Date.now();
};
const openTemplatePopup = async () => {
    if (isExamine.value || Date.now() - closedAt < 400) return;
    templateVisible.value = true;
    if (!templates.value.length) await loadTemplates();
};
const selectTemplate = (item: any) => {
    props.form.reservationTplId = item.reservationTplId;
    templateVisible.value = false;
};
onMounted(loadTemplates);

const openInventoryCalendar = () => openAdminPath("/inventory-calendar/list", "库存日历");

const validate = () => {
    if (!props.form.reservationTplId) {
        uni.showToast({ title: "请选择预约模板", icon: "none" });
        return false;
    }
    const complete = periods.value.filter((item: any) => item.startTime && item.endTime);
    if (!complete.length) {
        uni.showToast({ title: "请至少配置一个完整时间段", icon: "none" });
        return false;
    }
    for (const item of complete) {
        if (item.startTime >= item.endTime) {
            uni.showToast({ title: "开始时间需早于结束时间", icon: "none" });
            return false;
        }
    }
    return true;
};
defineExpose({ validate });
</script>

<style scoped>
.oi-trigger {
    display:flex;
    align-items:center;
    justify-content:flex-end;
    flex:1;
}
.oi-value {
    font-size:28rpx;
    color:#1d2129;
}
.oi-placeholder {
    font-size:28rpx;
    color:#b5b8bd;
}
.oi-arrow {
    margin-left:8rpx;
    font-size:26rpx;
    color:#c9cdd4;
}
.oi-time-container {
    width:100%;
    display:flex;
    flex-direction:column;
    margin-top:20rpx;
}
.oi-periods {
    display:flex;
    flex-direction:column;
    gap:16rpx;
    width:100%;
}
.oi-period {
    display:flex;
    align-items:center;
    gap:16rpx;
}
.oi-time {
    flex:1;
    padding:16rpx 24rpx;
    background-color:#f7f8fa;
    border-radius:10rpx;
    text-align:center;
}
.oi-time-text {
    font-size:28rpx;
    color:#1d2129;
}
.oi-time-text.ph {
    color:#b5b8bd;
}
.oi-sep {
    color:#86909c;
}
.oi-del {
    padding:10rpx;
    font-size:34rpx;
    color:#c9cdd4;
}
.oi-add {
    position:relative;
    display:flex;
    align-items:center;
    gap:16rpx;
    margin-left:auto;
}
.oi-add:after {
    content:"";
    position:absolute;
    top:-30rpx;
    bottom:-30rpx;
    left:-30rpx;
    right:-30rpx;
}
.oi-add-text {
    font-size:26rpx;
    color:var(--general);
}
.oi-add-tip {
    font-size:22rpx;
    color:#b5b8bd;
}
.oi-tip {
    display:block;
    margin-top:16rpx;
    font-size:24rpx;
    color:var(--general);
    text-align:right;
}
.oi-popup {
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
}
.oi-pop-head {
    display:flex;
    align-items:center;
    justify-content:space-between;
    height:96rpx;
    padding:0 32rpx;
}
.oi-pop-cancel {
    font-size:28rpx;
    color:#86909c;
}
.oi-pop-title {
    font-size:32rpx;
    font-weight:600;
    color:#1d2129;
}
.oi-pop-refresh {
    font-size:28rpx;
    color:var(--general);
}
.oi-pop-list {
    max-height:56vh;
}
.oi-option {
    display:flex;
    align-items:center;
    justify-content:space-between;
    padding:28rpx 32rpx;
    border-bottom:1rpx solid #f7f8fa;
}
.oi-option.active .oi-option-name {
    color:var(--general);
}
.oi-option-name {
    font-size:28rpx;
    color:#1d2129;
}
.oi-check {
    font-size:28rpx;
    color:var(--general);
}
.oi-empty {
    padding:60rpx 32rpx;
    text-align:center;
    font-size:26rpx;
    color:#9a9a9a;
}
.oi-safe {
    height:calc(20rpx + var(--safe-bottom, 0px));
}
</style>
