<template>
    <tig-layout title="推荐商品">
        <view class="product-page" data-panel-rev="dv-seller-0012">
            <view class="search-bar">
                <view class="search-inner">
                    <up-icon name="search" size="16" color="#999"></up-icon>
                    <input v-model="keyword" class="search-input" placeholder="商品名称/货号" confirm-type="search" @confirm="onSearch" />
                </view>
                <text class="search-btn" @click="onSearch">搜索</text>
            </view>
            <scroll-view scroll-y class="product-list" @scrolltolower="loadMore">
                <view v-if="list.length > 0">
                    <view v-for="item in list" :key="item.productId" class="product-item" @click="onToggle(item)">
                        <up-icon
                            :name="isSelected(item) ? 'checkmark-circle-fill' : 'checkmark-circle'"
                            size="22"
                            :color="isSelected(item) ? themeColor : '#ccc'"
                        ></up-icon>
                        <image class="pic" :src="imageUrl(item.picThumb)" mode="aspectFill"></image>
                        <view class="info">
                            <view class="name">{{ item.productName }}</view>
                            <view class="price">
                                <format-price :price-data="item.productPrice"></format-price>
                            </view>
                        </view>
                    </view>
                    <view v-if="finished" class="list-end">没有更多了</view>
                </view>
                <empty-box v-else-if="!loading" text="暂无商品" :icon="staticResource('common/empty.png')"></empty-box>
            </scroll-view>
            <view class="footer-bar">
                <view class="selected-info">已选 {{ selected.length }}/3</view>
                <view :class="['send-btn', { disabled: selected.length === 0 || sending }]" @click="onSend">
                    {{ sending ? "发送中..." : "发送" }}
                </view>
            </view>
        </view>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { getProductList } from "@/api/product";
import { sendMessage } from "@/api/servant";
import { useThemeStore } from "@/store/theme";
import { imageUrl, staticResource } from "@/utils/index";

const themeStore = useThemeStore();
const themeColor = computed(() => themeStore.themeStyle["--general"] || "#3D5EFE");
const conversationId = ref(0);
const userId = ref(0);
const shopId = ref(0);
const keyword = ref("");
const list = ref<any[]>([]);
const selected = ref<any[]>([]);
const page = ref(1);
const loading = ref(false);
const finished = ref(false);
const sending = ref(false);

const isSelected = (item: any) => selected.value.some((entry) => entry.productId === item.productId);
const loadList = async (reset = false) => {
    if (loading.value) return;
    if (reset) {
        page.value = 1;
        finished.value = false;
        list.value = [];
    }
    if (finished.value) return;
    loading.value = true;
    try {
        const res: any = await getProductList({ keyword: keyword.value, page: page.value, size: 20 });
        const records = res?.records || [];
        list.value = [...list.value, ...records];
        if (records.length < 20) finished.value = true;
        else page.value += 1;
    } catch {
    } finally {
        loading.value = false;
    }
};
const onSearch = () => loadList(true);
const loadMore = () => loadList();
const onToggle = (item: any) => {
    const index = selected.value.findIndex((entry) => entry.productId === item.productId);
    if (index >= 0) selected.value.splice(index, 1);
    else if (selected.value.length < 3) selected.value.push(item);
    else uni.showToast({ title: "一次最多发送3个商品", icon: "none" });
};
const onSend = async () => {
    if (selected.value.length === 0 || sending.value) return;
    sending.value = true;
    try {
        for (const item of selected.value) {
            const res: any = await sendMessage({
                conversationId: conversationId.value,
                userId: userId.value,
                shopId: shopId.value,
                content: { messageType: "custom", content: "", pic: "", product: item }
            });
            if (res) uni.$emit("im:messageSent", res);
        }
        uni.showToast({ title: "已发送", icon: "none" });
        setTimeout(() => uni.navigateBack(), 300);
    } catch (err: any) {
        uni.showToast({ title: err?.message || "发送失败", icon: "none" });
    } finally {
        sending.value = false;
    }
};

onLoad((options: any) => {
    if (options?.conversationId) conversationId.value = Number(options.conversationId);
    if (options?.userId) userId.value = Number(options.userId);
    if (options?.shopId) shopId.value = Number(options.shopId);
    loadList(true);
});
</script>

<style scoped>
.product-page {
    display:flex;
    flex-direction:column;
    height:calc(100vh - var(--nav-height));
    background-color:#f5f5f7;
}
.search-bar {
    display:flex;
    align-items:center;
    padding:16rpx 32rpx;
    background-color:#fff;
}
.search-bar .search-inner {
    flex:1;
    display:flex;
    align-items:center;
    height:64rpx;
    padding:0 20rpx;
    background-color:#f5f5f7;
    border-radius:32rpx;
}
.search-bar .search-inner .search-input {
    flex:1;
    margin-left:10rpx;
    font-size:26rpx;
    color:#333;
}
.search-bar .search-btn {
    flex-shrink:0;
    margin-left:20rpx;
    font-size:28rpx;
    color:var(--general);
}
.product-list {
    flex:1;
    height:0;
}
.product-item {
    display:flex;
    align-items:center;
    padding:20rpx 32rpx;
    background-color:#fff;
    border-bottom:1rpx solid #f2f2f2;
}
.product-item .pic {
    width:110rpx;
    height:110rpx;
    border-radius:8rpx;
    background-color:#f2f2f2;
    margin:0 20rpx;
    flex-shrink:0;
}
.product-item .info {
    flex:1;
    overflow:hidden;
}
.product-item .info .name {
    font-size:28rpx;
    color:#333;
    line-height:36rpx;
    display:-webkit-box;
    -webkit-box-orient:vertical;
    -webkit-line-clamp:2;
    overflow:hidden;
    margin-bottom:12rpx;
}
.product-item .info .price {
    font-size:30rpx;
    color:#ff3b30;
}
.list-end {
    text-align:center;
    font-size:24rpx;
    color:#999;
    padding:24rpx 0;
}
.footer-bar {
    display:flex;
    align-items:center;
    padding:16rpx 32rpx;
    padding-bottom:calc(16rpx + env(safe-area-inset-bottom));
    background-color:#fff;
    border-top:1rpx solid #f0f0f0;
}
.footer-bar .selected-info {
    flex:1;
    font-size:26rpx;
    color:#666;
}
.footer-bar .send-btn {
    width:200rpx;
    height:80rpx;
    line-height:80rpx;
    text-align:center;
    font-size:30rpx;
    color:#fff;
    background-color:var(--general);
    border-radius:40rpx;
}
.footer-bar .send-btn.disabled {
    opacity:.5;
}
</style>
