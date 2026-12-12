<template>
    <view class="cs">
        <FormRow label="交付周期" column>
            <view class="cs-radio-row">
                <view :class="['cs-radio', { active: cycleConfig.settingMode === 1, disabled: locked }]" @click="setSettingMode(1)">
                    <text class="cs-dot"></text>
                    <text class="cs-radio-label">统一设置</text>
                </view>
                <view
                    :class="['cs-radio', { active: cycleConfig.settingMode === 2, disabled: unifiedOnly || locked }]"
                    @click="setSettingMode(2)"
                >
                    <text class="cs-dot"></text>
                    <text class="cs-radio-label">SKU单独设置</text>
                </view>
            </view>
        </FormRow>
        <FormRow label="周期规格" column>
            <view class="cs-spec-tags">
                <view v-for="period in periodNums" :key="period" class="cs-tag">
                    <text>{{ period }}期</text>
                    <text v-if="!locked" class="cs-tag-del" @click="removePeriod(period)">✕</text>
                </view>
            </view>
            <view v-if="!locked" class="cs-spec-add">
                <input v-model="newPeriod" class="cs-spec-input" type="number" placeholder="输入期数后添加" @confirm="addPeriod" />
                <text class="cs-spec-btn" @click="addPeriod">添加</text>
            </view>
        </FormRow>
        <FormRow label="每期次数">
            <tig-input
                v-model="cycleConfig.timesPerPeriod"
                number-mode="integer"
                :min="1"
                input-align="right"
                placeholder="1"
                :disabled="locked"
                :custom-style="{ flex: 'none', width: '160rpx' }"
            ></tig-input>
            <text class="cs-suffix">次</text>
        </FormRow>
        <view class="cs-tip">周期购商品定价为统一配送总价，售后费用/退款将按每期价格均摊核算。</view>

        <view v-if="cycleConfig.settingMode === 1" class="cs-block">
            <text class="cs-block-title">规格明细</text>
            <view v-if="!specs.length" class="cs-empty">请先添加周期规格</view>
            <view v-for="(item, index) in specs" :key="index" class="cs-card">
                <view class="cs-card-head">{{ item.periodNum }}期</view>
                <FormRow label="展示名称" no-border>
                    <tig-input v-model="item.periodName" input-align="right" placeholder="请输入展示名称" :disabled="locked"></tig-input>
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
                    <text class="cs-suffix">元</text>
                </FormRow>
                <FormRow label="周期价" no-border>
                    <tig-input
                        v-model="item.cyclePrice"
                        number-mode="decimal"
                        :min="0"
                        input-align="right"
                        placeholder="0.00"
                        :disabled="priceLocked"
                    ></tig-input>
                    <text class="cs-suffix">元</text>
                </FormRow>
            </view>
        </view>
        <view v-else class="cs-block">
            <text class="cs-block-title">规格明细</text>
            <view v-if="!periodNums.length" class="cs-empty">请先添加周期规格</view>
            <template v-else>
                <view class="cs-tabs">
                    <view
                        v-for="period in periodNums"
                        :key="period"
                        :class="['cs-tab', { active: String(period) === activePeriod }]"
                        @click="activePeriod = String(period)"
                    >
                        {{ period }}期
                    </view>
                </view>
                <view v-if="!activeSkuSpecs.length" class="cs-empty">暂无规格明细</view>
                <view v-for="(item, index) in activeSkuSpecs" :key="index" :class="['cs-card', { disabled: item.disabled === 1 }]">
                    <view class="cs-card-head">
                        <text>{{ skuName(item) }}</text>
                        <text v-if="!locked" class="cs-toggle" @click="toggleSkuSpec(index)">{{ item.disabled === 1 ? "启用" : "禁用" }}</text>
                    </view>
                    <FormRow label="展示名称" no-border>
                        <tig-input v-model="item.periodName" input-align="right" placeholder="请输入展示名称" :disabled="locked"></tig-input>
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
                        <text class="cs-suffix">元</text>
                    </FormRow>
                    <FormRow label="周期价" no-border>
                        <tig-input
                            v-model="item.cyclePrice"
                            number-mode="decimal"
                            :min="0"
                            input-align="right"
                            placeholder="0.00"
                            :disabled="priceLocked"
                        ></tig-input>
                        <text class="cs-suffix">元</text>
                    </FormRow>
                </view>
            </template>
        </view>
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
const cycleConfig = computed(() => props.form.cycleConfig || {});
const specs = computed(() => props.form.cycleConfig?.specs || []);
const newPeriod = ref("");
const activePeriod = ref("");
const hasMultiSpec = computed(
    () => Number(props.form.skuType) === 2 || (props.form.attrList?.spe?.length ?? 0) > 0
);
const unifiedOnly = computed(() => !hasMultiSpec.value);

const setSettingMode = (mode: number) => {
    if (locked.value || (mode === 2 && unifiedOnly.value)) return;
    props.form.cycleConfig.settingMode = mode;
};
const periodNums = computed(() => {
    const fromCycleSpecs = cycleConfig.value.cycleSpecs || [];
    const fromSpecs = specs.value.map((item: any) => item.periodNum);
    return Array.from(new Set([...fromCycleSpecs, ...fromSpecs])).sort((a: any, b: any) => a - b);
});
const activeSkuSpecs = computed(() => specs.value.find((item: any) => String(item.periodNum) === activePeriod.value)?.skuSpecs || []);

const isEmpty = (value: any) => value === "" || value == null;
const isAutoName = (value: any) =>
    typeof value !== "string" || !value.trim() || /^共\d+期，配送\d+次$/.test(value.trim());
const timesPerPeriod = () => {
    const value = Number(cycleConfig.value.timesPerPeriod ?? 1);
    return Number.isFinite(value) && Number.isInteger(value) && value >= 1 ? value : 1;
};
const autoName = (period: number) => `共${period}期，配送${period * timesPerPeriod()}次`;

const ensureConfig = () => {
    const config = props.form.cycleConfig;
    if (!config) return;
    if (unifiedOnly.value) config.settingMode = 1;
    if (!Array.isArray(config.specs)) config.specs = [];
    if (!activePeriod.value && config.specs.length) activePeriod.value = String(config.specs[0].periodNum);
};
const skuSources = () =>
    (props.form.productList || [])
        .filter((item: any) => item && item.skuValue)
        .map((item: any) => ({ skuValue: String(item.skuValue), skuId: item.skuId, attrs: item.attrs || [] }));

const addPeriod = () => {
    if (locked.value) return;
    ensureConfig();
    const period = Number(newPeriod.value);
    if (!Number.isFinite(period) || !Number.isInteger(period) || period < 1) {
        newPeriod.value = "";
        return;
    }
    if (!props.form.cycleConfig.specs.some((item: any) => item.periodNum === period)) {
        props.form.cycleConfig.specs.push({
            periodNum: period,
            periodName: autoName(period),
            originalPrice: "",
            cyclePrice: "",
            skuSpecs: skuSources().map((sku: any) => ({
                skuValue: sku.skuValue,
                skuId: sku.skuId,
                attrs: sku.attrs || [],
                periodName: autoName(period),
                originalPrice: "",
                cyclePrice: "",
                disabled: 0
            }))
        });
        props.form.cycleConfig.specs.sort((a: any, b: any) => a.periodNum - b.periodNum);
        if (!activePeriod.value) activePeriod.value = String(period);
    }
    newPeriod.value = "";
};
const removePeriod = (period: number) => {
    if (locked.value) return;
    const config = props.form.cycleConfig;
    config.specs = config.specs.filter((item: any) => item.periodNum !== period);
    if (Array.isArray(config.cycleSpecs)) config.cycleSpecs = config.cycleSpecs.filter((item: any) => item !== period);
    if (activePeriod.value === String(period)) activePeriod.value = config.specs.length ? String(config.specs[0].periodNum) : "";
};
const skuName = (item: any) => (item.attrs || []).map((attr: any) => attr.attrValue).join(" / ") || "默认规格";

const syncSpecs = () => {
    ensureConfig();
    const config = props.form.cycleConfig;
    if (!config) return;
    const sources = skuSources();
    config.specs = (config.specs || []).map((spec: any) => {
        const period = spec.periodNum;
        const persisted = spec.cycleSpecId !== undefined && spec.cycleSpecId !== null;
        const next = {
            ...spec,
            periodName: spec.periodName && !isAutoName(spec.periodName) ? spec.periodName : autoName(period),
            originalPrice: persisted || !isEmpty(spec.originalPrice) ? spec.originalPrice : "",
            cyclePrice: persisted || !isEmpty(spec.cyclePrice) ? spec.cyclePrice : ""
        };
        const existing = spec.skuSpecs || [];
        if (persisted && sources.length === 0 && existing.length > 0) {
            next.skuSpecs = existing;
        } else if (sources.length > 0) {
            next.skuSpecs = sources.map((source: any) => {
                const matched = existing.find(
                    (item: any) => (item.skuId && source.skuId && item.skuId === source.skuId) || item.skuValue === source.skuValue
                );
                const matchedPersisted = matched?.cycleSpecId !== undefined && matched?.cycleSpecId !== null;
                return {
                    cycleSpecId: matched?.cycleSpecId,
                    skuValue: source.skuValue,
                    skuId: source.skuId,
                    attrs: source.attrs || [],
                    periodName: (matchedPersisted || (matched && !isAutoName(matched.periodName))) && matched?.periodName ? matched.periodName : autoName(period),
                    originalPrice:
                        (matchedPersisted || (matched && !isEmpty(matched.originalPrice))) && matched?.originalPrice !== undefined
                            ? matched.originalPrice
                            : "",
                    cyclePrice:
                        (matchedPersisted || (matched && !isEmpty(matched.cyclePrice))) && matched?.cyclePrice !== undefined
                            ? matched.cyclePrice
                            : "",
                    disabled: typeof matched?.disabled === "number" ? matched.disabled : 0
                };
            });
        }
        return next;
    });
    if (config.specs.length) {
        if (!activePeriod.value || !config.specs.some((item: any) => String(item.periodNum) === activePeriod.value))
            activePeriod.value = String(config.specs[0].periodNum);
    } else {
        activePeriod.value = "";
    }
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
watch(() => cycleConfig.value.timesPerPeriod, () => nextTick(syncSpecs));
watch(
    () => cycleConfig.value.settingMode,
    (mode) => {
        if (!props.form.cycleConfig) return;
        if (unifiedOnly.value && mode === 2) {
            props.form.cycleConfig.settingMode = 1;
            return;
        }
        nextTick(() => {
            syncSpecs();
            if (props.form.cycleConfig.settingMode === 2) {
                const config = props.form.cycleConfig;
                config.specs = (config.specs || []).map((spec: any) => ({
                    ...spec,
                    skuSpecs: (spec.skuSpecs || []).map((sku: any) => ({
                        ...sku,
                        periodName: isAutoName(sku.periodName) ? spec.periodName || autoName(spec.periodNum) : sku.periodName,
                        originalPrice: isEmpty(sku.originalPrice) ? spec.originalPrice ?? "" : sku.originalPrice,
                        cyclePrice: isEmpty(sku.cyclePrice) ? spec.cyclePrice ?? "" : sku.cyclePrice
                    }))
                }));
            } else {
                const config = props.form.cycleConfig;
                config.specs = (config.specs || []).map((spec: any) => {
                    const first = (spec.skuSpecs || [])[0];
                    return first
                        ? {
                              ...spec,
                              periodName: isAutoName(spec.periodName) ? first.periodName || autoName(spec.periodNum) : spec.periodName,
                              originalPrice: isEmpty(spec.originalPrice) ? first.originalPrice ?? "" : spec.originalPrice,
                              cyclePrice: isEmpty(spec.cyclePrice) ? first.cyclePrice ?? "" : spec.cyclePrice
                          }
                        : spec;
                });
            }
        });
    },
    { immediate: true }
);

const toggleSkuSpec = (index: number) => {
    if (locked.value) return;
    const spec = specs.value.find((item: any) => String(item.periodNum) === activePeriod.value);
    if (!spec || !Array.isArray(spec.skuSpecs)) return;
    const target = spec.skuSpecs[index];
    if (!target) return;
    if (target.disabled !== 1) {
        let enabled = 0;
        for (const item of specs.value) {
            for (const sku of item.skuSpecs || []) {
                const same = (target.skuId && sku.skuId === target.skuId) || (target.skuValue && sku.skuValue === target.skuValue);
                if (same && sku.disabled !== 1) enabled++;
            }
        }
        if (enabled <= 1) {
            uni.showToast({ title: "每个SKU至少保留一个周期规格", icon: "none" });
            return;
        }
    }
    target.disabled = target.disabled === 1 ? 0 : 1;
};

const validate = () => {
    const config = cycleConfig.value;
    if (!specs.value.length) {
        uni.showToast({ title: "请至少添加一个周期规格", icon: "none" });
        return false;
    }
    if (!config.timesPerPeriod || Number(config.timesPerPeriod) < 1) {
        uni.showToast({ title: "请填写每期次数", icon: "none" });
        return false;
    }
    if (config.settingMode === 1) {
        for (const item of specs.value) {
            if (!item.periodName) {
                uni.showToast({ title: "请填写展示名称", icon: "none" });
                return false;
            }
            if (isEmpty(item.originalPrice)) {
                uni.showToast({ title: "请填写划线价", icon: "none" });
                return false;
            }
            if (isEmpty(item.cyclePrice) || Number(item.cyclePrice) <= 0) {
                uni.showToast({ title: "请填写周期价且大于0", icon: "none" });
                return false;
            }
        }
    } else {
        for (const item of specs.value) {
            for (const sku of item.skuSpecs || []) {
                if (sku.disabled === 1) continue;
                if (!sku.periodName) {
                    uni.showToast({ title: "请填写展示名称", icon: "none" });
                    return false;
                }
                if (isEmpty(sku.originalPrice)) {
                    uni.showToast({ title: "请填写划线价", icon: "none" });
                    return false;
                }
                if (isEmpty(sku.cyclePrice) || Number(sku.cyclePrice) <= 0) {
                    uni.showToast({ title: "请填写周期价且大于0", icon: "none" });
                    return false;
                }
            }
        }
    }
    return true;
};
defineExpose({ validate });
</script>

<style scoped>
.cs {
    width:100%;
}
.cs-radio-row {
    display:flex;
    gap:40rpx;
}
.cs-radio {
    display:flex;
    align-items:center;
}
.cs-radio.disabled {
    opacity:.4;
    pointer-events:none;
}
.cs-dot {
    position:relative;
    width:32rpx;
    height:32rpx;
    margin-right:12rpx;
    border:2rpx solid #c9cdd4;
    border-radius:50%;
}
.cs-radio.active .cs-dot {
    border-color:var(--general);
}
.cs-radio.active .cs-dot:after {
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
.cs-radio-label {
    font-size:28rpx;
    color:#1d2129;
}
.cs-spec-tags {
    display:flex;
    flex-wrap:wrap;
    gap:16rpx;
    width:100%;
}
.cs-tag {
    display:flex;
    align-items:center;
    gap:10rpx;
    padding:10rpx 20rpx;
    background-color:#f2f3f5;
    border-radius:8rpx;
    font-size:26rpx;
    color:#1d2129;
}
.cs-tag-del {
    position:relative;
    font-size:22rpx;
    color:#86909c;
}
.cs-tag-del:after {
    content:"";
    position:absolute;
    top:-30rpx;
    bottom:-30rpx;
    left:-30rpx;
    right:-30rpx;
}
.cs-spec-add {
    display:flex;
    align-items:center;
    gap:16rpx;
    margin-top:16rpx;
    width:100%;
}
.cs-spec-input {
    flex:1;
    height:64rpx;
    padding:0 20rpx;
    background-color:#f7f8fa;
    border:1rpx solid #e5e6eb;
    border-radius:8rpx;
    font-size:26rpx;
}
.cs-spec-btn {
    flex-shrink:0;
    padding:12rpx 28rpx;
    background-color:var(--tag-bg);
    color:var(--general);
    font-size:26rpx;
    border-radius:8rpx;
}
.cs-suffix {
    margin-left:12rpx;
    font-size:28rpx;
    color:#4e5969;
}
.cs-tip {
    padding:8rpx 0 16rpx;
    font-size:24rpx;
    color:#86909c;
}
.cs-block {
    padding-top:16rpx;
}
.cs-block-title {
    font-size:28rpx;
    font-weight:600;
    color:#1d2129;
}
.cs-empty {
    padding:30rpx 0;
    text-align:center;
    font-size:26rpx;
    color:#9a9a9a;
}
.cs-tabs {
    display:flex;
    flex-wrap:wrap;
    gap:16rpx;
    margin:16rpx 0;
}
.cs-tab {
    padding:10rpx 28rpx;
    background-color:#f2f3f5;
    border:1rpx solid transparent;
    border-radius:8rpx;
    font-size:26rpx;
    color:#4e5969;
}
.cs-tab.active {
    background-color:var(--tag-bg);
    border-color:var(--general);
    color:var(--general);
}
.cs-card {
    margin-top:16rpx;
    padding:16rpx 20rpx;
    background-color:#f7f8fa;
    border-radius:12rpx;
}
.cs-card.disabled {
    opacity:.55;
}
.cs-card-head {
    display:flex;
    align-items:center;
    justify-content:space-between;
    margin-bottom:4rpx;
    font-size:26rpx;
    font-weight:600;
    color:#1d2129;
}
.cs-toggle {
    font-size:24rpx;
    font-weight:400;
    color:var(--general);
}
</style>
