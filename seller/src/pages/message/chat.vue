<template>
    <view class="chat-page" data-view-rev="dv-seller-0011" :style="themeStyle">
        <view class="chat-header" :style="{ paddingTop: safeTop }">
            <view class="chat-header-inner" :style="{ height: headerHeight }">
                <view class="back" @click="onBack">
                    <up-icon name="arrow-left" size="20" color="#222"></up-icon>
                </view>
                <view class="title-wrap" @click="goDetail">
                    <view class="title">{{ customerTitle }}</view>
                    <view v-if="aiServing" class="title-status">
                        <view class="dot"></view>
                        {{ aiDisplayName }}接待中
                    </view>
                </view>
                <view class="header-right" @click="goDetail">
                    <up-icon name="more-dot-fill" size="20" color="#222"></up-icon>
                </view>
            </view>
        </view>
        <view v-if="showSummary" class="handoff-summary">
            <view class="hs-head" @click="summaryCollapsed = !summaryCollapsed">
                <text class="hs-title">转接摘要</text>
                <text class="hs-toggle">{{ summaryCollapsed ? "展开" : "收起" }}</text>
            </view>
            <view v-if="!summaryCollapsed" class="hs-body">
                <view v-for="row in summaryView.rows" :key="row.label" class="hs-row">
                    <text class="hs-label">{{ row.label }}</text>
                    <text class="hs-value">{{ row.value }}</text>
                </view>
                <view v-if="summaryView.tip" class="hs-tip">{{ summaryView.tip }}</view>
            </view>
        </view>
        <view class="chat-main">
            <scroll-view class="message-scroll" :scroll-top="scrollTop" scroll-y @scroll="onScroll">
                <view class="message-box">
                    <view v-if="noMore" class="empty-text">没有更多消息了</view>
                    <template v-for="(item, index) in visibleMessages" :key="item.id">
                        <view v-if="showTime(index)" class="msg-time">
                            <text>{{ timeText(item.sendTime) }}</text>
                        </view>
                        <view v-if="item.type === 3" class="msg-notice">
                            <text>{{ noticeText(item) }}</text>
                        </view>
                        <view v-else :class="['msg-row', item.type === 2 ? 'right' : 'left', isAiMessage(item) ? 'bot' : '']">
                            <view class="msg-body">
                                <view class="msg-avatar" @click="onAvatarClick(item)">
                                    <image
                                        v-if="isAiMessage(item) && aiAvatarSrc(item)"
                                        class="bot-avatar"
                                        :src="aiAvatarSrc(item)"
                                        mode="aspectFit"
                                    ></image>
                                    <view v-else-if="isAiMessage(item)" class="bot-avatar is-empty"></view>
                                    <tig-image v-else :src="avatarOf(item)" mode="aspectFit"></tig-image>
                                </view>
                                <view class="bubble-wrap">
                                    <view v-if="item.type === 2" class="msg-nick">{{ nickOf(item) }}</view>
                                    <view class="bubble-line">
                                        <view
                                            :class="[
                                                'msg-bubble',
                                                item.messageType === 'image' ? 'plain' : '',
                                                item.messageType === 'custom' ? 'card' : ''
                                            ]"
                                        >
                                            <template v-if="item.messageType === 'text'">
                                                <EmojiHtml
                                                    v-if="/\[(.*?)\]/g.test(stripHtml(item.content?.content))"
                                                    :content="stripHtml(item.content?.content)"
                                                ></EmojiHtml>
                                                <text v-else>{{ stripHtml(item.content?.content) }}</text>
                                            </template>
                                            <view v-else-if="item.messageType === 'image'" class="msg-image">
                                                <tig-image :src="item.content?.pic" mode="aspectFill" :preview="true"></tig-image>
                                            </view>
                                            <template v-else-if="item.messageType === 'custom'">
                                                <view
                                                    v-if="item.content?.product"
                                                    class="card-product"
                                                    @click="onProductClick(item.content.product)"
                                                >
                                                    <view class="card-pic">
                                                        <tig-image
                                                            v-if="item.content.product.picUrl || item.content.product.picThumb"
                                                            :src="item.content.product.picUrl || item.content.product.picThumb"
                                                        ></tig-image>
                                                    </view>
                                                    <view class="card-info">
                                                        <view class="card-name">{{ item.content.product.productName }}</view>
                                                        <view class="card-price">
                                                            <format-price :price-data="item.content.product.productPrice"></format-price>
                                                        </view>
                                                    </view>
                                                </view>
                                                <view v-if="item.content?.order" class="card-order">
                                                    <view class="card-order-tit">{{ item.content.order.orderStatusName }}</view>
                                                    <view class="card-order-body">
                                                        <view class="card-pic">
                                                            <tig-image
                                                                v-if="item.content.order.picUrl || item.content.order.picThumb"
                                                                :src="item.content.order.picUrl || item.content.order.picThumb"
                                                            ></tig-image>
                                                        </view>
                                                        <view class="card-info">
                                                            <view class="card-name">{{ item.content.order.productName }}</view>
                                                            <view class="card-sub">
                                                                共{{ item.content.order.productNum }}件，合计
                                                                <format-price :price-data="item.content.order.totalAmount"></format-price>
                                                            </view>
                                                        </view>
                                                    </view>
                                                </view>
                                            </template>
                                        </view>
                                        <view
                                            v-if="item.type === 2 && !isAiMessage(item)"
                                            :class="['read-status', item.isRead ? 'read' : 'unread']"
                                        >
                                            {{ item.isRead ? "已读" : "未读" }}
                                        </view>
                                    </view>
                                </view>
                            </view>
                        </view>
                    </template>
                </view>
            </scroll-view>
        </view>
        <view v-if="assistVisible" class="assist-card">
            <view class="ac-head">
                <image class="ac-ico" :src="aiIcon" mode="aspectFit"></image>
                <text class="ac-title">AI 帮回</text>
                <view class="ac-close" @click="closeAssist">
                    <up-icon name="close" size="14" color="#999"></up-icon>
                </view>
            </view>
            <view v-if="assistLoading" class="ac-loading">
                <up-loading-icon mode="circle" size="16"></up-loading-icon>
                <text class="ac-loading-txt">正在生成…</text>
            </view>
            <template v-else-if="assistResult">
                <view class="ac-text">{{ aiSuggestDraft(assistResult) }}</view>
                <view v-if="assistBasis" class="ac-basis">依据：{{ assistBasis }}</view>
            </template>
            <view class="ac-foot">
                <view :class="['ac-btn', { disabled: assistLoading }]" @click="onRegenerate">换一条</view>
                <view :class="['ac-btn primary', { disabled: !canFillAssist }]" @click="onFillAssist">填入</view>
            </view>
        </view>
        <view v-if="ended" class="chat-ended">会话已结束</view>
        <view v-else-if="aiServing" class="chat-join" :style="joinStyle">
            <text class="join-tip">{{ aiDisplayName }}正在接待，接入后由你回复</text>
            <view :class="['join-btn', { disabled: joining }]" @click="onTakeover">接入</view>
        </view>
        <view v-else class="chat-footer" :style="footerStyle">
            <view class="input-bar">
                <view class="op face" @click="toggleEmojiPanel">
                    <image class="op-icon" :src="expressionIcon" mode="aspectFit"></image>
                </view>
                <view class="input-box">
                    <up-input
                        v-model="inputText"
                        style="height: 100%"
                        placeholder="输入消息"
                        placeholder-style="color: #bbb; font-size: 13px"
                        font-size="13px"
                        border="none"
                        :adjust-position="adjustPosition"
                        @confirm="onSend"
                        @change="onInputChange"
                        @focus="onInputFocus"
                        @blur="inputFocused = false"
                        @keyboardheightchange="onKeyboardHeightChange"
                    ></up-input>
                </view>
                <view class="op plus" @click="toggleToolPanel">
                    <up-icon name="plus-circle" size="20" color="#333"></up-icon>
                </view>
                <view class="send" @click="onSend">发送</view>
            </view>
            <view v-show="showToolPanel" class="panel">
                <view class="tool-grid">
                    <view class="tool-item" @click="onTool('image')">
                        <view class="tool-icon">
                            <up-icon name="photo" size="24" color="#333"></up-icon>
                        </view>
                        <text class="tool-txt">图片</text>
                    </view>
                    <view class="tool-item" @click="onTool('transfer')">
                        <view class="tool-icon">
                            <up-icon name="share" size="24" color="#333"></up-icon>
                        </view>
                        <text class="tool-txt">转接</text>
                    </view>
                    <view class="tool-item" @click="onTool('order')">
                        <view class="tool-icon">
                            <up-icon name="order" size="24" color="#333"></up-icon>
                        </view>
                        <text class="tool-txt">查看订单</text>
                    </view>
                    <view class="tool-item" @click="onTool('product')">
                        <view class="tool-icon">
                            <up-icon name="bag" size="24" color="#333"></up-icon>
                        </view>
                        <text class="tool-txt">推荐商品</text>
                    </view>
                    <view v-if="canSuggest" class="tool-item" @click="onTool('aiSuggest')">
                        <view class="tool-icon">
                            <image class="tool-ico-img" :src="aiIcon" mode="aspectFit"></image>
                        </view>
                        <text class="tool-txt">AI 帮回</text>
                    </view>
                </view>
            </view>
            <view v-show="showEmojiPanel" class="panel">
                <scroll-view scroll-y class="emoji-panel">
                    <view class="emoji-list">
                        <view v-for="emoji in emojiList" :key="emoji.id" class="emoji-item" @click="onEmojiClick(emoji)">
                            <image
                                class="emoji-img"
                                :src="'https://oss.tigshop.com/official/emoji/' + emoji.id + '.png'"
                                mode="aspectFit"
                            ></image>
                        </view>
                    </view>
                </scroll-view>
            </view>
        </view>
        <PromptTone ref="promptToneRef"></PromptTone>
    </view>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, reactive, ref, watch } from "vue";
import { onLoad, onShow, onUnload } from "@dcloudio/uni-app";
import EmojiHtml from "@/components/im/emojiHtml.vue";
import PromptTone from "@/components/im/promptTone.vue";
import { aiTakeover, getConversationDetail, getMessageList, sendMessage, setMessageRead } from "@/api/servant";
import {
    cancelAiAssistSuggest,
    getAiAssistStatus,
    getAiAssistSuggest,
    getAiAvatar,
    getAiSummary,
    offImReconnect,
    onImReconnect,
    subscribeImMessage,
    unsubscribeImMessage
} from "@/api/imSocket";
import { useConfigStore } from "@/store/config";
import { useThemeStore } from "@/store/theme";
import { useUserStore } from "@/store/user";
import { getSecret } from "@/utils/crypto";
import { emojiList } from "@/utils/emoji";
import {
    agentJoinedText,
    aiAvatarOf,
    aiNameOf,
    aiSourceText,
    aiSuggestDraft,
    aiSummaryView,
    canAiSuggest,
    collapseWhitespace,
    customerName,
    dedupeRecent,
    firstDataItem,
    isAiMessage,
    isAiServing,
    isQueueCard,
    servantName
} from "@/utils/imKefu";
import { imageUrl, openWebview, productH5Url, queryRect, staticResource } from "@/utils/index";
import { ADMIN_TYPE_KEY, SHOP_ID_KEY, TOKEN_KEY } from "@/utils/storage";

const configStore = useConfigStore();
const userStore = useUserStore();
const themeStore = useThemeStore();
const instance = getCurrentInstance();
const themeStyle = computed(() => ({ ...themeStore.themeStyle }));
const filterParams = reactive({ conversationId: -1, userId: 0, shopId: 0, sortOrder: "desc", firstId: -1 });
const customerTitle = ref("客户");
const ended = ref(false);
const conversation = ref<any>(null);
const aiServing = computed(() => !ended.value && isAiServing(conversation.value));
const myAdminId = computed(() => Number(userStore.userInfo?.adminId) || 0);
const summary = ref<any>(null);
const summaryCollapsed = ref(false);
const summaryView = computed(() => aiSummaryView(summary.value));
const showSummary = computed(() => !aiServing.value && summaryView.value.visible);
let summaryTimer: any = null;
let summaryRetried = false;
const clearSummaryTimer = () => {
    if (summaryTimer) clearTimeout(summaryTimer);
    summaryTimer = null;
};
watch([showSummary, summaryCollapsed], () => nextTick(() => scrollToBottom()));

const loadSummary = async () => {
    if (filterParams.conversationId === -1) return;
    clearSummaryTimer();
    try {
        const res: any = await getAiSummary({ conversationId: filterParams.conversationId });
        summary.value = res || null;
        if (res?.status === "generating" && !summaryRetried) {
            summaryRetried = true;
            summaryTimer = setTimeout(loadSummary, 10000);
        }
    } catch {}
};

const assistStatus = ref<any>(null);
const canSuggest = computed(() => !ended.value && canAiSuggest(assistStatus.value, conversation.value, myAdminId.value));
const assistVisible = ref(false);
const assistLoading = ref(false);
const assistResult = ref<any>(null);
let assistPrevious: string[] = [];
let assistGeneration = 0;
let assistTimer: any = null;
const clearAssistTimer = () => {
    if (assistTimer) clearTimeout(assistTimer);
    assistTimer = null;
};
const assistBasis = computed(() => (assistResult.value?.status === "ready" ? aiSourceText(assistResult.value.basis) : ""));
const canFillAssist = computed(
    () => !assistLoading.value && assistResult.value?.status === "ready" && !!assistResult.value.draft
);
const closeAssist = () => {
    assistGeneration++;
    clearAssistTimer();
    if (assistLoading.value) cancelAiAssistSuggest();
    assistVisible.value = false;
    assistLoading.value = false;
    assistResult.value = null;
    assistPrevious = [];
};
const generateAssist = async () => {
    if (filterParams.conversationId === -1) return;
    const generation = ++assistGeneration;
    clearAssistTimer();
    assistVisible.value = true;
    assistLoading.value = true;
    nextTick(() => scrollToBottom());
    const fail = (message?: string) => {
        if (generation !== assistGeneration) return;
        uni.showToast({ title: message || "AI 帮回生成失败，请稍后再试", icon: "none" });
        closeAssist();
    };
    assistTimer = setTimeout(() => {
        cancelAiAssistSuggest();
        fail();
    }, 30000);
    try {
        const res: any = await getAiAssistSuggest({
            conversationId: filterParams.conversationId,
            previous: dedupeRecent(assistPrevious)
        });
        if (generation !== assistGeneration) return;
        clearAssistTimer();
        if (!res) return fail();
        if (res.status === "ready" && res.draft) assistPrevious.push(res.draft);
        assistResult.value = res;
        assistLoading.value = false;
        nextTick(() => scrollToBottom());
    } catch (err: any) {
        if (generation !== assistGeneration || err?.code === -1) return;
        clearAssistTimer();
        fail(err?.message);
    }
};
const onRegenerate = () => {
    if (!assistLoading.value) generateAssist();
};
const onFillAssist = () => {
    if (!canFillAssist.value || !assistResult.value) return;
    inputText.value = collapseWhitespace(assistResult.value.draft);
    hasInput.value = inputText.value.length > 0;
    closeAssist();
};
watch(canSuggest, (value) => {
    if (!value && assistVisible.value) closeAssist();
});

const messages = ref<any[]>([]);
const inputText = ref("");
const hasInput = ref(false);
const showToolPanel = ref(false);
const showEmojiPanel = ref(false);
const noMore = ref(false);
const scrollTop = ref(0);
const promptToneRef = ref<any>(null);
const scrollRestoreArmed = ref(true);
const savedScrollTop = ref(0);

const onBack = () => {
    history.back();
};
const goDetail = () => {
    if (filterParams.conversationId !== -1) {
        uni.navigateTo({ url: `/pages/message/detail?conversationId=${filterParams.conversationId}` });
    }
};
const shopAvatar = computed(() => userStore.shopInfo?.shopLogo || configStore.baseInfo?.icoImg || "");
const avatarOf = (item: any) => (item.type === 2 ? shopAvatar.value || staticResource("common/avatar.jpeg") : item.user?.avatar || staticResource("common/avatar.jpeg"));
const nickOf = (item: any) => {
    if (isAiMessage(item)) return aiNameOf(item);
    if (item.type === 2) return servantName(item, myAdminId.value, configStore.baseInfo?.shopTitle || "客服");
    return customerName(item.user);
};
const configAiAvatar = ref("");
const aiAvatarSrc = (item: any) => {
    const avatar = aiAvatarOf(item) || configAiAvatar.value;
    return avatar ? imageUrl(avatar) : "";
};
const aiDisplayName = computed(() => {
    for (let index = messages.value.length - 1; index >= 0; index--) {
        if (isAiMessage(messages.value[index])) return aiNameOf(messages.value[index]);
    }
    return aiNameOf(null);
});
const noticeText = (item: any) => agentJoinedText(item, myAdminId.value) ?? (item.content ? item.content.content : "");
const stripHtml = (value: any) => {
    if (!value) return "";
    let text = String(value);
    text = text.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "");
    text = text.replace(/<\s*br\s*\/?\s*>/gi, "\n");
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
const visibleMessages = computed(() => messages.value.filter((item) => !isQueueCard(item)));
const showTime = (index: number) => {
    if (index === 0) return true;
    const current = visibleMessages.value[index];
    const previous = visibleMessages.value[index - 1];
    if (!current?.sendTime || !previous?.sendTime) return false;
    const currentTime = new Date(String(current.sendTime).replace(/-/g, "/")).getTime();
    const previousTime = new Date(String(previous.sendTime).replace(/-/g, "/")).getTime();
    return !isNaN(currentTime) && !isNaN(previousTime) && currentTime - previousTime > 300000;
};
const pad = (num: number) => (num < 10 ? "0" + num : "" + num);
const timeText = (value: any) => {
    if (!value) return "";
    const date = new Date(String(value).replace(/-/g, "/"));
    if (isNaN(date.getTime())) return String(value);
    const now = new Date();
    if (date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()) {
        return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }
    if (date.getFullYear() === now.getFullYear()) {
        return `${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const scrollHeight = ref(0);
const boxHeight = ref(0);
const scrollToBottom = async () => {
    try {
        const rect = await queryRect(".message-box", instance?.proxy);
        boxHeight.value = rect.height;
    } catch {}
    try {
        const rect = await queryRect(".message-scroll", instance?.proxy);
        scrollHeight.value = rect.height;
    } catch {}
    if (scrollHeight.value && boxHeight.value) {
        const diff = boxHeight.value - scrollHeight.value;
        if (diff && diff > 0) {
            if (Math.abs(scrollTop.value - diff) < 1) {
                scrollTop.value = diff - 1;
                await nextTick();
            }
            scrollTop.value = diff;
        }
    }
};
const onScroll = (event: any) => {
    if (scrollRestoreArmed.value) {
        savedScrollTop.value = scrollTop.value;
        scrollRestoreArmed.value = false;
    }
    if (event.detail.scrollTop == 0 && !noMore.value && messages.value.length > 0) {
        filterParams.firstId = messages.value[0].id;
        loadMessages();
    }
};
const onInputChange = (value: string) => {
    hasInput.value = value.length > 0;
};
// 原产物恒真
const adjustPosition = computed(() => true);
const keyboardHeight = ref(0);
const inputFocused = ref(false);
// 原产物为空处理函数，照抄
const onKeyboardHeightChange = (_event: any) => {};
const onInputFocus = () => {
    inputFocused.value = true;
    showEmojiPanel.value = false;
    showToolPanel.value = false;
};
const toggleToolPanel = () => {
    uni.hideKeyboard();
    showToolPanel.value = !showToolPanel.value;
    if (showToolPanel.value) summaryCollapsed.value = true;
    showEmojiPanel.value = false;
    nextTick(() => scrollToBottom());
    setTimeout(() => scrollToBottom(), 150);
};
const toggleEmojiPanel = () => {
    uni.hideKeyboard();
    showEmojiPanel.value = !showEmojiPanel.value;
    showToolPanel.value = false;
    nextTick(() => scrollToBottom());
};
const onTool = (tool: string) => {
    showToolPanel.value = false;
    const conversationId = filterParams.conversationId;
    if (conversationId === -1) return;
    if (tool === "aiSuggest") {
        assistPrevious = [];
        assistResult.value = null;
        summaryCollapsed.value = true;
        generateAssist();
        return;
    }
    const query = `conversationId=${conversationId}&userId=${filterParams.userId}&shopId=${filterParams.shopId}`;
    if (tool === "transfer") uni.navigateTo({ url: `/pages/message/transfer?conversationId=${conversationId}` });
    else if (tool === "order") uni.navigateTo({ url: `/pages/message/orderSelect?${query}` });
    else if (tool === "product") uni.navigateTo({ url: `/pages/message/productSelect?${query}` });
    else if (tool === "image") chooseAndUploadImage();
};
const chooseAndUploadImage = () => {
    uni.chooseImage({
        count: 1,
        success: (res: any) => {
            const filePath = (res.tempFilePaths || [])[0];
            if (!filePath) return;
            uni.showLoading({ title: "上传中...", mask: true });
            uni.uploadFile({
                url: location.origin + "/adminapi/setting/galleryPic/uploadImg",
                filePath,
                name: "file",
                header: {
                    Authorization: "Bearer " + uni.getStorageSync(TOKEN_KEY),
                    "X-Client-Type": configStore.XClientType,
                    "X-ADMIN-TYPE": uni.getStorageSync(ADMIN_TYPE_KEY) || "admin",
                    "X-Shop-Id": uni.getStorageSync(SHOP_ID_KEY) || 0,
                    Secret: getSecret()
                },
                success: (uploadRes: any) => {
                    try {
                        const data = JSON.parse(uploadRes.data);
                        if (data.code === 0 && data.data?.picUrl) {
                            sendChatMessage("image", { pic: data.data.picUrl });
                        } else {
                            uni.showToast({ title: data.message || "图片上传失败", icon: "none" });
                        }
                    } catch {
                        uni.showToast({ title: "图片上传失败", icon: "none" });
                    }
                },
                fail: () => uni.showToast({ title: "图片上传失败", icon: "none" }),
                complete: () => uni.hideLoading()
            });
        }
    });
};
const onSend = () => {
    if (inputText.value) sendChatMessage();
};
const sendChatMessage = async (messageType = "text", extra: Record<string, any> = {}) => {
    try {
        const res: any = await sendMessage({
            conversationId: filterParams.conversationId,
            userId: filterParams.userId,
            shopId: filterParams.shopId,
            content: { messageType, content: inputText.value || "", pic: "", ...extra }
        });
        inputText.value = "";
        hasInput.value = false;
        showToolPanel.value = false;
        showEmojiPanel.value = false;
        if (res) messages.value = [...messages.value, res];
        nextTick(() => scrollToBottom());
    } catch {}
};
const loadMessages = async () => {
    try {
        const res: any = await getMessageList(filterParams);
        const records = res?.records || [];
        if (records.length === 0) {
            noMore.value = true;
            return;
        }
        messages.value = [...records, ...messages.value];
        nextTick(async () => {
            if (filterParams.firstId == -1) {
                await scrollToBottom();
                markRead();
            } else {
                setTimeout(() => {
                    if (savedScrollTop.value) {
                        scrollTop.value = savedScrollTop.value;
                        scrollRestoreArmed.value = true;
                    }
                }, 0);
            }
        });
    } catch {}
};
const markingRead = ref(false);
const markRead = async () => {
    if (filterParams.conversationId === -1) return;
    try {
        markingRead.value = true;
        await setMessageRead({
            conversationId: filterParams.conversationId,
            userId: filterParams.userId,
            shopId: filterParams.shopId
        });
    } catch {
    } finally {
        markingRead.value = false;
    }
};
const loadDetail = async () => {
    if (filterParams.conversationId === -1) return;
    try {
        const res: any = await getConversationDetail({ conversationId: filterParams.conversationId });
        if (!res) return;
        conversation.value = res;
        if (isAiServing(res)) summary.value = null;
        else loadSummary();
        if (res.user) customerTitle.value = customerName(res.user, customerTitle.value);
        if (!filterParams.userId && res.userId) filterParams.userId = Number(res.userId);
        if (!filterParams.shopId && res.shopId) filterParams.shopId = Number(res.shopId);
        if (Number(res.status) === 2) ended.value = true;
    } catch {}
};
const reloadAll = async () => {
    await loadDetail();
    filterParams.firstId = -1;
    noMore.value = false;
    messages.value = [];
    await loadMessages();
};
const joining = ref(false);
const onTakeover = async () => {
    if (joining.value || filterParams.conversationId === -1) return;
    joining.value = true;
    try {
        const res: any = await aiTakeover({ conversationId: filterParams.conversationId });
        conversation.value = {
            ...(conversation.value || {}),
            ...(res || {}),
            aiStatus: 2,
            lastServantId: res?.lastServantId || myAdminId.value
        };
        uni.showToast({ title: "接入成功", icon: "none" });
    } catch (err: any) {
        uni.showToast({ title: err?.message || "接入失败", icon: "none" });
        reloadAll();
    } finally {
        joining.value = false;
    }
};
const messageIndex = (item: any) => messages.value.findIndex((entry) => entry.id === item.id);
const sameConversation = (conversationId: any) => Number(conversationId) === Number(filterParams.conversationId);
const appendMessage = (item: any, options: { tone: boolean }) => {
    if (!item || !sameConversation(item.conversationId) || messageIndex(item) !== -1) return;
    messages.value = [...messages.value, item];
    if (options.tone) promptToneRef.value?.play();
    nextTick(() => scrollToBottom());
    if (options.tone && Number(item.type) === 1) markRead();
};
const onSocketMessage = (event: any) => {
    if (event?.type === "message" && Array.isArray(event.data) && event.data.length > 0) {
        appendMessage(event.data[0], { tone: true });
    }
    const aiMessage = firstDataItem(event, "aiMessage");
    if (aiMessage) appendMessage(aiMessage, { tone: false });
    const reception = firstDataItem(event, "aiReceptionChange");
    if (reception && sameConversation(reception.conversationId) && reception.action !== "update") {
        const joinedByOther = reception.reason === "joined" && Number(reception.joinedBy?.adminId) !== myAdminId.value;
        if (reception.action === "remove" && joinedByOther && reception.joinedBy?.name) {
            uni.showToast({ title: `已被${reception.joinedBy.name}接入`, icon: "none" });
        }
        loadDetail();
    }
    const handoff = firstDataItem(event, "aiHandoff");
    if (handoff && sameConversation(handoff.conversationId)) loadSummary();
    if (event?.type === "read") {
        messages.value.forEach((item) => {
            if (Number(item.type) === 2) item.isRead = 1;
        });
    }
};
let sentWhileAway = false;
const onMessageSent = (item: any) => {
    if (item && Number(item.conversationId) === Number(filterParams.conversationId) && messageIndex(item) === -1) {
        messages.value = [...messages.value, item];
        sentWhileAway = true;
        nextTick(() => scrollToBottom());
    }
};
const toolPanelHeight = computed(() => {
    const rows = Math.ceil((4 + (canSuggest.value ? 1 : 0)) / 4);
    return 66 + 146 * rows + 32 * (rows - 1);
});
const footerStyle = computed(() => {
    let height = 100;
    if (showEmojiPanel.value) height += 324;
    if (showToolPanel.value) height += toolPanelHeight.value;
    const safeBottom = configStore.safeAreaInsets?.bottom || 0;
    if (inputFocused.value) {
        return { height: `calc(${height}rpx + ${keyboardHeight.value}px)`, paddingBottom: "0px" };
    }
    return { height: `calc(${height}rpx + ${safeBottom}px)`, paddingBottom: `${safeBottom}px` };
});
const joinStyle = computed(() => ({
    paddingBottom: `calc(24rpx + ${configStore.safeAreaInsets?.bottom || 0}px)`
}));
const headerHeight = computed(() => "44px");
const safeTop = computed(() => configStore.safeAreaInsets.top + "px");
const onAvatarClick = (item: any) => {
    if (item.type !== 2) goDetail();
};
const onProductClick = (product: any) => {
    const url = productH5Url(product?.productId);
    if (url) openWebview(url, product?.productName || "商品详情");
    else uni.showToast({ title: "未配置 H5 域名", icon: "none" });
};
const onEmojiClick = (emoji: any) => {
    inputText.value += "[" + emoji.name + "]";
    hasInput.value = inputText.value.length > 0;
};

onLoad((options: any) => {
    if (options) {
        if (options.conversationId) filterParams.conversationId = Number(options.conversationId);
        if (options.userId) filterParams.userId = Number(options.userId);
        if (options.shopId) filterParams.shopId = Number(options.shopId);
        if (options.name) customerTitle.value = decodeURIComponent(options.name);
        if (options.status) ended.value = Number(options.status) === 2;
    }
    if (!userStore.shopInfo?.shopLogo) userStore.getShopInfo();
    subscribeImMessage(onSocketMessage);
    onImReconnect(reloadAll);
    uni.$on("im:messageSent", onMessageSent);
    loadDetail();
    (async () => {
        try {
            assistStatus.value = (await getAiAssistStatus()) || null;
        } catch {}
    })();
    (async () => {
        configAiAvatar.value = await getAiAvatar();
    })();
    loadMessages();
});
onShow(() => {
    if (sentWhileAway) {
        sentWhileAway = false;
        setTimeout(() => {
            scrollToBottom();
        }, 300);
    }
});
onUnload(() => {
    clearSummaryTimer();
    closeAssist();
    unsubscribeImMessage(onSocketMessage);
    offImReconnect(reloadAll);
    uni.$off("im:messageSent", onMessageSent);
});

const expressionIcon = computed(() => staticResource("im/expression.svg"));
const aiIcon = computed(() => {
    const color = themeStore.themeStyle?.["--general"] || "#3d5efe";
    return (
        "data:image/svg+xml;charset=utf-8," +
        encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>`
        )
    );
});
</script>

<style scoped>
uni-page-body {
    background-color:#f5f5f7;
    height:100%;
}
body {
    background-color:#f5f5f7;
}
.chat-page {
    display:flex;
    flex-direction:column;
    height:100vh;
    width:100vw;
    box-sizing:border-box;
    background-color:#f5f5f7;
}
.chat-header {
    background-color:#f5f5f7;
    flex-shrink:0;
}
.chat-header .chat-header-inner {
    display:flex;
    align-items:center;
    position:relative;
    padding:0 24rpx;
    gap:16rpx;
}
.chat-header .chat-header-inner .back,
.chat-header .chat-header-inner .header-right {
    width:40rpx;
    height:100%;
    flex-shrink:0;
    display:flex;
    align-items:center;
    justify-content:center;
}
.chat-header .chat-header-inner .title-wrap {
    flex:1;
    min-width:0;
    display:flex;
    flex-direction:column;
    justify-content:center;
}
.chat-header .chat-header-inner .title {
    font-size:32rpx;
    font-weight:500;
    line-height:44rpx;
    color:#222;
    overflow:hidden;
    white-space:nowrap;
    text-overflow:ellipsis;
}
.chat-header .chat-header-inner .title-status {
    display:flex;
    align-items:center;
    gap:8rpx;
    font-size:22rpx;
    line-height:30rpx;
    color:#8a8c99;
}
.chat-header .chat-header-inner .title-status .dot {
    width:12rpx;
    height:12rpx;
    border-radius:50%;
    background-color:#3ebd00;
}
.handoff-summary {
    flex-shrink:0;
    margin:12rpx 24rpx 8rpx;
    padding:20rpx 24rpx;
    background-color:#fff;
    border-radius:16rpx;
    box-shadow:0 4rpx 16rpx rgba(0,0,0,.04);
    font-size:24rpx;
    line-height:40rpx;
}
.handoff-summary .hs-head {
    display:flex;
    align-items:center;
    margin-bottom:8rpx;
}
.handoff-summary .hs-head .hs-title {
    font-size:26rpx;
    font-weight:600;
    line-height:44rpx;
    color:#222;
}
.handoff-summary .hs-head .hs-toggle {
    margin-left:auto;
    font-size:24rpx;
    line-height:40rpx;
    color:#8a8c99;
}
.handoff-summary .hs-row {
    display:flex;
    margin-bottom:2rpx;
}
.handoff-summary .hs-row:last-child {
    margin-bottom:0;
}
.handoff-summary .hs-row .hs-label {
    width:112rpx;
    flex-shrink:0;
    margin-right:16rpx;
    color:#8a8c99;
}
.handoff-summary .hs-row .hs-value {
    flex:1;
    min-width:0;
    color:#222;
    word-break:break-word;
}
.handoff-summary .hs-tip {
    color:#8a8c99;
}
.chat-main {
    flex:1;
    overflow:hidden;
}
.chat-main .message-scroll {
    width:100%;
    height:100%;
}
.empty-text {
    text-align:center;
    font-size:24rpx;
    color:#999;
    margin:24rpx 0;
}
.message-box {
    display:flex;
    flex-direction:column;
    justify-content:flex-end;
    min-height:100%;
    box-sizing:border-box;
    padding:16rpx 24rpx;
}
.msg-notice {
    text-align:center;
    margin:8rpx 0 28rpx;
}
.msg-notice uni-text {
    font-size:22rpx;
    line-height:30rpx;
    color:#999;
}
.msg-time {
    text-align:center;
    margin:8rpx 0 24rpx;
}
.msg-time uni-text {
    font-size:22rpx;
    line-height:30rpx;
    color:#a0a3ab;
}
.msg-row {
    margin-bottom:28rpx;
}
.msg-row .msg-body {
    display:flex;
    align-items:flex-start;
}
.msg-row .msg-avatar {
    width:80rpx;
    height:80rpx;
    border-radius:50%;
    background-color:#eee;
    overflow:hidden;
    flex-shrink:0;
}
.msg-row .msg-avatar .bot-avatar {
    width:100%;
    height:100%;
    display:block;
}
.msg-row .msg-avatar .bot-avatar.is-empty {
    background-color:#eee;
}
.msg-row.bot .msg-avatar {
    background-color:transparent;
}
.msg-row .bubble-wrap {
    max-width:72%;
    display:flex;
    flex-direction:column;
}
.msg-row .msg-nick {
    font-size:22rpx;
    color:#a0a3ab;
    line-height:30rpx;
    margin-bottom:8rpx;
}
.msg-row .bubble-line {
    display:flex;
    align-items:flex-end;
}
.msg-row .msg-bubble {
    position:relative;
    padding:18rpx 24rpx;
    font-size:30rpx;
    line-height:1.45;
    border-radius:12rpx;
    word-break:break-word;
    white-space:pre-wrap;
}
.msg-row .msg-bubble.plain {
    padding:0;
    background-color:transparent!important;
}
.msg-row .msg-bubble.card {
    background-color:#fff!important;
    color:#333!important;
    min-width:360rpx;
}
.msg-row .msg-image {
    width:300rpx;
    height:300rpx;
}
.msg-row .msg-image :deep(.van-image__img),
.msg-row .msg-image :deep(uni-image) {
    border-radius:12rpx;
}
.msg-row .read-status {
    font-size:22rpx;
    margin:0 12rpx 4rpx;
    white-space:nowrap;
}
.msg-row .read-status.read {
    color:#969799;
}
.msg-row .read-status.unread {
    color:var(--general);
}
.msg-row.left .msg-body {
    flex-direction:row;
}
.msg-row.left .msg-avatar {
    margin-right:16rpx;
}
.msg-row.left .msg-nick {
    align-self:flex-start;
}
.msg-row.left .msg-bubble {
    background-color:#fff;
    color:#333;
}
.msg-row.right .msg-body {
    flex-direction:row-reverse;
}
.msg-row.right .msg-avatar {
    margin-left:16rpx;
}
.msg-row.right .bubble-wrap {
    align-items:flex-end;
}
.msg-row.right .msg-nick {
    align-self:flex-end;
}
.msg-row.right .bubble-line {
    flex-direction:row-reverse;
}
.msg-row.right .msg-bubble {
    background-color:var(--general);
    color:#fff;
}
.msg-row.right.bot .msg-bubble {
    background-color:var(--tag-bg);
    color:#333;
}
.card-product,
.card-order-body {
    display:flex;
}
.card-product .card-pic,
.card-order-body .card-pic {
    width:120rpx;
    height:120rpx;
    margin-right:16rpx;
    flex-shrink:0;
    border-radius:8rpx;
    overflow:hidden;
}
.card-product .card-info,
.card-order-body .card-info {
    flex:1;
    overflow:hidden;
}
.card-product .card-info .card-name,
.card-order-body .card-info .card-name {
    font-size:28rpx;
    line-height:36rpx;
    display:-webkit-box;
    -webkit-box-orient:vertical;
    -webkit-line-clamp:2;
    overflow:hidden;
    margin-bottom:12rpx;
}
.card-product .card-info .card-price,
.card-order-body .card-info .card-price {
    color:#ff3b30;
}
.card-product .card-info .card-sub,
.card-order-body .card-info .card-sub {
    font-size:22rpx;
    color:#999;
    display:flex;
    align-items:center;
}
.card-order-tit {
    font-size:28rpx;
    font-weight:600;
    margin-bottom:12rpx;
    color:#333;
}
.chat-ended {
    flex-shrink:0;
    text-align:center;
    color:#999;
    font-size:26rpx;
    padding:40rpx 0;
    padding-bottom:calc(40rpx + env(safe-area-inset-bottom));
    background-color:#fff;
}
.chat-join {
    flex-shrink:0;
    display:flex;
    align-items:center;
    gap:20rpx;
    padding:24rpx 32rpx;
    background-color:#fff;
}
.chat-join .join-tip {
    flex:1;
    min-width:0;
    font-size:24rpx;
    line-height:1.5;
    color:#8a8c99;
}
.chat-join .join-btn {
    flex-shrink:0;
    height:72rpx;
    line-height:72rpx;
    padding:0 48rpx;
    border-radius:36rpx;
    font-size:28rpx;
    color:#fff;
    background-color:var(--general);
}
.chat-join .join-btn.disabled {
    opacity:.6;
}
.assist-card {
    flex-shrink:0;
    margin:0 20rpx 12rpx;
    padding:20rpx 24rpx;
    background-color:#fff;
    border-radius:20rpx;
    box-shadow:0 4rpx 20rpx rgba(0,0,0,.06);
}
.assist-card .ac-head {
    display:flex;
    align-items:center;
    gap:12rpx;
    margin-bottom:8rpx;
    font-size:24rpx;
    line-height:38rpx;
    font-weight:500;
    color:var(--general);
}
.assist-card .ac-head .ac-ico {
    width:26rpx;
    height:26rpx;
}
.assist-card .ac-head .ac-title {
    flex:1;
}
.assist-card .ac-head .ac-close {
    display:flex;
    align-items:center;
    justify-content:center;
    padding:4rpx;
    margin:-4rpx;
}
.assist-card .ac-loading {
    display:flex;
    align-items:center;
    gap:12rpx;
    padding:16rpx 0;
}
.assist-card .ac-loading .ac-loading-txt {
    font-size:24rpx;
    color:#999;
}
.assist-card .ac-text {
    font-size:26rpx;
    line-height:1.6;
    color:#333;
    white-space:pre-wrap;
    word-break:break-all;
}
.assist-card .ac-basis {
    margin-top:8rpx;
    font-size:22rpx;
    line-height:1.6;
    color:#999;
}
.assist-card .ac-foot {
    display:flex;
    justify-content:flex-end;
    gap:16rpx;
    margin-top:16rpx;
}
.assist-card .ac-foot .ac-btn {
    height:56rpx;
    line-height:56rpx;
    padding:0 28rpx;
    border-radius:28rpx;
    font-size:24rpx;
    color:#555;
    background-color:#f2f3f7;
}
.assist-card .ac-foot .ac-btn.primary {
    color:#fff;
    background-color:var(--general);
}
.assist-card .ac-foot .ac-btn.disabled {
    opacity:.4;
}
.chat-footer {
    flex-shrink:0;
    background-color:#f5f5f7;
    box-sizing:border-box;
    transition:height .1s;
}
.chat-footer .input-bar {
    display:flex;
    align-items:center;
    gap:16rpx;
    padding:16rpx 20rpx;
}
.chat-footer .input-bar .input-box {
    flex:1;
    min-width:0;
    height:68rpx;
    background-color:#fff;
    border-radius:34rpx;
    padding:0 28rpx;
    display:flex;
    align-items:center;
}
.chat-footer .input-bar .op {
    width:68rpx;
    height:68rpx;
    flex-shrink:0;
    background-color:#fff;
    border-radius:50%;
    display:flex;
    align-items:center;
    justify-content:center;
}
.chat-footer .input-bar .op .op-icon {
    width:36rpx;
    height:36rpx;
}
.chat-footer .input-bar .send {
    flex-shrink:0;
    height:68rpx;
    line-height:68rpx;
    padding:0 28rpx;
    font-size:26rpx;
    color:#fff;
    background-color:var(--general);
    border-radius:34rpx;
}
.chat-footer .panel {
    background-color:#f5f5f7;
}
.chat-footer .tool-grid {
    display:grid;
    grid-template-columns:repeat(4,1fr);
    gap:32rpx;
    padding:32rpx;
    border-top:2rpx solid #ececf0;
}
.chat-footer .tool-grid .tool-item {
    display:flex;
    flex-direction:column;
    align-items:center;
    min-width:0;
}
.chat-footer .tool-grid .tool-item .tool-icon {
    width:100rpx;
    height:100rpx;
    border-radius:16rpx;
    background-color:#fff;
    margin-bottom:12rpx;
    display:flex;
    align-items:center;
    justify-content:center;
}
.chat-footer .tool-grid .tool-item .tool-ico-img {
    width:48rpx;
    height:48rpx;
}
.chat-footer .tool-grid .tool-item .tool-txt {
    font-size:24rpx;
    line-height:34rpx;
    color:#666;
    white-space:nowrap;
}
.chat-footer .emoji-panel {
    height:324rpx;
    width:100%;
    box-sizing:border-box;
}
.chat-footer .emoji-panel .emoji-list {
    display:flex;
    flex-wrap:wrap;
    padding:12rpx;
    box-sizing:border-box;
}
.chat-footer .emoji-panel .emoji-item {
    width:12.5%;
    height:72rpx;
    display:flex;
    align-items:center;
    justify-content:center;
    box-sizing:border-box;
}
.chat-footer .emoji-panel .emoji-img {
    width:56rpx;
    height:56rpx;
}
</style>
