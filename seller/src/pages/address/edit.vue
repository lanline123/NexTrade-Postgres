<template>
    <tig-layout :title="pageTitle">
        <view class="form" data-form-rev="dv-seller-0002">
            <view class="row" @click="nameRef?.focus?.()">
                <text class="row-label"><text class="req">*</text>{{ personLabel }}</text>
                <view class="row-content">
                    <tig-input ref="nameRef" v-model="sender" :maxlength="30" input-align="right" :placeholder="`请输入${personLabel}`"></tig-input>
                </view>
            </view>
            <view class="row" @click="mobileRef?.focus?.()">
                <text class="row-label"><text class="req">*</text>联系方式</text>
                <view class="row-content">
                    <tig-input ref="mobileRef" v-model="mobile" :maxlength="20" input-align="right" placeholder="请输入联系方式"></tig-input>
                </view>
            </view>
            <view class="row" @click="provinceRef?.focus?.()">
                <text class="row-label"><text class="req">*</text>{{ placeLabel }}省份</text>
                <view class="row-content">
                    <tig-input ref="provinceRef" v-model="provinceName" :maxlength="30" input-align="right" placeholder="请输入省份"></tig-input>
                </view>
            </view>
            <view class="row" @click="cityRef?.focus?.()">
                <text class="row-label"><text class="req">*</text>{{ placeLabel }}城市</text>
                <view class="row-content">
                    <tig-input ref="cityRef" v-model="cityName" :maxlength="30" input-align="right" placeholder="请输入城市"></tig-input>
                </view>
            </view>
            <view class="row" @click="areaRef?.focus?.()">
                <text class="row-label"><text class="req">*</text>{{ placeLabel }}地区</text>
                <view class="row-content">
                    <tig-input ref="areaRef" v-model="areaName" :maxlength="30" input-align="right" placeholder="请输入地区"></tig-input>
                </view>
            </view>
            <view class="row row-textarea">
                <text class="row-label"><text class="req">*</text>详细地址</text>
                <view class="row-content">
                    <textarea v-model="address" class="textarea" :maxlength="120" placeholder="请输入详细地址" placeholder-class="textarea-ph" auto-height></textarea>
                </view>
            </view>
        </view>
        <view class="bottom-placeholder"></view>
        <view class="bottom-bar">
            <tig-button2 theme class="submit-btn" :disabled="submitting" :loading="submitting" @click="onSubmit">保存</tig-button2>
            <view class="bottom-safe"></view>
        </view>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { getShippingSettings, saveShipping } from "@/api/baseLogistics";
import { getCurrentShopDetail, saveShopSetting } from "@/api/main";
import { useUserStore } from "@/store/user";

const nameRef = ref<any>(null);
const mobileRef = ref<any>(null);
const provinceRef = ref<any>(null);
const cityRef = ref<any>(null);
const areaRef = ref<any>(null);
const type = ref("send");
const submitting = ref(false);
const userStore = useUserStore();
const isAdmin = computed(() => userStore.adminType === "admin");
const shopDetail = ref<any>({});
const shippingSettings = ref<any>({});
const emptyInfo = () => ({ sender: "", mobile: "", provinceName: "", cityName: "", areaName: "", address: "" });
const sendInfo = ref<any>(emptyInfo());
const receiveInfo = ref<any>(emptyInfo());
const currentInfo = computed(() => (type.value === "receive" ? receiveInfo.value : sendInfo.value));
const personLabel = computed(() => (type.value === "receive" ? "收货人" : "发货人"));
const placeLabel = computed(() => (type.value === "receive" ? "收货地" : "发货地"));
const pageTitle = computed(() => (type.value === "receive" ? "编辑收货地址" : "编辑发货地址"));
const textValue = (value: any) => (value && value !== "0" ? value : "");
const normalizeInfo = (source: any) => ({
    sender: textValue(source?.sender),
    mobile: textValue(source?.mobile),
    provinceName: textValue(source?.provinceName),
    cityName: textValue(source?.cityName),
    areaName: textValue(source?.areaName),
    address: textValue(source?.address)
});
const pickInfo = (source: any, infoType: string) => {
    const data = source || {};
    return infoType === "receive"
        ? {
              sender: data.receiveSender,
              mobile: data.receiveMobile,
              provinceName: data.receiveProvinceName,
              cityName: data.receiveCityName,
              areaName: data.receiveAreaName,
              address: data.receiveAddress
          }
        : {
              sender: data.sender,
              mobile: data.mobile,
              provinceName: data.provinceName,
              cityName: data.cityName,
              areaName: data.areaName,
              address: data.address
          };
};
const fieldModel = (field: string) =>
    computed({
        get: () => textValue(currentInfo.value[field]),
        set: (value: any) => {
            currentInfo.value[field] = value;
        }
    });
const sender = fieldModel("sender");
const mobile = fieldModel("mobile");
const provinceName = fieldModel("provinceName");
const cityName = fieldModel("cityName");
const areaName = fieldModel("areaName");
const address = fieldModel("address");
const toast = (title: string) => uni.showToast({ title, icon: "none" });
const validate = () => {
    if (!sender.value.trim()) {
        toast(`请输入${personLabel.value}`);
        return false;
    }
    if (!mobile.value.trim()) {
        toast("请输入联系方式");
        return false;
    }
    if (!provinceName.value.trim()) {
        toast(`请输入${placeLabel.value}省份`);
        return false;
    }
    if (!cityName.value.trim()) {
        toast(`请输入${placeLabel.value}城市`);
        return false;
    }
    if (!areaName.value.trim()) {
        toast(`请输入${placeLabel.value}地区`);
        return false;
    }
    if (!address.value.trim()) {
        toast("请输入详细地址");
        return false;
    }
    return true;
};
const buildAdminPayload = () => {
    const info = currentInfo.value;
    const fields =
        type.value === "receive"
            ? {
                  receiveSender: info.sender,
                  receiveMobile: info.mobile,
                  receiveProvinceName: info.provinceName,
                  receiveCityName: info.cityName,
                  receiveAreaName: info.areaName,
                  receiveAddress: info.address
              }
            : {
                  sender: info.sender,
                  mobile: info.mobile,
                  provinceName: info.provinceName,
                  cityName: info.cityName,
                  areaName: info.areaName,
                  address: info.address
              };
    return { ...shippingSettings.value, ...fields };
};
const onSubmit = async () => {
    if (submitting.value || !validate()) return;
    submitting.value = true;
    try {
        if (isAdmin.value) {
            await saveShipping(buildAdminPayload());
        } else {
            await saveShopSetting({ ...shopDetail.value, shipInfo: sendInfo.value, receiveInfo: receiveInfo.value });
        }
        toast("保存成功");
        setTimeout(() => {
            uni.$emit("refreshData");
            if (getCurrentPages().length > 1) uni.navigateBack();
        }, 600);
    } catch (err: any) {
        toast(err?.message || "提交失败");
    } finally {
        submitting.value = false;
    }
};

onLoad(async (options: any) => {
    type.value = options?.type === "receive" ? "receive" : "send";
    try {
        if (isAdmin.value) {
            const res: any = await getShippingSettings();
            shippingSettings.value = { ...(res || {}) };
            sendInfo.value = normalizeInfo(pickInfo(res, "send"));
            receiveInfo.value = normalizeInfo(pickInfo(res, "receive"));
        } else {
            const res: any = await getCurrentShopDetail();
            shopDetail.value = { ...(res || {}) };
            sendInfo.value = normalizeInfo(res?.shipInfo);
            receiveInfo.value = normalizeInfo(res?.receiveInfo);
        }
    } catch (err: any) {
        uni.showToast({ title: err?.message || "加载失败", icon: "none" });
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
.row-textarea {
    align-items:flex-start;
}
.row-label {
    flex-shrink:0;
    width:200rpx;
    font-size:28rpx;
    color:#333;
    white-space:nowrap;
}
.req {
    margin-right:6rpx;
    color:#fa3534;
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
.textarea {
    width:100%;
    min-height:80rpx;
    font-size:28rpx;
    color:#333;
    text-align:right;
}
.textarea-ph {
    color:#b5b8bd;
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
</style>
