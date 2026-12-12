<template>
    <tig-layout :title="pageTitle" border-bottom custom-back @back="handleBack">
        <view v-if="showSuccess" class="success">
            <view class="success-icon"><image class="success-icon-bg" :src="successIcon" mode="aspectFit"></image></view>
            <text class="success-text">发布成功</text>
            <view class="success-actions">
                <tig-button2 class="s-btn" @click="goHome">返回首页</tig-button2>
                <tig-button2 theme class="s-btn" @click="continuePublish">继续发布</tig-button2>
            </view>
        </view>
        <template v-else>
            <view v-if="loading" class="loading-wrap"><loading-box></loading-box></view>
            <view v-else class="form-body">
                <BasicInfo ref="basicRef" :form="form" :config="config" :is-editing="isEditing" :is-vendor-product="isVendorProduct"></BasicInfo>
                <SaleInfo ref="saleRef" v-model:is-limit="isLimit" v-model:sku-type="skuType" :form="form" :config="config" :is-editing="isEditing" :is-vendor-product="isVendorProduct"></SaleInfo>
                <LogisticsInfo ref="logisticsRef" :form="form" :config="config"></LogisticsInfo>
                <OrderInfo v-if="form.productType === 5 || form.productType === 6" ref="orderRef" :form="form"></OrderInfo>
                <DescInfo ref="descRef" :form="form" :is-editing="isEditing" :is-vendor-product="isVendorProduct"></DescInfo>
                <AdvancedInfo :form="form" :config="config" :is-editing="isEditing"></AdvancedInfo>
            </view>
            <view v-if="!isExamine" class="bottom-placeholder"></view>
            <view v-if="!isExamine" class="bottom-bar">
                <view class="bottom-inner">
                    <tig-button2 class="foot-btn cancel" @click="handleBack">取消</tig-button2>
                    <tig-button2 theme class="foot-btn confirm" :disabled="submitting" :loading="submitting" @click="submit">确认</tig-button2>
                </view>
                <view class="bottom-safe"></view>
            </view>
        </template>
        <tig-confirm ref="confirmRef"></tig-confirm>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, provide, reactive, ref } from "vue";
import { onBackPress, onLoad } from "@dcloudio/uni-app";
import BasicInfo from "./components/edit/BasicInfo.vue";
import SaleInfo from "./components/edit/SaleInfo.vue";
import LogisticsInfo from "./components/edit/LogisticsInfo.vue";
import OrderInfo from "./components/edit/OrderInfo.vue";
import DescInfo from "./components/edit/DescInfo.vue";
import AdvancedInfo from "./components/edit/AdvancedInfo.vue";
import { productFormExamineKey } from "./components/edit/examine";
import { useShopSettingStore } from "@/store/shopSetting";
import { useUserStore } from "@/store/user";
import { auditProductAgain, getProductConfig, getProductDetailById, normalizeSkuList, submitProduct } from "@/utils/specBridge";
import { staticResource } from "@/utils/index";
import { SHOP_ID_KEY } from "@/utils/storage";

const FIXED = 0;
const shopSettingStore = useShopSettingStore();
const userStore = useUserStore();
const successIcon = staticResource("common/success.png");
const act = ref("add");
const productId = ref(0);
const examine = ref(0);
provide(productFormExamineKey, examine);
const isExamine = computed(() => Number(examine.value) === 1);
const submitAction = computed(() => (act.value === "add" ? "create" : act.value === "copy" ? "copy" : "update"));
const isEditing = computed(() => (act.value === "detail" || act.value === "again") && productId.value > 0);
const isVendorProduct = computed(() => !!form.vendorId);
const pageTitle = computed(() => isExamine.value ? "商品详情" : act.value === "again" ? "修改商品（重新审核）" : act.value === "detail" ? "编辑商品" : "发布商品");
const loading = ref(true);
const submitting = ref(false);
const showSuccess = ref(false);
const form = reactive<any>({
    productType: 1, shopId: undefined, snType: 1, productName: "", imgList: [], productVideoInfo: [], categoryId: "", shopCategoryId: 0,
    brandId: "", productWeight: "", productTsn: "", productSn: "", keywords: "", productBrief: "", productStatus: 1, timedOffShelf: 0,
    autoOfflineTime: "", autoOnlineTime: "", attributesTplId: null, skuType: 1, productPrice: "", limitNumber: "", saleMode: 0,
    attrList: { normal: [], spe: [], extra: [] },
    productList: [{ skuPrice: "", skuStock: "", marketPrice: "", costPrice: "", skuSn: "", skuTsn: "" }],
    serviceList: [], serviceFeeList: [], giveIntegral: -1, rankIntegral: -1, integral: 0, isBest: 0, isNew: 0, isHot: 0,
    virtualSales: "", productRelated: [], productArticleList: [], noShipping: 0, fixedShippingType: 1, fixedShippingFee: "",
    shippingTplId: "", freeShipping: 0, isShopPickup: 1, isLogistics: 1, isShopDelivery: 1, deliveryMode: 1,
    productDescArr: [], virtualSample: "", paidContent: [], eCardList: [], cardGroupId: undefined, giftCardGroupsId: undefined,
    reservationTplId: null, reservationTimes: []
});
const skuType = ref(1);
const isLimit = ref(false);
const config = reactive<any>({ attrTplList: [], serviceList: [], shippingTplList: [], suppliersList: [], eCardList: [] });
const basicRef = ref<any>(null);
const saleRef = ref<any>(null);
const logisticsRef = ref<any>(null);
const orderRef = ref<any>(null);
const descRef = ref<any>(null);
const confirmRef = ref<any>(null);

const loadConfig = async () => {
    try {
        const shopId = Number(uni.getStorageSync(SHOP_ID_KEY)) || 0;
        const data: any = await getProductConfig({ shopId });
        config.attrTplList = data.attrTplList || [];
        config.shippingTplList = data.shippingTplList || [];
        config.suppliersList = data.suppliersList || [];
        config.eCardList = data.eCardList || [];
        form.eCardList = data.eCardList || [];
        const serviceIds = data.item?.productServiceIds || [];
        config.serviceList = (data.serviceList || []).map((item: any) => ({ ...item, check: serviceIds.includes(item.productServiceId) ? 1 : 0 }));
        form.serviceList = config.serviceList;
    } catch (error: any) {
        uni.showToast({ title: error?.message || "配置加载失败", icon: "none" });
    }
};
const initServiceFeeList = (detail: any) => {
    const isStore = Number(userStore.shopType) === 2;
    if (skuType.value === 1) {
        const type = isStore && detail.storeServerServiceFeeType != null ? detail.storeServerServiceFeeType : detail.platformServerServiceFeeType;
        const value = isStore && detail.storeServerServiceFeeValue != null ? detail.storeServerServiceFeeValue : detail.platformServerServiceFeeValue;
        form.serviceFeeList = [{ skuId: 0, skuName: "默认规格", serviceFeeType: type ?? FIXED, serviceFeeValue: value ?? 0 }];
        return;
    }
    if (skuType.value === 2 && form.productList?.length) {
        form.serviceFeeList = form.productList.map((item: any, index: number) => {
            const type = isStore && item.storeServerServiceFeeType != null ? item.storeServerServiceFeeType : item.platformServerServiceFeeType;
            const value = isStore && item.storeServerServiceFeeValue != null ? item.storeServerServiceFeeValue : item.platformServerServiceFeeValue;
            return { skuId: item.skuId ?? item.productSkuId ?? index, skuName: item.skuName || item.specValueNames || item.attrValueStr || "默认规格", serviceFeeType: type ?? FIXED, serviceFeeValue: value ?? 0 };
        });
    }
};
const normalizeProductType = () => {
    if (form.productType !== 1 && form.productType !== 7) {
        form.noShipping = 1;
        if (form.saleMode !== 0 || form.presaleConfig) { form.saleMode = 0; form.presaleConfig = undefined; }
    }
};
const validateAll = async () => {
    const validators = [basicRef.value?.validate, saleRef.value?.validate, logisticsRef.value?.validate, descRef.value?.validate];
    if (form.productType === 5 || form.productType === 6) validators.push(orderRef.value?.validate);
    for (const validate of validators.filter(Boolean)) if (!(await validate())) return false;
    return true;
};
const buildPayload = () => {
    const data = JSON.parse(JSON.stringify(form));
    data.skuType = skuType.value;
    if ((data.attrList?.spe?.length ?? 0) > 0) data.productStock = 0;
    data.productServiceIds = (data.serviceList || []).filter((item: any) => item.check === 1).map((item: any) => item.productServiceId);
    data.limitNumber = isLimit.value ? data.limitNumber : 0;
    if (data.presaleConfig?.saleMode) data.saleMode = data.presaleConfig.saleMode;
    delete data.presaleInfo;
    if (Number(data.deliveryMode) === 2 && data.cycleConfig) {
        if (Array.isArray(data.cycleConfig.deliveryWeekdays)) data.cycleConfig.deliveryWeekdays = data.cycleConfig.deliveryWeekdays.map((item: any) => Number(item)).filter((item: number) => Number.isFinite(item)).sort((a: number, b: number) => a - b);
        if (Array.isArray(data.cycleConfig.deliveryDays)) data.cycleConfig.deliveryDays = data.cycleConfig.deliveryDays.map((item: any) => Number(item)).filter((item: number) => Number.isFinite(item)).sort((a: number, b: number) => a - b);
    } else { data.deliveryMode = 1; delete data.cycleConfig; }
    if (skuType.value === 1) {
        const first = data.productList?.[0] || {};
        data.productPrice = first.skuPrice; data.productStock = first.skuStock; data.marketPrice = first.marketPrice; data.costPrice = first.costPrice;
        delete data.productList;
    } else {
        const prices = (data.productList || []).filter((item: any) => item.skuPrice && !isNaN(Number(item.skuPrice))).map((item: any) => Number(item.skuPrice));
        data.productPrice = prices.length > 0 ? Math.min(...prices) : data.productList?.[0]?.skuPrice;
        data.productStock = (data.productList || []).reduce((sum: number, item: any) => sum + (Number.isFinite(Number(item?.skuStock)) ? Number(item.skuStock) : 0), 0);
    }
    delete data.serviceList; delete data.suppliersList; delete data.shippingTplList; delete data.eCardList;
    data.virtualSales = Number(data.virtualSales) || 0;
    if (Number(data.timedOffShelf) !== 1) { data.autoOnlineTime = null; data.autoOfflineTime = null; }
    else if (Number(data.productStatus) === 1) data.autoOnlineTime = null;
    else data.autoOfflineTime = null;
    delete data.timedOffShelf;
    if (Array.isArray(data.attrList?.extra)) data.attrList.extra.forEach((group: any) => (group.attrList || []).forEach((item: any) => { item.attrPrice = item.attrPrice === "" || item.attrPrice == null ? 0 : Number(item.attrPrice) || 0; }));
    if (skuType.value === 1) data.productStock = Number(data.productStock) || 0;
    else if (Array.isArray(data.productList)) data.productList.forEach((item: any) => { item.skuStock = item.skuStock === "" || item.skuStock == null ? 0 : Number(item.skuStock) || 0; });
    if ((data.serviceFeeList?.length ?? 0) > 0) {
        if (skuType.value === 1) { data.serverServiceFeeType = data.serviceFeeList[0].serviceFeeType; data.serverServiceFeeValue = Number(data.serviceFeeList[0].serviceFeeValue) || 0; }
        else if (skuType.value === 2 && data.productList?.length) data.productList.forEach((item: any, index: number) => {
            const id = item.skuId ?? item.productSkuId ?? 0;
            const fee = id ? data.serviceFeeList.find((entry: any) => entry.skuId === id) : data.serviceFeeList[index];
            if (fee) { item.serverServiceFeeType = fee.serviceFeeType; item.serverServiceFeeValue = Number(fee.serviceFeeValue) || 0; }
        });
    }
    delete data.serviceFeeList; delete data.platformServerServiceFeeType; delete data.platformServerServiceFeeValue;
    delete data.storeServerServiceFeeType; delete data.storeServerServiceFeeValue; delete data.serverFeeEditable; delete data.serverServiceFeeEnabled;
    return data;
};
const submit = async () => {
    if (submitting.value) return;
    if (!(await validateAll())) return;
    submitting.value = true;
    try {
        const data = buildPayload();
        if (act.value === "detail" || act.value === "again") data.productId = productId.value;
        await submitProduct(submitAction.value, data);
        if (act.value === "again") await auditProductAgain({ id: productId.value });
        if (act.value === "detail" || act.value === "again") {
            uni.showToast({ title: act.value === "again" ? "已提交重新审核" : "保存成功", icon: "none" });
            setTimeout(goBack, 600);
        } else showSuccess.value = true;
    } catch (error: any) {
        uni.showToast({ title: error?.message || "提交失败", icon: "none" });
    } finally { submitting.value = false; }
};
const leaving = ref(false);
const goBack = () => { leaving.value = true; if (getCurrentPages().length > 1) uni.navigateBack(); else uni.reLaunch({ url: "/pages/index/index" }); };
const handleBack = async () => {
    if (showSuccess.value || isExamine.value) { goBack(); return; }
    const confirmed = await confirmRef.value?.showModal({ title: `要退出${pageTitle.value}吗？`, content: "退出后，当前修改的内容不会被保存", type: "warning", confirmText: "确定", cancelText: "取消" });
    if (confirmed) goBack();
};
onBackPress(() => {
    if (leaving.value || showSuccess.value) return false;
    if (isExamine.value) goBack(); else handleBack();
    return true;
});
const goHome = () => { leaving.value = true; uni.reLaunch({ url: "/pages/index/index" }); };
const resetForm = () => {
    Object.assign(form, {
        productName: "", imgList: [], productVideoInfo: [], categoryId: "", brandId: "", productWeight: "", productTsn: "", productSn: "",
        keywords: "", productBrief: "", productStatus: 1, timedOffShelf: 0, autoOfflineTime: "", autoOnlineTime: "", attributesTplId: null,
        productPrice: "", limitNumber: "", saleMode: 0, presaleConfig: undefined, attrList: { normal: [], spe: [], extra: [] },
        productList: [{ skuPrice: "", skuStock: "", marketPrice: "", costPrice: "", skuSn: "", skuTsn: "" }], productDescArr: [],
        virtualSample: "", paidContent: [], productRelated: [], isBest: 0, isNew: 0, isHot: 0, virtualSales: "", deliveryMode: 1,
        cycleConfig: undefined, fixedShippingType: 1, fixedShippingFee: "", shippingTplId: "", serviceFeeList: []
    });
    skuType.value = 1; form.skuType = 1; isLimit.value = false;
    form.serviceList = (config.serviceList || []).map((item: any) => ({ ...item, check: 0 }));
    normalizeProductType();
};
const continuePublish = () => { showSuccess.value = false; resetForm(); };
const loadDetail = async () => {
    try {
        const detail: any = await getProductDetailById(productId.value);
        if (detail.brandId == 0) detail.brandId = "";
        if (detail.shippingTplId == 0) detail.shippingTplId = "";
        if (detail.productPrice == 0) detail.productPrice = "0.00";
        if (detail.limitNumber === 0 || detail.limitNumber == null) { detail.limitNumber = ""; isLimit.value = false; } else isLimit.value = true;
        if (detail.productList?.length) { skuType.value = 2; detail.productList = normalizeSkuList(detail.productList); }
        else {
            detail.productList = [{ skuPrice: String(detail.productPrice || ""), skuStock: Number(detail.productStock) || 0, marketPrice: detail.marketPrice || "", costPrice: detail.costPrice || "", skuSn: detail.productSn || "", skuTsn: detail.productTsn || "" }];
            skuType.value = 1;
        }
        detail.timedOffShelf = detail.autoOnlineTime || detail.autoOfflineTime ? 1 : 0;
        Object.assign(form, detail);
        form.serviceList = (config.serviceList || []).map((item: any) => ({ ...item, check: detail.productServiceIds?.includes(item.productServiceId) ? 1 : 0 }));
        if (detail.presaleInfo) { form.presaleConfig = { ...detail.presaleInfo }; form.saleMode = detail.presaleInfo.saleMode; }
        else { form.saleMode = detail.saleMode ?? 0; form.presaleConfig = undefined; }
        form.skuType = skuType.value;
        initServiceFeeList(detail);
    } catch (error: any) {
        uni.showToast({ title: error?.message || "加载失败", icon: "none" });
        setTimeout(goBack, 600);
    }
};
onLoad(async (options: any) => {
    act.value = options?.act || "add";
    productId.value = Number(options?.id || 0);
    examine.value = Number(options?.examine || 0);
    if (options?.productType) form.productType = Number(options.productType);
    await Promise.all([loadConfig(), shopSettingStore.fetchStoreSetting()]);
    if (act.value !== "add" && productId.value) await loadDetail();
    normalizeProductType();
    loading.value = false;
});
</script>

<style scoped>
uni-page-body {
    background-color:#f4f5f7;
}
body {
    background-color:#f4f5f7;
}
.form-body {
    padding-bottom:20rpx;
}
.loading-wrap {
    padding-top:200rpx;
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
    display:flex;
    align-items:center;
    gap:24rpx;
    padding:16rpx 24rpx;
}
.foot-btn {
    flex:1;
    width:auto;
    margin:0;
    padding:0;
    height:88rpx;
    border:none;
    border-radius:44rpx;
    font-size:30rpx;
    font-weight:600;
}
.foot-btn:after {
    border:none;
}
.foot-btn.cancel {
    flex:0 0 220rpx;
    background-color:#f2f3f5;
    color:#333;
}
.bottom-safe {
    height:var(--safe-bottom, 0px);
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
    width:200rpx;
    height:200rpx;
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
