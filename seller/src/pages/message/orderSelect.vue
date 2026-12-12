<template>
    <tig-layout title="查看订单">
        <view class="order-page" data-list-rev="dv-seller-0013">
            <scroll-view scroll-y class="order-list" @scrolltolower="loadMore">
                <view v-if="list.length > 0">
                    <view v-for="item in list" :key="item.orderId" class="order-card">
                        <view class="card-top">
                            <text class="sn">{{ item.orderSn }}</text>
                            <text class="status">{{ item.orderStatusName || item.preOrderStatusDesc || "" }}</text>
                        </view>
                        <view class="card-time">下单时间：{{ item.addTime }}</view>
                        <view class="card-goods">
                            <image
                                class="pic"
                                :src="imageUrl(item.items?.[0]?.picThumb || item.items?.[0]?.productPicThumb)"
                                mode="aspectFill"
                            ></image>
                            <view class="ginfo">
                                <view class="gname">{{ item.items?.[0]?.productName || "商品" }}</view>
                                <view class="gsub">
                                    共 {{ productNum(item) }} 件，合计
                                    <format-price :price-data="item.totalAmount"></format-price>
                                </view>
                            </view>
                        </view>
                        <view class="card-bottom">
                            <view :class="['send-btn', { disabled: sendingId === item.orderId }]" @click="onSend(item)">
                                {{ sendingId === item.orderId ? "发送中..." : "发送给客户" }}
                            </view>
                        </view>
                    </view>
                    <view v-if="finished" class="list-end">没有更多了</view>
                </view>
                <empty-box v-else-if="!loading" text="该客户暂无订单" :icon="staticResource('common/empty.png')"></empty-box>
            </scroll-view>
        </view>
    </tig-layout>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { getOrderList } from "@/api/order";
import { sendMessage } from "@/api/servant";
import { imageUrl, staticResource } from "@/utils/index";

const conversationId = ref(0);
const userId = ref(0);
const shopId = ref(0);
const list = ref<any[]>([]);
const page = ref(1);
const loading = ref(false);
const finished = ref(false);
const sendingId = ref(0);

const productNum = (item: any) => {
    if (!item.items?.length) return 0;
    return item.items.reduce((sum: number, entry: any) => sum + (Number(entry.quantity) || 0), 0) || item.items.length;
};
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
        const res: any = await getOrderList({ userId: userId.value, page: page.value, size: 20, sortField: "addTime", sortOrder: "desc" });
        const records = res?.records || [];
        list.value = [...list.value, ...records];
        if (records.length < 20) finished.value = true;
        else page.value += 1;
    } catch {
    } finally {
        loading.value = false;
    }
};
const loadMore = () => loadList();
const onSend = async (item: any) => {
    if (sendingId.value) return;
    sendingId.value = item.orderId || 0;
    const pic = item.items?.[0]?.picThumb || item.items?.[0]?.productPicThumb || "";
    const order = {
        orderId: item.orderId,
        orderSn: item.orderSn,
        orderStatusName: item.orderStatusName || item.preOrderStatusDesc || "",
        picThumb: pic,
        picUrl: pic,
        productName: item.items?.[0]?.productName || "",
        productNum: productNum(item),
        totalAmount: item.totalAmount
    };
    try {
        const res: any = await sendMessage({
            conversationId: conversationId.value,
            userId: userId.value,
            shopId: shopId.value,
            content: { messageType: "custom", content: "", pic: "", order }
        });
        if (res) uni.$emit("im:messageSent", res);
        uni.showToast({ title: "已发送", icon: "none" });
        setTimeout(() => uni.navigateBack(), 300);
    } catch (err: any) {
        uni.showToast({ title: err?.message || "发送失败", icon: "none" });
    } finally {
        sendingId.value = 0;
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
.order-page {
    display:flex;
    flex-direction:column;
    height:calc(100vh - var(--nav-height));
    background-color:#f5f5f7;
}
.order-list {
    flex:1;
    height:0;
    padding:20rpx 24rpx;
    box-sizing:border-box;
}
.order-card {
    background-color:#fff;
    border-radius:12rpx;
    padding:24rpx;
    margin-bottom:20rpx;
}
.order-card .card-top {
    display:flex;
    align-items:center;
    justify-content:space-between;
}
.order-card .card-top .sn {
    font-size:26rpx;
    color:#333;
}
.order-card .card-top .status {
    font-size:26rpx;
    color:#ed6a0c;
}
.order-card .card-time {
    font-size:24rpx;
    color:#999;
    margin-top:10rpx;
}
.order-card .card-goods {
    display:flex;
    margin-top:20rpx;
}
.order-card .card-goods .pic {
    width:110rpx;
    height:110rpx;
    border-radius:8rpx;
    background-color:#f2f2f2;
    margin-right:16rpx;
    flex-shrink:0;
}
.order-card .card-goods .ginfo {
    flex:1;
    overflow:hidden;
}
.order-card .card-goods .ginfo .gname {
    font-size:28rpx;
    color:#333;
    line-height:36rpx;
    display:-webkit-box;
    -webkit-box-orient:vertical;
    -webkit-line-clamp:2;
    overflow:hidden;
}
.order-card .card-goods .ginfo .gsub {
    font-size:24rpx;
    color:#999;
    margin-top:12rpx;
}
.order-card .card-bottom {
    display:flex;
    justify-content:flex-end;
    margin-top:20rpx;
    padding-top:20rpx;
    border-top:1rpx solid #f2f2f2;
}
.order-card .card-bottom .send-btn {
    padding:0 32rpx;
    height:60rpx;
    line-height:60rpx;
    text-align:center;
    font-size:26rpx;
    color:#fff;
    background-color:var(--general);
    border-radius:30rpx;
}
.order-card .card-bottom .send-btn.disabled {
    opacity:.6;
}
.list-end {
    text-align:center;
    font-size:24rpx;
    color:#999;
    padding:24rpx 0;
}
</style>
