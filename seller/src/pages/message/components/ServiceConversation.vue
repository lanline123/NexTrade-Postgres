<template>
    <view class="cs-conv">
        <view class="cs-subtabs">
            <view :class="['cs-subtab', { active: activeTab === 1 }]" @click="onTabClick(1)">
                <text>会话中</text>
                <text class="cnt">{{ activeList.length }}</text>
            </view>
            <view :class="['cs-subtab', { active: activeTab === 3 }]" @click="onTabClick(3)">
                <text>AI 接待中</text>
                <text class="cnt">{{ aiTotal }}</text>
            </view>
            <view :class="['cs-subtab', { active: activeTab === 2 }]" @click="onTabClick(2)">
                <text>已结束</text>
            </view>
        </view>
        <view class="cs-status-row">
            <view class="status-pill" @click="showStatusPopup = true">
                <view class="dot" :style="{ backgroundColor: statusColor }"></view>
                <text class="txt">{{ statusText }}</text>
                <up-icon name="arrow-right" size="10" color="#999"></up-icon>
            </view>
            <view class="wait-pill" @click="goQueue">
                <text class="wait-num">{{ waitTotal }}</text>
                <text class="txt">待接入</text>
                <up-icon name="arrow-right" size="10" color="#999"></up-icon>
            </view>
        </view>
        <view class="cs-list-wrap">
            <scroll-view scroll-y class="cs-list">
                <template v-if="activeTab === 3">
                    <view v-if="aiList.length > 0">
                        <view v-for="item in aiList" :key="item.id" class="cs-item cs-item--ai" @click="goChat(item)">
                            <view class="avatar-wrap">
                                <image class="avatar" :src="avatarOf(item)" mode="aspectFit"></image>
                            </view>
                            <view class="info">
                                <view class="line1">
                                    <text class="name">{{ nameOf(item) }}</text>
                                </view>
                                <view class="line2">
                                    <text class="preview">{{ aiPreviewText(item) }}</text>
                                </view>
                            </view>
                            <view :class="['join-btn', { disabled: joiningId === item.id }]" @click.stop="onJoinAi(item)">接入</view>
                        </view>
                    </view>
                    <empty-box v-else-if="!loading" text="暂无 AI 接待中的会话" :icon="staticResource('common/empty.png')"></empty-box>
                </template>
                <view v-else-if="currentList.length > 0">
                    <view v-for="item in currentList" :key="item.id" class="cs-item" @click="goChat(item)">
                        <view class="avatar-wrap">
                            <image class="avatar" :src="avatarOf(item)" mode="aspectFill"></image>
                            <text v-if="item.unreadMessageCount > 0" class="badge">
                                {{ item.unreadMessageCount > 99 ? "99+" : item.unreadMessageCount }}
                            </text>
                        </view>
                        <view class="info">
                            <view class="line1">
                                <view class="name-box">
                                    <text class="name">{{ nameOf(item) }}</text>
                                    <text v-if="hasHandoffReason(item)" class="handoff-tag">{{ transferTitle(item) }}</text>
                                </view>
                                <text class="time">{{ timeText(item) }}</text>
                            </view>
                            <view class="line2">
                                <text class="preview">{{ previewText(item) }}</text>
                            </view>
                        </view>
                    </view>
                </view>
                <empty-box
                    v-else-if="!loading"
                    :text="activeTab === 1 ? '暂无进行中的会话' : '暂无已结束的会话'"
                    :icon="staticResource('common/empty.png')"
                ></empty-box>
            </scroll-view>
        </view>
        <tig-popup v-model:show="showStatusPopup" position="bottom" round="40rpx" :show-close="false" :z-index="1005">
            <view class="status-popup">
                <view class="sp-content">
                    <view :class="['sp-item', { active: servantStatus === 1 }]" @click="onStatusSelect(1)">
                        <view class="sp-dot" style="background-color: #3ebd00"></view>
                        <text class="sp-title">在线</text>
                        <view v-if="servantStatus === 1" class="sp-check">
                            <image class="sp-check-img" :src="checkIcon" mode="aspectFit"></image>
                        </view>
                    </view>
                    <view :class="['sp-item', { active: servantStatus === 3 }]" @click="onStatusSelect(3)">
                        <view class="sp-dot" style="background-color: #c0c0c0"></view>
                        <text class="sp-title">离开</text>
                        <text class="sp-sub">无法接收和发送消息</text>
                        <view v-if="servantStatus === 3" class="sp-check">
                            <image class="sp-check-img" :src="checkIcon" mode="aspectFit"></image>
                        </view>
                    </view>
                    <view :class="['sp-item', { active: servantStatus === 2 }]" @click="onStatusSelect(2)">
                        <view class="sp-dot" style="background-color: #ff3b30"></view>
                        <text class="sp-title">忙碌</text>
                        <text class="sp-sub">可接待当前客户，无法接待新客户</text>
                        <view v-if="servantStatus === 2" class="sp-check">
                            <image class="sp-check-img" :src="checkIcon" mode="aspectFit"></image>
                        </view>
                    </view>
                    <view class="sp-cancel-btn" @click="showStatusPopup = false">取消</view>
                </view>
            </view>
        </tig-popup>
        <PromptTone ref="promptToneRef"></PromptTone>
    </view>
</template>

<script lang="ts">
// 模块级前台状态（照抄原产物：onAppShow/onAppHide 只注册一次）
let foreground = true;
let foregroundRegistered = false;
const setForeground = () => {
    foreground = true;
};
const setBackground = () => {
    foreground = false;
};
</script>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { onAppHide, onAppShow } from "@dcloudio/uni-app";
import PromptTone from "@/components/im/promptTone.vue";
import {
    aiTakeover,
    getAiActiveList,
    getConversationList,
    getServantStatus,
    getWaitServantList,
    modifyServantStatus
} from "@/api/servant";
import { offImReconnect, onImReconnect, subscribeImMessage, unsubscribeImMessage } from "@/api/imSocket";
import { useThemeStore } from "@/store/theme";
import { useUserStore } from "@/store/user";
import {
    aiNamePrefix,
    applyConversationEvent,
    customerName,
    firstDataItem,
    hasHandoffReason,
    isAiMessage,
    isAiOrSystem,
    shouldNotify,
    transferTitle
} from "@/utils/imKefu";
import { imageUrl, staticResource } from "@/utils/index";

const themeStore = useThemeStore();
const userStore = useUserStore();
computed(() => themeStore.themeStyle["--general"] || "#3D5EFE");
const checkIcon = computed(() => staticResource("im/gou.svg"));
const activeTab = ref(1);
const activeList = ref<any[]>([]);
const endedList = ref<any[]>([]);
const waitTotal = ref(0);
const servantStatus = ref(1);
const loading = ref(false);
const aiList = ref<any[]>([]);
const aiTotal = ref(0);
const joiningId = ref(0);
const promptToneRef = ref<any>(null);
const showStatusPopup = ref(false);

const currentList = computed(() => (activeTab.value === 1 ? activeList.value : endedList.value));
const statusText = computed(() => (servantStatus.value === 1 ? "在线" : servantStatus.value === 2 ? "忙碌" : "离开"));
const statusColor = computed(() => (servantStatus.value === 1 ? "#3ebd00" : servantStatus.value === 2 ? "#ff9f0a" : "#c0c0c0"));

const avatarOf = (item: any) => {
    const avatar = item.user?.avatar;
    return avatar ? imageUrl(avatar) : staticResource("common/avatar.jpeg");
};
const nameOf = (item: any) => customerName(item.user);
const stripHtml = (value: any) => {
    if (!value) return "";
    let text = String(value);
    text = text.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "");
    text = text.replace(/<\s*br\s*\/?\s*>/gi, " ");
    text = text.replace(/<\/?[^>]+>/g, "");
    text = text
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'");
    return text.trim();
};
const previewText = (item: any) => {
    const last = item.lastMessage && item.lastMessage.length > 0 ? item.lastMessage[0] : null;
    if (!last) return "";
    const type = last.messageType || last.content?.messageType;
    if (type === "text") return stripHtml(last.content?.content);
    if (type === "image") return "[图片]";
    if (type === "custom") {
        if (last.content?.product) return "[商品]";
        if (last.content?.order) return "[订单]";
        return "[卡片]";
    }
    return last.messageTypeText || stripHtml(last.content?.content) || "";
};
const aiPreviewText = (item: any) => {
    const last = item.lastMessage && item.lastMessage.length > 0 ? item.lastMessage[0] : null;
    const text = previewText(item);
    return last && isAiMessage(last) && text ? aiNamePrefix(item.aiName) + text : text;
};
const pad = (num: number) => (num < 10 ? "0" + num : "" + num);
const timeText = (item: any) => {
    const value = (item.lastMessage && item.lastMessage[0]?.sendTime) || item.lastUpdateTime || item.addTime;
    if (!value) return "";
    const date = new Date(String(value).replace(/-/g, "/"));
    if (isNaN(date.getTime())) return String(value);
    const now = new Date();
    if (date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()) {
        return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }
    if (date.getFullYear() === now.getFullYear()) {
        return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
const loadConversations = async (status: number) => {
    try {
        const res: any = await getConversationList({ status, page: 1, size: 50 });
        const records = res?.records || [];
        if (status === 1) activeList.value = records;
        else endedList.value = records;
    } catch {}
};
const loadAiList = async () => {
    try {
        const res: any = await getAiActiveList({ page: 1, size: 50 });
        aiList.value = res?.records || [];
        aiTotal.value = Number(res?.total ?? aiList.value.length);
    } catch {}
};
const loadWaitTotal = async () => {
    try {
        const res: any = await getWaitServantList({ page: 1 });
        waitTotal.value = res?.total || 0;
    } catch {}
};
const loadStatus = async () => {
    try {
        const res: any = await getServantStatus();
        const status = typeof res === "object" && res !== null ? res.status : res;
        if (status != null) servantStatus.value = Number(status);
    } catch {}
};
const refreshAll = async () => {
    loading.value = true;
    await Promise.all([loadConversations(1), loadConversations(2), loadAiList(), loadWaitTotal(), loadStatus()]);
    loading.value = false;
};
const onTabClick = (tab: number) => {
    activeTab.value = tab;
};
const onStatusSelect = async (status: number) => {
    try {
        await modifyServantStatus({ status });
        servantStatus.value = status;
        uni.showToast({ title: "状态已更新", icon: "none" });
        showStatusPopup.value = false;
    } catch (err: any) {
        uni.showToast({ title: err?.message || "设置失败", icon: "none" });
    }
};
const goQueue = () => {
    uni.navigateTo({ url: "/pages/message/queue" });
};
const goChat = (item: any) => {
    uni.navigateTo({
        url: `/pages/message/chat?conversationId=${item.id}&userId=${item.userId}&shopId=${item.shopId}&name=${encodeURIComponent(nameOf(item))}&status=${item.status}`
    });
};
const sameShop = (shopId: any) => !userStore.shopId || shopId == null || Number(shopId) === Number(userStore.shopId);
const onSocketMessage = (event: any) => {
    const reception = firstDataItem(event, "aiReceptionChange");
    if (reception) {
        if (sameShop(reception.shopId)) {
            aiList.value = applyConversationEvent(aiList.value, reception);
            aiTotal.value = Number(reception.total ?? aiList.value.length);
            if (reception.action === "remove") {
                if (reception.reason === "handoff") loadWaitTotal();
                if (reception.reason === "joined") loadConversations(1);
            }
        }
        return;
    }
    const handoff = firstDataItem(event, "aiHandoff");
    if (handoff) {
        if (!sameShop(handoff.shopId)) return;
        if (
            shouldNotify(handoff, {
                myAdminId: Number(userStore.userInfo?.adminId) || 0,
                servantStatus: servantStatus.value,
                foreground: (typeof document === "undefined" || document.visibilityState !== "hidden") && foreground
            })
        ) {
            promptToneRef.value?.play();
        }
        loadConversations(1);
        loadWaitTotal();
        return;
    }
    const aiMessage = firstDataItem(event, "aiMessage");
    if (aiMessage) {
        if (!sameShop(aiMessage?.shopId)) return;
        const item = aiList.value.find((entry) => entry.id === Number(aiMessage.conversationId));
        if (item && !isAiOrSystem(aiMessage)) {
            item.lastMessage = [{ ...aiMessage }];
            if (aiMessage.sendTime) item.lastUpdateTime = aiMessage.sendTime;
        }
        return;
    }
    if (event?.type === "message" && Array.isArray(event.data) && event.data.length > 0) {
        const message = event.data[0];
        const index = activeList.value.findIndex((entry) => entry.id === message.conversationId);
        if (index >= 0) {
            if (isAiOrSystem(message)) {
                loadWaitTotal();
                return;
            }
            const item = activeList.value[index];
            item.lastMessage = [{ ...message }];
            item.lastUpdateTime = message.sendTime;
            if (Number(message.type) === 1) item.unreadMessageCount = (item.unreadMessageCount || 0) + 1;
            activeList.value.splice(index, 1);
            activeList.value.unshift(item);
        } else {
            loadConversations(1);
        }
        loadWaitTotal();
    }
};
const onReconnect = () => {
    loadAiList();
    loadConversations(1);
    loadWaitTotal();
};
const onJoinAi = async (item: any) => {
    if (joiningId.value) return;
    const conversationId = Number(item.conversationId ?? item.id);
    joiningId.value = conversationId;
    try {
        const res: any = await aiTakeover({ conversationId });
        aiList.value = aiList.value.filter((entry) => entry.id !== conversationId);
        aiTotal.value = Math.max(0, aiTotal.value - 1);
        activeTab.value = 1;
        loadConversations(1);
        uni.showToast({ title: "接入成功", icon: "none" });
        goChat({ ...item, ...(res || {}), id: conversationId, user: res?.user || item.user, status: 1 });
    } catch (err: any) {
        uni.showToast({ title: err?.message || "接入失败", icon: "none" });
        loadAiList();
    } finally {
        joiningId.value = 0;
    }
};

onMounted(() => {
    if (!foregroundRegistered) {
        foregroundRegistered = true;
        try {
            if (typeof onAppShow === "function") onAppShow(setForeground);
            if (typeof onAppHide === "function") onAppHide(setBackground);
        } catch {}
    }
    refreshAll();
    subscribeImMessage(onSocketMessage);
    onImReconnect(onReconnect);
});
onUnmounted(() => {
    unsubscribeImMessage(onSocketMessage);
    offImReconnect(onReconnect);
});

defineExpose({
    refresh: async () => {
        await refreshAll();
    }
});
</script>

<style scoped>
.cs-conv {
    flex:1;
    min-height:0;
    height:100%;
    width:100%;
    display:flex;
    flex-direction:column;
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
    overflow:hidden;
}
.cs-subtabs {
    display:flex;
    align-items:center;
    padding:28rpx 32rpx 0;
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
    flex-shrink:0;
}
.cs-subtabs .cs-subtab {
    display:flex;
    align-items:baseline;
    margin-right:48rpx;
    font-size:30rpx;
    color:#666;
    position:relative;
    padding-bottom:16rpx;
}
.cs-subtabs .cs-subtab .cnt {
    font-size:24rpx;
    font-weight:400;
    color:#999;
    margin-left:4rpx;
}
.cs-subtabs .cs-subtab.active {
    color:#222;
    font-weight:600;
}
.cs-subtabs .cs-subtab.active:after {
    content:"";
    position:absolute;
    left:50%;
    transform:translate(-50%);
    bottom:0;
    width:48rpx;
    height:6rpx;
    border-radius:3rpx;
    background-color:var(--general);
}
.cs-status-row {
    display:flex;
    align-items:center;
    gap:16rpx;
    padding:20rpx 32rpx 12rpx;
    background-color:#fff;
    flex-shrink:0;
}
.cs-status-row .status-pill,
.cs-status-row .wait-pill {
    display:flex;
    align-items:center;
    height:52rpx;
    padding:0 20rpx;
    border-radius:8rpx;
    background-color:#f6f7f9;
    font-size:24rpx;
    color:#333;
}
.cs-status-row .status-pill .txt,
.cs-status-row .wait-pill .txt {
    margin:0 6rpx;
}
.cs-status-row .status-pill .dot {
    width:14rpx;
    height:14rpx;
    border-radius:50%;
    margin-right:8rpx;
}
.cs-status-row .wait-pill .wait-num {
    color:#1890ff;
    font-weight:600;
    margin-right:6rpx;
}
.cs-list-wrap {
    width:100%;
    overflow:hidden;
}
.cs-list {
    height:100%;
    width:100%;
}
.cs-item {
    display:flex;
    align-items:center;
    padding:24rpx 32rpx;
    background-color:#fff;
}
.cs-item .avatar-wrap {
    position:relative;
    display:flex;
    margin-right:24rpx;
}
.cs-item .avatar-wrap .avatar {
    width:96rpx;
    height:96rpx;
    border-radius:50%;
    background-color:#eee;
}
.cs-item .avatar-wrap .badge {
    position:absolute;
    top:-6rpx;
    right:-6rpx;
    min-width:36rpx;
    height:36rpx;
    padding:0 8rpx;
    box-sizing:border-box;
    border-radius:18rpx;
    background-color:#ff3b30;
    color:#fff;
    font-size:22rpx;
    line-height:36rpx;
    text-align:center;
    border:2rpx solid #fff;
}
.cs-item .info {
    flex:1;
    overflow:hidden;
}
.cs-item .info .line1 {
    display:flex;
    align-items:center;
    justify-content:space-between;
    margin-bottom:6rpx;
}
.cs-item .info .line1 .name-box {
    flex:1;
    min-width:0;
    display:flex;
    align-items:center;
    gap:12rpx;
    margin-right:16rpx;
}
.cs-item .info .line1 .name {
    font-size:32rpx;
    line-height:44rpx;
    color:#222;
    font-weight:500;
    overflow:hidden;
    white-space:nowrap;
    text-overflow:ellipsis;
}
.cs-item .info .line1 .handoff-tag {
    flex-shrink:0;
    padding:0 8rpx;
    font-size:24rpx;
    line-height:30rpx;
    color:#999;
    border:2rpx solid #d6d9e0;
    border-radius:6rpx;
    white-space:nowrap;
}
.cs-item .info .line1 .time {
    font-size:24rpx;
    color:#999;
    flex-shrink:0;
}
.cs-item .info .line2 {
    display:flex;
    align-items:center;
    font-size:28rpx;
    color:#999;
    line-height:40rpx;
}
.cs-item .info .line2 .preview {
    overflow:hidden;
    white-space:nowrap;
    text-overflow:ellipsis;
    flex:1;
}
.cs-item--ai .info .line1 {
    margin-bottom:6rpx;
}
.cs-item--ai .info .line1 .name {
    color:#222;
}
.cs-item--ai .join-btn {
    flex-shrink:0;
    height:56rpx;
    line-height:56rpx;
    padding:0 24rpx;
    margin-left:24rpx;
    border-radius:28rpx;
    background-color:var(--tag-bg);
    color:var(--general);
    font-size:26rpx;
}
.cs-item--ai .join-btn.disabled {
    opacity:.6;
}
.status-popup {
    background-color:#fff;
    border-radius:40rpx 40rpx 0 0;
}
.status-popup .sp-content {
    padding:40rpx 32rpx;
    padding-bottom:calc(40rpx + env(safe-area-inset-bottom));
}
.status-popup .sp-item {
    display:flex;
    align-items:center;
    padding:32rpx 24rpx;
    border-radius:16rpx;
    margin-bottom:16rpx;
}
.status-popup .sp-item.active {
    background-color:#f4f8ff;
}
.status-popup .sp-item .sp-dot {
    width:20rpx;
    height:20rpx;
    border-radius:50%;
    margin-right:24rpx;
    flex-shrink:0;
}
.status-popup .sp-item .sp-title {
    font-size:32rpx;
    color:#333;
}
.status-popup .sp-item .sp-sub {
    font-size:26rpx;
    color:#999;
    margin-left:24rpx;
}
.status-popup .sp-item .sp-check {
    margin-left:auto;
    display:flex;
    align-items:center;
}
.status-popup .sp-item .sp-check .sp-check-img {
    width:32rpx;
    height:32rpx;
}
.status-popup .sp-cancel-btn {
    margin-top:40rpx;
    height:96rpx;
    line-height:96rpx;
    text-align:center;
    font-size:32rpx;
    color:#333;
    background-color:#f5f6f8;
    border-radius:48rpx;
}
</style>
