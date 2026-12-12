<template>
    <view :class="['msg-cell', { unread: !isReaded }]" @click="markRead">
        <view class="cell-head">
            <view class="cell-left">
                <view class="logo-box">
                    <image class="logo" :src="staticResource('im/order.png')"></image>
                </view>
                <text :class="['read-status', { 'is-unread': !isReaded }]">{{ isReaded ? "已读" : "未读" }}</text>
                <text class="type-name">{{ typeName || "消息" }}</text>
            </view>
        </view>
        <view class="cell-title">{{ item.title || "系统消息" }}</view>
        <view class="cell-body">
            <rich-text class="content" :nodes="content"></rich-text>
        </view>
        <view v-if="orderId" class="cell-foot" @click.stop="onDetail">
            <view class="foot-placeholder"></view>
            <view class="detail-link">
                <text>查看详情</text>
                <up-icon name="arrow-right" size="12" color="#409eff"></up-icon>
            </view>
        </view>
    </view>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { setAdminMsgReaded } from "@/api/page";
import { staticResource } from "@/utils/index";

const props = defineProps<{ item: any; typeName?: string }>();
const emit = defineEmits(["read"]);

const isReaded = computed(() => props.item.isReaded === 1);
const orderId = computed(() => props.item.relatedData?.orderId || props.item.orderId || 0);
const content = computed(() => props.item.content || "");

const markRead = async () => {
    if (isReaded.value) return;
    try {
        await setAdminMsgReaded({ msgId: props.item.msgId });
        emit("read", props.item.msgId);
    } catch {}
};
const onDetail = () => {
    markRead();
    if (orderId.value) uni.navigateTo({ url: `/pages/order/info?id=${orderId.value}` });
};
</script>

<style scoped>
.msg-cell {
    margin-bottom:20rpx;
    padding:0 24rpx;
    border-bottom:1rpx dotted #eee;
}
.msg-cell .cell-head {
    display:flex;
    align-items:center;
    padding:24rpx 0 16rpx;
}
.msg-cell .cell-head .cell-left {
    display:flex;
    align-items:center;
}
.msg-cell .cell-head .cell-left .logo-box {
    position:relative;
    width:40rpx;
    height:40rpx;
    margin-right:12rpx;
}
.msg-cell .cell-head .cell-left .logo-box .logo {
    width:100%;
    height:100%;
    border-radius:50%;
}
.msg-cell .cell-head .cell-left .read-status {
    font-size:24rpx;
    margin-right:12rpx;
    color:#999;
}
.msg-cell .cell-head .cell-left .read-status.is-unread {
    color:#fa4350;
}
.msg-cell .cell-head .cell-left .type-name {
    font-size:28rpx;
    color:#333;
    font-weight:500;
}
.msg-cell .cell-title {
    font-size:30rpx;
    font-weight:700;
    color:#333;
    margin-bottom:16rpx;
    line-height:1.4;
}
.msg-cell.unread .cell-title {
    color:#000;
}
.msg-cell .cell-body {
    padding-bottom:24rpx;
}
.msg-cell .cell-body .content {
    font-size:26rpx;
    color:#666;
    line-height:1.6;
    word-break:break-all;
}
.msg-cell .cell-foot {
    display:flex;
    align-items:center;
    justify-content:space-between;
    padding:20rpx 0;
}
.msg-cell .cell-foot .foot-placeholder {
    flex:1;
}
.msg-cell .cell-foot .detail-link {
    display:flex;
    align-items:center;
    font-size:24rpx;
    color:#409eff;
}
.msg-cell .cell-foot .detail-link uni-text {
    margin-right:4rpx;
}
</style>
