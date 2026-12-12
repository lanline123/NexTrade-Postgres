<template>
    <view class="page-content">
        <tig-layout title="" bg-color="#f6f6f6">
            <ImNav :title="navTitle" background="#f6f6f6" :border-bottom="false" @read-all="onReadAll"></ImNav>
            <view class="content-wrapper">
                <view class="card system-card">
                    <view v-for="(item, index) in systemList" :key="index" class="system-item" @click="onSystemClick(item)">
                        <view class="icon-box">
                            <image class="icon-image" :src="staticResource(item.icon)" mode="aspectFill"></image>
                            <u-badge
                                v-if="item.badge > 0 || item.dot"
                                :is-dot="item.dot"
                                :value="item.badge"
                                type="error"
                                bg-color="#e12c2b"
                                absolute
                                :offset="[-2, -2]"
                            ></u-badge>
                        </view>
                        <view class="sys-content">
                            <text class="sys-title">{{ item.title }}</text>
                        </view>
                        <u-icon name="arrow-right" color="#333333" size="16"></u-icon>
                    </view>
                </view>
                <view class="card chat-card">
                    <template v-if="list.length > 0">
                        <view v-for="(item, index) in list" :key="index" class="chat-item" @click="onChatClick(item)">
                            <view class="avatar-box">
                                <image
                                    class="avatar"
                                    :src="item.shop ? staticResource(item.shop.shopLogo) : imageUrl(configStore.baseInfo.icoImg) || staticResource('im/default_shop.png')"
                                    mode="aspectFit"
                                ></image>
                                <u-badge
                                    type="error"
                                    max="99"
                                    :value="item.unreadServantMessageCount || 0"
                                    absolute
                                    :offset="[-2, -2]"
                                ></u-badge>
                            </view>
                            <view class="chat-content">
                                <view class="top-row">
                                    <view class="name-box">
                                        <text class="name">
                                            {{ item.shop ? item.shop.shopTitle : configStore.baseInfo.shopTitle || $t("平台自营") }}
                                        </text>
                                        <view v-if="isOfficial(item)" class="official-tag">官方</view>
                                    </view>
                                    <text class="time">{{ timeText(item.lastUpdateTime) }}</text>
                                </view>
                                <view class="bottom-row">
                                    <text class="msg-preview">{{ previewText(item) }}</text>
                                </view>
                            </view>
                        </view>
                    </template>
                    <view v-if="list.length === 0 && loaded" class="empty-box">
                        <u-empty text="暂无消息" :icon="staticResource('common/empty.png')"></u-empty>
                    </view>
                </view>
            </view>
        </tig-layout>
    </view>
</template>

<script setup lang="ts">
import { reactive, ref } from "vue";
import { onReachBottom, onShow } from "@dcloudio/uni-app";
import ImNav from "./components/ImNav.vue";
import { getConversationList, setMessageRead } from "@/api/im";
import { getUnreadCount } from "@/api/main";
import { updateAllMessageRead, updateOrderMessageRead } from "@/api/page";
import { useScrollTop } from "@/hooks/useScrollTop";
import { useConfigStore } from "@/store/config";
import { imageUrl, staticResource } from "@/utils/index";
import { TOKEN_KEY } from "@/utils/storage";

useScrollTop();
const configStore = useConfigStore();
const token = uni.getStorageSync(TOKEN_KEY);
const filterParams = reactive({ page: 1, size: 15 });
const total = ref(0);
const loaded = ref(false);
const list = ref<any[]>([]);
const systemList = ref<any[]>([
    { title: "订单通知", icon: "im/order-notification.png", badge: 0, dot: false, path: "/pages/user/ordermessage/index", type: 1 },
    { title: "站内消息", icon: "im/in-site-message.png", badge: 0, dot: false, path: "/pages/user/messageLog/index", type: 2 },
    { title: "资讯中心", icon: "im/consult.png", badge: 0, dot: false, path: "/pages/article/news/list?id=bzgg", type: 3 }
]);
const navTitle = ref("");

const loadList = async () => {
    try {
        const res: any = await getConversationList(filterParams);
        list.value = res.records;
        total.value = res.total;
    } catch {
    } finally {
        loaded.value = true;
    }
};
const onSystemClick = async (item: any) => {
    if (item.type == 1) await updateOrderMessageRead(undefined as any);
    uni.navigateTo({ url: item.path });
};
const onReadAll = async () => {
    try {
        await updateAllMessageRead(undefined as any);
        loadUnread();
        loadList();
    } catch {}
};
const previewText = (item: any) => {
    if (!item.lastMessage || item.lastMessage.length === 0) return "";
    const last = item.lastMessage[0];
    return last.messageType == "text" ? last.content.content.replace(/<[^>]+>/g, "") : `[${last.messageTypeText}]`;
};
const isOfficial = (item: any) => item.shopId == 0;
const timeText = (value: any) => {
    if (!value) return "";
    const date = new Date(value);
    const now = new Date();
    if (isNaN(date.getTime())) return value;
    const pad = (num: number) => num.toString().padStart(2, "0");
    if (date.getDate() === now.getDate() && date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear()) {
        return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.getDate() === yesterday.getDate() && date.getMonth() === yesterday.getMonth() && date.getFullYear() === yesterday.getFullYear()) {
        return `昨天 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }
    return `${date.getMonth() + 1}-${date.getDate()}`;
};
const loadUnread = async () => {
    const res: any = await getUnreadCount();
    systemList.value[0].badge = res.orderMessageCount > 999 ? 999 : res.orderMessageCount;
    systemList.value[1].dot = res.userMessageCount > 0;
    navTitle.value = res.imMessageCount > 0 ? `消息(${res.imMessageCount})` : "消息";
};
const markRead = async (shopId: any, servantId: any) => {
    try {
        await setMessageRead({ shopId, servantId });
    } catch {}
};
const onChatClick = (item: any) => {
    if (item.unreadServantMessageCount && item.unreadServantMessageCount > 0) markRead(item.shopId, item.lastServantId);
    uni.navigateTo({ url: `/pages/im/index?token=${token}&shopId=${item.shopId}&conversationId=${item.conversationId}` });
};

onShow(() => {
    loadUnread();
    loadList();
});
onReachBottom(() => {
    if (filterParams.page < Math.ceil(total.value / filterParams.size)) {
        filterParams.page++;
        loadList();
    }
});
</script>

<style scoped>
.page-content {
    min-height:100vh;
    width:100%;
    background-color:#f6f6f6;
    box-sizing:border-box;
}
.read-all {
    display:flex;
    flex-direction:column;
    justify-content:center;
    align-items:center;
    font-size:20rpx;
    margin-top:8rpx;
}
.read-all .clear {
    width:25rpx;
    height:25rpx;
    margin-bottom:5rpx;
}
.content-wrapper {
    padding:20rpx 0 0;
    display:flex;
    flex-direction:column;
    min-height:calc(100vh - var(--nav-height));
    box-sizing:border-box;
}
.card {
    background:#fff;
    overflow:hidden;
    margin-bottom:20rpx;
    padding:0 30rpx;
}
.card.chat-card {
    flex:1;
    display:flex;
    flex-direction:column;
    margin-bottom:0;
}
.system-item {
    display:flex;
    align-items:center;
    padding:30rpx 0;
    position:relative;
    border-bottom:1rpx solid #e5e5e5;
}
.system-item:last-child {
    border-bottom:none;
}
.system-item .icon-box {
    width:80rpx;
    height:80rpx;
    border-radius:50%;
    display:flex;
    justify-content:center;
    align-items:center;
    margin-right:24rpx;
    position:relative;
    flex-shrink:0;
}
.system-item .icon-box .icon-image {
    width:92rpx;
    height:92rpx;
}
.system-item .sys-content {
    flex:1;
    font-size:30rpx;
    color:#333;
    font-weight:500;
}
.chat-item {
    display:flex;
    padding:30rpx 0;
    position:relative;
    background-color:#fff;
    border-bottom:1rpx solid #e5e5e5;
}
.chat-item:last-child {
    border-bottom:none;
}
.chat-item .avatar-box {
    width:90rpx;
    height:90rpx;
    margin-right:24rpx;
    position:relative;
    flex-shrink:0;
}
.chat-item .avatar-box .avatar {
    width:100%;
    height:100%;
    border-radius:50%;
    background-color:#eee;
}
.chat-item .chat-content {
    flex:1;
    display:flex;
    flex-direction:column;
    justify-content:space-between;
    overflow:hidden;
    padding-top:4rpx;
    padding-bottom:4rpx;
}
.chat-item .chat-content .top-row {
    display:flex;
    justify-content:space-between;
    align-items:center;
}
.chat-item .chat-content .top-row .name-box {
    display:flex;
    align-items:center;
    flex:1;
    overflow:hidden;
    margin-right:20rpx;
}
.chat-item .chat-content .top-row .name-box .name {
    font-size:30rpx;
    color:#1e1e1e;
    font-weight:500;
    margin-right:12rpx;
    overflow:hidden;
    white-space:nowrap;
    text-overflow:ellipsis;
}
.chat-item .chat-content .top-row .name-box .official-tag {
    font-size:20rpx;
    color:#f4290d;
    border:1rpx solid #f4290d;
    padding:1rpx 6rpx;
    border-radius:4rpx;
    line-height:1;
    flex-shrink:0;
    background-color:rgba(255,85,0,.05);
}
.chat-item .chat-content .top-row .time {
    font-weight:400;
    font-size:22rpx;
    color:#333;
    flex-shrink:0;
}
.chat-item .chat-content .bottom-row .msg-preview {
    font-size:26rpx;
    color:#999;
    overflow:hidden;
    white-space:nowrap;
    text-overflow:ellipsis;
    display:block;
    width:78%;
}
.empty-box {
    flex:1;
    display:flex;
    flex-direction:column;
    justify-content:center;
    align-items:center;
}
</style>
