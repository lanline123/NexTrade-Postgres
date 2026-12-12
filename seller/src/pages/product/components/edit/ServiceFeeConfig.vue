<template>
    <FormCard v-if="feeList.length" title="服务费明细">
        <view class="sfc-head">
            <text class="sfc-col name">规格名称</text>
            <text class="sfc-col fee">服务费用</text>
        </view>
        <view v-for="(item, index) in feeList" :key="item.skuId + '-' + index" class="sfc-row">
            <text class="sfc-col name">{{ item.skuName || "默认规格" }}</text>
            <view class="sfc-col fee sfc-fee-ctrl">
                <view :class="['sfc-type', { disabled: locked }]" @click="toggleType(index)">
                    {{ item.serviceFeeType === PERCENT ? "比例" : "固定" }}
                </view>
                <tig-input
                    v-model="item.serviceFeeValue"
                    number-mode="decimal"
                    :min="0"
                    :max="item.serviceFeeType === PERCENT ? 100 : undefined"
                    input-align="right"
                    placeholder="0"
                    :disabled="locked"
                    :custom-style="{ flex: 'none', width: '160rpx' }"
                    @change="emitList"
                    @blur="emitList"
                ></tig-input>
                <text class="sfc-unit">{{ item.serviceFeeType === PERCENT ? "%" : "元" }}</text>
            </view>
        </view>
        <view class="sfc-tip">服务费由商家承担，全额支付给服务员；按规格 × 件数计算，修改后仅对新订单生效。</view>
    </FormCard>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import FormCard from "./FormCard.vue";
import { useExamine } from "./examine";
import { skuAttrText } from "@/utils/specBridge";

const FIXED = 0;
const PERCENT = 1;

const props = withDefaults(
    defineProps<{ modelValue?: any[]; productList?: any[]; disabled?: boolean; defaultFeeRate?: number; skuType?: number }>(),
    { modelValue: () => [], productList: () => [], disabled: false, defaultFeeRate: 0, skuType: 1 }
);
const emit = defineEmits(["update:modelValue"]);

const { isExamine } = useExamine();
const locked = computed(() => props.disabled || isExamine.value);
const feeList = ref<any[]>([]);
let emitting = false;
const emitList = () => {
    emitting = true;
    emit(
        "update:modelValue",
        feeList.value.map((item) => ({
            skuId: item.skuId,
            skuName: item.skuName,
            serviceFeeType: item.serviceFeeType,
            serviceFeeValue: item.serviceFeeValue
        }))
    );
    nextTick(() => {
        emitting = false;
    });
};
const buildItem = (skuId: any, skuName: string, source?: any) => {
    const hasDefaultRate = Number(props.defaultFeeRate) > 0;
    return {
        skuId,
        skuName,
        serviceFeeType: source?.serviceFeeType ?? (hasDefaultRate ? PERCENT : FIXED),
        serviceFeeValue: source?.serviceFeeValue ?? (hasDefaultRate ? props.defaultFeeRate : 0)
    };
};

const rebuild = () => {
    const current = feeList.value;
    Number(props.defaultFeeRate);
    if (Number(props.skuType) !== 2) {
        const source = current.find((item) => item.skuId === 0) || props.modelValue?.[0];
        feeList.value = [buildItem(0, "默认规格", source)];
        emitList();
        return;
    }
    const products = props.productList || [];
    if (!products.length) {
        feeList.value = [buildItem(0, "默认规格", current[0] || props.modelValue?.[0])];
        emitList();
        return;
    }
    feeList.value = products.map((product, index) => {
        const skuId = Number(product.skuId ?? product.productSkuId ?? 0) || index;
        const skuName = skuAttrText(product);
        const source =
            current.find((item) => item.skuId === skuId) ||
            props.modelValue?.find((item) => item.skuId === skuId) ||
            current[index] ||
            props.modelValue?.[index];
        return buildItem(skuId, skuName, source);
    });
    emitList();
};
watch(() => [props.skuType, props.productList, props.defaultFeeRate], rebuild, { immediate: true, deep: true });

watch(
    () => props.modelValue,
    (value) => {
        if (emitting || !value?.length || !feeList.value.length || (value as any) === feeList.value) return;
        feeList.value = feeList.value.map((item, index) => {
            const source = value.find((entry) => entry.skuId === item.skuId) || value[index];
            return source
                ? {
                      ...item,
                      serviceFeeType: source.serviceFeeType ?? item.serviceFeeType,
                      serviceFeeValue: source.serviceFeeValue ?? item.serviceFeeValue
                  }
                : item;
        });
    },
    { deep: true }
);

const toggleType = (index: number) => {
    if (locked.value) return;
    const item = feeList.value[index];
    if (!item) return;
    item.serviceFeeType = item.serviceFeeType === PERCENT ? FIXED : PERCENT;
    item.serviceFeeValue = 0;
    emitList();
};

const validate = () => {
    emitList();
    for (const item of feeList.value) {
        if (item.serviceFeeValue === "" || item.serviceFeeValue == null) {
            uni.showToast({ title: "请输入服务费用", icon: "none" });
            return false;
        }
        const value = Number(item.serviceFeeValue);
        if (!Number.isFinite(value) || value < 0) {
            uni.showToast({ title: "服务费用格式不正确", icon: "none" });
            return false;
        }
        if (item.serviceFeeType === PERCENT && value > 100) {
            uni.showToast({ title: "比例不能超过100%", icon: "none" });
            return false;
        }
    }
    return true;
};
defineExpose({ validate, serviceFeeList: feeList });
</script>

<style scoped>
.sfc-head, .sfc-row {
    display:flex;
    align-items:center;
    padding:16rpx 0;
}
.sfc-head {
    border-bottom:1rpx solid #f2f3f5;
}
.sfc-head .sfc-col {
    font-size:24rpx;
    color:#86909c;
}
.sfc-row {
    border-bottom:1rpx solid #f2f3f5;
}
.sfc-row:last-of-type {
    border-bottom:none;
}
.sfc-col.name {
    flex:1;
    font-size:28rpx;
    color:#1d2129;
    padding-right:16rpx;
}
.sfc-col.fee {
    flex:1.4;
}
.sfc-fee-ctrl {
    display:flex;
    align-items:center;
    justify-content:flex-end;
    gap:8rpx;
}
.sfc-type {
    padding:8rpx 16rpx;
    background:#f2f3f5;
    border-radius:8rpx;
    font-size:24rpx;
    color:#4e5969;
}
.sfc-type.disabled {
    opacity:.6;
}
.sfc-unit {
    font-size:26rpx;
    color:#4e5969;
    min-width:32rpx;
}
.sfc-tip {
    padding:12rpx 0 4rpx;
    font-size:22rpx;
    color:#86909c;
    line-height:1.5;
}
</style>
