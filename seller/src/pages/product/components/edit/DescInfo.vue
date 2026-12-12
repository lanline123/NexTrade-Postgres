<template>
    <view class="desc-info">
        <FormCard v-if="isPaidContent" title="付费内容详情">
            <ProductDescEditor v-model="paidContent" :disabled="paidDisabled"></ProductDescEditor>
            <view class="di-tip">此处填写内容，将在商品付费后展示</view>
        </FormCard>
        <FormCard :title="isPaidContent ? '普通商品详情' : '商品详情'">
            <ProductDescEditor v-model="form.productDescArr" class="di-editor" :disabled="imageLocked"></ProductDescEditor>
        </FormCard>
        <FormCard v-if="isVirtual" title="虚拟商品信息">
            <textarea
                v-model="form.virtualSample"
                :class="['di-textarea', { disabled: examineLocked }]"
                placeholder="请填写虚拟商品信息，将在订单详情中展示"
                :maxlength="-1"
                :disabled="examineLocked"
            ></textarea>
        </FormCard>
    </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import FormCard from "./FormCard.vue";
import ProductDescEditor from "./ProductDescEditor.vue";
import { useExamine } from "./examine";
import { useShopSettingStore } from "@/store/shopSetting";

const props = withDefaults(defineProps<{ form: Record<string, any>; isEditing?: boolean; isVendorProduct?: boolean }>(), {
    isEditing: false,
    isVendorProduct: false
});
const shopSettingStore = useShopSettingStore();
const { isExamine } = useExamine();
const examineLocked = computed(() => isExamine.value || shopSettingStore.isAssignExamineLocked(props.form.shopId, props.isEditing));
const imageLocked = computed(() => isExamine.value || shopSettingStore.isAssignImageLocked(props.form.shopId, props.isEditing));
const paidDisabled = computed(() => imageLocked.value || props.isVendorProduct);
const isPaidContent = computed(() => Number(props.form.productType) === 4);
const isVirtual = computed(() => Number(props.form.productType) === 2);
const paidContent = computed({
    get: () => props.form.paidContent || [],
    set: (value: any[]) => {
        props.form.paidContent = value;
    }
});
const validate = () => {
    if (isPaidContent.value && !(props.form.paidContent || []).length) {
        uni.showToast({ title: "请添加付费内容", icon: "none" });
        return false;
    }
    if (isVirtual.value && !props.form.virtualSample?.trim()) {
        uni.showToast({ title: "请填写虚拟商品信息", icon: "none" });
        return false;
    }
    return true;
};
defineExpose({ validate });
</script>

<style scoped>
.desc-info :deep(.form-card) {
    padding-bottom:24rpx;
}
.di-editor {
    margin-top:16rpx;
}
.di-tip {
    padding:16rpx 0 0;
    font-size:24rpx;
    color:#86909c;
}
.di-textarea {
    width:100%;
    margin-top:16rpx;
    min-height:200rpx;
    padding:20rpx 24rpx;
    box-sizing:border-box;
    background-color:#f7f8fa;
    border-radius:12rpx;
    font-size:28rpx;
    color:#1d2129;
}
.di-textarea.disabled {
    color:#c0c4cc;
    background-color:#f5f7fa;
}
</style>
