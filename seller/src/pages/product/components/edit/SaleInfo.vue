<template>
    <view class="sale-info">
        <FormCard title="销售信息">
            <FormRow v-if="isNormalProduct && !isVendorProduct" label="销售模式" column>
                <tig-radio v-model="saleMode" :options="saleModeOptions" :disabled="examineLocked"></tig-radio>
            </FormRow>
            <PresaleConfig
                v-if="isNormalProduct && !isVendorProduct && saleMode !== 0"
                ref="presaleRef"
                v-model="presaleConfig"
                :product-list="form.productList"
                :disabled="examineLocked"
            ></PresaleConfig>
            <FormRow label="是否限购">
                <tig-radio v-model="limitValue" :options="limitOptions" :disabled="examineLocked"></tig-radio>
            </FormRow>
            <FormRow v-if="limitValue" label="限购数量" no-border>
                <tig-input
                    v-model="form.limitNumber"
                    number-mode="integer"
                    :min="1"
                    input-align="right"
                    placeholder="请输入每人限购数量"
                    :disabled="examineLocked"
                ></tig-input>
            </FormRow>
        </FormCard>

        <ServiceFeeConfig
            v-if="showServiceFee"
            ref="serviceFeeRef"
            v-model="serviceFeeList"
            :product-list="form.productList"
            :sku-type="skuTypeValue"
            :disabled="serviceFeeDisabled"
            :default-fee-rate="defaultFeeRate"
        ></ServiceFeeConfig>

        <FormCard title="商品规格">
            <FormRow v-if="canMultiSpec && !isVendorProduct" label="规格类型">
                <tig-radio v-model="skuTypeValue" :options="skuTypeOptions" :disabled="examineLocked"></tig-radio>
            </FormRow>
            <view v-if="isVendorProduct && skuTypeValue === 2" class="vendor-tip">该商品为供应商商品，暂不支持修改规格</view>
            <view v-else-if="examineLocked && !isExamine && skuTypeValue === 2" class="vendor-tip">平台分配商品暂不支持修改规格结构</view>
            <view v-if="skuTypeValue === 1" class="spec-unified">
                <SkuFields
                    :sku="firstSku"
                    :show-stock="showStock"
                    :show-sn-fields="false"
                    :show-cost="!isVendorProduct"
                    :show-supply-price="isVendorProduct"
                    :price-disabled="priceLocked"
                    :stock-disabled="stockLocked || isVendorProduct"
                    :market-disabled="marketDisabled"
                    :cost-disabled="stockLocked || isVendorProduct || isExamine"
                    :sn-disabled="examineLocked"
                    @price-focus="onPriceFocus(firstSku)"
                    @price-blur="recalcMarketPrice(firstSku)"
                ></SkuFields>
            </view>
            <view v-else class="spec-entry" @click="openSpec('spec')">
                <text class="spec-entry-label">销售规格</text>
                <view class="spec-entry-body">
                    <view v-if="form.productList.length" class="spec-chips">
                        <text v-for="(item, index) in previewSkus" :key="index" class="spec-chip">{{ skuAttrText(item) }}</text>
                        <text v-if="form.productList.length > previewSkus.length" class="spec-chip more">…</text>
                    </view>
                    <text v-else class="spec-entry-placeholder">{{ isVendorProduct ? "暂无规格" : "去添加规格" }}</text>
                    <text v-if="form.productList.length" class="spec-entry-count">
                        {{ isVendorProduct || (locked && !priceLocked) ? "去改价" : `共${form.productList.length}个` }}
                    </text>
                    <text class="spec-entry-arrow">›</text>
                </view>
            </view>
            <view v-if="!isVendorProduct" :class="['spec-entry', { locked }]" @click="openSpec('attr')">
                <text class="spec-entry-label">商品属性</text>
                <view class="spec-entry-body">
                    <text :class="['spec-entry-sub', { placeholder: attrSummary === '去设置' || attrSummary === '未设置' }]">{{ attrSummary }}</text>
                    <text v-if="!locked" class="spec-entry-arrow">›</text>
                </view>
            </view>
            <view v-if="!isVendorProduct" :class="['spec-entry no-border', { locked }]" @click="openSpec('extra')">
                <text class="spec-entry-label">附加服务</text>
                <view class="spec-entry-body">
                    <text :class="['spec-entry-sub', { placeholder: extraSummary === '去设置' || extraSummary === '未设置' }]">{{ extraSummary }}</text>
                    <text v-if="!locked" class="spec-entry-arrow">›</text>
                </view>
            </view>
        </FormCard>
    </view>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import FormCard from "./FormCard.vue";
import FormRow from "./FormRow.vue";
import PresaleConfig from "./PresaleConfig.vue";
import ServiceFeeConfig from "./ServiceFeeConfig.vue";
import { useExamine } from "./examine";
import SkuFields from "@/components/product/SkuFields.vue";
import { getServerFundSettings } from "@/api/page";
import { getVendorMaxPrice } from "@/api/productVendor";
import { useShopSettingStore } from "@/store/shopSetting";
import { buildSkuCombinations, emptySkuFields, setSpecBridge, skuAttrText, useMarketPriceRate } from "@/utils/specBridge";

const props = withDefaults(
    defineProps<{
        form: Record<string, any>;
        config?: Record<string, any>;
        isLimit?: boolean;
        skuType?: number;
        isEditing?: boolean;
        isVendorProduct?: boolean;
    }>(),
    { config: () => ({}), isLimit: false, skuType: 1, isEditing: false, isVendorProduct: false }
);
const emit = defineEmits(["update:isLimit", "update:skuType"]);

const shopSettingStore = useShopSettingStore();
const { isExamine } = useExamine();
const examineLocked = computed(() => isExamine.value || shopSettingStore.isAssignExamineLocked(props.form.shopId, props.isEditing));
const priceLocked = computed(() => isExamine.value || shopSettingStore.isAssignPriceLocked(props.form.shopId, props.isEditing));
const stockLocked = computed(() => isExamine.value || shopSettingStore.isAssignStockLocked(props.form.shopId, props.isEditing));
const locked = computed(() => examineLocked.value || props.isVendorProduct);
const isNormalProduct = computed(() => Number(props.form.productType) === 1);

const serviceFeeRef = ref<any>(null);
const serviceFeeEnabled = ref(false);
const defaultFeeRate = ref(0);
const showServiceFee = computed(() => Number(props.form.productType) === 5 && serviceFeeEnabled.value);
const serviceFeeDisabled = computed(() => props.form.serverFeeEditable !== undefined && !props.form.serverFeeEditable);
const serviceFeeList = computed({
    get: () => props.form.serviceFeeList || [],
    set: (value: any[]) => {
        props.form.serviceFeeList = value;
    }
});
const loadServiceFeeSettings = async () => {
    if (Number(props.form.productType) !== 5) return;
    try {
        const result: any = await getServerFundSettings({});
        serviceFeeEnabled.value = Number(result?.serverServiceFeeEnabled) === 1;
        defaultFeeRate.value = Number(result?.defaultServerServiceFeeRate) || 0;
    } catch {
        serviceFeeEnabled.value = true;
        defaultFeeRate.value = 0;
    }
};
watch(() => props.form.productType, loadServiceFeeSettings, { immediate: true });

const saleModeOptions = [
    { label: "现货销售", value: 0 },
    { label: "全款预售", value: 1 },
    { label: "定金预售", value: 2 }
];
const saleMode = computed({
    get: () => Number(props.form.saleMode || 0),
    set: (value: number) => {
        if (examineLocked.value) return;
        props.form.saleMode = value;
        if (value === 0) {
            props.form.presaleConfig = undefined;
            return;
        }
        const existing = props.form.presaleConfig && props.form.presaleConfig.saleMode === value ? props.form.presaleConfig : {};
        props.form.presaleConfig =
            value === 1
                ? { deliveryType: 1, ...existing, saleMode: 1 }
                : { depositType: 1, finalPaymentType: 1, deliveryType: 1, ...existing, saleMode: 2 };
    }
});
const presaleConfig = computed({
    get: () => props.form.presaleConfig || { saleMode: Number(props.form.saleMode) || 1, deliveryType: 1 },
    set: (value: any) => {
        props.form.presaleConfig = value;
    }
});
const presaleRef = ref<any>(null);

const limitValue = computed({
    get: () => props.isLimit,
    set: (value: boolean) => {
        if (!examineLocked.value) emit("update:isLimit", value);
    }
});
const limitOptions = [
    { label: "不限购", value: false },
    { label: "限购", value: true }
];

const canMultiSpec = computed(() => ![3, 7, 8].includes(Number(props.form.productType)));
watch(canMultiSpec, (value) => {
    if (!value && props.skuType === 2) setSkuType(1);
});
const showStock = computed(() => ![5, 6].includes(Number(props.form.productType)));
const skuTypeOptions = [
    { label: "统一规格", value: 1 },
    { label: "多规格", value: 2 }
];

const openSpec = (focus: string) => {
    if (isExamine.value) return;
    if (locked.value && focus !== "spec") return;
    if (locked.value && focus === "spec" && skuTypeValue.value !== 2) return;
    setSpecBridge({
        form: props.form,
        skuType: skuTypeValue.value,
        showStock: showStock.value,
        priceDisabled: priceLocked.value,
        stockDisabled: stockLocked.value || props.isVendorProduct,
        marketDisabled: !props.isVendorProduct ? undefined : false,
        vendorMode: props.isVendorProduct,
        structureDisabled: locked.value
    });
    uni.navigateTo({ url: `/pages/product/spec?focus=${focus}` });
};

const ensureUnifiedSku = () => {
    if (props.form.productList.length) {
        if (props.form.productList.length > 1) props.form.productList = [props.form.productList[0]];
    } else {
        props.form.productList = [emptySkuFields()];
    }
};
const savedSpe = ref<any[]>([]);
const savedSkus = ref<any[]>([]);
const setSkuType = (value: any) => {
    if (props.isVendorProduct || examineLocked.value) return;
    const type = Number(value) === 2 ? 2 : 1;
    emit("update:skuType", type);
    props.form.skuType = type;
    if (type === 2) {
        if (savedSpe.value.length > 0) {
            props.form.attrList.spe = JSON.parse(JSON.stringify(savedSpe.value));
            savedSpe.value = [];
        }
        if (savedSkus.value.length > 0) {
            props.form.productList = JSON.parse(JSON.stringify(savedSkus.value));
            savedSkus.value = [];
        } else {
            if (!props.form.attrList.spe.length) props.form.attrList.spe.push({ attrName: "", attrList: [] });
            props.form.productList = buildSkuCombinations(props.form.attrList.spe, props.form.productList);
        }
    } else {
        if (props.form.attrList.spe?.length) savedSpe.value = JSON.parse(JSON.stringify(props.form.attrList.spe));
        if (props.form.productList?.length && props.form.productList[0]?.skuValue)
            savedSkus.value = JSON.parse(JSON.stringify(props.form.productList));
        props.form.attrList.spe = [];
        ensureUnifiedSku();
        if (props.form.cycleConfig) props.form.cycleConfig.settingMode = 1;
    }
};
const skuTypeValue = computed({
    get: () => Number(props.skuType) || 1,
    set: (value: number) => setSkuType(value)
});
if (skuTypeValue.value === 1) ensureUnifiedSku();
onMounted(() => {
    if (skuTypeValue.value === 1) ensureUnifiedSku();
});

const firstSku = computed(() => props.form.productList[0]);
const previewSkus = computed(() => (props.form.productList || []).slice(0, 2));
const attrSummary = computed(() => {
    const count = (props.form.attrList?.normal || []).filter((item: any) => item.attrName?.trim()).length;
    return count ? `${count}个属性` : locked.value ? "未设置" : "去设置";
});
const extraSummary = computed(() => {
    const count = (props.form.attrList?.extra || []).filter((item: any) => item.attrName?.trim()).length;
    return count ? `${count}个服务` : locked.value ? "未设置" : "去设置";
});
const marketDisabled = computed(() => (isExamine.value ? true : props.isVendorProduct ? false : undefined));

const { recalcMarketPrice } = useMarketPriceRate();
const vendorPriceError = (sku: any) => {
    const price = Number(sku?.skuPrice);
    if (!Number.isFinite(price) || sku.skuPrice === "" || sku.skuPrice == null) return "请填写一口价";
    const supplyPrice = Number(sku?.supplyPrice);
    if (Number.isFinite(supplyPrice) && supplyPrice > 0 && price < supplyPrice) return `售价不可小于供货价${supplyPrice}`;
    const maxPrice = Number(sku?.maxPrice);
    return Number.isFinite(maxPrice) && maxPrice > 0 && price > maxPrice ? `价格最大不可超过${maxPrice}` : "";
};
const onPriceFocus = async (sku: any) => {
    if (props.isVendorProduct && sku?.vendorProductSkuId) {
        try {
            sku.maxPrice = await getVendorMaxPrice({ vendorProductSkuId: sku.vendorProductSkuId });
        } catch {}
    }
};

const validate = () => {
    if (!props.isVendorProduct && isNormalProduct.value && saleMode.value !== 0 && presaleRef.value?.validate && !presaleRef.value.validate())
        return false;
    if (limitValue.value && (props.form.limitNumber === "" || props.form.limitNumber == null)) {
        uni.showToast({ title: "请输入限购数量", icon: "none" });
        return false;
    }
    if (showServiceFee.value && serviceFeeRef.value?.validate && !serviceFeeRef.value.validate()) return false;
    if (![3, 7, 8].includes(Number(props.form.productType))) {
        const list = props.form.productList || [];
        if (skuTypeValue.value === 2 && !list.length) {
            uni.showToast({ title: "请完善销售规格", icon: "none" });
            return false;
        }
        for (const sku of list) {
            if (!props.isVendorProduct && skuTypeValue.value === 2) {
                const values = sku.attrValues?.length ? sku.attrValues : (sku.attrs || []).map((attr: any) => attr.attrValue);
                if (!values.length || values.some((value: any) => value === "" || value == null)) {
                    uni.showToast({ title: "请填写完整的规格信息", icon: "none" });
                    return false;
                }
            }
            if (props.isVendorProduct) {
                const error = vendorPriceError(sku);
                if (error) {
                    uni.showToast({ title: error, icon: "none" });
                    return false;
                }
            } else if (sku.skuPrice === "" || sku.skuPrice == null) {
                uni.showToast({ title: "请填写一口价", icon: "none" });
                return false;
            }
            if (showStock.value && (sku.skuStock === "" || sku.skuStock == null)) {
                uni.showToast({ title: "请填写库存", icon: "none" });
                return false;
            }
        }
    }
    return true;
};
defineExpose({ validate });
</script>

<style scoped>
.sale-info {
    display:contents;
}
.spec-unified {
    padding:4rpx 0;
}
.vendor-tip {
    padding:8rpx 0 16rpx;
    font-size:24rpx;
    color:#86909c;
    line-height:1.5;
}
.spec-entry {
    display:flex;
    align-items:center;
    justify-content:space-between;
    min-height:88rpx;
    padding:16rpx 0;
    border-bottom:1rpx solid #f2f3f5;
}
.spec-entry.no-border {
    border-bottom:none;
}
.spec-entry.locked {
    opacity:.85;
}
.spec-entry-label {
    flex-shrink:0;
    font-size:28rpx;
    color:#1d2129;
}
.spec-entry-body {
    display:flex;
    align-items:center;
    flex:1;
    min-width:0;
    margin-left:24rpx;
    justify-content:flex-end;
}
.spec-chips {
    display:flex;
    align-items:center;
    flex:1;
    min-width:0;
    gap:12rpx;
    overflow:hidden;
}
.spec-chip {
    flex-shrink:0;
    max-width:220rpx;
    padding:6rpx 16rpx;
    font-size:24rpx;
    color:#4e5969;
    background-color:#f4f5f7;
    border-radius:8rpx;
    white-space:nowrap;
    overflow:hidden;
    text-overflow:ellipsis;
}
.spec-chip.more {
    padding:6rpx 12rpx;
}
.spec-entry-placeholder {
    flex:1;
    font-size:26rpx;
    color:#c0c4cc;
    text-align:right;
}
.spec-entry-count {
    flex-shrink:0;
    margin-left:16rpx;
    font-size:26rpx;
    color:#86909c;
}
.spec-entry-sub {
    font-size:26rpx;
    color:#4e5969;
}
.spec-entry-sub.placeholder {
    color:#c0c4cc;
}
.spec-entry-arrow {
    flex-shrink:0;
    margin-left:8rpx;
    font-size:36rpx;
    color:#c0c4cc;
    line-height:1;
}
</style>
