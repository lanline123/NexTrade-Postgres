<template>
    <FormCard title="基本信息">
        <FormRow label="商品图片" required column>
            <view class="bi-media-wrap">
                <MediaUpload v-model="form.imgList" media-type="image" :max="15" :disabled="imageLocked"></MediaUpload>
                <text v-if="!form.imgList.length" class="bi-tip">首张图片自动作为商品主图，建议尺寸一致</text>
            </view>
        </FormRow>
        <FormRow label="商品视频" column>
            <MediaUpload v-model="form.productVideoInfo" media-type="video" :disabled="locked"></MediaUpload>
        </FormRow>
        <FormRow v-if="isGiftCard" label="礼品卡名称" required>
            <SelectGiftCardGroup v-model="form.giftCardGroupsId" :card-type="giftCardType" :disabled="locked"></SelectGiftCardGroup>
        </FormRow>
        <FormRow v-if="isECard" label="电子卡券组" required>
            <SelectECard v-model="form.cardGroupId" :options="config.eCardList || []" :disabled="locked"></SelectECard>
        </FormRow>
        <FormRow label="商品名称" required>
            <tig-input v-model="form.productName" :maxlength="120" input-align="right" placeholder="请输入商品名称" :disabled="nameLocked"></tig-input>
        </FormRow>
        <FormRow label="商品类目" required>
            <TigSelectCategory v-model="form.categoryId" :shop-id="shopId" :disabled="locked"></TigSelectCategory>
        </FormRow>
        <FormRow label="商品品牌">
            <TigSelectBrand v-model="form.brandId" :disabled="locked"></TigSelectBrand>
        </FormRow>
        <FormRow v-if="!isVendorProduct" label="商品重量">
            <tig-input
                v-model="form.productWeight"
                number-mode="decimal"
                :min="0"
                input-align="right"
                placeholder="请输入"
                :disabled="examineLocked"
                :custom-style="{ flex: 'none', width: '220rpx' }"
            ></tig-input>
            <text class="bi-suffix">kg</text>
        </FormRow>
        <FormRow v-if="!isVendorProduct" label="商品条码">
            <tig-input v-model="form.productTsn" :maxlength="60" input-align="right" placeholder="请输入商品条码" :disabled="examineLocked"></tig-input>
        </FormRow>
        <FormRow v-if="!isVendorProduct" label="商品编码">
            <tig-input v-model="form.productSn" :maxlength="60" input-align="right" placeholder="不填则系统自动生成" :disabled="examineLocked"></tig-input>
        </FormRow>
        <FormRow label="搜索关键词">
            <tig-input v-model="form.keywords" :maxlength="120" input-align="right" placeholder="多个关键词用空格分隔" :disabled="locked"></tig-input>
        </FormRow>
        <FormRow label="商品描述" column>
            <textarea
                v-model="form.productBrief"
                :class="['bi-textarea', { disabled: locked }]"
                placeholder="请输入商品描述"
                :maxlength="-1"
                :disabled="locked"
            ></textarea>
        </FormRow>
        <FormRow label="是否上架">
            <tig-radio v-model="form.productStatus" :options="statusOptions" :disabled="isExamine" @change="onStatusChange"></tig-radio>
        </FormRow>
        <FormRow label="定时上下架" no-border>
            <u-switch
                v-model="timedSwitch"
                :active-color="activeColor"
                inactive-color="rgb(230, 230, 230)"
                :size="22"
                :disabled="examineLocked"
            ></u-switch>
        </FormRow>
        <FormRow v-if="form.timedOffShelf === 1" :label="timedLabel" no-border @click="openDatetime">
            <text :class="['bi-date', { ph: !timedValue }]">{{ timedValue || "请选择时间" }}</text>
            <text class="bi-arrow iconfont icon-xiangyou"></text>
        </FormRow>
    </FormCard>
    <u-datetime-picker
        v-model="datetimeValue"
        :show="datetimeVisible"
        mode="datetime"
        :title="timedLabel"
        cancel-text="取消"
        confirm-text="确定"
        @confirm="onDatetimeConfirm"
        @cancel="datetimeVisible = false"
        @close="datetimeVisible = false"
    ></u-datetime-picker>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import FormCard from "./FormCard.vue";
import FormRow from "./FormRow.vue";
import MediaUpload from "./MediaUpload.vue";
import SelectECard from "./SelectECard.vue";
import SelectGiftCardGroup from "./SelectGiftCardGroup.vue";
import TigSelectBrand from "./TigSelectBrand.vue";
import TigSelectCategory from "./TigSelectCategory.vue";
import { useExamine } from "./examine";
import { useShopSettingStore } from "@/store/shopSetting";
import { useThemeStore } from "@/store/theme";
import { SHOP_ID_KEY } from "@/utils/storage";

const props = withDefaults(
    defineProps<{ form: Record<string, any>; config?: Record<string, any>; isEditing?: boolean; isVendorProduct?: boolean }>(),
    { config: () => ({}), isEditing: false, isVendorProduct: false }
);

const isECard = computed(() => Number(props.form.productType) === 3);
const isGiftCard = computed(() => [7, 8].includes(Number(props.form.productType)));
const giftCardType = computed(() => (Number(props.form.productType) === 7 ? 2 : 1));
const themeStore = useThemeStore();
const shopSettingStore = useShopSettingStore();
const { isExamine } = useExamine();
const activeColor = computed(() => themeStore.themeStyle["--general"] || "#3D5EFE");
const shopId = computed(() => Number(uni.getStorageSync(SHOP_ID_KEY)) || 0);
const examineLocked = computed(() => isExamine.value || shopSettingStore.isAssignExamineLocked(props.form.shopId, props.isEditing));
const locked = computed(() => examineLocked.value || props.isVendorProduct);
const nameLocked = computed(
    () => isExamine.value || shopSettingStore.isAssignNameLocked(props.form.shopId, props.isEditing) || props.isVendorProduct
);
const imageLocked = computed(
    () => isExamine.value || shopSettingStore.isAssignImageLocked(props.form.shopId, props.isEditing) || props.isVendorProduct
);

const statusOptions = [
    { label: "上架", value: 1 },
    { label: "下架", value: 0 }
];
const clearTimed = () => {
    props.form.timedOffShelf = 0;
    props.form.autoOnlineTime = null;
    props.form.autoOfflineTime = null;
};
const onStatusChange = () => {
    if (!examineLocked.value) clearTimed();
};
const timedSwitch = computed({
    get: () => props.form.timedOffShelf === 1,
    set: (value: boolean) => {
        if (examineLocked.value) return;
        if (value) {
            props.form.timedOffShelf = 1;
            if (Number(props.form.productStatus) === 1) props.form.autoOnlineTime = null;
            else props.form.autoOfflineTime = null;
        } else {
            clearTimed();
        }
    }
});
const isOnline = computed(() => Number(props.form.productStatus) === 1);
const timedLabel = computed(() => (isOnline.value ? "定时下架时间" : "定时上架时间"));
const timedValue = computed(() => (isOnline.value ? props.form.autoOfflineTime : props.form.autoOnlineTime) || "");

const pad = (value: number) => String(value).padStart(2, "0");
const datetimeVisible = ref(false);
const datetimeValue = ref(Date.now());
const parseDatetime = (value: string) => {
    if (!value) return Date.now();
    const [date, time = ""] = value.split(" ");
    const [year, month, day] = date.split("-").map(Number);
    const [hour = 0, minute = 0, second = 0] = time.split(":").map(Number);
    return new Date(year, (month || 1) - 1, day || 1, hour, minute, second).getTime();
};
const openDatetime = () => {
    if (examineLocked.value) return;
    datetimeValue.value = parseDatetime(timedValue.value);
    datetimeVisible.value = true;
};
const onDatetimeConfirm = (event: any) => {
    const date = new Date(event.value);
    const text = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
    if (isOnline.value) props.form.autoOfflineTime = text;
    else props.form.autoOnlineTime = text;
    datetimeVisible.value = false;
};

const validate = () => {
    if (!props.form.imgList?.length) {
        uni.showToast({ title: "请上传商品图片", icon: "none" });
        return false;
    }
    if (!props.form.productName?.trim()) {
        uni.showToast({ title: "请输入商品名称", icon: "none" });
        return false;
    }
    if (!props.form.categoryId) {
        uni.showToast({ title: "请选择商品类目", icon: "none" });
        return false;
    }
    if (isGiftCard.value && !props.form.giftCardGroupsId) {
        uni.showToast({ title: "请选择礼品卡", icon: "none" });
        return false;
    }
    if (isECard.value && !props.form.cardGroupId) {
        uni.showToast({ title: "请选择电子卡券组", icon: "none" });
        return false;
    }
    if (props.form.timedOffShelf === 1 && !timedValue.value) {
        uni.showToast({ title: `请选择${timedLabel.value}`, icon: "none" });
        return false;
    }
    return true;
};
defineExpose({ validate });
</script>

<style scoped>
.bi-media-wrap {
    width:100%;
}
.bi-tip {
    display:block;
    margin-top:16rpx;
    font-size:24rpx;
    color:#86909c;
    line-height:1.5;
}
.bi-suffix {
    margin-left:12rpx;
    font-size:28rpx;
    color:#4e5969;
}
.bi-textarea {
    width:100%;
    min-height:140rpx;
    padding:20rpx 24rpx;
    box-sizing:border-box;
    background-color:#f7f8fa;
    border-radius:12rpx;
    font-size:28rpx;
    color:#1d2129;
}
.bi-textarea.disabled {
    color:#c0c4cc;
    background-color:#f5f7fa;
}
.bi-date {
    font-size:28rpx;
    color:#1d2129;
}
.bi-date.ph {
    color:#b5b8bd;
}
.bi-arrow {
    margin-left:8rpx;
    font-size:26rpx;
    color:#c9cdd4;
}
</style>
