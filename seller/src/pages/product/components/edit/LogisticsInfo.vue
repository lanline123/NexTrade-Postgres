<template>
    <FormCard title="物流配送">
        <CycleDelivery v-if="showCycleDelivery" ref="cycleDeliveryRef" :form="form" :allow-multiple="allowMultiple"></CycleDelivery>

        <FormRow v-if="showDeliveryMethods" label="配送方式" required column>
            <view :class="['li-method', { disabled: isExamine }]">
                <view class="li-method-head">
                    <tig-checkbox
                        shape="square"
                        size="18"
                        :checked="Number(form.isLogistics) === 1"
                        :disabled="isExamine"
                        @change="toggleLogistics"
                    ></tig-checkbox>
                    <text class="li-method-title" @click="toggleLogistics">快递发货</text>
                </view>
                <view v-if="Number(form.isLogistics) === 1" class="li-method-body">
                    <view class="li-ship-mode">
                        <view :class="['li-mode-item', { active: form.fixedShippingType === 1, disabled: isExamine }]" @click="setShippingType(1)">
                            <text class="li-mode-dot"></text>
                            <text class="li-mode-text">固定运费</text>
                        </view>
                        <view :class="['li-mode-item', { active: form.fixedShippingType === 2, disabled: isExamine }]" @click="setShippingType(2)">
                            <text class="li-mode-dot"></text>
                            <text class="li-mode-text">运费模板</text>
                        </view>
                    </view>
                    <view v-if="form.fixedShippingType === 1" :class="['li-fee-row', { disabled: isExamine }]">
                        <tig-input
                            v-model="form.fixedShippingFee"
                            number-mode="decimal"
                            :min="0"
                            input-align="right"
                            placeholder="请输入运费"
                            :disabled="isExamine"
                            :custom-style="{ flex: 1, height: '100%' }"
                        ></tig-input>
                        <text class="li-suffix">元</text>
                    </view>
                    <view v-if="form.fixedShippingType === 1" class="li-tip">设置固定运费为 0 时，前台展示为包邮。</view>
                    <view v-if="form.fixedShippingType === 2" class="li-tpl-row">
                        <TigSelectShippingTpl
                            v-model="form.shippingTplId"
                            :options="config.shippingTplList || []"
                            :disabled="isExamine"
                        ></TigSelectShippingTpl>
                    </view>
                </view>
            </view>

            <view :class="['li-method', { disabled: isExamine || !pickupEnabled }]">
                <view class="li-method-head">
                    <tig-checkbox
                        shape="square"
                        size="18"
                        :checked="Number(form.isShopPickup) === 1"
                        :disabled="isExamine || !pickupEnabled"
                        @change="togglePickup"
                    ></tig-checkbox>
                    <text class="li-method-title" @click="togglePickup">到店自提</text>
                    <text v-if="!pickupEnabled" class="li-method-hint" @click.stop="openPickupSetting">未开启，去设置</text>
                </view>
                <view v-if="Number(form.isShopPickup) === 1" class="li-summary">
                    <view class="li-summary-row">
                        <text class="li-summary-label">系统自动完成备货</text>
                        <text class="li-summary-val">{{ pickupConfig.stockingStatus ? "已开启" : "已关闭" }}</text>
                    </view>
                    <view class="li-summary-row">
                        <text class="li-summary-label">可自提时间</text>
                        <view class="li-summary-val-col">
                            <template v-if="pickupConfig.pickupTimeStatus === 1 && pickupTimeList.length">
                                <text v-for="(item, index) in pickupTimeList" :key="index" class="li-summary-line">
                                    {{ item.startTime }}-{{ item.endTime }}
                                </text>
                            </template>
                            <text v-else-if="pickupConfig.pickupTimeStatus === 1">已开启自动完成备货</text>
                            <text v-else>已关闭</text>
                        </view>
                    </view>
                    <view class="li-summary-row">
                        <text class="li-summary-label">提货有效期</text>
                        <text class="li-summary-val">{{ pickupConfig.pickupEndStatus ? "已开启" : "已关闭" }}</text>
                    </view>
                    <text class="li-tip link" @click="openPickupSetting">去设置</text>
                </view>
            </view>

            <view :class="['li-method', { disabled: isExamine || !localDeliveryEnabled }]">
                <view class="li-method-head">
                    <tig-checkbox
                        shape="square"
                        size="18"
                        :checked="Number(form.isShopDelivery) === 1"
                        :disabled="isExamine || !localDeliveryEnabled"
                        @change="toggleLocalDelivery"
                    ></tig-checkbox>
                    <text class="li-method-title" @click="toggleLocalDelivery">同城配送</text>
                    <text v-if="!localDeliveryEnabled" class="li-method-hint" @click.stop="openLocalDeliverySetting">未开启，去设置</text>
                </view>
                <view v-if="Number(form.isShopDelivery) === 1" class="li-summary">
                    <view class="li-summary-row">
                        <text class="li-summary-label">配送区域(m)</text>
                        <text class="li-summary-val">{{ localDeliveryConfig.deliveryRadius ?? "-" }}</text>
                    </view>
                    <view class="li-summary-row">
                        <text class="li-summary-label">起送价(元)</text>
                        <text class="li-summary-val">{{ localDeliveryConfig.minOrderAmount ?? "-" }}</text>
                    </view>
                    <view class="li-summary-row">
                        <text class="li-summary-label">基础运费(元)</text>
                        <text class="li-summary-val">{{ localDeliveryConfig.baseDeliveryFee ?? "-" }}</text>
                    </view>
                    <view class="li-summary-row">
                        <text class="li-summary-label">叠加溢价</text>
                        <text class="li-summary-val">{{ localDeliveryEnabled ? "已开启" : "已关闭" }}</text>
                    </view>
                    <text class="li-tip link" @click="openLocalDeliverySetting">去设置</text>
                </view>
            </view>
        </FormRow>

        <template v-else-if="needShipping">
            <FormRow label="快递运费" column>
                <view class="li-ship-mode">
                    <view :class="['li-mode-item', { active: form.fixedShippingType === 1, disabled: isExamine }]" @click="setShippingType(1)">
                        <text class="li-mode-dot"></text>
                        <text class="li-mode-text">固定运费</text>
                    </view>
                    <view :class="['li-mode-item', { active: form.fixedShippingType === 2, disabled: isExamine }]" @click="setShippingType(2)">
                        <text class="li-mode-dot"></text>
                        <text class="li-mode-text">运费模板</text>
                    </view>
                </view>
            </FormRow>
            <FormRow v-if="form.fixedShippingType === 1" label="运费金额" no-border>
                <tig-input
                    v-model="form.fixedShippingFee"
                    number-mode="decimal"
                    :min="0"
                    input-align="right"
                    placeholder="请输入运费"
                    :disabled="isExamine"
                    :custom-style="{ flex: 'none', width: '240rpx' }"
                ></tig-input>
                <text class="li-suffix">元</text>
            </FormRow>
            <view v-if="form.fixedShippingType === 1" class="li-tip">设置固定运费为 0 时，前台展示为包邮。</view>
            <FormRow v-if="form.fixedShippingType === 2" label="选择模板" no-border>
                <TigSelectShippingTpl v-model="form.shippingTplId" :options="config.shippingTplList || []" :disabled="isExamine"></TigSelectShippingTpl>
            </FormRow>
        </template>
        <FormRow v-else label="配送方式" no-border>
            <text class="li-no-ship">无需配送</text>
        </FormRow>
    </FormCard>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import FormCard from "./FormCard.vue";
import FormRow from "./FormRow.vue";
import CycleDelivery from "./CycleDelivery.vue";
import TigSelectShippingTpl from "./TigSelectShippingTpl.vue";
import { useExamine } from "./examine";
import { getLocalDeliveryConfig, getShopPickupTpl } from "@/api/page";
import { useShopSettingStore } from "@/store/shopSetting";
import { openAdminPath } from "@/utils/index";
import { SHOP_ID_KEY } from "@/utils/storage";

const props = withDefaults(defineProps<{ form: Record<string, any>; config?: Record<string, any> }>(), { config: () => ({}) });
const shopSettingStore = useShopSettingStore();
const { isExamine } = useExamine();
const isEditing = computed(() => !!props.form.productId);
const examineLocked = computed(() => isExamine.value || shopSettingStore.isAssignExamineLocked(props.form.shopId, isEditing.value));
const needShipping = computed(() => [1, 7].includes(Number(props.form.productType)));
computed(() => !!props.form.vendorId);

// 原产物主包 RE 恒为 false：周期交付/多配送方式分支不可达，照抄
const featureEnabled = () => false;
const showDeliveryMethods = computed(() => featureEnabled());
const showCycleDelivery = computed(() => featureEnabled());
const allowMultiple = computed(() => featureEnabled());
watch(allowMultiple, (value) => {
    if (!value && Number(props.form.deliveryMode) === 2) {
        if (examineLocked.value) return;
        props.form.deliveryMode = 1;
    }
});

const cycleDeliveryRef = ref<any>(null);
const setShippingType = (type: number) => {
    if (!isExamine.value) props.form.fixedShippingType = type;
};
const openPickupSetting = () => openAdminPath("/setting/pickup-setting", "自提设置");
const openLocalDeliverySetting = () => openAdminPath("/setting/intra-city-delivery", "同城配送");
const toggleField = (field: string, enabled = true) => {
    if (!isExamine.value && enabled) props.form[field] = Number(props.form[field]) === 1 ? 0 : 1;
};
const toggleLogistics = () => toggleField("isLogistics");
const togglePickup = () => toggleField("isShopPickup", pickupEnabled.value);
const toggleLocalDelivery = () => toggleField("isShopDelivery", Boolean(localDeliveryEnabled.value));

const pickupConfig = reactive<any>({});
const pickupEnabled = computed(() => Number(pickupConfig.status) === 1);
const pickupTimeList = computed(() => pickupConfig.pickupTimeJson?.timeList || []);
const loadPickupConfig = async () => {
    if (!showDeliveryMethods.value) return;
    try {
        const shopId = Number(props.form.shopId) || Number(uni.getStorageSync(SHOP_ID_KEY)) || 0;
        const result: any = await getShopPickupTpl({ shopId });
        Object.assign(pickupConfig, result || {});
        if (!pickupEnabled.value) props.form.isShopPickup = 0;
    } catch {}
};

const localDeliveryConfig = reactive<any>({});
const localDeliveryEnabled = ref(0);
const loadLocalDeliveryConfig = async () => {
    if (!showDeliveryMethods.value) return;
    try {
        const shopId = Number(props.form.shopId) || Number(uni.getStorageSync(SHOP_ID_KEY)) || 0;
        const result: any = await getLocalDeliveryConfig(shopId > 0 ? { shopId } : undefined);
        localDeliveryConfig.deliveryRadius = result?.deliveryRadius;
        localDeliveryConfig.minOrderAmount = result?.minOrderAmount;
        localDeliveryConfig.baseDeliveryFee = result?.baseDeliveryFee;
        localDeliveryEnabled.value = Number(result?.enabled) || 0;
        if (!props.form.productId && localDeliveryEnabled.value) props.form.isShopDelivery = 1;
        if (!localDeliveryEnabled.value) props.form.isShopDelivery = 0;
    } catch {}
};
watch(
    showDeliveryMethods,
    (value) => {
        if (value) {
            loadPickupConfig();
            loadLocalDeliveryConfig();
        }
    },
    { immediate: true }
);

const validateShipping = () => {
    if (props.form.fixedShippingType === 1) {
        if (props.form.fixedShippingFee === "" || props.form.fixedShippingFee == null) {
            uni.showToast({ title: "请输入运费金额", icon: "none" });
            return false;
        }
    } else if (props.form.fixedShippingType === 2 && !props.form.shippingTplId) {
        uni.showToast({ title: "请选择运费模板", icon: "none" });
        return false;
    }
    return true;
};
const validate = () => {
    if (cycleDeliveryRef.value?.validate && !cycleDeliveryRef.value.validate()) return false;
    if (showDeliveryMethods.value) {
        if (Number(props.form.isLogistics) === 1 || Number(props.form.isShopPickup) === 1 || Number(props.form.isShopDelivery) === 1) {
            return !(Number(props.form.isLogistics) === 1 && !validateShipping());
        }
        uni.showToast({ title: "请选择配送方式", icon: "none" });
        return false;
    }
    return !needShipping.value || validateShipping();
};
defineExpose({ validate });
</script>

<style scoped>
.li-method {
    width:100%;
    padding:16rpx 0;
}
.li-method+.li-method {
    border-top:1rpx solid #f2f3f5;
}
.li-method.disabled {
    opacity:.72;
}
.li-method-head {
    display:flex;
    align-items:center;
    gap:12rpx;
}
.li-method-title {
    font-size:28rpx;
    color:#1d2129;
}
.li-method-hint {
    margin-left:auto;
    font-size:22rpx;
    color:var(--general);
}
.li-method-body {
    margin-top:16rpx;
    padding-left:48rpx;
}
.li-ship-mode {
    display:flex;
    gap:24rpx;
    width:100%;
}
.li-mode-item {
    display:flex;
    align-items:center;
    flex:1;
    padding:20rpx 24rpx;
    background-color:#f7f8fa;
    border:1rpx solid transparent;
    border-radius:12rpx;
}
.li-mode-item.active {
    background-color:var(--tag-bg);
    border-color:var(--general);
}
.li-mode-item.active .li-mode-dot {
    border-color:var(--general);
}
.li-mode-item.active .li-mode-dot:after {
    opacity:1;
}
.li-mode-item.active .li-mode-text {
    color:var(--general);
}
.li-mode-item.disabled {
    opacity:.6;
}
.li-mode-dot {
    position:relative;
    width:32rpx;
    height:32rpx;
    margin-right:14rpx;
    border:2rpx solid #c9cdd4;
    border-radius:50%;
}
.li-mode-dot:after {
    content:"";
    position:absolute;
    top:50%;
    left:50%;
    width:16rpx;
    height:16rpx;
    background-color:var(--general);
    border-radius:50%;
    transform:translate(-50%,-50%);
    opacity:0;
}
.li-mode-text {
    font-size:28rpx;
    color:#1d2129;
}
.li-fee-row {
    display:flex;
    align-items:center;
    background-color:#fff;
    border:1rpx solid #e5e6eb;
    border-radius:8rpx;
    padding:0 20rpx;
    height:80rpx;
    width:100%;
    box-sizing:border-box;
    margin-top:16rpx;
    transition:all .2s;
}
.li-fee-row.disabled {
    background-color:#f7f8fa;
    border-color:#e5e6eb;
}
.li-tpl-row {
    display:flex;
    align-items:center;
    margin-top:16rpx;
}
.li-suffix {
    margin-left:12rpx;
    font-size:28rpx;
    color:#4e5969;
}
.li-tip {
    padding:8rpx 0 0;
    font-size:24rpx;
    color:#86909c;
}
.li-tip.link {
    color:var(--general);
}
.li-summary {
    margin-top:12rpx;
    margin-left:48rpx;
    padding:16rpx;
    background:#f7f8fa;
    border-radius:12rpx;
}
.li-summary-row {
    display:flex;
    justify-content:space-between;
    gap:16rpx;
    padding:8rpx 0;
}
.li-summary-label {
    flex-shrink:0;
    font-size:24rpx;
    color:#86909c;
}
.li-summary-val, .li-summary-line {
    font-size:24rpx;
    color:#1d2129;
    text-align:right;
}
.li-summary-val-col {
    display:flex;
    flex-direction:column;
    align-items:flex-end;
    gap:4rpx;
}
.li-no-ship {
    font-size:28rpx;
    color:#86909c;
}
</style>
