<template>
    <tig-layout title="运费模版配置">
        <view class="tpl-list" data-list-rev="dv-seller-0014">
            <view class="search">
                <view class="search-box">
                    <text class="search-icon iconfont icon-sousuo"></text>
                    <input v-model="keyword" class="search-input" type="text" placeholder="请输入模版名称" placeholder-class="search-ph" confirm-type="search" @confirm="onSearch" />
                </view>
                <view class="search-btn" @click="onSearch">搜索</view>
            </view>
            <view class="cards">
                <view v-for="item in list" :key="item.shippingTplId" class="card" @click="goEdit(item)">
                    <view class="card-top">
                        <view class="card-title">
                            <text v-if="item.isDefault === 1" class="tag-default">默认</text>
                            <text class="name">{{ item.shippingTplName }}</text>
                        </view>
                        <text class="edit-icon iconfont icon-bianji" @click.stop="goEdit(item)"></text>
                    </view>
                    <view class="card-line">计价方式：{{ pricingText(item) }}</view>
                    <view class="card-line">是否包邮：{{ freeText(item) }}</view>
                    <view class="card-actions">
                        <view v-if="item.isDefault !== 1" class="act set-default" @click.stop="onSetDefault(item)">设为默认</view>
                        <view class="act del" @click.stop="onDelete(item)">删除</view>
                    </view>
                </view>
                <loading-box v-if="loading && list.length === 0"></loading-box>
                <empty-box v-else-if="!loading && list.length === 0" text="暂无运费模版"></empty-box>
                <view v-else-if="list.length > 0" class="loadmore">{{ hasMore ? "上拉加载更多" : "没有更多了" }}</view>
            </view>
            <view class="bottom-placeholder"></view>
        </view>
        <view class="bottom-bar">
            <tig-button2 theme class="create-btn" @click="goCreate">新建物流运费模版</tig-button2>
            <view class="bottom-safe"></view>
        </view>
        <tig-confirm ref="confirmRef"></tig-confirm>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onReachBottom, onShow } from "@dcloudio/uni-app";
import { delShippingTpl, getShippingTplList, setDefaultShippingTpl } from "@/api/shippingTpl";
import { navigate } from "@/utils/index";

const list = ref<any[]>([]);
const keyword = ref("");
const page = ref(1);
const total = ref(0);
const loading = ref(false);
const hasMore = computed(() => list.value.length < total.value);
const confirmRef = ref<any>(null);
const pricingText = (item: any) => (item.pricingType === 2 ? "按重量计费" : "按件计费");
const freeText = (item: any) => (item.isFree === 1 ? "包邮" : "不包邮");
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
        const res: any = await getShippingTplList({ page: page.value, size: 10, keyword: keyword.value });
        const records = res?.records || [];
        list.value = page.value === 1 ? records : [...list.value, ...records];
        total.value = res?.total ?? list.value.length;
        page.value += 1;
    } catch (err: any) {
        uni.showToast({ title: err?.message || "加载失败", icon: "none" });
    } finally {
        loading.value = false;
    }
};
const onSearch = () => loadList(true);
const goEdit = (item: any) => {
    navigate({ url: "/pages/shippingTemplate/edit", param: { act: "detail", id: item.shippingTplId } });
};
const goCreate = () => {
    navigate({ url: "/pages/shippingTemplate/edit", param: { act: "add" } });
};
const onSetDefault = async (item: any) => {
    if (await confirmRef.value?.showModal({ title: "提示", content: `确认将「${item.shippingTplName}」设为默认运费模版吗？`, type: "warning" })) {
        try {
            await setDefaultShippingTpl({ id: item.shippingTplId });
            uni.showToast({ title: "已设为默认", icon: "none" });
            loadList(true);
        } catch (err: any) {
            uni.showToast({ title: err?.message || "操作失败", icon: "none" });
        }
    }
};
const onDelete = async (item: any) => {
    if (item.isDefault === 1) {
        uni.showToast({ title: "默认模版不可删除", icon: "none" });
        return;
    }
    if (await confirmRef.value?.showModal({ title: "提示", content: "确认删除该运费模版吗？", type: "warning" })) {
        try {
            await delShippingTpl({ id: item.shippingTplId });
            uni.showToast({ title: "删除成功", icon: "none" });
            loadList(true);
        } catch (err: any) {
            uni.showToast({ title: err?.message || "删除失败", icon: "none" });
        }
    }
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
    background-color:#f5f6fa;
}
body {
    background-color:#f5f6fa;
}
.tpl-list {
    min-height:100vh;
}
.search {
    display:flex;
    align-items:center;
    gap:20rpx;
    padding:20rpx 24rpx;
    background-color:#fff;
}
.search-box {
    flex:1;
    display:flex;
    align-items:center;
    height:72rpx;
    padding:0 24rpx;
    background-color:#f5f6fa;
    border-radius:36rpx;
}
.search-icon {
    margin-right:12rpx;
    font-size:30rpx;
    color:#b5b8bd;
}
.search-input {
    flex:1;
    font-size:28rpx;
    color:#333;
}
.search-ph {
    color:#b5b8bd;
}
.search-btn {
    flex-shrink:0;
    padding:0 32rpx;
    height:72rpx;
    line-height:72rpx;
    font-size:28rpx;
    color:#fff;
    background-color:var(--general);
    border-radius:36rpx;
}
.cards {
    padding:20rpx 24rpx;
}
.card {
    margin-bottom:20rpx;
    padding:24rpx;
    background-color:#fff;
    border-radius:16rpx;
}
.card-top {
    display:flex;
    align-items:center;
    justify-content:space-between;
}
.card-title {
    display:flex;
    align-items:center;
    flex:1;
    min-width:0;
}
.tag-default {
    flex-shrink:0;
    margin-right:12rpx;
    padding:2rpx 12rpx;
    font-size:22rpx;
    color:#fff;
    background-color:var(--general);
    border-radius:6rpx;
}
.name {
    flex:1;
    min-width:0;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
    font-size:30rpx;
    font-weight:600;
    color:#1a1a1a;
}
.edit-icon {
    flex-shrink:0;
    padding-left:16rpx;
    font-size:34rpx;
    color:#86909c;
}
.card-line {
    margin-top:16rpx;
    font-size:26rpx;
    color:#666;
}
.card-actions {
    display:flex;
    justify-content:flex-end;
    gap:20rpx;
    margin-top:20rpx;
}
.act {
    min-width:140rpx;
    height:60rpx;
    line-height:60rpx;
    text-align:center;
    font-size:26rpx;
    border-radius:var(--radius);
}
.act.set-default {
    color:var(--general);
    background-color:#eef3ff;
}
.act.del {
    color:#fa3534;
    background-color:#fff0f0;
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
