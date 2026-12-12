<template>
    <tig-layout title="优惠券">
        <view v-if="showSuccess" class="success">
            <view class="success-icon">
                <image class="success-icon-bg" :src="staticResource('promotion/success2.png')" mode="aspectFill"></image>
            </view>
            <text class="success-text">创建成功</text>
            <view class="success-actions">
                <tig-button2 class="s-btn" @click="goBack">返回首页</tig-button2>
                <tig-button2 theme class="s-btn" @click="resetForm">继续创建</tig-button2>
            </view>
        </view>
        <template v-else>
            <view class="form" data-form-rev="dv-seller-0008">
                <view class="row">
                    <text class="row-label">优惠券类型</text>
                    <view class="row-content type-content">
                        <image class="type-ic" :src="staticResource('promotion/' + couponTypeInfo.icon)" mode="aspectFit"></image>
                        <text class="type-name">{{ couponTypeInfo.title }}</text>
                    </view>
                </view>
                <view class="row">
                    <text class="row-label">适用商品</text>
                    <view class="row-content">
                        <tig-radio v-model="form.sendRange" type="button" :options="sendRangeOptions" @change="onSendRangeChange"></tig-radio>
                    </view>
                </view>
                <view class="row" @click="couponNameRef?.focus?.()">
                    <text class="row-label">名称</text>
                    <view class="row-content">
                        <tig-input ref="couponNameRef" v-model="form.couponName" :maxlength="60" input-align="right"></tig-input>
                    </view>
                </view>
                <view class="row">
                    <text class="row-label">用券时间</text>
                    <view class="row-content">
                        <tig-radio v-model="form.sendType" type="button" :options="sendTypeOptions"></tig-radio>
                    </view>
                </view>
                <view v-if="form.sendType === 1" class="row" @click="openDateRange">
                    <text class="row-label"></text>
                    <view class="row-content">
                        <text :class="['date-value', { ph: !form.useStartDate }]">{{ dateRangeText }}</text>
                        <text class="row-arrow">›</text>
                    </view>
                </view>
                <view v-else class="amount-row">
                    <text class="amt-label">领券后</text>
                    <tig-input v-model="delayDayText" type="number" input-align="center" :custom-style="{ flex: 'none', width: '110rpx', margin: '0 10rpx' }"></tig-input>
                    <text class="amt-unit">天生效，有效</text>
                    <tig-input v-model="useDayText" type="number" input-align="center" :custom-style="{ flex: 'none', width: '110rpx', margin: '0 10rpx' }"></tig-input>
                    <text class="amt-unit">天</text>
                </view>
                <view class="row">
                    <text class="row-label">优惠内容</text>
                    <view class="row-content">
                        <tig-radio v-model="form.reduceType" :options="reduceTypeOptions"></tig-radio>
                    </view>
                </view>
                <view class="amount-row">
                    <template v-if="form.reduceType === 1">
                        <text class="amt-label">满</text>
                        <tig-input v-model="minAmountText" type="digit" input-align="center" :custom-style="{ flex: 'none', width: '120rpx', margin: '0 10rpx' }"></tig-input>
                        <view class="unit-switch">
                            <text :class="['unit-item', { active: form.couponUnit === 1 }]" @click="form.couponUnit = 1">元</text>
                            <text :class="['unit-item', { active: form.couponUnit === 2 }]" @click="form.couponUnit = 2">件</text>
                        </view>
                        <text class="amt-sep">|</text>
                    </template>
                    <text class="amt-label">{{ form.couponType === 2 ? "打" : "减" }}</text>
                    <tig-input
                        v-if="form.couponType === 1"
                        v-model="couponMoneyText"
                        type="digit"
                        input-align="center"
                        :custom-style="{ flex: 'none', width: '150rpx', margin: '0 10rpx' }"
                    ></tig-input>
                    <tig-input
                        v-else
                        v-model="couponDiscountText"
                        type="digit"
                        input-align="center"
                        :custom-style="{ flex: 'none', width: '150rpx', margin: '0 10rpx' }"
                    ></tig-input>
                    <text class="amt-unit">{{ form.couponType === 2 ? "折" : "元" }}</text>
                </view>
                <template v-if="form.couponType === 2">
                    <view class="row" @click="maxAmountRef?.focus?.()">
                        <text class="row-label">优惠上限</text>
                        <view class="row-content">
                            <tig-input
                                ref="maxAmountRef"
                                v-model="maxAmountText"
                                type="digit"
                                input-align="right"
                                :custom-style="{ flex: 'none', width: '220rpx' }"
                            ></tig-input>
                            <text class="row-suffix">元</text>
                        </view>
                    </view>
                    <view class="extra-tip">优惠上限 0 表示无限制</view>
                </template>
                <view class="row" @click="sendNumRef?.focus?.()">
                    <text class="row-label">发放总量</text>
                    <view class="row-content">
                        <tig-input
                            ref="sendNumRef"
                            v-model="sendNumText"
                            type="number"
                            input-align="right"
                            :custom-style="{ flex: 'none', width: '220rpx' }"
                        ></tig-input>
                        <text class="row-suffix">张</text>
                    </view>
                </view>
                <view class="row" @click="form.isNewUser !== 1 && limitNumRef?.focus?.()">
                    <text class="row-label">每人限领</text>
                    <view class="row-content">
                        <tig-input
                            ref="limitNumRef"
                            v-model="limitNumText"
                            type="number"
                            input-align="right"
                            :disabled="form.isNewUser === 1"
                            :custom-style="{ flex: 'none', width: '220rpx' }"
                        ></tig-input>
                        <text class="row-suffix">次</text>
                    </view>
                </view>
                <view v-if="form.isNewUser === 1" class="extra-tip">新人专享券仅限领取一次</view>
                <view v-if="form.isNewUser === 2" class="row block">
                    <text class="row-label">可领会员等级</text>
                    <view class="ranks">
                        <text
                            v-for="rank in rankList"
                            :key="rank.rankId"
                            :class="['rank-chip', { active: form.limitUserRank.includes(rank.rankId) }]"
                            @click="toggleRank(rank.rankId)"
                        >
                            {{ rank.rankName }}
                        </text>
                        <text v-if="rankList.length === 0" class="rank-empty">暂无可选会员等级</text>
                    </view>
                </view>
                <view class="row">
                    <text class="row-label">公开展示</text>
                    <view class="row-content">
                        <u-switch v-model="isShowSwitch" :active-color="generalColor" inactive-color="rgb(230, 230, 230)" :size="25"></u-switch>
                    </view>
                </view>
                <view class="row" @click="couponDescRef?.focus?.()">
                    <text class="row-label">券适用说明</text>
                    <view class="row-content">
                        <tig-input ref="couponDescRef" v-model="form.couponDesc" :maxlength="200" input-align="right"></tig-input>
                    </view>
                </view>
                <view v-if="form.sendRange === 3" class="row block">
                    <tig-select-product v-model:ids="form.sendRangeData" label="选择商品" title="选择商品" :is-multiple="true"></tig-select-product>
                </view>
            </view>
            <view class="bottom-placeholder"></view>
            <view class="bottom-bar">
                <tig-button2 theme class="create-btn" :disabled="submitting" :loading="submitting" @click="onSubmit">{{ submitText }}</tig-button2>
                <view class="bottom-safe"></view>
            </view>
        </template>
        <tig-popup v-model:show="showDateRange" position="bottom" round="24rpx" :show-close="false" @close="onDateRangeClose">
            <view class="dr-popup">
                <view class="dr-header">
                    <text class="dr-title">用券时间</text>
                    <text class="dr-close iconfont icon-guanbi" @click="showDateRange = false"></text>
                </view>
                <view class="dr-inputs">
                    <view :class="['dr-input', { ph: !tempStartDate }]" @click="openDatetime('start')">{{ tempStartDate ? shortDate(tempStartDate) : "开始时间" }}</view>
                    <text class="dr-tilde">~</text>
                    <view :class="['dr-input', { ph: !tempEndDate }]" @click="openDatetime('end')">{{ tempEndDate ? shortDate(tempEndDate) : "结束时间" }}</view>
                </view>
                <view class="dr-actions">
                    <tig-button2 theme class="dr-btn" @click="confirmDateRange">确定</tig-button2>
                </view>
                <view class="bottom-safe"></view>
            </view>
        </tig-popup>
        <u-datetime-picker
            v-model="datetimeValue"
            :show="showDatetime"
            mode="datetime"
            :title="datetimeTarget === 'start' ? '选择开始时间' : '选择结束时间'"
            cancel-text="取消"
            confirm-text="确定"
            @confirm="onDatetimeConfirm"
            @cancel="showDatetime = false"
            @close="showDatetime = false"
        ></u-datetime-picker>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { createCoupon, getCouponConfig, getCouponDetail, matchCouponType, updateCoupon } from "@/api/coupon";
import { useThemeStore } from "@/store/theme";
import { staticResource } from "@/utils/index";

const themeStore = useThemeStore();
const generalColor = computed(() => themeStore.themeStyle["--general"] || "#3D5EFE");
const couponNameRef = ref<any>(null);
const couponDescRef = ref<any>(null);
const sendNumRef = ref<any>(null);
const limitNumRef = ref<any>(null);
const maxAmountRef = ref<any>(null);
const act = ref("add");
const couponId = ref(0);
const queryCouponType = ref(0);
const queryIsNewUser = ref(0);
const isDetail = computed(() => act.value === "detail");
const submitText = computed(() => (isDetail.value ? "保存" : "立即创建"));
const submitting = ref(false);
const showSuccess = ref(false);
const form = reactive<any>({
    couponName: "",
    couponType: 1,
    reduceType: 1,
    couponUnit: 1,
    minOrderAmount: 0,
    couponMoney: 0,
    couponDiscount: 0,
    maxOrderAmount: 0,
    sendType: 1,
    useStartDate: "",
    useEndDate: "",
    delayDay: 0,
    useDay: 0,
    sendNum: 0,
    limitNum: 0,
    isNewUser: 0,
    limitUserRank: [],
    isShow: 0,
    couponDesc: "",
    sendRange: 0,
    sendRangeData: [],
    isGlobal: 0
});
const minAmountText = ref("");
const couponMoneyText = ref("");
const couponDiscountText = ref("");
const maxAmountText = ref("");
const delayDayText = ref("");
const useDayText = ref("");
const sendNumText = ref("1000");
const limitNumText = ref("1");
const couponTypeInfo = computed(() => matchCouponType(form.couponType, form.isNewUser));
const rankList = ref<any[]>([]);
const loadRankList = async () => {
    try {
        const res: any = await getCouponConfig();
        const list = Array.isArray(res) ? res : res?.rankList || res?.list || res?.records || [];
        rankList.value = Array.isArray(list) ? list : [];
    } catch {
        rankList.value = [];
    }
};
const isShowSwitch = computed({
    get: () => form.isShow === 1,
    set: (value: boolean) => (form.isShow = value ? 1 : 0)
});
const sendRangeOptions = [
    { label: "全部商品", value: 0 },
    { label: "部分商品", value: 3 }
];
const onSendRangeChange = (value: number) => {
    if (value === 0) form.sendRangeData = [];
};
const reduceTypeOptions = computed(() =>
    form.couponType === 2
        ? [
              { label: "折扣券", value: 1 },
              { label: "无门槛", value: 2 }
          ]
        : [
              { label: "满减券", value: 1 },
              { label: "无门槛券", value: 2 }
          ]
);
const sendTypeOptions = [
    { label: "固定时间段", value: 1 },
    { label: "领券后生效", value: 0 }
];
const pad2 = (value: number) => String(value).padStart(2, "0");
const formatDateTime = (time: number) => {
    const date = new Date(time);
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
};
const parseDateTime = (value?: string) => {
    if (!value) return Date.now();
    const [datePart, timePart = ""] = value.split(" ");
    const [year, month, day] = datePart.split("-").map(Number);
    const [hour = 0, minute = 0, second = 0] = timePart.split(":").map(Number);
    return new Date(year, (month || 1) - 1, day || 1, hour, minute, second).getTime();
};
const shortDate = (value: string) => (value ? value.slice(0, 16) : "");
const dateRangeText = computed(() => (form.useStartDate && form.useEndDate ? `${shortDate(form.useStartDate)} ~ ${shortDate(form.useEndDate)}` : "请选择"));
const showDateRange = ref(false);
const tempStartDate = ref("");
const tempEndDate = ref("");
const showDatetime = ref(false);
const datetimeTarget = ref("start");
const datetimeValue = ref(Date.now());
const dateRangeClosedAt = ref(0);
const onDateRangeClose = () => {
    dateRangeClosedAt.value = Date.now();
};
const openDateRange = () => {
    if (Date.now() - dateRangeClosedAt.value < 400) return;
    tempStartDate.value = form.useStartDate;
    tempEndDate.value = form.useEndDate;
    showDateRange.value = true;
};
const openDatetime = (target: string) => {
    datetimeTarget.value = target;
    const value = target === "start" ? tempStartDate.value : tempEndDate.value;
    datetimeValue.value = value ? parseDateTime(value) : Date.now();
    showDatetime.value = true;
};
const onDatetimeConfirm = (event: any) => {
    const value = formatDateTime(event.value);
    if (datetimeTarget.value === "start") tempStartDate.value = value;
    else tempEndDate.value = value;
    showDatetime.value = false;
};
const confirmDateRange = () => {
    if (tempStartDate.value && tempEndDate.value) {
        if (parseDateTime(tempStartDate.value) >= parseDateTime(tempEndDate.value)) {
            uni.showToast({ title: "结束时间需晚于开始时间", icon: "none" });
        } else {
            form.useStartDate = tempStartDate.value;
            form.useEndDate = tempEndDate.value;
            showDateRange.value = false;
        }
    } else {
        uni.showToast({ title: "请选择用券时间", icon: "none" });
    }
};
const ensureDefaultDateRange = () => {
    if (form.useStartDate && form.useEndDate) return;
    const now = Date.now();
    form.useStartDate = formatDateTime(now);
    form.useEndDate = formatDateTime(now + 604800000);
};
const toggleRank = (rankId: any) => {
    const index = form.limitUserRank.indexOf(rankId);
    if (index > -1) form.limitUserRank.splice(index, 1);
    else form.limitUserRank.push(rankId);
};
const validate = () => {
    if (!form.couponName.trim()) {
        uni.showToast({ title: "请输入优惠券名称", icon: "none" });
        return false;
    }
    if (form.sendType === 1) {
        if (!form.useStartDate || !form.useEndDate) {
            uni.showToast({ title: "请选择用券时间", icon: "none" });
            return false;
        }
    } else if (!(Number(useDayText.value) > 0)) {
        uni.showToast({ title: "请输入有效期天数", icon: "none" });
        return false;
    }
    if (form.reduceType === 1 && !(Number(minAmountText.value) > 0)) {
        uni.showToast({ title: "请输入使用门槛", icon: "none" });
        return false;
    }
    if (form.couponType === 1) {
        if (!(Number(couponMoneyText.value) > 0)) {
            uni.showToast({ title: "请输入优惠金额", icon: "none" });
            return false;
        }
    } else {
        const discount = Number(couponDiscountText.value);
        if (!(discount > 0 && discount < 10)) {
            uni.showToast({ title: "请输入正确折扣（0-10 折）", icon: "none" });
            return false;
        }
    }
    if (!(Number(sendNumText.value) > 0)) {
        uni.showToast({ title: "请输入发放总量", icon: "none" });
        return false;
    }
    if (form.isNewUser !== 1 && Number(limitNumText.value) < 0) {
        uni.showToast({ title: "每人限领不能为负", icon: "none" });
        return false;
    }
    if (form.isNewUser === 2 && form.limitUserRank.length === 0) {
        uni.showToast({ title: "请选择可领会员等级", icon: "none" });
        return false;
    }
    if (form.sendRange === 3 && form.sendRangeData.length === 0) {
        uni.showToast({ title: "请选择适用商品", icon: "none" });
        return false;
    }
    return true;
};
const goBack = () => {
    if (getCurrentPages().length > 1) uni.navigateBack();
    else uni.redirectTo({ url: "/pages/coupon/list" });
};
const onSubmit = async () => {
    if (submitting.value) return;
    if (!validate()) return;
    form.minOrderAmount = form.reduceType === 2 ? 0 : Number(minAmountText.value);
    if (form.couponType === 1) {
        form.couponMoney = Number(couponMoneyText.value);
        form.couponDiscount = 0;
        form.maxOrderAmount = 0;
    } else {
        form.couponDiscount = Number(couponDiscountText.value);
        form.couponMoney = 0;
        form.maxOrderAmount = Number(maxAmountText.value) || 0;
    }
    form.sendNum = Number(sendNumText.value);
    form.limitNum = form.isNewUser === 1 ? 1 : Number(limitNumText.value);
    if (form.sendType === 0) {
        form.delayDay = Number(delayDayText.value) || 0;
        form.useDay = Number(useDayText.value) || 0;
    }
    const payload = {
        ...form,
        sendRangeData: form.sendRange === 3 ? form.sendRangeData : [],
        limitUserRank: form.isNewUser === 2 ? form.limitUserRank : []
    };
    submitting.value = true;
    try {
        if (isDetail.value) {
            await updateCoupon({ ...payload, id: couponId.value });
            uni.showToast({ title: "保存成功", icon: "none" });
            setTimeout(() => goBack(), 600);
        } else {
            await createCoupon(payload);
            showSuccess.value = true;
        }
    } catch (err: any) {
        uni.showToast({ title: err?.message || "提交失败", icon: "none" });
    } finally {
        submitting.value = false;
    }
};
const resetForm = () => {
    form.couponName = "";
    form.reduceType = 1;
    form.couponUnit = 1;
    form.sendRange = 0;
    form.sendRangeData = [];
    form.isShow = 0;
    form.couponDesc = "";
    form.limitUserRank = [];
    minAmountText.value = "";
    couponMoneyText.value = "";
    couponDiscountText.value = "";
    maxAmountText.value = "";
    delayDayText.value = "";
    useDayText.value = "";
    sendNumText.value = "1000";
    limitNumText.value = "1";
    form.sendType = 1;
    form.useStartDate = "";
    form.useEndDate = "";
    ensureDefaultDateRange();
    showSuccess.value = false;
};

onLoad(async (options: any) => {
    act.value = options?.act || "add";
    couponId.value = Number(options?.id || 0);
    queryCouponType.value = Number(options?.couponType || 0);
    queryIsNewUser.value = Number(options?.isNewUser || 0);
    if (isDetail.value && couponId.value) {
        try {
            const detail: any = await getCouponDetail({ id: couponId.value, couponType: queryCouponType.value, isNewUser: queryIsNewUser.value });
            Object.assign(form, detail);
            form.couponType = Number(detail.couponType) === 2 ? 2 : 1;
            form.reduceType = Number(detail.reduceType) === 2 ? 2 : 1;
            form.couponUnit = Number(detail.couponUnit) === 2 ? 2 : 1;
            const ranks = Array.isArray(detail.limitUserRank) ? detail.limitUserRank.map(Number) : [];
            form.limitUserRank = ranks;
            form.isNewUser = Number(detail.isNewUser) === 1 ? 1 : Number(detail.isNewUser) === 2 || ranks.length > 0 ? 2 : 0;
            form.sendType = Number(detail.sendType) === 0 ? 0 : 1;
            form.sendRange = detail.sendRange === 0 ? 0 : 3;
            form.sendRangeData = Array.isArray(detail.sendRangeData)
                ? detail.sendRangeData.map((item: any) => Number(item && typeof item === "object" ? item.productId ?? item.id : item))
                : [];
            form.isShow = detail.isShow ?? 0;
            form.couponDesc = detail.couponDesc ?? "";
            form.useStartDate = detail.useStartDate ?? "";
            form.useEndDate = detail.useEndDate ?? "";
            minAmountText.value = detail.minOrderAmount != null ? String(detail.minOrderAmount) : "";
            couponMoneyText.value = detail.couponMoney != null ? String(detail.couponMoney) : "";
            couponDiscountText.value = detail.couponDiscount != null ? String(detail.couponDiscount) : "";
            maxAmountText.value = detail.maxOrderAmount != null ? String(detail.maxOrderAmount) : "";
            delayDayText.value = detail.delayDay != null ? String(detail.delayDay) : "";
            useDayText.value = detail.useDay != null ? String(detail.useDay) : "";
            sendNumText.value = detail.sendNum != null ? String(detail.sendNum) : "";
            limitNumText.value = detail.limitNum != null ? String(detail.limitNum) : "";
            if (form.isNewUser === 2) loadRankList();
        } catch (err: any) {
            uni.showToast({ title: err?.message || "加载失败", icon: "none" });
        }
    } else {
        form.couponType = queryCouponType.value === 2 ? 2 : 1;
        form.isNewUser = queryIsNewUser.value === 1 || queryIsNewUser.value === 2 ? queryIsNewUser.value : 0;
        if (form.isNewUser === 1) {
            form.limitNum = 1;
            limitNumText.value = "1";
        }
        if (form.isNewUser === 2) loadRankList();
        ensureDefaultDateRange();
    }
});
</script>

<style scoped>
uni-page-body {
    background-color:#fff;
}
body,
.form {
    background-color:#fff;
}
.row {
    display:flex;
    align-items:center;
    min-height:100rpx;
    padding:20rpx 24rpx;
    border-bottom:1rpx solid #f2f3f5;
    box-sizing:border-box;
}
.row.block {
    display:block;
}
.row-label {
    flex-shrink:0;
    width:180rpx;
    font-size:28rpx;
    color:#333;
}
.row-content {
    flex:1;
    display:flex;
    align-items:center;
    justify-content:flex-end;
    min-width:0;
}
.row-suffix {
    margin-left:10rpx;
    font-size:28rpx;
    color:#333;
}
.row-arrow {
    margin-left:8rpx;
    font-size:36rpx;
    color:#c0c4cc;
}
.date-value {
    font-size:24rpx;
    color:#333;
    white-space:nowrap;
}
.date-value.ph {
    color:#b5b8bd;
    font-size:28rpx;
}
.ph {
    color:#b5b8bd;
    font-size:20rpx;
}
.amount-row {
    display:flex;
    align-items:center;
    justify-content:flex-end;
    padding:24rpx;
    border-bottom:1rpx solid #f2f3f5;
    background-color:#fff;
}
.amt-label,
.amt-unit {
    font-size:28rpx;
    color:#666;
}
.amt-sep {
    margin:0 24rpx;
    color:#e0e0e0;
}
.type-content {
    justify-content:flex-end;
}
.type-ic {
    width:44rpx;
    height:44rpx;
    margin-right:12rpx;
    border-radius:8rpx;
}
.type-name {
    font-size:28rpx;
    font-weight:600;
    color:#333;
}
.unit-switch {
    display:flex;
    align-items:center;
    margin:0 10rpx;
}
.unit-item {
    min-width:56rpx;
    height:48rpx;
    line-height:48rpx;
    padding:0 12rpx;
    text-align:center;
    font-size:26rpx;
    color:#666;
    background-color:#f2f3f5;
    border:1rpx solid #e0e0e0;
}
.unit-item:first-child {
    border-radius:8rpx 0 0 8rpx;
}
.unit-item:last-child {
    border-radius:0 8rpx 8rpx 0;
    border-left:none;
}
.unit-item.active {
    color:var(--general);
    background-color:var(--tag-bg);
    border-color:var(--general);
}
.extra-tip {
    padding:0 24rpx 16rpx;
    font-size:22rpx;
    color:#b5b8bd;
    background-color:#fff;
    text-align:right;
}
.ranks {
    display:flex;
    flex-wrap:wrap;
    gap:16rpx;
    margin-top:16rpx;
}
.rank-chip {
    padding:10rpx 28rpx;
    font-size:26rpx;
    color:#333;
    background-color:#f2f3f5;
    border:1rpx solid transparent;
    border-radius:8rpx;
}
.rank-chip.active {
    color:var(--general);
    background-color:var(--tag-bg);
    border-color:var(--general);
}
.rank-empty {
    font-size:26rpx;
    color:#b5b8bd;
}
.bottom-placeholder {
    height:calc(150rpx + var(--safe-bottom, 0px));
}
.bottom-bar {
    position:fixed;
    left:0;
    right:0;
    bottom:0;
    z-index:20;
    background-color:#fff;
    box-shadow:0 -2rpx 12rpx rgba(0,0,0,.04);
}
.create-btn {
    width:auto;
    margin:16rpx 24rpx;
    padding:0;
    height:88rpx;
    border:none;
    border-radius:var(--radius);
    font-size:30rpx;
    font-weight:600;
}
.create-btn:after {
    border:none;
}
.bottom-safe {
    height:var(--safe-bottom, 0px);
}
.dr-popup {
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
    padding:0 32rpx 24rpx;
}
.dr-header {
    position:relative;
    display:flex;
    align-items:center;
    justify-content:center;
    height:96rpx;
}
.dr-title {
    font-size:32rpx;
    font-weight:600;
    color:#333;
}
.dr-close {
    position:absolute;
    right:0;
    top:50%;
    transform:translateY(-50%);
    padding:8rpx;
    font-size:34rpx;
    color:#333;
}
.dr-inputs {
    display:flex;
    align-items:center;
    gap:20rpx;
    margin-bottom:32rpx;
}
.dr-input {
    flex:1;
    height:80rpx;
    line-height:80rpx;
    padding:0 24rpx;
    box-sizing:border-box;
    font-size:26rpx;
    color:#333;
    background-color:#f5f6f8;
    border-radius:12rpx;
}
.dr-input.ph {
    color:#b5b8bd;
}
.dr-tilde {
    color:#999;
}
.dr-actions {
    display:flex;
}
.dr-btn {
    flex:1;
    width:auto;
    margin:0;
    padding:0;
    height:84rpx;
    border:none;
    border-radius:42rpx;
    font-size:30rpx;
    font-weight:600;
}
.dr-btn:after {
    border:none;
}
.success {
    display:flex;
    flex-direction:column;
    align-items:center;
    padding-top:200rpx;
}
.success-icon {
    width:200rpx;
    height:200rpx;
    display:flex;
    align-items:center;
    justify-content:center;
}
.success-icon-bg {
    width:100%;
    height:100%;
}
.success-check {
    color:#fff;
    font-size:96rpx;
    font-weight:700;
    line-height:1;
}
.success-text {
    margin-top:32rpx;
    font-size:32rpx;
    font-weight:600;
    color:#1a1a1a;
}
.success-actions {
    display:flex;
    gap:28rpx;
    margin-top:80rpx;
}
.s-btn {
    min-width:200rpx;
    margin:0;
    padding:0 24rpx;
    height:84rpx;
    font-size:30rpx;
    border-radius:12rpx;
}
</style>
