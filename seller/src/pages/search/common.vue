<template>
    <tig-layout :title="title" :custom-back="true" @back="onBack">
        <view class="searchGood">
            <view class="search-warp acea-row" data-form-rev="dv-seller-0004">
                <view class="search-input acea-row">
                    <text class="iconfont icon-neirongsousuo"></text>
                    <input
                        v-model="keyword"
                        :focus="autoFocus"
                        type="text"
                        :placeholder="placeholder"
                        placeholder-class="placeholder"
                        confirm-type="search"
                        @confirm="onSearch"
                    />
                    <text v-if="keyword" class="iconfont icon-guanbi clear-icon" @click="clearKeyword"></text>
                </view>
                <view class="bnt" @click="onSearch">搜索</view>
            </view>
            <view v-if="history.length" class="search_init_box">
                <view class="search_history_box">
                    <view class="title">
                        搜索历史
                        <view class="clear_history" @click.stop="clearHistory">清空</view>
                    </view>
                    <view class="list acea-row">
                        <view v-for="(item, index) in history" :key="index" class="item line1" @click="applyKeyword(item)">{{ item }}</view>
                    </view>
                </view>
            </view>
        </view>
    </tig-layout>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { onLoad, onShow } from "@dcloudio/uni-app";

const DEFAULT_SCENE = "product";
const scenes: Record<string, { title: string; placeholder: string; historyKey: string; event: string }> = {
    product: {
        title: "搜索商品",
        placeholder: "输入商品名称 / 货号",
        historyKey: "sellerProductSearchHistory",
        event: "seller-product:apply-search-keyword"
    },
    order: {
        title: "搜索订单",
        placeholder: "输入订单号 / 收货人 / 手机号",
        historyKey: "sellerOrderSearchHistory",
        event: "seller-order:apply-search-keyword"
    },
    aftersale: {
        title: "搜索售后",
        placeholder: "输入订单号 / 售后编号",
        historyKey: "sellerAftersaleSearchHistory",
        event: "seller-aftersale:apply-search-keyword"
    }
};

const title = ref(scenes[DEFAULT_SCENE].title);
const placeholder = ref(scenes[DEFAULT_SCENE].placeholder);
const historyKey = ref(scenes[DEFAULT_SCENE].historyKey);
const eventName = ref(scenes[DEFAULT_SCENE].event);
const keyword = ref("");
const autoFocus = ref(true);
const history = ref<string[]>([]);
const initialKeyword = ref("");

const applyScene = (options: any = {}) => {
    const scene = scenes[options.scene || DEFAULT_SCENE] || scenes[DEFAULT_SCENE];
    title.value = options.title || scene.title;
    placeholder.value = options.placeholder || scene.placeholder;
    historyKey.value = options.historyKey || scene.historyKey;
    eventName.value = options.event || scene.event;
    const stored = uni.getStorageSync(historyKey.value);
    history.value = Array.isArray(stored) ? stored.filter((item: any) => typeof item === "string" && item) : [];
};

onLoad((options: any) => {
    applyScene(options || {});
    if (options?.keyWords) {
        keyword.value = String(options.keyWords);
        initialKeyword.value = keyword.value;
        autoFocus.value = false;
    }
});

onShow(() => {
    const pages = getCurrentPages() as any[];
    const page = pages[pages.length - 1];
    const options = page?.options || page?.$page?.options || {};
    if (options.scene || options.title) applyScene(options);
});

const applyKeyword = (value: string) => {
    const word = String(value || "").trim();
    if (!word) return;
    const list = [word, ...history.value.filter((item) => item !== word)].slice(0, 10);
    history.value = list;
    uni.setStorageSync(historyKey.value, list);
    uni.$emit(eventName.value, word);
    uni.navigateBack();
};

const onSearch = () => {
    const word = keyword.value.trim();
    if (!word) {
        if (initialKeyword.value) {
            uni.$emit(eventName.value, "");
            uni.navigateBack();
        } else {
            uni.showToast({ title: "请输入搜索内容", icon: "none" });
        }
        return;
    }
    applyKeyword(word);
};

const clearHistory = () => {
    history.value = [];
    uni.removeStorageSync(historyKey.value);
};

const clearKeyword = () => {
    keyword.value = "";
    autoFocus.value = true;
};

const onBack = () => {
    if (getCurrentPages().length > 1) uni.navigateBack();
    else uni.reLaunch({ url: "/pages/index/index" });
};
</script>

<style scoped>
uni-page-body {
    background-color:#fff!important;
}
body {
    background-color:#fff!important;
}
.search-warp {
    padding-left:30rpx;
    display:flex;
    flex-wrap:wrap;
    align-items:center;
    justify-content:space-between;
    margin-top:20rpx;
}
.search-warp .search-input {
    width:598rpx;
    background-color:#f7f7f7;
    border-radius:33rpx;
    padding:0 35rpx;
    box-sizing:border-box;
    height:66rpx;
    display:flex;
    flex-wrap:wrap;
    align-items:center;
    justify-content:space-between;
}
.search-warp .search-input uni-input {
    flex:1;
    min-width:0;
    margin-left:16rpx;
    font-size:28rpx;
}
.search-warp .search-input .placeholder {
    color:#bbb;
}
.search-warp .search-input .iconfont {
    color:#000;
    font-size:32rpx;
}
.clear-icon {
    color:#c0c4cc!important;
    font-size:28rpx!important;
    padding-left:12rpx;
}
.search-warp .bnt {
    width:120rpx;
    text-align:center;
    height:66rpx;
    line-height:66rpx;
    font-size:30rpx;
    color:#282828;
}
.search_init_box .title {
    font-size:24rpx;
    color:#333;
    margin:50rpx 30rpx 25rpx;
    font-weight:700;
    position:relative;
}
.search_init_box .list {
    padding-left:10rpx;
    display:flex;
    flex-wrap:wrap;
}
.search_init_box .list .item {
    font-size:24rpx;
    color:#666;
    padding:0 28rpx;
    height:50rpx;
    border-radius:30rpx;
    line-height:50rpx;
    margin:0 0 20rpx 20rpx;
    background:#f6f6f6;
    max-width:360rpx;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.clear_history {
    position:absolute;
    right:0;
    top:-10rpx;
    font-weight:400;
    font-size:24rpx;
    color:#999;
    padding:10rpx 20rpx;
}
</style>
