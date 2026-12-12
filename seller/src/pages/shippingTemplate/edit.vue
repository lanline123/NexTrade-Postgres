<template>
    <tig-layout :title="pageTitle">
        <view class="form" data-form-rev="dv-seller-0015">
            <view class="row" @click="nameRef?.focus?.()">
                <text class="row-label">模版名称</text>
                <view class="row-content">
                    <tig-input ref="nameRef" v-model="form.shippingTplName" :maxlength="30" input-align="right" placeholder="请输入模版名称"></tig-input>
                </view>
            </view>
            <view class="row" @click="showTimePicker = true">
                <text class="row-label">发货时间</text>
                <view class="row-content">
                    <text :class="['row-value', { ph: !form.shippingTime }]">{{ form.shippingTime || "请选择" }}</text>
                    <text class="row-arrow iconfont icon-xiangyou"></text>
                </view>
            </view>
            <view class="row">
                <text class="row-label">是否默认</text>
                <view class="row-content">
                    <u-switch v-model="isDefaultSwitch" :active-color="generalColor" inactive-color="rgb(230, 230, 230)" :size="25"></u-switch>
                </view>
            </view>
            <view class="row">
                <text class="row-label">是否包邮</text>
                <view class="row-content">
                    <tig-radio v-model="form.isFree" type="button" :options="freeOptions"></tig-radio>
                </view>
            </view>
            <template v-if="form.isFree === 0">
                <view class="row">
                    <text class="row-label">计价方式</text>
                    <view class="row-content">
                        <tig-radio v-model="form.pricingType" type="button" :options="pricingOptions" :disabled="isDetail"></tig-radio>
                    </view>
                </view>
                <view class="row" @click="goFreight">
                    <text class="row-label">运送方式</text>
                    <view class="row-content">
                        <text :class="['row-value', { ph: !freightConfigured }]">{{ freightConfigured ? "已配置" : "去配置" }}</text>
                        <text class="row-arrow iconfont icon-xiangyou"></text>
                    </view>
                </view>
            </template>
        </view>
        <view class="bottom-placeholder"></view>
        <view class="bottom-bar">
            <tig-button2 theme class="submit-btn" :disabled="submitting" :loading="submitting" @click="onSubmit">完成</tig-button2>
            <view class="bottom-safe"></view>
        </view>
        <tig-popup v-model:show="showTimePicker" position="bottom" round="24rpx" :show-close="false">
            <view class="picker">
                <view class="picker-head">
                    <text class="picker-cancel" @click="showTimePicker = false">取消</text>
                    <text class="picker-title">发货时间</text>
                    <text class="picker-confirm" @click="showTimePicker = false">完成</text>
                </view>
                <scroll-view class="picker-list" scroll-y>
                    <view
                        v-for="item in shippingTimeOptions"
                        :key="item"
                        :class="['picker-item', { active: form.shippingTime === item }]"
                        @click="onSelectTime(item)"
                    >
                        {{ item }}
                    </view>
                    <view class="picker-safe"></view>
                </scroll-view>
            </view>
        </tig-popup>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { createShippingTpl, getShippingTplDetail, updateShippingTpl } from "@/api/shippingTpl";
import { useThemeStore } from "@/store/theme";
import { setFreightBridge } from "@/utils/freightBridge";

const themeStore = useThemeStore();
const generalColor = computed(() => themeStore.themeStyle["--general"] || "#3D5EFE");
const nameRef = ref<any>(null);
const act = ref("add");
const tplId = ref(0);
const isDetail = computed(() => act.value === "detail");
const pageTitle = computed(() => (isDetail.value ? "修改运费模版" : "新建运费模版"));
const submitting = ref(false);
const shippingTimeOptions = [
    "4小时内",
    "8小时内",
    "12小时内",
    "16小时内",
    "20小时内",
    "1天内",
    "2天内",
    "3天内",
    "4天内",
    "5天内",
    "7天内",
    "8天内",
    "10天内",
    "12天内",
    "15天内",
    "17天内",
    "20天内",
    "25天内",
    "30天内",
    "45天内"
];
const freeOptions = [
    { label: "包邮", value: 1 },
    { label: "不包邮", value: 0 }
];
const pricingOptions = [
    { label: "按件计费", value: 1 },
    { label: "按重量计费", value: 2 }
];
const form = reactive<any>({
    shippingTplName: "",
    shippingTime: "",
    isDefault: 0,
    isFree: 0,
    pricingType: 1,
    shippingTypeId: 1,
    shippingTypeName: "快递",
    defaultRule: { startNumber: "", startPrice: "", addNumber: "", addPrice: "", freePrice: "" },
    areaRules: []
});
const isDefaultSwitch = computed({
    get: () => form.isDefault === 1,
    set: (value: boolean) => (form.isDefault = value ? 1 : 0)
});
// 原产物有此计价单位 computed 但未在模板中使用，照抄保留
const pricingUnit = computed(() => (form.pricingType === 1 ? "件" : "kg"));
void pricingUnit;
const freightConfigured = computed(() => Number(form.defaultRule.startNumber) > 0 || form.areaRules.length > 0);
const showTimePicker = ref(false);
const goFreight = () => {
    setFreightBridge({ pricingType: form.pricingType, defaultRule: form.defaultRule, areaRules: form.areaRules });
    uni.navigateTo({ url: "/pages/shippingTemplate/freight" });
};
const onSelectTime = (item: string) => {
    form.shippingTime = item;
    showTimePicker.value = false;
};
const zeroText = (value: any) => (value === "" || value == null ? "0" : String(value));
const toast = (title: string) => uni.showToast({ title, icon: "none" });
const validate = () => {
    if (!form.shippingTplName.trim()) {
        toast("请输入模版名称");
        return false;
    }
    if (form.isFree === 0) {
        const rule = form.defaultRule;
        if (!(Number(rule.startNumber) > 0 && Number(rule.addNumber) > 0)) {
            toast("请先在「运送方式」中配置默认运费");
            return false;
        }
        for (let index = 0; index < form.areaRules.length; index++) {
            const areaRule = form.areaRules[index];
            if (!areaRule.regionData.areaRegions.length) {
                toast(`请为第 ${index + 1} 条指定地区运费选择地区`);
                return false;
            }
            if (!(Number(areaRule.startNumber) > 0 && Number(areaRule.addNumber) > 0)) {
                toast(`请完整填写第 ${index + 1} 条指定地区运费`);
                return false;
            }
        }
    }
    return true;
};
const buildPayload = () => {
    const shippingTypeId = form.shippingTypeId || 1;
    const shippingTypeName = form.shippingTypeName || "快递";
    return {
        shippingTplName: form.shippingTplName,
        shippingTime: form.shippingTime,
        isDefault: form.isDefault,
        isFree: form.isFree,
        pricingType: form.pricingType,
        shippingTplInfo: [
            {
                shippingTypeId,
                shippingTypeName,
                isChecked: 1,
                defaultTplInfo: {
                    isDefault: 1,
                    shippingTypeId,
                    shippingTypeName,
                    startNumber: form.defaultRule.startNumber,
                    startPrice: zeroText(form.defaultRule.startPrice),
                    addNumber: form.defaultRule.addNumber,
                    addPrice: zeroText(form.defaultRule.addPrice),
                    freePrice: zeroText(form.defaultRule.freePrice),
                    regionData: { areaRegions: [], areaRegionNames: [] }
                },
                areaTplInfo: form.areaRules.map((rule: any) => ({
                    isDefault: 0,
                    shippingTypeId,
                    shippingTypeName,
                    startNumber: rule.startNumber,
                    startPrice: zeroText(rule.startPrice),
                    addNumber: rule.addNumber,
                    addPrice: zeroText(rule.addPrice),
                    freePrice: zeroText(rule.freePrice),
                    regionData: { areaRegions: rule.regionData.areaRegions, areaRegionNames: rule.regionData.areaRegionNames }
                }))
            }
        ]
    };
};
const onSubmit = async () => {
    if (submitting.value || !validate()) return;
    submitting.value = true;
    try {
        const payload = buildPayload();
        if (isDetail.value) await updateShippingTpl({ ...payload, id: tplId.value });
        else await createShippingTpl(payload);
        toast("保存成功");
        setTimeout(() => {
            if (getCurrentPages().length > 1) uni.navigateBack();
            else uni.redirectTo({ url: "/pages/shippingTemplate/list" });
        }, 600);
    } catch (err: any) {
        toast(err?.message || "提交失败");
    } finally {
        submitting.value = false;
    }
};

onLoad(async (options: any) => {
    act.value = options?.act || "add";
    tplId.value = Number(options?.id || 0);
    if (isDetail.value && tplId.value) {
        try {
            const detail: any = await getShippingTplDetail({ id: tplId.value });
            form.shippingTplName = detail.shippingTplName || "";
            form.shippingTime = detail.shippingTime || "";
            form.isDefault = detail.isDefault ?? 0;
            form.isFree = detail.isFree ?? 0;
            form.pricingType = detail.pricingType ?? 1;
            const infos = detail.shippingTplInfo || [];
            const info = infos.find((item: any) => item && item.defaultTplInfo) || infos[0];
            if (info) {
                form.shippingTypeId = info.shippingTypeId ?? 1;
                form.shippingTypeName = info.shippingTypeName ?? "快递";
                const defaultInfo = info.defaultTplInfo || {};
                form.defaultRule = {
                    startNumber: defaultInfo.startNumber ?? "",
                    startPrice: defaultInfo.startPrice ?? "",
                    addNumber: defaultInfo.addNumber ?? "",
                    addPrice: defaultInfo.addPrice ?? "",
                    freePrice: defaultInfo.freePrice ?? ""
                };
                form.areaRules = (info.areaTplInfo || []).map((rule: any) => ({
                    startNumber: rule.startNumber ?? "",
                    startPrice: rule.startPrice ?? "",
                    addNumber: rule.addNumber ?? "",
                    addPrice: rule.addPrice ?? "",
                    freePrice: rule.freePrice ?? "",
                    regionData: {
                        areaRegions: rule.regionData?.areaRegions || [],
                        areaRegionNames: rule.regionData?.areaRegionNames || []
                    }
                }));
            }
        } catch (err: any) {
            uni.showToast({ title: err?.message || "加载失败", icon: "none" });
        }
    }
});
</script>

<style scoped>
uni-page-body {
    background-color:#f5f6fa;
}
body {
    background-color:#f5f6fa;
}
.form {
    padding:24rpx;
}
.row {
    display:flex;
    align-items:center;
    min-height:104rpx;
    padding:24rpx 32rpx;
    background-color:#fff;
    border-radius:16rpx;
    margin-bottom:20rpx;
    box-sizing:border-box;
}
.row-label {
    flex-shrink:0;
    width:160rpx;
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
.row-value {
    font-size:28rpx;
    color:#333;
}
.row-value.ph {
    color:#b5b8bd;
}
.row-arrow {
    margin-left:8rpx;
    font-size:24rpx;
    color:#c0c4cc;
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
.submit-btn {
    width:auto;
    margin:16rpx 24rpx;
    padding:0;
    height:88rpx;
    border:none;
    border-radius:var(--radius);
    font-size:30rpx;
    font-weight:600;
}
.submit-btn:after {
    border:none;
}
.bottom-safe {
    height:var(--safe-bottom, 0px);
}
.picker {
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
}
.picker-head {
    display:flex;
    align-items:center;
    justify-content:space-between;
    height:96rpx;
    padding:0 32rpx;
    border-bottom:1rpx solid #f2f3f5;
}
.picker-cancel {
    font-size:28rpx;
    color:#86909c;
}
.picker-title {
    font-size:32rpx;
    font-weight:600;
    color:#1d2129;
}
.picker-confirm {
    font-size:28rpx;
    color:var(--general);
}
.picker-list {
    max-height:60vh;
}
.picker-item {
    padding:28rpx 32rpx;
    text-align:center;
    font-size:28rpx;
    color:#1d2129;
    border-bottom:1rpx solid #f7f8fa;
}
.picker-item.active {
    color:var(--general);
    font-weight:600;
}
.picker-safe {
    height:calc(20rpx + var(--safe-bottom, 0px));
}
</style>
