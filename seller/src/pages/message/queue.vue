<template>
    <tig-layout title="待接入">
        <view class="queue-page">
            <scroll-view scroll-y class="queue-list">
                <view v-if="list.length > 0">
                    <view v-for="item in list" :key="item.id" class="queue-item">
                        <view class="time-header">
                            <text class="label">已排队：</text>
                            <text class="time">{{ waitText(item.queueTime) }}</text>
                            <text v-if="hasHandoffReason(item)" class="handoff-tag">{{ transferTitle(item) }}</text>
                        </view>
                        <view class="item-content">
                            <image class="avatar" :src="avatarOf(item)" mode="aspectFill"></image>
                            <view class="info">
                                <view class="info-top">
                                    <view class="name-box">
                                        <text class="name">{{ nameOf(item) }}</text>
                                        <text v-if="fromText(item.userFrom)" class="from-tag">{{ fromText(item.userFrom) }}</text>
                                    </view>
                                    <text class="date">{{ item.queueTime }}</text>
                                </view>
                                <view class="msg-list">
                                    <view v-for="(line, index) in previewLines(item)" :key="index" class="msg-line">
                                        <view class="dot"></view>
                                        <text class="msg-text">{{ line }}</text>
                                    </view>
                                </view>
                            </view>
                        </view>
                        <view class="ops">
                            <view class="op-btn ghost" @click="onDelete(item)">删除</view>
                            <view class="op-btn primary" @click="onAccept(item)">接入会话</view>
                        </view>
                    </view>
                </view>
                <empty-box v-else-if="!loading" text="暂无待接入客户" :icon="staticResource('common/empty.png')"></empty-box>
            </scroll-view>
        </view>
    </tig-layout>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { onShow } from "@dcloudio/uni-app";
import { delConversation, getWaitServantList, transferConversation } from "@/api/servant";
import { hasHandoffReason, transferTitle } from "@/utils/imKefu";
import { imageUrl, staticResource } from "@/utils/index";

const list = ref<any[]>([]);
const loading = ref(false);
const accepting = ref(false);

const avatarOf = (item: any) => {
    const avatar = item.user?.avatar;
    return avatar ? imageUrl(avatar) : staticResource("common/avatar.jpeg");
};
const nameOf = (item: any) => item.user?.nickname || item.user?.username || "客户";
const fromText = (value: any) => {
    if (!value) return "";
    const map: Record<string, string> = { pc: "PC", h5: "H5", miniProgram: "小程序", app: "APP" };
    return map[value] || value;
};
const previewLines = (item: any) => {
    const lines = (item.userLastTwoMessage && item.userLastTwoMessage.length > 0 ? item.userLastTwoMessage : item.lastMessage || [])
        .slice(0, 2)
        .map((message: any) => {
            const type = message.messageType || message.content?.messageType;
            if (type === "image") return "[图片]";
            if (type === "custom") {
                if (message.content?.product) return "[商品]";
                if (message.content?.order) return "[订单]";
                return "[卡片]";
            }
            const text = message.content?.content
                ? String(message.content.content)
                      .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
                      .replace(/<\s*br\s*\/?\s*>/gi, " ")
                      .replace(/<\/?[^>]+>/g, "")
                      .replace(/&nbsp;/gi, " ")
                      .trim()
                : "";
            return text || "[消息]";
        });
    return lines.length > 0 ? lines : ["暂无消息"];
};
const waitText = (value: any) => {
    if (!value) return "-";
    const start = new Date(String(value).replace(/-/g, "/")).getTime();
    let seconds = Math.floor((Date.now() - start) / 1000);
    if (seconds < 0) seconds = 0;
    if (seconds < 60) return `${seconds}秒`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}分钟`;
    const hours = Math.floor(minutes / 60);
    const restMinutes = minutes % 60;
    if (hours < 24) return `${hours}小时${restMinutes}分钟`;
    return `${Math.floor(hours / 24)}天${hours % 24}小时${restMinutes}分钟`;
};
const onDelete = (item: any) => {
    uni.showModal({
        title: "提示",
        content: "确定要删除该待接入会话吗？",
        success: async ({ confirm }: any) => {
            if (!confirm) return;
            try {
                await delConversation({ conversationId: item.id });
                list.value = list.value.filter((entry) => entry.id !== item.id);
                uni.showToast({ title: "已删除", icon: "none" });
            } catch (err: any) {
                uni.showToast({ title: err?.message || "删除失败", icon: "none" });
            }
        }
    });
};
const onAccept = async (item: any) => {
    if (accepting.value) return;
    accepting.value = true;
    try {
        await transferConversation({ conversationId: item.id });
        uni.showToast({ title: "接入成功", icon: "none" });
        list.value = list.value.filter((entry) => entry.id !== item.id);
        uni.navigateTo({
            url: `/pages/message/chat?conversationId=${item.id}&userId=${item.userId}&shopId=${item.shopId}&name=${encodeURIComponent(nameOf(item))}&status=1`
        });
    } catch (err: any) {
        uni.showToast({ title: err?.message || "接入失败", icon: "none" });
    } finally {
        accepting.value = false;
    }
};

onShow(() => {
    (async () => {
        loading.value = true;
        try {
            const res: any = await getWaitServantList({ page: 1, size: 50 });
            list.value = res?.records || [];
        } catch {
        } finally {
            loading.value = false;
        }
    })();
});
</script>

<style scoped>
.queue-page {
    height:100%;
}
.queue-list {
    height:100%;
    padding:20rpx 24rpx;
    box-sizing:border-box;
}
.queue-item {
    background-color:#fff;
    border-radius:12rpx;
    margin-bottom:20rpx;
}
.queue-item .time-header {
    display:flex;
    align-items:center;
    padding:24rpx 24rpx 20rpx;
    border-bottom:1rpx dashed #eee;
    font-size:28rpx;
}
.queue-item .time-header .label {
    color:#1a1a1a;
}
.queue-item .time-header .time {
    color:#f3a73f;
}
.queue-item .time-header .handoff-tag {
    margin-left:auto;
    flex-shrink:0;
    padding:0 8rpx;
    font-size:24rpx;
    line-height:30rpx;
    color:#999;
    border:2rpx solid #d6d9e0;
    border-radius:6rpx;
    white-space:nowrap;
}
.queue-item .item-content {
    padding:24rpx;
    display:flex;
}
.queue-item .item-content .avatar {
    width:84rpx;
    height:84rpx;
    border-radius:50%;
    background-color:#eee;
    margin-right:20rpx;
    flex-shrink:0;
}
.queue-item .item-content .info {
    flex:1;
    overflow:hidden;
}
.queue-item .item-content .info .info-top {
    display:flex;
    align-items:center;
    margin-bottom:16rpx;
}
.queue-item .item-content .info .info-top .name-box {
    display:flex;
    align-items:center;
    overflow:hidden;
}
.queue-item .item-content .info .info-top .name-box .name {
    font-size:32rpx;
    color:#333;
    font-weight:500;
    margin-right:12rpx;
    overflow:hidden;
    white-space:nowrap;
    text-overflow:ellipsis;
}
.queue-item .item-content .info .info-top .name-box .from-tag {
    font-size:20rpx;
    color:var(--general, #3b73f8);
    background-color:rgba(59,115,248,.1);
    padding:2rpx 10rpx;
    border-radius:6rpx;
    flex-shrink:0;
}
.queue-item .item-content .info .info-top .date {
    font-size:24rpx;
    color:#9a9a9a;
    flex-shrink:0;
    margin-left:20rpx;
}
.queue-item .item-content .info .msg-list .msg-line {
    display:flex;
    align-items:center;
    margin-bottom:12rpx;
}
.queue-item .item-content .info .msg-list .msg-line:last-child {
    margin-bottom:0;
}
.queue-item .item-content .info .msg-list .msg-line .dot {
    width:10rpx;
    height:10rpx;
    background-color:#34c759;
    border-radius:50%;
    margin-right:12rpx;
    flex-shrink:0;
}
.queue-item .item-content .info .msg-list .msg-line .msg-text {
    font-size:28rpx;
    color:#6a6a6a;
    overflow:hidden;
    white-space:nowrap;
    text-overflow:ellipsis;
    flex:1;
}
.queue-item .ops {
    display:flex;
    justify-content:flex-end;
    align-items:center;
    padding:0 24rpx 24rpx;
    gap:20rpx;
}
.queue-item .ops .op-btn {
    height:60rpx;
    line-height:60rpx;
    padding:0 36rpx;
    border-radius:30rpx;
    font-size:28rpx;
    text-align:center;
}
.queue-item .ops .op-btn.ghost {
    color:#666;
    background-color:#f2f3f7;
}
.queue-item .ops .op-btn.primary {
    color:#fff;
    background-color:var(--general, #3b73f8);
}
</style>
