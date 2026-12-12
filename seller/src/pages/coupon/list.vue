<template>
    <tig-layout title="优惠券">
        <view class="coupon-list">
            <view class="tabs">
                <view class="tabs-left">
                    <view v-for="tab in tabs" :key="tab.value" :class="['tab', { active: activeTab === tab.value }]" @click="onTabClick(tab.value)">
                        {{ tab.label }}（{{ statusCount[tab.value] || 0 }}）
                    </view>
                </view>
            </view>
            <view class="cards" data-list-rev="dv-seller-0007">
                <view v-for="item in list" :key="item.couponId" class="card">
                    <view class="card-top">
                        <view class="amount">
                            <template v-if="item.couponType === 2">
                                <text class="num">{{ item.couponDiscount }}</text>
                                <text class="unit">折</text>
                            </template>
                            <template v-else>
                                <text class="cur">¥</text>
                                <text class="num">{{ item.couponMoney }}</text>
                            </template>
                            <text class="cond">{{ condText(item) }}</text>
                            <text :class="['tag', tagClass(item)]">{{ tagText(item) }}</text>
                        </view>
                        <text class="range">{{ item.sendRange === 0 ? "全部商品" : "部分商品" }}</text>
                    </view>
                    <view class="card-mid">
                        <text class="count">数量{{ item.receiveNum || 0 }}/{{ item.sendNum || 0 }}</text>
                        <text class="name">{{ item.couponName }}</text>
                    </view>
                    <view class="card-date">{{ item.useStartDate }} ~ {{ item.useEndDate }}</view>
                    <view class="card-actions">
                        <tig-button2 class="act del" @click="onDelete(item)">删除</tig-button2>
                        <tig-button2 class="act edit" @click="onEdit(item)">编辑</tig-button2>
                    </view>
                </view>
                <loading-box v-if="loading && list.length === 0"></loading-box>
                <empty-box v-else-if="!loading && list.length === 0" text="暂无优惠券"></empty-box>
                <view v-else-if="list.length > 0" class="loadmore">{{ hasMore ? "上拉加载更多" : "没有更多了" }}</view>
            </view>
            <view class="bottom-placeholder"></view>
        </view>
        <view class="bottom-bar">
            <tig-button2 theme class="create-btn" @click="showTypePicker = true">立即创建</tig-button2>
            <view class="bottom-safe"></view>
        </view>
        <tig-confirm ref="confirmRef"></tig-confirm>
        <TypePicker v-model:show="showTypePicker" @select="onTypeSelect"></TypePicker>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onReachBottom, onShow } from "@dcloudio/uni-app";
import TypePicker from "./components/TypePicker.vue";
import { delCoupon, getCouponList } from "@/api/coupon";
import { navigate } from "@/utils/index";

const tabs = [
    { label: "进行中", value: "processing", status: 1 },
    { label: "待生效", value: "pending", status: 2 },
    { label: "已失效", value: "expired", status: 3 }
];
const activeTab = ref("processing");
const activeStatus = computed(() => tabs.find((tab) => tab.value === activeTab.value)!.status);
const list = ref<any[]>([]);
const page = ref(1);
const total = ref(0);
const loading = ref(false);
const statusCount = ref<Record<string, number>>({ processing: 0, pending: 0, expired: 0 });
const hasMore = computed(() => list.value.length < total.value);
const confirmRef = ref<any>(null);
const showTypePicker = ref(false);

const loadList = async (reset = false) => {
    if (loading.value) return;
    if (reset) {
        page.value = 1;
        list.value = [];
        total.value = 0;
    } else if (!hasMore.value && list.value.length > 0) {
        return;
    }
    loading.value = true;
    try {
        const res: any = await getCouponList({ page: page.value, size: 10, status: activeStatus.value });
        const records = res?.records || [];
        list.value = page.value === 1 ? records : [...list.value, ...records];
        total.value = res?.total ?? list.value.length;
        if (res?.statusCount) statusCount.value = res.statusCount;
        page.value += 1;
    } catch (err: any) {
        uni.showToast({ title: err?.message || "加载失败", icon: "none" });
    } finally {
        loading.value = false;
    }
};
const onTabClick = (value: string) => {
    if (activeTab.value !== value) {
        activeTab.value = value;
        loadList(true);
    }
};
const condText = (item: any) => {
    if (item.reduceType === 2) return "无门槛";
    return `满${item.minOrderAmount ?? "0"}可用`;
};
const tagText = (item: any) => {
    let prefix = "";
    if (item.isNewUser === 1) prefix = "新人专享";
    else if (item.isNewUser === 2 || (Array.isArray(item.limitUserRank) && item.limitUserRank.length > 0)) prefix = "会员专享";
    let suffix = "满减券";
    if (item.couponType === 2) suffix = "折扣券";
    else if (item.reduceType === 2) suffix = "无门槛券";
    return prefix + suffix;
};
const tagClass = (item: any) => (item.couponType === 1 && item.reduceType !== 2 && !item.isNewUser ? "tag-orange" : "tag-blue");
const onTypeSelect = (item: any) => {
    navigate({ url: "/pages/coupon/edit", param: { act: "add", couponType: item.couponType, isNewUser: item.isNewUser } });
};
const onDelete = async (item: any) => {
    if (await confirmRef.value?.showModal({ title: "提示", content: "确认删除该优惠券吗？", type: "warning" })) {
        try {
            await delCoupon({ id: item.couponId });
            uni.showToast({ title: "删除成功", icon: "none" });
            loadList(true);
        } catch (err: any) {
            uni.showToast({ title: err?.message || "删除失败", icon: "none" });
        }
    }
};
const onEdit = (item: any) => {
    navigate({ url: "/pages/coupon/edit", param: { act: "detail", id: item.couponId, couponType: item.couponType, isNewUser: item.isNewUser } });
};

onReachBottom(() => {
    if (hasMore.value) loadList(false);
});
onShow(() => {
    loadList(true);
});
</script>

<style scoped>
uni-page-body {
    background-color:#fff;
}
body {
    background-color:#fff;
}
.coupon-list {
    min-height:100vh;
}
.tabs {
    display:flex;
    align-items:center;
    justify-content:space-between;
    padding:16rpx 24rpx;
    background-color:#fff;
}
.tabs-left {
    display:flex;
    align-items:center;
    gap:16rpx;
    flex:1;
    overflow:hidden;
}
.tab {
    flex-shrink:0;
    padding:5rpx 20rpx;
    font-size:26rpx;
    color:#666;
    background-color:#f5f6fa;
    border:1rpx solid #ffffff;
    border-radius:var(--radius);
}
.tab.active {
    color:var(--general);
    background-color:#eef3ff;
    border:1rpx solid var(--general);
    font-weight:600;
}
.cards {
    padding:0 24rpx;
}
.card {
    margin-top:20rpx;
    padding:20rpx;
    background-color:#fff;
    border-bottom:1rpx solid #f1f2f6;
}
.card-top {
    display:flex;
    align-items:center;
    justify-content:space-between;
}
.amount {
    display:flex;
    align-items:baseline;
    flex:1;
    min-width:0;
    overflow:hidden;
}
.cur {
    font-size:28rpx;
    font-weight:700;
    color:#fa3534;
}
.num {
    font-size:40rpx;
    font-weight:700;
    color:#fa3534;
    line-height:1;
}
.unit {
    margin-left:2rpx;
    font-size:28rpx;
    font-weight:700;
    color:#fa3534;
}
.cond {
    margin-left:10rpx;
    font-size:30rpx;
    font-weight:600;
    color:#1a1a1a;
}
.tag {
    flex-shrink:0;
    margin-left:14rpx;
    padding:2rpx 12rpx;
    font-size:22rpx;
    border-radius:var(--radius);
}
.tag.tag-orange {
    color:#ff7a17;
    background-color:#fff2e6;
}
.tag.tag-blue {
    color:var(--general);
    background-color:#eef3ff;
}
.range {
    flex-shrink:0;
    margin-left:16rpx;
    font-size:24rpx;
    color:#999;
}
.card-mid {
    display:flex;
    align-items:center;
    margin-top:16rpx;
    font-size:26rpx;
    color:#333;
}
.count {
    flex-shrink:0;
    margin-right:16rpx;
}
.name {
    flex:1;
    min-width:0;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.card-date {
    margin-top:14rpx;
    font-size:24rpx;
    color:#b5b5b5;
}
.card-actions {
    display:flex;
    justify-content:flex-end;
    gap:20rpx;
    margin-top:20rpx;
}
.act {
    min-width:150rpx;
    width:auto;
    margin:0;
    padding:0;
    height:60rpx;
    font-size:26rpx;
    border:none;
    border-radius:var(--radius);
}
.act:after {
    border:none;
}
.act.del {
    color:#fa3534;
    background-color:#fff0f0;
}
.act.edit {
    color:var(--general);
    background-color:#eef3ff;
}
.loadmore {
    padding:32rpx 0;
    text-align:center;
    font-size:24rpx;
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
.create-btn {
    width:auto;
    margin:16rpx 24rpx;
    padding:0;
    height:88rpx;
    border:none;
    border-radius:var(--radius);
    font-size:30rpx;
    font-weight:600;
}
.create-btn:after {
    border:none;
}
.bottom-safe {
    height:var(--safe-bottom, 0px);
}
</style>
