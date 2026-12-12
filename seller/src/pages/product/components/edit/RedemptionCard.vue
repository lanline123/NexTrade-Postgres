<template>
    <view class="rc">
        <FormRow label="交付周期" column>
            <view class="rc-radio-row">
                <view :class="['rc-radio', { active: cycleConfig.settingMode === 1, disabled: locked }]" @click="setSettingMode(1)">
                    <text class="rc-dot"></text>
                    <text class="rc-radio-label">统一设置</text>
                </view>
                <view
                    :class="['rc-radio', { active: cycleConfig.settingMode === 2, disabled: unifiedOnly || locked }]"
                    @click="setSettingMode(2)"
                >
                    <text class="rc-dot"></text>
                    <text class="rc-radio-label">SKU单独设置</text>
                </view>
            </view>
        </FormRow>
        <FormRow label="兑换总次数">
            <tig-input
                v-model="cycleConfig.redeemTotalTimes"
                number-mode="integer"
                :min="1"
                input-align="right"
                placeholder="请输入兑换总次数"
                :disabled="locked"
                :custom-style="{ flex: 'none', width: '220rpx' }"
            ></tig-input>
            <text class="rc-suffix">次</text>
        </FormRow>
        <view class="rc-tip">用户在有效期内可执行兑换操作的累计最大次数。</view>
        <FormRow label="兑换生效时间" column>
            <view class="rc-radio-col">
                <view :class="['rc-radio', { active: cycleConfig.effectiveType === 1, disabled: locked }]" @click="setEffectiveType(1)">
                    <text class="rc-dot"></text>
                    <text class="rc-radio-label">付款完成后立即生效</text>
                </view>
                <view :class="['rc-radio', { active: cycleConfig.effectiveType === 2, disabled: locked }]" @click="setEffectiveType(2)">
                    <text class="rc-dot"></text>
                    <text class="rc-radio-label">付款完成后次日生效</text>
                </view>
                <view :class="['rc-radio', { active: cycleConfig.effectiveType === 3, disabled: locked }]" @click="setEffectiveType(3)">
                    <text class="rc-dot"></text>
                    <text class="rc-radio-label">延迟生效</text>
                </view>
                <view v-if="cycleConfig.effectiveType === 3" class="rc-inline">
                    <text class="rc-text">付款后</text>
                    <view class="rc-unit-tabs">
                        <text
                            :class="['rc-unit', { active: cycleConfig.effectiveDelayUnit === 1, disabled: locked }]"
                            @click="setEffectiveDelayUnit(1)"
                        >
                            按天
                        </text>
                        <text
                            :class="['rc-unit', { active: cycleConfig.effectiveDelayUnit === 2, disabled: locked }]"
                            @click="setEffectiveDelayUnit(2)"
                        >
                            按时
                        </text>
                    </view>
                    <tig-input
                        v-model="cycleConfig.effectiveDelayValue"
                        number-mode="integer"
                        :min="0"
                        input-align="center"
                        :disabled="locked"
                        :custom-style="smallInputStyle"
                    ></tig-input>
                    <text class="rc-text">{{ cycleConfig.effectiveDelayUnit === 2 ? "时" : "天" }}后生效</text>
                </view>
            </view>
        </FormRow>
        <FormRow label="兑换有效期" column no-border>
            <view class="rc-radio-col">
                <view :class="['rc-radio', { active: cycleConfig.validityType === 1, disabled: locked }]" @click="setValidityType(1)">
                    <text class="rc-dot"></text>
                    <text class="rc-radio-label">生效时间起长期有效</text>
                </view>
                <view :class="['rc-radio', { active: cycleConfig.validityType === 3, disabled: locked }]" @click="setValidityType(3)">
                    <text class="rc-dot"></text>
                    <text class="rc-radio-label">生效时间起一段时间内有效</text>
                </view>
                <view v-if="cycleConfig.validityType === 3" class="rc-inline">
                    <view class="rc-unit-tabs">
                        <text :class="['rc-unit', { active: cycleConfig.validityUnit === 1, disabled: locked }]" @click="setValidityUnit(1)">
                            按天
                        </text>
                        <text :class="['rc-unit', { active: cycleConfig.validityUnit === 2, disabled: locked }]" @click="setValidityUnit(2)">
                            按时
                        </text>
                    </view>
                    <tig-input
                        v-model="cycleConfig.validityValue"
                        number-mode="integer"
                        :min="1"
                        input-align="center"
                        :disabled="locked"
                        :custom-style="smallInputStyle"
                    ></tig-input>
                    <text class="rc-text">{{ cycleConfig.validityUnit === 2 ? "时" : "天" }}内有效</text>
                </view>
                <view :class="['rc-radio', { active: cycleConfig.validityType === 4, disabled: locked }]" @click="setValidityType(4)">
                    <text class="rc-dot"></text>
                    <text class="rc-radio-label">指定日期区间内有效</text>
                </view>
                <template v-if="cycleConfig.validityType === 4">
                    <view :class="['rc-date-row', { disabled: locked }]" @click="openPicker('start')">
                        <text class="rc-text">开始</text>
                        <text :class="['rc-date', { ph: !cycleConfig.validityStartDate }]">{{ cycleConfig.validityStartDate || "请选择" }}</text>
                    </view>
                    <view :class="['rc-date-row', { disabled: locked }]" @click="openPicker('end')">
                        <text class="rc-text">结束</text>
                        <text :class="['rc-date', { ph: !cycleConfig.validityEndDate }]">{{ cycleConfig.validityEndDate || "请选择" }}</text>
                    </view>
                </template>
            </view>
        </FormRow>

        <view class="rc-block">
            <text class="rc-block-title">规格明细</text>
            <template v-if="cycleConfig.settingMode === 1">
                <view v-if="!firstSpec" class="rc-empty">请先完成兑换总次数配置</view>
                <view v-else class="rc-card">
                    <view class="rc-card-head">{{ firstSpec.periodNum ? firstSpec.periodNum + "次" : "" }}</view>
                    <FormRow label="展示名称" no-border>
                        <tig-input v-model="firstSpec.displayName" input-align="right" placeholder="请输入展示名称" :disabled="locked"></tig-input>
                    </FormRow>
                    <FormRow label="划线价" no-border>
                        <tig-input
                            v-model="firstSpec.originalPrice"
                            number-mode="decimal"
                            :min="0"
                            input-align="right"
                            placeholder="0.00"
                            :disabled="priceLocked"
                        ></tig-input>
                        <text class="rc-suffix">元</text>
                    </FormRow>
                    <FormRow label="售价" no-border>
                        <tig-input
                            v-model="firstSpec.cyclePrice"
                            number-mode="decimal"
                            :min="0"
                            input-align="right"
                            placeholder="0.00"
                            :disabled="priceLocked"
                        ></tig-input>
                        <text class="rc-suffix">元</text>
                    </FormRow>
                </view>
            </template>
            <template v-else>
                <view v-if="!skuSpecs.length" class="rc-empty">暂无规格明细</view>
                <view v-for="(item, index) in skuSpecs" :key="index" :class="['rc-card', { disabled: item.disabled === 1 }]">
                    <view class="rc-card-head">
                        <text>{{ skuName(item) }}</text>
                        <text v-if="!locked" class="rc-toggle" @click="toggleSkuSpec(index)">{{ item.disabled === 1 ? "启用" : "禁用" }}</text>
                    </view>
                    <FormRow label="展示名称" no-border>
                        <tig-input v-model="item.displayName" input-align="right" placeholder="请输入展示名称" :disabled="locked"></tig-input>
                    </FormRow>
                    <FormRow label="划线价" no-border>
                        <tig-input
                            v-model="item.originalPrice"
                            number-mode="decimal"
                            :min="0"
                            input-align="right"
                            placeholder="0.00"
                            :disabled="priceLocked"
                        ></tig-input>
                        <text class="rc-suffix">元</text>
                    </FormRow>
                    <FormRow label="售价" no-border>
                        <tig-input
                            v-model="item.cyclePrice"
                            number-mode="decimal"
                            :min="0"
                            input-align="right"
                            placeholder="0.00"
                            :disabled="priceLocked"
                        ></tig-input>
                        <text class="rc-suffix">元</text>
                    </FormRow>
                </view>
            </template>
        </view>
        <u-datetime-picker
            v-model="pickerValue"
            :show="pickerVisible"
            mode="datetime"
            cancel-text="取消"
            confirm-text="确定"
            @confirm="onPickerConfirm"
            @cancel="pickerVisible = false"
            @close="pickerVisible = false"
        ></u-datetime-picker>
    </view>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import FormRow from "./FormRow.vue";
import { useExamine } from "./examine";
import { useShopSettingStore } from "@/store/shopSetting";

const props = defineProps<{ form: Record<string, any> }>();
const shopSettingStore = useShopSettingStore();
const { isExamine } = useExamine();
const isEditing = computed(() => !!props.form.productId);
const locked = computed(() => isExamine.value || shopSettingStore.isAssignExamineLocked(props.form.shopId, isEditing.value));
const priceLocked = computed(() => isExamine.value || shopSettingStore.isAssignPriceLocked(props.form.shopId, isEditing.value));
const smallInputStyle = { flex: "none", width: "120rpx" };
const cycleConfig = computed(() => props.form.cycleConfig || {});
const firstSpec = computed(() => (props.form.cycleConfig?.specs || [])[0]);
const skuSpecs = computed(() => firstSpec.value?.skuSpecs || []);
const hasMultiSpec = computed(() => Number(props.form.skuType) === 2 || (props.form.attrList?.spe?.length ?? 0) > 0);
const unifiedOnly = computed(() => !hasMultiSpec.value);

const setSettingMode = (mode: number) => {
    if (locked.value || (mode === 2 && unifiedOnly.value)) return;
    props.form.cycleConfig.settingMode = mode;
};
const setEffectiveType = (type: number) => {
    if (!locked.value) props.form.cycleConfig.effectiveType = type;
};
const setEffectiveDelayUnit = (unit: number) => {
    if (!locked.value) props.form.cycleConfig.effectiveDelayUnit = unit;
};
const setValidityType = (type: number) => {
    if (!locked.value) props.form.cycleConfig.validityType = type;
};
const setValidityUnit = (unit: number) => {
    if (!locked.value) props.form.cycleConfig.validityUnit = unit;
};

const isEmpty = (value: any) => value === "" || value == null;
const autoName = (times: number) => `有效期内，兑换${times}次`;
const isAutoName = (value: any) =>
    typeof value !== "string" || !value.trim() || /^有效期内，兑换\d+次$/.test(value.trim());
const skuName = (item: any) => (item.attrs || []).map((attr: any) => attr.attrValue).join(" / ") || "默认规格";

const syncSpecs = () => {
    const config = props.form.cycleConfig;
    if (config) {
        if (config.deliveryType === undefined) config.deliveryType = 2;
        if (config.settingMode === undefined) config.settingMode = 1;
        if (config.effectiveType === undefined) config.effectiveType = 1;
        if (config.effectiveDelayUnit === undefined) config.effectiveDelayUnit = 1;
        if (config.validityType === undefined) config.validityType = 1;
        if (config.validityUnit === undefined) config.validityUnit = 1;
        if (unifiedOnly.value) config.settingMode = 1;
        if (!Array.isArray(config.specs)) config.specs = [];
    }
    if (!config) return;
    const times = Number(config.redeemTotalTimes) || 0;
    const defaultName = times > 0 ? autoName(times) : "";
    if (config.settingMode === 1) {
        const spec = (config.specs && config.specs[0]) || {};
        const fallback = (spec.skuSpecs || []).find((item: any) => item.disabled !== 1) || spec.skuSpecs?.[0] || {};
        config.specs = [
            {
                ...spec,
                periodNum: times > 0 ? times : undefined,
                displayName:
                    spec.displayName && !isAutoName(spec.displayName)
                        ? spec.displayName
                        : fallback.displayName && !isAutoName(fallback.displayName)
                          ? fallback.displayName
                          : defaultName,
                originalPrice: isEmpty(spec.originalPrice) ? (isEmpty(fallback.originalPrice) ? "" : fallback.originalPrice) : spec.originalPrice,
                cyclePrice: isEmpty(spec.cyclePrice) ? (isEmpty(fallback.cyclePrice) ? "" : fallback.cyclePrice) : spec.cyclePrice,
                disabled: 0
            }
        ];
    } else {
        const sources = (props.form.productList || [])
            .filter((item: any) => item && item.skuValue)
            .map((item: any) => ({ skuValue: String(item.skuValue), skuId: item.skuId, attrs: item.attrs || [] }));
        const spec = (config.specs && config.specs[0]) || {};
        const existing = spec.skuSpecs || [];
        const nextSkuSpecs = sources.map((source: any) => {
            const matched = existing.find(
                (item: any) => (item.skuId && source.skuId && item.skuId === source.skuId) || item.skuValue === source.skuValue
            );
            return {
                skuValue: source.skuValue,
                skuId: source.skuId,
                attrs: source.attrs || [],
                displayName: matched?.displayName || (times > 0 ? autoName(times) : ""),
                originalPrice: matched?.originalPrice ?? "",
                cyclePrice: matched?.cyclePrice ?? "",
                disabled: matched?.disabled ?? 0
            };
        });
        config.specs = [
            {
                ...spec,
                periodNum: times > 0 ? times : undefined,
                displayName: spec.displayName && !isAutoName(spec.displayName) ? spec.displayName : times > 0 ? autoName(times) : "",
                skuSpecs: nextSkuSpecs
            }
        ];
    }
};

const pickerVisible = ref(false);
const pickerValue = ref(Date.now());
const pickerTarget = ref("start");
const pad = (value: number) => String(value).padStart(2, "0");
const formatDatetime = (timestamp: number) => {
    const date = new Date(timestamp);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:00`;
};
const openPicker = (target: string) => {
    if (locked.value) return;
    pickerTarget.value = target;
    pickerValue.value = Date.now();
    pickerVisible.value = true;
};
const onPickerConfirm = (event: any) => {
    if (pickerTarget.value === "start") props.form.cycleConfig.validityStartDate = formatDatetime(event.value);
    else props.form.cycleConfig.validityEndDate = formatDatetime(event.value);
    pickerVisible.value = false;
};

watch(
    () => [props.form.skuType, props.form.attrList?.spe?.length ?? 0],
    () => {
        if (unifiedOnly.value && props.form.cycleConfig?.settingMode === 2) props.form.cycleConfig.settingMode = 1;
        nextTick(syncSpecs);
    },
    { immediate: true }
);
watch(() => props.form.productList, () => nextTick(syncSpecs), { deep: true });
watch(() => [cycleConfig.value.redeemTotalTimes, cycleConfig.value.settingMode], () => nextTick(syncSpecs), { deep: true });

const toggleSkuSpec = (index: number) => {
    if (locked.value) return;
    const spec = (props.form.cycleConfig?.specs || [])[0];
    if (!spec || !Array.isArray(spec.skuSpecs)) return;
    const target = spec.skuSpecs[index];
    if (target) target.disabled = target.disabled === 1 ? 0 : 1;
};

const validateSpec = (item: any) => {
    if (!item.displayName) {
        uni.showToast({ title: "请填写展示名称", icon: "none" });
        return false;
    }
    if (isEmpty(item.cyclePrice) || Number(item.cyclePrice) <= 0) {
        uni.showToast({ title: "请填写售价且大于0", icon: "none" });
        return false;
    }
    return true;
};
const validate = () => {
    const config = cycleConfig.value;
    if (!config.redeemTotalTimes || Number(config.redeemTotalTimes) < 1) {
        uni.showToast({ title: "请填写兑换总次数", icon: "none" });
        return false;
    }
    if (config.effectiveType === 3 && (!config.effectiveDelayValue || Number(config.effectiveDelayValue) < 1)) {
        uni.showToast({ title: "请填写生效延迟时间", icon: "none" });
        return false;
    }
    if (config.validityType === 3 && (!config.validityValue || Number(config.validityValue) < 1)) {
        uni.showToast({ title: "请填写有效期时长", icon: "none" });
        return false;
    }
    if (config.validityType === 4 && !(config.validityStartDate && config.validityEndDate)) {
        uni.showToast({ title: "请选择有效期日期区间", icon: "none" });
        return false;
    }
    if (config.settingMode === 1) {
        if (!firstSpec.value) {
            uni.showToast({ title: "请完善规格明细", icon: "none" });
            return false;
        }
        if (!validateSpec(firstSpec.value)) return false;
    } else {
        const enabled = skuSpecs.value.filter((item: any) => item.disabled !== 1);
        if (!enabled.length) {
            uni.showToast({ title: "请至少启用一个规格", icon: "none" });
            return false;
        }
        for (const item of enabled) {
            if (!validateSpec(item)) return false;
        }
    }
    return true;
};
defineExpose({ validate });
</script>

<style scoped>
.rc {
    width:100%;
}
.rc-radio-row {
    display:flex;
    gap:40rpx;
}
.rc-radio-col {
    display:flex;
    flex-direction:column;
    gap:16rpx;
    width:100%;
}
.rc-radio {
    display:flex;
    align-items:center;
}
.rc-radio.disabled {
    opacity:.4;
    pointer-events:none;
}
.rc-dot {
    position:relative;
    width:32rpx;
    height:32rpx;
    margin-right:12rpx;
    border:2rpx solid #c9cdd4;
    border-radius:50%;
}
.rc-radio.active .rc-dot {
    border-color:var(--general);
}
.rc-radio.active .rc-dot:after {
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
.rc-radio-label {
    font-size:28rpx;
    color:#1d2129;
}
.rc-inline {
    display:flex;
    align-items:center;
    flex-wrap:wrap;
    gap:12rpx;
    padding-left:44rpx;
}
.rc-text {
    font-size:26rpx;
    color:#4e5969;
}
.rc-unit-tabs {
    display:flex;
    border:1rpx solid #e5e6eb;
    border-radius:8rpx;
    overflow:hidden;
}
.rc-unit {
    padding:8rpx 18rpx;
    font-size:24rpx;
    color:#4e5969;
    background-color:#fff;
}
.rc-unit.active {
    background-color:var(--general);
    color:#fff;
}
.rc-unit.disabled {
    opacity:.5;
    pointer-events:none;
}
.rc-date-row {
    display:flex;
    align-items:center;
    justify-content:space-between;
    padding:16rpx 24rpx;
    margin-left:44rpx;
    background-color:#f7f8fa;
    border-radius:10rpx;
}
.rc-date-row.disabled {
    opacity:.5;
    pointer-events:none;
}
.rc-date {
    font-size:26rpx;
    color:#1d2129;
}
.rc-date.ph {
    color:#b5b8bd;
}
.rc-suffix {
    margin-left:12rpx;
    font-size:28rpx;
    color:#4e5969;
}
.rc-tip {
    padding:8rpx 0 16rpx;
    font-size:24rpx;
    color:#86909c;
}
.rc-block {
    padding-top:16rpx;
}
.rc-block-title {
    font-size:28rpx;
    font-weight:600;
    color:#1d2129;
}
.rc-empty {
    padding:30rpx 0;
    text-align:center;
    font-size:26rpx;
    color:#9a9a9a;
}
.rc-card {
    margin-top:16rpx;
    padding:16rpx 20rpx;
    background-color:#f7f8fa;
    border-radius:12rpx;
}
.rc-card.disabled {
    opacity:.55;
}
.rc-card-head {
    display:flex;
    align-items:center;
    justify-content:space-between;
    margin-bottom:4rpx;
    font-size:26rpx;
    font-weight:600;
    color:#1d2129;
}
.rc-toggle {
    font-size:24rpx;
    font-weight:400;
    color:var(--general);
}
</style>
