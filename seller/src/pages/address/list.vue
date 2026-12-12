<template>
    <tig-layout title="地址管理">
        <view class="addr-list" data-list-rev="dv-seller-0001">
            <loading-box v-if="loading"></loading-box>
            <view v-else class="cards">
                <view v-for="item in cards" :key="item.type" class="card" @click="goEdit(item.type)">
                    <view class="card-top">
                        <view class="card-name">
                            <text class="name">{{ item.name || "未设置" }}</text>
                            <text v-if="item.mobile" class="mobile">{{ item.mobile }}</text>
                        </view>
                        <text class="edit-icon iconfont icon-bianji" @click.stop="goEdit(item.type)"></text>
                    </view>
                    <view v-if="item.region" class="card-region">{{ item.region }}</view>
                    <view v-if="item.address" class="card-detail">{{ item.address }}</view>
                    <view v-if="!item.region && !item.address" class="card-empty">暂未填写地址信息</view>
                    <view class="card-default">
                        <view class="dot"></view>
                        <text class="default-text">{{ item.label }}</text>
                    </view>
                </view>
            </view>
        </view>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from "vue";
import { onShow } from "@dcloudio/uni-app";
import { getShippingSettings } from "@/api/baseLogistics";
import { getCurrentShopDetail } from "@/api/main";
import { useUserStore } from "@/store/user";
import { navigate } from "@/utils/index";

const userStore = useUserStore();
const isAdmin = computed(() => userStore.adminType === "admin");
const sendInfo = ref<any>({});
const receiveInfo = ref<any>({});
const loading = ref(false);
const joinRegion = (...parts: any[]) =>
    parts
        .map((part) => (part == null ? "" : String(part)))
        .filter((part) => part && part !== "0")
        .join(" ");
const textValue = (value: any) => (value && value !== "0" ? value : "");
const cards = computed(() => {
    const send = sendInfo.value;
    const receive = receiveInfo.value;
    return [
        {
            type: "send",
            label: "默认发货地址",
            name: textValue(send.sender),
            mobile: textValue(send.mobile),
            region: joinRegion(send.provinceName, send.cityName, send.areaName),
            address: textValue(send.address)
        },
        {
            type: "receive",
            label: "默认收货地址",
            name: textValue(receive.sender),
            mobile: textValue(receive.mobile),
            region: joinRegion(receive.provinceName, receive.cityName, receive.areaName),
            address: textValue(receive.address)
        }
    ];
});
const pickInfo = (source: any, type: string) => {
    const data = source || {};
    return type === "receive"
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
const loadData = async () => {
    loading.value = true;
    try {
        if (isAdmin.value) {
            const res: any = await getShippingSettings();
            sendInfo.value = pickInfo(res, "send");
            receiveInfo.value = pickInfo(res, "receive");
        } else {
            const res: any = await getCurrentShopDetail();
            sendInfo.value = res?.shipInfo || {};
            receiveInfo.value = res?.receiveInfo || {};
        }
    } catch (err: any) {
        uni.showToast({ title: err?.message || "加载失败", icon: "none" });
    } finally {
        loading.value = false;
    }
};
const goEdit = (type: string) => {
    navigate({ url: "/pages/address/edit", param: { type } });
};

onShow(() => loadData());
uni.$on("refreshData", () => loadData());
onUnmounted(() => uni.$off("refreshData"));
</script>

<style scoped>
uni-page-body {
    background-color:#f5f6fa;
}
body {
    background-color:#f5f6fa;
}
.addr-list {
    min-height:100vh;
}
.cards {
    padding:20rpx 24rpx;
}
.card {
    margin-bottom:20rpx;
    padding:28rpx 24rpx;
    background-color:#fff;
    border-radius:16rpx;
}
.card-top {
    display:flex;
    align-items:center;
    justify-content:space-between;
}
.card-name {
    display:flex;
    align-items:baseline;
    flex:1;
    min-width:0;
}
.name {
    flex-shrink:0;
    font-size:32rpx;
    font-weight:600;
    color:#1a1a1a;
}
.mobile {
    margin-left:20rpx;
    font-size:28rpx;
    color:#333;
}
.edit-icon {
    flex-shrink:0;
    padding-left:16rpx;
    font-size:34rpx;
    color:#86909c;
}
.card-region {
    margin-top:20rpx;
    font-size:28rpx;
    color:#333;
}
.card-detail {
    margin-top:6rpx;
    font-size:28rpx;
    color:#333;
}
.card-empty {
    margin-top:20rpx;
    font-size:26rpx;
    color:#b5b8bd;
}
.card-default {
    display:flex;
    align-items:center;
    margin-top:20rpx;
}
.dot {
    position:relative;
    flex-shrink:0;
    width:32rpx;
    height:32rpx;
    border-radius:50%;
    background-color:var(--general);
}
.dot:after {
    content:"";
    position:absolute;
    left:11rpx;
    top:6rpx;
    width:6rpx;
    height:12rpx;
    border:solid #fff;
    border-width:0 3rpx 3rpx 0;
    transform:rotate(45deg);
}
.default-text {
    margin-left:10rpx;
    font-size:26rpx;
    color:#666;
}
</style>
