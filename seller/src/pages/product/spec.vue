<template>
    <tig-layout :title="pageTitle" :border-bottom="true">
        <view class="page-body">
            <view v-if="skuType === 2" id="sec-spec" class="se-card">
                <view class="se-block">
                    <view class="se-block-head">
                        <text class="se-block-title">销售规格</text>
                        <text v-if="!structureLocked" class="se-add" @click="addGroup('spe')">+ 添加规格</text>
                    </view>
                    <view v-if="vendorMode" class="se-vendor-tip">该商品为供应商商品，暂不支持修改规格</view>
                    <view v-else-if="structureDisabled" class="se-vendor-tip">平台分配商品暂不支持修改规格结构</view>
                    <view v-for="(group, groupIndex) in form.attrList.spe" :key="'s' + groupIndex" class="se-group">
                        <view class="se-group-head">
                            <text class="se-group-label">规格名</text>
                            <tig-input
                                v-model="group.attrName"
                                placeholder="如：颜色"
                                :disabled="structureLocked"
                                :custom-style="nameInputStyle"
                                @blur="rebuildSkus"
                            ></tig-input>
                            <text v-if="!structureLocked" class="se-group-del" @click="removeGroup('spe', groupIndex)">删除</text>
                        </view>
                        <view class="se-tags">
                            <view v-for="(item, itemIndex) in group.attrList" :key="itemIndex" class="se-tag">
                                <text class="se-tag-text">{{ item.attrValue }}</text>
                                <text v-if="!structureLocked" class="se-tag-del" @click="removeValue('spe', groupIndex, itemIndex)">✕</text>
                            </view>
                        </view>
                        <view v-if="!structureLocked" class="se-value-add">
                            <input
                                v-model="speInputs[groupIndex]"
                                class="se-value-input"
                                placeholder="输入规格值后添加"
                                @confirm="addValue('spe', groupIndex)"
                            />
                            <text class="se-value-btn" @click="addValue('spe', groupIndex)">添加</text>
                        </view>
                    </view>
                </view>
                <view class="se-block no-border">
                    <view class="se-block-head">
                        <text class="se-block-title">规格明细</text>
                        <text v-if="form.productList.length > 1 && hasBatchField" class="se-add" @click="openBatch">批量设置</text>
                    </view>
                    <view v-for="(sku, index) in form.productList" :key="index" class="se-sku">
                        <view class="se-sku-title">{{ skuAttrText(sku) }}</view>
                        <SkuFields
                            :sku="sku"
                            :show-stock="showStock"
                            :show-sn-fields="!vendorMode"
                            :show-cost="!vendorMode"
                            :show-supply-price="vendorMode"
                            :price-disabled="priceDisabled"
                            :stock-disabled="stockDisabled"
                            :market-disabled="marketDisabled"
                            :cost-disabled="stockDisabled"
                            :sn-disabled="structureLocked"
                            @price-focus="onPriceFocus(sku)"
                            @price-blur="recalcMarketPrice(sku)"
                        ></SkuFields>
                    </view>
                    <view v-if="!form.productList.length" class="se-empty">请先添加销售规格并填写规格值</view>
                </view>
            </view>

            <view v-if="!vendorMode" id="sec-attr" class="se-card">
                <view class="se-block no-border">
                    <view class="se-block-head">
                        <text class="se-block-title">商品属性</text>
                        <text v-if="!structureDisabled" class="se-add" @click="addGroup('normal')">+ 添加属性</text>
                    </view>
                    <view v-for="(group, groupIndex) in form.attrList.normal" :key="'n' + groupIndex" class="se-group">
                        <view class="se-group-head">
                            <text class="se-group-label">属性名</text>
                            <tig-input v-model="group.attrName" placeholder="如：产地" :disabled="structureDisabled" :custom-style="nameInputStyle"></tig-input>
                            <text v-if="!structureDisabled" class="se-group-del" @click="removeGroup('normal', groupIndex)">删除</text>
                        </view>
                        <view class="se-tags">
                            <view v-for="(item, itemIndex) in group.attrList" :key="itemIndex" class="se-tag">
                                <text class="se-tag-text">{{ item.attrValue }}</text>
                                <text v-if="!structureDisabled" class="se-tag-del" @click="removeValue('normal', groupIndex, itemIndex)">✕</text>
                            </view>
                        </view>
                        <view v-if="!structureDisabled" class="se-value-add">
                            <input
                                v-model="normalInputs[groupIndex]"
                                class="se-value-input"
                                placeholder="输入属性值后添加"
                                @confirm="addValue('normal', groupIndex)"
                            />
                            <text class="se-value-btn" @click="addValue('normal', groupIndex)">添加</text>
                        </view>
                    </view>
                    <view v-if="!form.attrList.normal.length" class="se-empty">
                        {{ structureDisabled ? "暂无商品属性" : "暂无商品属性，点击右上角添加" }}
                    </view>
                </view>
            </view>

            <view v-if="!vendorMode" id="sec-extra" class="se-card">
                <view class="se-block no-border">
                    <view class="se-block-head">
                        <text class="se-block-title">附加服务</text>
                        <text v-if="!structureDisabled" class="se-add" @click="addGroup('extra')">+ 添加</text>
                    </view>
                    <view v-for="(group, groupIndex) in form.attrList.extra" :key="'e' + groupIndex" class="se-group">
                        <view class="se-group-head">
                            <text class="se-group-label">服务名</text>
                            <tig-input v-model="group.attrName" placeholder="如：延保" :disabled="structureDisabled" :custom-style="nameInputStyle"></tig-input>
                            <text v-if="!structureDisabled" class="se-group-del" @click="removeGroup('extra', groupIndex)">删除</text>
                        </view>
                        <view v-for="(item, itemIndex) in group.attrList" :key="itemIndex" class="se-extra-row">
                            <text class="se-extra-name">{{ item.attrValue }}</text>
                            <view class="se-extra-price">
                                <text class="se-extra-unit">加价</text>
                                <tig-input
                                    v-model="item.attrPrice"
                                    number-mode="decimal"
                                    :min="0"
                                    input-align="right"
                                    placeholder="0.00"
                                    :disabled="structureDisabled"
                                    :custom-style="extraPriceStyle"
                                ></tig-input>
                                <text class="se-extra-unit">元</text>
                            </view>
                            <text v-if="!structureDisabled" class="se-tag-del" @click="removeValue('extra', groupIndex, itemIndex)">✕</text>
                        </view>
                        <view v-if="!structureDisabled" class="se-value-add">
                            <input
                                v-model="extraInputs[groupIndex]"
                                class="se-value-input"
                                placeholder="输入服务项后添加"
                                @confirm="addValue('extra', groupIndex)"
                            />
                            <text class="se-value-btn" @click="addValue('extra', groupIndex)">添加</text>
                        </view>
                    </view>
                    <view v-if="!form.attrList.extra.length" class="se-empty">
                        {{ structureDisabled ? "暂无附加服务" : "暂无附加服务，点击右上角添加" }}
                    </view>
                </view>
            </view>
        </view>

        <view class="bottom-placeholder"></view>
        <view class="bottom-bar">
            <view class="bottom-inner">
                <tig-button2 theme class="done-btn" @click="onDone">完成</tig-button2>
            </view>
            <view class="bottom-safe"></view>
        </view>

        <tig-popup v-model:show="batchVisible" position="bottom" round="24rpx" :show-close="false">
            <view class="batch-panel">
                <view class="batch-head">
                    <text class="batch-title">批量设置</text>
                    <text class="batch-close iconfont icon-guanbi" @click="batchVisible = false"></text>
                </view>
                <view class="batch-tip">仅填写需要统一设置的项，留空的项不会覆盖各规格已有值</view>
                <view class="batch-body">
                    <view v-if="!vendorMode && !priceDisabled" class="batch-field">
                        <text class="batch-label">一口价</text>
                        <tig-input v-model="batch.skuPrice" number-mode="decimal" :min="0" input-align="right" placeholder="留空不修改"></tig-input>
                    </view>
                    <view v-if="showStock && !vendorMode && !stockDisabled" class="batch-field">
                        <text class="batch-label">库存</text>
                        <tig-input v-model="batch.skuStock" number-mode="integer" :min="0" input-align="right" placeholder="留空不修改"></tig-input>
                    </view>
                    <view v-if="!marketDisabled" :class="['batch-field', { 'no-border': vendorMode || structureDisabled }]">
                        <text class="batch-label">市场价</text>
                        <tig-input v-model="batch.marketPrice" number-mode="decimal" :min="0" input-align="right" placeholder="留空不修改"></tig-input>
                    </view>
                    <view v-if="!vendorMode && !stockDisabled" class="batch-field">
                        <text class="batch-label">成本价</text>
                        <tig-input v-model="batch.costPrice" number-mode="decimal" :min="0" input-align="right" placeholder="留空不修改"></tig-input>
                    </view>
                    <view v-if="!structureLocked" class="batch-field">
                        <text class="batch-label">规格编码</text>
                        <tig-input v-model="batch.skuSn" input-align="right" placeholder="留空不修改，自动追加序号"></tig-input>
                    </view>
                    <view v-if="!structureLocked" class="batch-field no-border">
                        <text class="batch-label">规格条码</text>
                        <tig-input v-model="batch.skuTsn" input-align="right" placeholder="留空不修改，自动追加序号"></tig-input>
                    </view>
                </view>
                <view class="batch-actions">
                    <tig-button2 theme class="batch-apply" @click="applyBatch">应用到全部规格</tig-button2>
                </view>
                <view class="batch-safe"></view>
            </view>
        </tig-popup>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { onLoad, onReady } from "@dcloudio/uni-app";
import SkuFields from "@/components/product/SkuFields.vue";
import { getVendorMaxPrice } from "@/api/productVendor";
import { buildSkuCombinations, emptySkuFields, getSpecBridge, skuAttrText, useMarketPriceRate } from "@/utils/specBridge";

type AttrKind = "normal" | "spe" | "extra";

const form = ref<any>({ attrList: { normal: [], spe: [], extra: [] }, productList: [emptySkuFields()] });
const skuType = ref(1);
const showStock = ref(true);
const priceDisabled = ref(false);
const stockDisabled = ref(false);
const marketDisabled = ref(false);
const vendorMode = ref(false);
const structureDisabled = ref(false);
const focusSection = ref("");

const structureLocked = computed(() => vendorMode.value || structureDisabled.value);
const hasBatchField = computed(() => !priceDisabled.value || !stockDisabled.value || !marketDisabled.value);
const pageTitle = computed(() => (vendorMode.value || structureDisabled.value ? "规格改价" : "规格 / 属性"));
const { recalcMarketPrice } = useMarketPriceRate();

const nameInputStyle = {
    flex: "1",
    backgroundColor: "#fff",
    border: "1rpx solid #e5e6eb",
    borderRadius: "8rpx",
    padding: "0 20rpx",
    height: "64rpx"
};
const extraPriceStyle = {
    flex: "none",
    width: "180rpx",
    backgroundColor: "#fff",
    border: "1rpx solid #e5e6eb",
    borderRadius: "8rpx",
    padding: "0 12rpx",
    height: "56rpx"
};

onLoad((options: any) => {
    const bridge = getSpecBridge();
    if (!bridge) {
        uni.showToast({ title: "页面已失效，请重新进入", icon: "none" });
        setTimeout(() => uni.navigateBack(), 500);
        return;
    }
    form.value = bridge.form;
    skuType.value = bridge.skuType;
    showStock.value = bridge.showStock;
    priceDisabled.value = !!bridge.priceDisabled;
    stockDisabled.value = !!bridge.stockDisabled;
    marketDisabled.value = bridge.marketDisabled === undefined ? !!bridge.stockDisabled : !!bridge.marketDisabled;
    vendorMode.value = !!bridge.vendorMode;
    structureDisabled.value = !!bridge.structureDisabled;
    focusSection.value = options?.focus || "";
});

onReady(() => {
    if (!focusSection.value) return;
    const selector = ({ spec: "#sec-spec", attr: "#sec-attr", extra: "#sec-extra" } as Record<string, string>)[focusSection.value];
    if (selector) setTimeout(() => uni.pageScrollTo({ selector, duration: 200 }), 100);
});

const onDone = () => uni.navigateBack();

const normalInputs = ref<string[]>([]);
const speInputs = ref<string[]>([]);
const extraInputs = ref<string[]>([]);
const inputsOf = (kind: AttrKind) => (kind === "normal" ? normalInputs : kind === "spe" ? speInputs : extraInputs);

const rebuildSkus = () => {
    if (skuType.value === 2) {
        form.value.productList = buildSkuCombinations(form.value.attrList.spe, form.value.productList);
    }
};

const addGroup = (kind: AttrKind) => {
    if (structureLocked.value) return;
    form.value.attrList[kind].push({ attrName: "", attrList: [] });
    inputsOf(kind).value.push("");
};

const removeGroup = (kind: AttrKind, index: number) => {
    if (structureLocked.value) return;
    form.value.attrList[kind].splice(index, 1);
    inputsOf(kind).value.splice(index, 1);
    if (kind === "spe") rebuildSkus();
};

const attrTypeOf: Record<AttrKind, number> = { normal: 0, spe: 1, extra: 2 };
const addValue = (kind: AttrKind, index: number) => {
    if (structureLocked.value) return;
    const value = (inputsOf(kind).value[index] || "").trim();
    if (!value) return;
    const group = form.value.attrList[kind][index];
    if (group.attrList.some((item: any) => item.attrValue === value)) {
        uni.showToast({ title: "该值已存在", icon: "none" });
        return;
    }
    group.attrList.push({
        attrValue: value,
        attrType: attrTypeOf[kind],
        attrName: group.attrName,
        attrPrice: kind === "extra" ? "" : undefined
    });
    inputsOf(kind).value[index] = "";
    if (kind === "spe") rebuildSkus();
};

const removeValue = (kind: AttrKind, groupIndex: number, itemIndex: number) => {
    if (structureLocked.value) return;
    form.value.attrList[kind][groupIndex].attrList.splice(itemIndex, 1);
    if (kind === "spe") rebuildSkus();
};

const onPriceFocus = async (sku: any) => {
    if (vendorMode.value && sku?.vendorProductSkuId) {
        try {
            sku.maxPrice = await getVendorMaxPrice({ vendorProductSkuId: sku.vendorProductSkuId });
        } catch {}
    }
};

const batchVisible = ref(false);
const batch = reactive({ skuPrice: "", skuStock: "", marketPrice: "", costPrice: "", skuSn: "", skuTsn: "" });
const openBatch = () => {
    batch.skuPrice = "";
    batch.skuStock = "";
    batch.marketPrice = "";
    batch.costPrice = "";
    batch.skuSn = "";
    batch.skuTsn = "";
    batchVisible.value = true;
};

const applyBatch = () => {
    const list = form.value.productList || [];
    let seq = 1;
    for (const sku of list) {
        if (!priceDisabled.value && batch.skuPrice !== "") {
            sku.skuPrice = batch.skuPrice;
            recalcMarketPrice(sku);
        }
        if (!vendorMode.value && showStock.value && !stockDisabled.value && batch.skuStock !== "") sku.skuStock = batch.skuStock;
        if (!marketDisabled.value && batch.marketPrice !== "") sku.marketPrice = batch.marketPrice;
        if (!vendorMode.value && !stockDisabled.value && batch.costPrice !== "") sku.costPrice = batch.costPrice;
        if (!structureLocked.value && batch.skuSn !== "") sku.skuSn = `${batch.skuSn}-${seq}`;
        if (!structureLocked.value && batch.skuTsn !== "") sku.skuTsn = `${batch.skuTsn}-${seq}`;
        seq++;
    }
    batchVisible.value = false;
    uni.showToast({ title: "已应用到全部规格", icon: "none" });
};
</script>

<style scoped>
uni-page-body {
    background-color:#f4f5f7;
}
body {
    background-color:#f4f5f7;
}
.page-body {
    padding:16rpx 24rpx 0;
}
.se-card {
    margin-bottom:16rpx;
    padding:8rpx 24rpx;
    background-color:#fff;
    border-radius:16rpx;
}
.se-block {
    padding:20rpx 0;
    border-bottom:1rpx solid #f2f3f5;
}
.se-block.no-border {
    border-bottom:none;
}
.se-block-head {
    display:flex;
    align-items:center;
    justify-content:space-between;
    margin-bottom:8rpx;
}
.se-vendor-tip {
    margin-bottom:12rpx;
    font-size:24rpx;
    color:#86909c;
    line-height:1.5;
}
.se-block-title {
    font-size:28rpx;
    font-weight:600;
    color:#1d2129;
}
.se-add {
    position:relative;
    font-size:26rpx;
    color:var(--general);
}
.se-add:after {
    content:"";
    position:absolute;
    top:-30rpx;
    bottom:-30rpx;
    left:-30rpx;
    right:-30rpx;
}
.se-group {
    margin-top:16rpx;
    padding:20rpx;
    background-color:#f7f8fa;
    border-radius:12rpx;
}
.se-group-head {
    display:flex;
    align-items:center;
    gap:16rpx;
}
.se-group-label {
    flex-shrink:0;
    font-size:26rpx;
    font-weight:500;
    color:#4e5969;
}
.se-group-del {
    flex-shrink:0;
    margin-left:16rpx;
    padding:8rpx 20rpx;
    font-size:24rpx;
    color:#f5222d;
    background-color:rgba(245,34,45,.08);
    border-radius:8rpx;
}
.se-tags {
    display:flex;
    flex-wrap:wrap;
    gap:16rpx;
    margin-top:16rpx;
}
.se-tag {
    display:flex;
    align-items:center;
    padding:8rpx 18rpx;
    background-color:#fff;
    border:1rpx solid #e5e6eb;
    border-radius:8rpx;
}
.se-tag-text {
    font-size:26rpx;
    color:#1d2129;
}
.se-tag-del {
    position:relative;
    margin-left:12rpx;
    font-size:22rpx;
    color:#86909c;
}
.se-tag-del:after {
    content:"";
    position:absolute;
    top:-30rpx;
    bottom:-30rpx;
    left:-30rpx;
    right:-30rpx;
}
.se-value-add {
    display:flex;
    align-items:center;
    gap:16rpx;
    margin-top:16rpx;
}
.se-value-input {
    flex:1;
    height:64rpx;
    padding:0 20rpx;
    background-color:#fff;
    border:1rpx solid #e5e6eb;
    border-radius:8rpx;
    font-size:26rpx;
}
.se-value-btn {
    flex-shrink:0;
    padding:12rpx 28rpx;
    background-color:var(--tag-bg);
    color:var(--general);
    font-size:26rpx;
    border-radius:8rpx;
}
.se-sku {
    margin-top:16rpx;
    padding:20rpx;
    background-color:#f7f8fa;
    border-radius:12rpx;
}
.se-sku-title {
    margin-bottom:12rpx;
    font-size:26rpx;
    font-weight:600;
    color:#1d2129;
}
.se-extra-row {
    display:flex;
    align-items:center;
    margin-top:16rpx;
}
.se-extra-name {
    flex:1;
    font-size:26rpx;
    color:#1d2129;
}
.se-extra-price {
    display:flex;
    align-items:center;
    gap:8rpx;
}
.se-extra-unit {
    font-size:26rpx;
    color:#86909c;
}
.se-empty {
    padding:30rpx 0;
    text-align:center;
    font-size:26rpx;
    color:#9a9a9a;
}
.bottom-placeholder {
    height:calc(140rpx + var(--safe-bottom, 0px));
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
.bottom-inner {
    padding:16rpx 24rpx;
}
.done-btn {
    width:100%;
    height:88rpx;
    border-radius:44rpx;
    font-size:30rpx;
    font-weight:600;
}
.bottom-safe {
    height:var(--safe-bottom, 0px);
}
.batch-panel {
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
    padding:0 32rpx;
}
.batch-head {
    position:relative;
    display:flex;
    align-items:center;
    justify-content:center;
    height:100rpx;
}
.batch-title {
    font-size:32rpx;
    font-weight:600;
    color:#1d2129;
}
.batch-close {
    position:absolute;
    right:0;
    top:50%;
    transform:translateY(-50%);
    padding:8rpx;
    font-size:32rpx;
    color:#86909c;
}
.batch-tip {
    padding-bottom:16rpx;
    font-size:24rpx;
    color:#86909c;
    line-height:1.5;
}
.batch-body {
    border-top:1rpx solid #f2f3f5;
}
.batch-field {
    display:flex;
    align-items:center;
    justify-content:space-between;
    min-height:88rpx;
    border-bottom:1rpx solid #f2f3f5;
}
.batch-field.no-border {
    border-bottom:none;
}
.batch-label {
    flex-shrink:0;
    width:160rpx;
    font-size:28rpx;
    color:#4e5969;
}
.batch-actions {
    padding:24rpx 0 8rpx;
}
.batch-apply {
    width:100%;
    height:88rpx;
    border-radius:44rpx;
    font-size:30rpx;
    font-weight:600;
}
.batch-safe {
    height:var(--safe-bottom, 0px);
}
</style>
