import { useEffect, useMemo, useRef, useState } from "react";
import { Image, Input, ScrollView, Text, Video, View } from "@tarojs/components";
import Taro, { useRouter, useUnload } from "@tarojs/taro";

import FormatPrice from "@/components/format-price/FormatPrice";
import TigImage from "@/components/tig/tig-image/TigImage";
import {
    agentConfirmAi,
    continueBotAi,
    getAiSession,
    getConversationMessage,
    handoffAi,
    leaveMessageAi,
    sendMessage,
    setRead,
    uploadAiImage
} from "@/api/im/im";
import { transcribeVoiceFile } from "@/api/im/aiKefu";
import { getProductDetail } from "@/api/product/product";
import { getShopDetail } from "@/api/shop/shop";
import { getOrder } from "@/api/user/order";
import { useConfigStore } from "@/store/config";
import { useI18nStore } from "@/store/i18n";
import { useThemeStore } from "@/store/theme";
import { useUserStore } from "@/store/user";
import type {
    AiAction,
    AiAgentDecision,
    AiAgentJoinedCard,
    AiAssetsCard as AiAssetsCardData,
    AiCardOrder,
    AiGuessCard,
    AiLink,
    AiMessageAction,
    AiOfflineCard,
    AiOrderQueryCard,
    AiProductsCard as AiProductsCardData,
    AiQuickEntry,
    AiSession,
    AiWelcomeCard,
    AiWelcomeQuestion,
    ImMessage,
    VoiceView
} from "@/types/im/aiKefu";
import {
    agentConfirmConflictCard,
    aiLinkUrl,
    aiMetadata,
    assetsCardOf,
    createAiTyping,
    emptyAiSession,
    formatChatTime,
    guessCardOf,
    guessQuestionAction,
    handoffCardOf,
    handoffLocked,
    isBotMessage,
    latestQueueMessageId,
    mergeImHistory,
    messageActionsOf,
    normalizeAiSession,
    normalizeCardUpdate,
    normalizeReception,
    normalizeTypingEvent,
    orderCardOf,
    productsCardOf,
    queueText,
    senderProfile,
    setAiFeedback,
    setMessageCard,
    showChatTime,
    usableAvatar,
    visibleChatMessages,
    visibleQuickEntries,
    welcomeCardOf
} from "@/utils/aiChat";
import { checkAiImage, type AiImageFile } from "@/utils/aiImage";
import { getElementRect, getStoreOrShopHomeUrl, isJsonString, isOverseas, redirect, staticResource } from "@/utils";
import { formatI18nParams, t } from "@/utils/i18n";
import { imageFormat, pickPic, urlFormat } from "@/utils/format";
import { usePageGuards } from "@/utils/pageMixin";
import { baseUrl, getSecret } from "@/utils/request";
import WebSocketClient from "@/utils/websocket";

import AiAssetsCard from "./src/AiAssetsCard";
import AiFeedback from "./src/AiFeedback";
import AiGuess from "./src/AiGuess";
import AiHandoffCard from "./src/AiHandoffCard";
import AiOrderCard from "./src/AiOrderCard";
import AiProductsCard from "./src/AiProductsCard";
import AiWelcome from "./src/AiWelcome";
import ChatIcon from "./src/ChatIcon";
import Emoji from "./src/Emoji";
import EmojiHtml from "./src/EmojiHtml";
import OrderPicker from "./src/OrderPicker";
import PromptTone, { type PromptToneRef } from "./src/PromptTone";
import QuickEntries from "./src/QuickEntries";
import ServiceTimeBar from "./src/ServiceTimeBar";
import VoiceOverlay from "./src/VoiceOverlay";
import VoiceToast from "./src/VoiceToast";
import { messageText } from "./src/renderTextWithEmoji";

import "./index.scss";

type AnyObject = Record<string, any>;

const pad2 = (value: number) => String(value).padStart(2, "0");
const formatEpochTime = (seconds: number) => {
    const d = new Date(seconds * 1000);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
};
const formatSendTime = () => {
    const now = new Date();
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())} ${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
};
const parseExtendValue = (raw: any): AnyObject => {
    if (!raw) return {};
    if (typeof raw === "string") {
        try {
            const value = JSON.parse(raw);
            return value && typeof value === "object" && !Array.isArray(value) ? value : {};
        } catch {
            return {};
        }
    }
    return typeof raw === "object" && !Array.isArray(raw) ? { ...raw } : {};
};

/**
 * 聊天详情页（自 Java v6 pages/im/index.vue 等价移植）
 * - 小T接待：进店信息、欢迎卡/猜你想问/快捷入口/服务时间、正在回复、卡片消息
 * - 转人工、没人在线留言/继续问小T、代办确认、语音输入、图片待发
 * - WebSocket 实时消息；文字、表情、图片、视频、商品与订单卡片
 */
export default function ImIndex() {
    usePageGuards();
    const router = useRouter();

    // 订阅语言，切换语言时重算 t() 文案
    const langCode = useI18nStore((s) => s.langCode);
    void langCode;

    const baseInfo = useConfigStore((s) => s.baseInfo);
    const menuButtonInfo = useConfigStore((s) => s.menuButtonInfo);
    const safeAreaInsets = useConfigStore((s) => s.safeAreaInsets);
    const themeStyle = useThemeStore((s) => s.themeStyle);
    const userInfo = useUserStore((s) => s.userInfo);

    const filterParamsRef = useRef<AnyObject>({
        firstId: -1,
        sortOrder: "desc",
        userFrom: "",
        shopId: 0
    });
    const filterParams = filterParamsRef.current;

    const messageListRef = useRef<any[]>([]);
    const [messageList, setMessageList] = useState<any[]>([]);
    const updateMessageList = (next: any[]) => {
        messageListRef.current = next;
        setMessageList(next);
    };

    const sessionRef = useRef<AiSession>(emptyAiSession());
    const [session, setSession] = useState<AiSession>(emptyAiSession());
    const updateSession = (next: AiSession) => {
        sessionRef.current = next;
        setSession(next);
    };
    // 首次进店信息回来之前不知道是不是小T接待，先不画“发送宝贝”待发卡片，免得闪一下
    const sessionLoadedRef = useRef(false);
    const [sessionLoaded, setSessionLoaded] = useState(false);
    const chatMessages = useMemo(() => visibleChatMessages(messageList, session, sessionLoaded), [messageList, session, sessionLoaded]);
    const shownQuickEntries = useMemo(() => visibleQuickEntries(session.quickEntries, session.reception), [session]);

    const handingOffRef = useRef(false);
    const [handingOff, setHandingOff] = useState(false);
    const [serviceTimeClosed, setServiceTimeClosed] = useState(false);
    const showServiceTime = session.serviceTime.show && !serviceTimeClosed;
    const [offlineBusy, setOfflineBusy] = useState(false);
    const offlineBusyRef = useRef(false);
    const agentBusyRef = useRef<{ messageId: number; decision: AiAgentDecision } | null>(null);
    const [agentBusy, setAgentBusy] = useState<{ messageId: number; decision: AiAgentDecision } | null>(null);

    const [textAreaValue, setTextAreaValue] = useState("");
    const textAreaValueRef = useRef("");
    const updateTextAreaValue = (next: string) => {
        textAreaValueRef.current = next;
        setTextAreaValue(next);
    };
    const hasTxt = !!textAreaValue.trim();

    // 待发图片：先上传，拿到 picUrl 前发送按钮置灰；可删，删了或换了图，迟到的上传结果不再用
    const [pendingImage, setPendingImage] = useState<{ key: number; localUrl: string; picUrl: string } | null>(null);
    const pendingImageRef = useRef<{ key: number; localUrl: string; picUrl: string } | null>(null);
    const updatePendingImage = (next: { key: number; localUrl: string; picUrl: string } | null) => {
        pendingImageRef.current = next;
        setPendingImage(next);
    };

    const [sendingText, setSendingText] = useState(false);
    const sendingTextRef = useRef(false);

    const [moreHandle, setMoreHandle] = useState(false);
    const [moreEmoji, setMoreEmoji] = useState(false);
    const [fullscreenVideos, setFullscreenVideos] = useState<string[]>([]);
    const [loadend, setLoadend] = useState(false);
    const loadendRef = useRef(false);
    const [scrollTop, setScrollTop] = useState(0);
    const scrollTopRef = useRef(0);
    const [enteringKeys, setEnteringKeys] = useState<string[]>([]);
    const [shopInfo, setShopInfo] = useState<any>({});
    const [platform, setPlatform] = useState("");
    const [orderPickerShow, setOrderPickerShow] = useState(false);
    const [orderPickerStatus, setOrderPickerStatus] = useState<number | undefined>(undefined);

    const [showKeyboard, setShowKeyboard] = useState(false);
    const [keyboardHeight, setKeyboardHeight] = useState(0);
    const nearBottomRef = useRef(true);
    const [hasNewMessages, setHasNewMessages] = useState(false);
    const [queueLive, setQueueLive] = useState<{ messageId: number; queueAhead: number } | null>(null);

    const [botTyping, setBotTyping] = useState(false);
    const aiTypingRef = useRef<ReturnType<typeof createAiTyping> | null>(null);

    // 语音输入
    const [voiceMode, setVoiceMode] = useState(false);
    const [voiceView, setVoiceView] = useState<VoiceView>({ phase: "idle", cancel: false, text: "", remain: null });
    const voiceViewRef = useRef<VoiceView>({ phase: "idle", cancel: false, text: "", remain: null });
    const updateVoiceView = (next: VoiceView) => {
        voiceViewRef.current = next;
        setVoiceView(next);
    };
    const [voiceToastText, setVoiceToastText] = useState("");
    const voiceToastTimerRef = useRef<any>(null);
    const voiceStartRef = useRef<{ y: number; at: number; timer: any; remainTimer: any; cancel?: boolean } | null>(null);
    const voiceTouchAtRef = useRef(0);
    const voicePermissionAskingRef = useRef(false);

    const triggerSetReadStatusRef = useRef(false);
    const wsRef = useRef<WebSocketClient | null>(null);
    const socketOpenedRef = useRef(false);
    const chatAliveRef = useRef(true);
    const aiSeqRef = useRef(0);
    const aiReadyRef = useRef(false);
    const aiRevivingRef = useRef(false);
    const pendingSendsRef = useRef<Set<string>>(new Set());
    const isRecordRef = useRef(true);
    const lastScrollTopRef = useRef(0);
    const messageScrollHeightRef = useRef(0);
    const messageBoxHeightRef = useRef(0);
    const promptToneRef = useRef<PromptToneRef>(null);
    const imageSequenceRef = useRef(0);

    const shopLogo = shopInfo.shopLogo ? shopInfo.shopLogo : baseInfo.shopLogo;
    const shopTitle: string = shopInfo.shopTitle || t("在线客服");
    const shopHomeUrl = getStoreOrShopHomeUrl(filterParams.shopId);

    /** Rust 后端消息适配为 Java v6 前端口径：小T senderType、extend.card、数值 sendTime */
    const normalizeMessage = (raw: any) => {
        if (!raw || typeof raw !== "object") return raw;
        const msg: any = { ...raw };
        if (typeof msg.content === "string") {
            try {
                msg.content = JSON.parse(msg.content);
            } catch {
                // 保持原样
            }
        }
        let ext = parseExtendValue(msg.extend);
        const contentCard = msg.content && typeof msg.content === "object" ? msg.content.card : undefined;
        if (contentCard && !ext.card) ext = { ...ext, card: contentCard };
        if (msg.senderType == null && Number(msg.type) === 2 && (ext.ai === true || contentCard)) {
            msg.senderType = 1;
        }
        msg.extend = ext;
        if (typeof msg.sendTime === "number") msg.sendTime = formatEpochTime(msg.sendTime);
        return msg;
    };

    /* ---------- 卡片/按钮派生表（替代 Vue computed） ---------- */
    const { welcomeCards, messageActions, orderCards, assetsCards, guessCards, productsCards, noticeCards } = useMemo(() => {
        const welcomes: Record<string, AiWelcomeCard> = {};
        const actions: Record<string, AiMessageAction[]> = {};
        const orders: Record<string, AiOrderQueryCard> = {};
        const assets: Record<string, AiAssetsCardData> = {};
        const guesses: Record<string, AiGuessCard> = {};
        const products: Record<string, AiProductsCardData> = {};
        const notices: Record<string, AiAgentJoinedCard | AiOfflineCard> = {};
        for (const item of messageList) {
            const welcome = welcomeCardOf(item);
            if (welcome) welcomes[item.id] = welcome;
            const itemActions = messageActionsOf(item).filter((action) => action.type !== "link" || aiLinkUrl(action.link, (value) => urlFormat(value)));
            if (itemActions.length) actions[item.id] = itemActions;
            const order = orderCardOf(item);
            if (order) orders[item.id] = order;
            const asset = assetsCardOf(item);
            if (asset) assets[item.id] = asset;
            const guess = guessCardOf(item);
            if (guess) guesses[item.id] = guess;
            const product = productsCardOf(item);
            if (product) products[item.id] = product;
            const notice = handoffCardOf(item);
            if (notice && notice.kind !== "queue") notices[item.id] = notice;
        }
        return {
            welcomeCards: welcomes,
            messageActions: actions,
            orderCards: orders,
            assetsCards: assets,
            guessCards: guesses,
            productsCards: products,
            noticeCards: notices
        };
    }, [messageList]);

    const isWideMessage = (item: ImMessage) =>
        !!orderCards[item.id] || !!assetsCards[item.id] || !!guessCards[item.id] || !!productsCards[item.id];

    useEffect(() => {
        if (session.reception.state !== "queue") return;
        const messageId = latestQueueMessageId(messageList);
        if (messageId) setQueueLive({ messageId, queueAhead: session.reception.queueAhead });
    }, [session.reception.state, session.reception.queueAhead, messageList]);

    const systemText = (item: ImMessage) => {
        const live = queueLive;
        if (live && live.messageId === Number(item.id) && handoffCardOf(item)?.kind === "queue") {
            const label = queueText(live.queueAhead);
            return formatI18nParams(t(label.text), label.params);
        }
        return messageText(item);
    };
    const profileOf = (item: ImMessage) => senderProfile(item, session, shopLogo);
    const avatarOf = (item: ImMessage) => {
        const { avatar } = profileOf(item);
        return avatar ? imageFormat(avatar) : "";
    };
    const noticeAvatar = (item: ImMessage) => {
        const card = noticeCards[item.id];
        if (card?.kind === "agentJoined") {
            const avatar = usableAvatar(card.servant.avatar) || usableAvatar(item.servant?.avatar) || shopLogo;
            return avatar ? imageFormat(avatar) : "";
        }
        return avatarOf(item);
    };
    const bubbleClass = (item: ImMessage) =>
        item.messageType === "image" || item.messageType === "video" ? "is-media" : item.messageType === "custom" ? "is-card" : "";

    const markMessageEnter = (key: string) => {
        if (!key) return;
        setEnteringKeys((prev) => [...prev, key]);
        setTimeout(() => {
            setEnteringKeys((prev) => prev.filter((item) => item !== key));
        }, 320);
    };

    const returnFun = () => {
        if (process.env.TARO_ENV === "h5") {
            history.back();
            return;
        }
        Taro.navigateBack();
    };

    const getMessageScrollHeight = async () => {
        try {
            const result = await getElementRect(".message-scroll");
            messageScrollHeightRef.current = result!.height;
        } catch (error) {
            console.error("Error getting box info:", error);
        }
    };
    const getMessageBoxHeight = async () => {
        try {
            const result = await getElementRect(".message-box");
            messageBoxHeightRef.current = result!.height;
        } catch (error) {
            console.error("Error getting box info:", error);
        }
    };
    const scrollToBottom = async () => {
        await getMessageBoxHeight();
        await getMessageScrollHeight();
        if (messageScrollHeightRef.current && messageBoxHeightRef.current) {
            const top = messageBoxHeightRef.current - messageScrollHeightRef.current;
            if (top && top > 0) {
                scrollTopRef.current = top;
                setScrollTop(top);
            }
        }
    };
    const showLatest = () => {
        nearBottomRef.current = true;
        setHasNewMessages(false);
        void scrollToBottom();
    };

    const aiScope = () => `${filterParams.shopId}:${filterParams.conversationId}`;

    if (!aiTypingRef.current) {
        aiTypingRef.current = createAiTyping((visible) => {
            setBotTyping(visible);
            if (!visible) return;
            setTimeout(() => {
                if (nearBottomRef.current) void scrollToBottom();
            }, 0);
        });
    }

    const handleSetRead = () => {
        const list = messageListRef.current;
        const last = list[list.length - 1];
        if (last && last.isRead === 0 && last.type === 2 && !triggerSetReadStatusRef.current) {
            void _setRead();
        }
    };

    const handleScroll = (event: any) => {
        const detail = event?.detail || {};
        const st = Number(detail.scrollTop) || 0;
        const remaining = (detail.scrollHeight || messageBoxHeightRef.current) - st - messageScrollHeightRef.current;
        const atBottom = remaining < 100;
        nearBottomRef.current = atBottom;
        if (atBottom) setHasNewMessages(false);
        handleSetRead();
        if (isRecordRef.current) {
            lastScrollTopRef.current = scrollTopRef.current;
            isRecordRef.current = false;
        }
        if (st === 0 && !loadendRef.current && messageListRef.current.length > 0) {
            const firstSentMessage = messageListRef.current.find((item: any) => !item.localPending && Number(item.id) > 0);
            if (!firstSentMessage) return;
            filterParams.firstId = firstSentMessage.id;
            void _getConversationMessage();
        }
    };

    const onFocus = () => {
        setShowKeyboard(true);
        setMoreEmoji(false);
        setMoreHandle(false);
        setTimeout(() => {
            void scrollToBottom();
        }, 0);
    };
    const onInsertEmoji = (emoji: string) => {
        updateTextAreaValue(textAreaValueRef.current + "[" + emoji + "]");
    };
    const handleKeyboardheightchange = (e: any) => {
        if (process.env.TARO_ENV === "weapp") {
            setKeyboardHeight(e.detail.height);
        }
    };

    /* ---------- 小T接待 ---------- */
    const initAi = async () => {
        const sequence = ++aiSeqRef.current;
        try {
            const result = await getAiSession({
                shopId: filterParams.shopId,
                conversationId: filterParams.conversationId,
                productId: filterParams.productId,
                orderId: filterParams.orderId
            });
            if (sequence !== aiSeqRef.current || !chatAliveRef.current) return false;
            const next = normalizeAiSession(result);
            updateSession(next);
            if (next.conversationId) filterParams.conversationId = next.conversationId;
            if (next.welcomeMessage) {
                const welcome = normalizeMessage(next.welcomeMessage);
                updateMessageList(mergeImHistory([welcome], messageListRef.current));
            }
            return true;
        } catch {
            if (sequence === aiSeqRef.current) updateSession(emptyAiSession());
            return false;
        }
    };
    const reviveAi = async () => {
        if (aiRevivingRef.current) return;
        aiRevivingRef.current = true;
        try {
            await initAi();
        } finally {
            aiRevivingRef.current = false;
        }
    };
    const transferAi = async (source: "quickEntry" | "button" = "quickEntry", sourceMessageId?: number) => {
        if (handingOffRef.current || !filterParams.conversationId || handoffLocked(sessionRef.current.reception)) return;
        handingOffRef.current = true;
        setHandingOff(true);
        try {
            const reception = await handoffAi({
                shopId: filterParams.shopId,
                conversationId: filterParams.conversationId,
                source,
                ...(sourceMessageId ? { sourceMessageId } : {})
            });
            const normalized = normalizeReception(reception);
            updateSession({ ...sessionRef.current, reception: normalized });
            if (normalized.state !== "bot") aiTypingRef.current?.hide();
            // 转人工后补拉进店信息，拿齐客服信息/排队人数（我方 handoff 返回较简）
            void initAi();
        } catch (error: any) {
            void Taro.showToast({ title: error?.message || t("转接失败，请重试"), icon: "none" });
        } finally {
            handingOffRef.current = false;
            setHandingOff(false);
        }
    };
    const askWelcomeQuestion = async (message: ImMessage, question: AiWelcomeQuestion) => {
        const cardMessageId = Number(message.id) > 0 ? Number(message.id) : null;
        await handleSendMessage("text", { content: question.question }, undefined, { type: "question", questionId: question.questionId, cardMessageId });
    };
    const askGuessQuestion = async (message: ImMessage, question: AiWelcomeQuestion) => {
        const card = guessCards[message.id];
        if (!card) return;
        const cardMessageId = Number(message.id) > 0 ? Number(message.id) : null;
        await handleSendMessage("text", { content: question.question }, undefined, guessQuestionAction(card, question, cardMessageId));
    };
    const openAiLink = (link: AiLink) => {
        const url = aiLinkUrl(link, (value) => urlFormat(value));
        if (url) redirect({ url });
    };
    const pickCardOrder = async (message: ImMessage, order: AiCardOrder) => {
        const cardMessageId = Number(message.id);
        if (!(cardMessageId > 0)) return;
        await handleSendMessage("text", { content: formatI18nParams(t("查这单：{0}"), [order.productName]) }, undefined, {
            type: "pickOrder",
            orderId: order.orderId,
            cardMessageId
        });
    };
    const selectQuickEntry = async (entry: AiQuickEntry) => {
        const { action } = entry;
        if (action.type === "handoff") {
            void transferAi("quickEntry");
            return;
        }
        if (action.type === "link") {
            openAiLink(action.link);
            return;
        }
        await handleSendMessage("text", { content: entry.preset ? t(action.sendText) : action.sendText }, undefined, { type: "quickEntry", entryCode: entry.code });
    };
    const actionDisabled = (action: AiMessageAction) => action.type === "handoff" && (handingOffRef.current || handoffLocked(sessionRef.current.reception));
    const runMessageAction = async (message: ImMessage, action: AiMessageAction) => {
        if (action.type === "handoff") {
            if (actionDisabled(action)) return;
            void transferAi("button", Number(message.id) > 0 ? Number(message.id) : undefined);
            return;
        }
        if (action.type === "link") {
            openAiLink(action.link);
            return;
        }
        const cardMessageId = Number(message.id);
        await handleSendMessage("text", { content: action.sendText }, undefined, cardMessageId > 0 ? { type: "button", cardMessageId } : undefined);
    };
    const chooseOffline = async (message: ImMessage, type: "leaveMessage" | "continueBot") => {
        const cardMessageId = Number(message.id);
        const conversationId = filterParams.conversationId;
        if (offlineBusyRef.current || !(cardMessageId > 0) || !conversationId) return;
        const scope = aiScope();
        offlineBusyRef.current = true;
        setOfflineBusy(true);
        try {
            const params = { shopId: filterParams.shopId, conversationId, cardMessageId };
            const reception = await (type === "leaveMessage" ? leaveMessageAi(params) : continueBotAi(params));
            if (chatAliveRef.current && scope === aiScope()) updateSession({ ...sessionRef.current, reception: normalizeReception(reception) });
        } catch (error: any) {
            if (error?.message !== t("请登录")) void Taro.showToast({ title: error?.message || t("操作失败，请重试"), icon: "none" });
        } finally {
            offlineBusyRef.current = false;
            setOfflineBusy(false);
        }
    };
    /** 我方后端代办回执形状适配 v6 卡片（缺 order、status=submitted、文本在 text） */
    const adaptAgentCard = (raw: any, current: any) => {
        if (!raw) return raw;
        const status = raw.status === "submitted" ? "done" : raw.status;
        return {
            ...raw,
            kind: raw.kind || "agentConfirm",
            order: raw.order || current?.order,
            status: status || "done",
            resultText: raw.resultText ?? raw.text ?? current?.resultText ?? "",
            confirmText: raw.confirmText || current?.confirmText || "",
            dismissText: raw.dismissText || current?.dismissText || "再想想",
            fallbackButtons: raw.fallbackButtons || []
        };
    };
    const decideAgent = async (message: ImMessage, decision: AiAgentDecision) => {
        const messageId = Number(message.id);
        const card = orderCards[message.id];
        const conversationId = filterParams.conversationId;
        if (agentBusyRef.current || !(messageId > 0) || !conversationId || card?.kind !== "agentConfirm" || card.status !== "pending") return;
        const scope = aiScope();
        agentBusyRef.current = { messageId, decision };
        setAgentBusy({ messageId, decision });
        try {
            const result = await agentConfirmAi({
                shopId: filterParams.shopId,
                conversationId,
                messageId,
                confirmId: card.confirmId,
                decision,
                action: card.action
            });
            if (chatAliveRef.current && scope === aiScope() && result?.kind === "agentConfirm") {
                setMessageCard(message, adaptAgentCard(result, card));
                updateMessageList([...messageListRef.current]);
            }
        } catch (error: any) {
            const latest = agentConfirmConflictCard(error);
            if (latest) {
                if (chatAliveRef.current && scope === aiScope()) {
                    setMessageCard(message, adaptAgentCard(latest, card));
                    updateMessageList([...messageListRef.current]);
                }
            } else if (error?.message !== t("请登录")) {
                void Taro.showToast({ title: error?.message || t("操作失败，请重试"), icon: "none" });
            }
        } finally {
            agentBusyRef.current = null;
            setAgentBusy(null);
        }
    };

    /* ---------- 语音输入（我方后端为整段上传转写 /ai/kefu/asr） ---------- */
    const showVoiceToast = (text: string) => {
        if (voiceToastTimerRef.current) clearTimeout(voiceToastTimerRef.current);
        setVoiceToastText(text);
        voiceToastTimerRef.current = setTimeout(() => {
            setVoiceToastText("");
            voiceToastTimerRef.current = null;
        }, 2000);
    };
    const showMic = session.aiEnabled && session.capabilities.voiceInput;
    const voiceOn = voiceMode && showMic;
    useEffect(() => {
        if (!showMic) setVoiceMode(false);
    }, [showMic]);
    const switchToKeyboard = () => setVoiceMode(false);
    const switchToVoice = () => {
        if (voicePermissionAskingRef.current) return;
        if (typeof (Taro as any).getRecorderManager !== "function") {
            showVoiceToast(t("语音输入暂不可用，请用键盘输入"));
            return;
        }
        try {
            Taro.hideKeyboard?.({});
        } catch {
            // ignore
        }
        setMoreHandle(false);
        setMoreEmoji(false);
        setVoiceMode(true);
    };
    const voiceTouchStart = (e: any) => {
        if (!showMic) return;
        const manager = (Taro as any).getRecorderManager?.();
        if (!manager) {
            showVoiceToast(t("语音输入暂不可用，请用键盘输入"));
            return;
        }
        const maxSeconds = 60;
        const startedAt = Date.now();
        const remainTimer = setInterval(() => {
            const remain = maxSeconds - Math.floor((Date.now() - startedAt) / 1000);
            updateVoiceView({ ...voiceViewRef.current, remain: remain <= 10 ? Math.max(remain, 0) : null });
        }, 500);
        const startY = e?.touches?.[0]?.clientY ?? e?.changedTouches?.[0]?.clientY ?? 0;
        voiceStartRef.current = {
            y: startY,
            at: startedAt,
            timer: setTimeout(() => manager.stop(), maxSeconds * 1000),
            remainTimer,
            cancel: false
        };
        updateVoiceView({ phase: "recording", cancel: false, text: t("正在聆听…"), remain: null });
        manager.onStop(async (res: any) => {
            const start = voiceStartRef.current;
            voiceStartRef.current = null;
            if (start) {
                clearTimeout(start.timer);
                clearInterval(start.remainTimer);
            }
            const cancelled = !!start?.cancel;
            if (cancelled || !res?.tempFilePath) {
                updateVoiceView({ phase: "idle", cancel: false, text: "", remain: null });
                return;
            }
            const durationMs = res.duration || Date.now() - startedAt;
            if (durationMs < 1000) {
                updateVoiceView({ phase: "idle", cancel: false, text: "", remain: null });
                showVoiceToast(t("说话时间太短"));
                return;
            }
            updateVoiceView({ phase: "waiting", cancel: false, text: t("识别中…"), remain: null });
            try {
                const result: any = await transcribeVoiceFile(res.tempFilePath, durationMs, "aac");
                const text = result?.text || result?.data?.text || "";
                if (text) updateTextAreaValue(textAreaValueRef.current ? `${textAreaValueRef.current}${text}` : text);
                updateVoiceView({ phase: "idle", cancel: false, text: "", remain: null });
            } catch (error: any) {
                updateVoiceView({ phase: "idle", cancel: false, text: "", remain: null });
                showVoiceToast(error?.message || t("识别失败，请用键盘输入"));
            }
        });
        manager.onError(() => {
            const start = voiceStartRef.current;
            voiceStartRef.current = null;
            if (start) {
                clearTimeout(start.timer);
                clearInterval(start.remainTimer);
            }
            updateVoiceView({ phase: "idle", cancel: false, text: "", remain: null });
            showVoiceToast(t("录音失败，请用键盘输入"));
        });
        manager.start({ duration: maxSeconds * 1000, sampleRate: 16000, numberOfChannels: 1, format: "aac" });
    };
    const voiceTouchMove = (e: any) => {
        const start = voiceStartRef.current;
        if (!start) return;
        const y = e?.touches?.[0]?.clientY ?? 0;
        const cancel = start.y - y > 80;
        start.cancel = cancel;
        updateVoiceView({ ...voiceViewRef.current, cancel });
    };
    const voiceTouchEnd = () => {
        (Taro as any).getRecorderManager?.()?.stop();
    };
    const voiceMouseDown = (e: any) => {
        if (process.env.TARO_ENV !== "h5") return;
        if (Date.now() - voiceTouchAtRef.current < 800 || e?.button > 0) return;
        e?.preventDefault?.();
        voiceTouchStart(e);
        const move = (moveEvent: MouseEvent) => {
            const start = voiceStartRef.current;
            if (!start) return;
            const cancel = start.y - moveEvent.clientY > 80;
            start.cancel = cancel;
            updateVoiceView({ ...voiceViewRef.current, cancel });
        };
        const up = () => {
            window.removeEventListener("mousemove", move);
            window.removeEventListener("mouseup", up);
            voiceTouchEnd();
        };
        window.addEventListener("mousemove", move);
        window.addEventListener("mouseup", up);
    };

    /* ---------- 输入区图片/视频 ---------- */
    const pickImage = async (file: AiImageFile) => {
        const problem = checkAiImage(file);
        if (problem) {
            void Taro.showToast({
                title: t(problem === "size" ? "图片不能超过 10MB" : "只能发送 jpg、jpeg、png、webp 格式的图片"),
                icon: "none"
            });
            return;
        }
        const key = ++imageSequenceRef.current;
        updatePendingImage({ key, localUrl: file.url || "", picUrl: "" });
        setMoreHandle(false);
        setMoreEmoji(false);
        setVoiceMode(false);
        setTimeout(() => {
            void scrollToBottom();
        }, 0);
        try {
            const { picUrl } = await uploadAiImage(file.url || "");
            if (chatAliveRef.current && pendingImageRef.current?.key === key) updatePendingImage({ ...pendingImageRef.current, picUrl });
        } catch (error: any) {
            if (!chatAliveRef.current || pendingImageRef.current?.key !== key) return;
            updatePendingImage(null);
            void Taro.showToast({ title: error?.message || t("图片上传失败"), icon: "none" });
        }
    };
    const removePendingImage = () => updatePendingImage(null);
    const isVideoFile = (file: any) => {
        const type = file?.type || "";
        if (type === "video" || type.indexOf("video/") === 0) return true;
        const path = file?.name || file?.url || "";
        return /\.(mp4|mov|m4v|3gp|avi)$/i.test(path);
    };
    const dispatchMediaFile = (file: any) => {
        if (!file?.url) return;
        if (isVideoFile(file)) uploadVideoFile(file);
        else void pickImage(file);
    };
    const chooseCamera = () => {
        Taro.chooseImage({ count: 1, sourceType: ["camera"] })
            .then((res: any) => {
                const item = (res.tempFiles || [])[0] || {};
                const url = item.path || (res.tempFilePaths || [])[0];
                if (url) void pickImage({ url, size: item.size, name: item.name, type: item.type || "image" });
            })
            .catch(() => {});
    };
    const chooseImageFile = () => {
        Taro.chooseImage({ count: 1 })
            .then((res: any) => {
                const paths = res.tempFilePaths || [];
                const files = res.tempFiles || [];
                files.forEach((item: any, index: number) => {
                    dispatchMediaFile({
                        url: item.path || paths[index],
                        size: item.size,
                        name: item.name,
                        type: "image"
                    });
                });
            })
            .catch(() => {});
    };
    const chooseVideoFile = () => {
        Taro.chooseVideo({ sourceType: ["album", "camera"] })
            .then((res: any) => {
                dispatchMediaFile({
                    url: res.tempFilePath,
                    size: res.size,
                    thumb: res.thumbTempFilePath || "",
                    type: "video"
                });
            })
            .catch(() => {});
    };
    const chooseMediaFile = () => {
        if (process.env.TARO_ENV === "weapp") {
            Taro.chooseMedia({ count: 1, mediaType: ["image", "video"] })
                .then((res: any) => {
                    (res.tempFiles || []).forEach((item: any) => {
                        dispatchMediaFile({
                            url: item.tempFilePath,
                            size: item.size,
                            thumb: item.thumbTempFilePath || "",
                            type: item.fileType
                        });
                    });
                })
                .catch(() => {});
            return;
        }
        Taro.showActionSheet({ itemList: [t("照片"), t("视频")] })
            .then((res: any) => {
                if (res.tapIndex === 0) chooseImageFile();
                else chooseVideoFile();
            })
            .catch(() => {});
    };
    const openOrderPicker = (status?: number) => {
        try {
            Taro.hideKeyboard?.({});
        } catch {
            // ignore
        }
        setMoreHandle(false);
        setMoreEmoji(false);
        setOrderPickerStatus(status);
        setOrderPickerShow(true);
    };
    const sendPickedOrder = async (order: AiCardOrder) => {
        setOrderPickerShow(false);
        await handleSendMessage("custom", { order: { messageType: "order", ...order } });
    };

    const findPendingIndex = (key: string) => messageListRef.current.findIndex((item: any) => item.localKey === key);
    const removePendingMessage = (key: string) => updateMessageList(messageListRef.current.filter((item: any) => item.localKey !== key));
    const updatePendingMessage = (key: string, patch: Record<string, any>) => {
        const index = findPendingIndex(key);
        if (index === -1) return;
        const list = [...messageListRef.current];
        list[index] = { ...list[index], ...patch };
        updateMessageList(list);
    };
    const pushPendingVideoMessage = (key: string, cover: string) => {
        updateMessageList([
            ...messageListRef.current,
            {
                id: key,
                localKey: key,
                localPending: true,
                localPercent: 0,
                localProcessing: false,
                localCover: cover || "",
                type: 1,
                messageType: "video",
                sendTime: formatSendTime(),
                user: { avatar: userInfo?.avatar || "" },
                isRead: 0,
                content: {}
            }
        ]);
        markMessageEnter(key);
        setTimeout(() => {
            void scrollToBottom();
        }, 0);
    };
    const uploadVideoFile = (filePath: any) => {
        if (filePath?.size && filePath.size / 1024 / 1024 > 50) {
            void Taro.showToast({ title: t("只能上传50M以内的视频"), icon: "none" });
            return;
        }
        const key = `pending_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        pushPendingVideoMessage(key, filePath?.thumb || "");
        let completed = false;
        let timeoutTimer: any = null;
        const failPendingVideo = (message?: string) => {
            removePendingMessage(key);
            void Taro.showToast({ title: message || t("视频上传失败"), icon: "none" });
        };
        const uploadTask: any = Taro.uploadFile({
            url: baseUrl + process.env.TARO_APP_API_PREFIX + "user/user/uploadVideo",
            filePath: filePath.url,
            name: "file",
            header: {
                Authorization: Taro.getStorageSync("token"),
                Secret: getSecret()
            },
            success: (uploadFileRes: any) => {
                if (completed) return;
                completed = true;
                if (timeoutTimer) clearTimeout(timeoutTimer);
                try {
                    if (uploadFileRes.statusCode && (uploadFileRes.statusCode < 200 || uploadFileRes.statusCode >= 300)) {
                        throw new Error(t("视频上传失败"));
                    }
                    const result = JSON.parse(uploadFileRes.data || "null");
                    if (result?.code !== 0 || !result?.data?.videoUrl) {
                        failPendingVideo(result?.message);
                        return;
                    }
                    updatePendingMessage(key, { localPercent: 95, localProcessing: true });
                    void handleSendMessage("video", { videoUrl: result.data.videoUrl, videoCover: result.data.videoCover }, key);
                } catch (error) {
                    console.error("视频上传响应解析失败:", error, uploadFileRes.data);
                    failPendingVideo();
                }
            },
            fail: () => {
                if (completed) return;
                completed = true;
                if (timeoutTimer) clearTimeout(timeoutTimer);
                failPendingVideo();
            }
        } as any);
        timeoutTimer = setTimeout(() => {
            if (completed) return;
            completed = true;
            uploadTask?.abort?.();
            failPendingVideo(t("视频上传超时，请重试"));
        }, 60000);
        uploadTask?.onProgressUpdate?.((res: any) => {
            const pushedPercent = res.progress || 0;
            if (pushedPercent >= 100) {
                updatePendingMessage(key, { localPercent: 95, localProcessing: true });
            } else {
                updatePendingMessage(key, { localPercent: Math.min(95, Math.round(pushedPercent * 0.95)) });
            }
        });
    };

    const sendTxt = async () => {
        if (sendingTextRef.current) return;
        const image = pendingImageRef.current;
        if (image) {
            if (!image.picUrl) return;
            sendingTextRef.current = true;
            setSendingText(true);
            let sent = false;
            try {
                sent = await handleSendMessage("image", { pic: image.picUrl });
            } finally {
                sendingTextRef.current = false;
                setSendingText(false);
            }
            if (!sent) return;
            if (pendingImageRef.current?.key === image.key) updatePendingImage(null);
        }
        if (!textAreaValueRef.current.trim()) return;
        await handleSendMessage();
    };
    const sendGoods = (product: any) => {
        void handleSendMessage("custom", { product });
    };
    const showMoreHandle = () => {
        try {
            Taro.hideKeyboard?.({});
        } catch {
            // ignore
        }
        setMoreHandle(!moreHandle);
        setMoreEmoji(false);
        setTimeout(() => {
            void scrollToBottom();
        }, 0);
    };
    const showEmojiHandle = () => {
        try {
            Taro.hideKeyboard?.({});
        } catch {
            // ignore
        }
        setMoreEmoji(!moreEmoji);
        setMoreHandle(false);
        setTimeout(() => {
            void scrollToBottom();
        }, 0);
    };

    const _getConversationMessage = async () => {
        const scope = aiScope();
        try {
            const result = await getConversationMessage(filterParams);
            if (!chatAliveRef.current || scope !== aiScope()) return;
            if (!result.records || result.records.length == 0) {
                loadendRef.current = true;
                setLoadend(true);
                return;
            }
            const records = (result.records || []).map(normalizeMessage);
            updateMessageList(mergeImHistory(records, messageListRef.current));
            setTimeout(async () => {
                if (filterParams.firstId == -1) {
                    await scrollToBottom();
                } else if (lastScrollTopRef.current) {
                    scrollTopRef.current = lastScrollTopRef.current;
                    setScrollTop(lastScrollTopRef.current);
                    isRecordRef.current = true;
                }
            }, 0);
        } catch (error) {
            console.error(error);
        }
    };

    // 返回是否发出（切走会话后迟到的返回也算发出）
    const handleSendMessage = async (type?: string, info?: any, pendingKey?: string, aiAction?: AiAction): Promise<boolean> => {
        const scope = aiScope();
        const shopId = filterParams.shopId;
        const conversationId = filterParams.conversationId;
        const editorSend = !type && !info;
        const draft = textAreaValueRef.current;
        const content: AnyObject = { messageType: type || "text", content: editorSend ? draft : "", ...info };
        const requestKey = JSON.stringify([scope, content, aiAction]);
        if (pendingSendsRef.current.has(requestKey)) return false;
        pendingSendsRef.current.add(requestKey);
        if (editorSend) {
            sendingTextRef.current = true;
            setSendingText(true);
        }
        try {
            const target = content.order
                ? { orderId: content.order.orderId }
                : content.product
                  ? { productId: content.product.productId }
                  : { productId: filterParams.productId, orderId: filterParams.orderId };
            const raw: any = await sendMessage({
                content,
                conversationId,
                shopId,
                ...target,
                ...(aiAction ? { aiAction } : {})
            });
            const result = normalizeMessage(raw);
            if (
                !chatAliveRef.current ||
                shopId !== filterParams.shopId ||
                (conversationId && conversationId !== filterParams.conversationId && result.conversationId !== filterParams.conversationId)
            )
                return true;
            if (result.conversationId) filterParams.conversationId = result.conversationId;
            if (editorSend && textAreaValueRef.current === draft) updateTextAreaValue("");
            setMoreHandle(false);
            setMoreEmoji(false);

            const pendingIndex = pendingKey ? findPendingIndex(pendingKey) : -1;
            if (pendingIndex > -1) {
                const list = [...messageListRef.current];
                list[pendingIndex] = { ...result, localKey: pendingKey };
                updateMessageList(mergeImHistory([], list));
            } else {
                updateMessageList(mergeImHistory([result], messageListRef.current));
                markMessageEnter(String(result.id));
            }
            setTimeout(() => showLatest(), 0);
            return true;
        } catch (error: any) {
            if (pendingKey) {
                removePendingMessage(pendingKey);
                void Taro.showToast({ title: t("视频发送失败，请重试"), icon: "none" });
            } else if (error?.message !== t("请登录")) {
                const code = Number(error?.code ?? error?.statusCode);
                void Taro.showToast({
                    title: t(code === 403 || code === 409 ? "会话状态已变化，请刷新后重试" : "消息未发送，请检查网络后重试"),
                    icon: "none"
                });
            }
            console.log(error);
            return false;
        } finally {
            pendingSendsRef.current.delete(requestKey);
            if (editorSend) {
                sendingTextRef.current = false;
                setSendingText(false);
            }
        }
    };

    const _getShopDetail = async (id: number) => {
        try {
            const result = await getShopDetail(id);
            setShopInfo(result);
        } catch (error) {
            console.error(error);
        }
    };
    const getCycleBuyDisplayPrice = (detail: any): string | number | undefined => {
        const cycleConfig = detail?.cycleConfig;
        const specs = cycleConfig?.specs;
        if (!Array.isArray(specs) || specs.length === 0) return undefined;
        const settingMode = Number(cycleConfig?.settingMode || 1);
        if (settingMode === 1) {
            const firstEnabledSpec = specs.find((spec: any) => Number(spec?.disabled || 0) !== 1 && spec?.cyclePrice !== undefined);
            return firstEnabledSpec?.cyclePrice;
        }
        const checkedValue = Array.isArray(detail?.checkedValue) ? detail.checkedValue : [];
        const skuList = Array.isArray(detail?.skuList) ? detail.skuList : [];
        let currentSkuId = 0;
        if (checkedValue.length > 0) {
            const selectedSku = skuList.find((item: any) => item?.skuValue === checkedValue.join("|"));
            currentSkuId = Number(selectedSku?.skuId || 0);
        }
        if (!currentSkuId && skuList.length > 0) {
            const firstSkuWithStock = skuList.find((item: any) => Number(item?.skuStock || 0) > 0) || skuList[0];
            currentSkuId = Number(firstSkuWithStock?.skuId || 0);
        }
        if (!currentSkuId) return undefined;
        for (const spec of specs) {
            const skuSpecs = Array.isArray(spec?.skuSpecs) ? spec.skuSpecs : [];
            const skuSpec = skuSpecs.find((s: any) => Number(s?.skuId) === currentSkuId && Number(s?.disabled || 0) !== 1 && s?.cyclePrice !== undefined);
            if (skuSpec) return skuSpec.cyclePrice;
        }
        return undefined;
    };
    const _getProductDetail = async (id: any) => {
        try {
            const result: any = await getProductDetail(id);
            const cycleBuyPrice = getCycleBuyDisplayPrice(result);
            const productInfo: any = {
                messageType: "product",
                productId: result.item.productId,
                picUrl: pickPic(result.item),
                productName: result.item.productName,
                productPrice: cycleBuyPrice ?? result.item.productPrice,
                productSn: result.item.productSn
            };
            updateMessageList([...messageListRef.current, productInfo]);
            setTimeout(() => {
                void scrollToBottom();
            }, 0);
        } catch (error) {
            console.error(error);
        }
    };
    const _getOrderDetail = async (id: any) => {
        try {
            const result: any = await getOrder({ id });
            const order = {
                messageType: "order",
                orderId: result.orderId,
                orderSn: result.orderSn,
                picUrl: pickPic(result.items[0]),
                productName: result.items[0].productName,
                productType: result.items[0].productType,
                productNum: result.items.length,
                totalAmount: result.totalAmount,
                orderStatusName: result.orderStatusName
            };
            const orderIndex = messageListRef.current.findIndex(
                (item: any) => item.content?.messageType === "custom" && item.content?.order && item.content.order.orderId == id
            );
            if (orderIndex === -1) void handleSendMessage("custom", { order });
        } catch (error) {
            console.error(error);
        }
    };

    const pcDomain = baseInfo.pcDomain || (process.env.TARO_ENV === "h5" ? window.location.origin : "");
    const urlMap: AnyObject = {
        pc: {
            detail: `${pcDomain}/item/`,
            order: `${pcDomain}/member/order/info?id=`,
            shop: `${pcDomain}/shop/${filterParams.shopId}`
        },
        mobile: {
            detail: `/pages/product/index?id=`,
            order: `/pages/user/order/info?id=`,
            giftCard: `/pages/giftCard/order/info?id=`,
            shop: `/pages/shop/index?shopId=${filterParams.shopId}`
        }
    };
    const getUrl = (type: string, userFrom: string, data?: AnyObject) => {
        let url = "";
        switch (type) {
            case "detail":
                url = urlMap[userFrom][type] + (userFrom === "pc" && data ? data.content.product.productSn : data?.content.product.productId);
                break;
            case "order":
                url = urlMap[userFrom][type] + (data ? data.content.order.orderId : "");
                break;
            case "giftCard":
                url = urlMap[userFrom][type] + (data ? data.content.order.orderId : "");
                break;
            case "shop":
                url = urlMap[userFrom][type];
                break;
        }
        return url;
    };
    const handleLink = (type: string, data?: AnyObject) => {
        let url = "";
        if (platform === "pc") {
            url = getUrl(type, "pc", data);
            window.open(url, "_blank");
        } else {
            if (type === "order") {
                if (data?.content.order.productType && data?.content.order.productType === 8) {
                    url = getUrl("giftCard", "mobile", data);
                } else {
                    url = getUrl(type, "mobile", data);
                }
            } else {
                url = getUrl(type, "mobile", data);
            }
            Taro.navigateTo({ url });
        }
    };

    const _setRead = async () => {
        try {
            triggerSetReadStatusRef.current = true;
            const list = messageListRef.current;
            await setRead({
                shopId: filterParams.shopId,
                servantId: list[list.length - 1]?.servantId
            });
        } catch (error) {
            console.error(error);
        } finally {
            triggerSetReadStatusRef.current = false;
        }
    };

    const openShopHome = () => {
        if (shopHomeUrl) redirect({ url: shopHomeUrl });
    };
    const openConversationList = () => {
        Taro.navigateTo({ url: "/pages/im/list" });
    };

    /* ---------- WebSocket ---------- */
    const inCurrentConversation = (data: any) => {
        if (!data) return false;
        if (data.shopId != null && data.shopId !== filterParams.shopId) return false;
        if (data.conversationId != null && filterParams.conversationId && data.conversationId !== filterParams.conversationId) return false;
        return data.shopId != null || data.conversationId != null;
    };
    const formatMessage = (raw: any) => {
        if (!raw) return;
        const data = normalizeMessage(raw);
        if (!inCurrentConversation(data)) return;
        if (isBotMessage(data)) aiTypingRef.current?.hide();
        if (isBotMessage(data) && aiReadyRef.current && sessionRef.current.reception.state !== "bot") void reviveAi();
        const index = messageListRef.current.findIndex((item: any) => item.id === data.id);
        if (index === -1) {
            updateMessageList(mergeImHistory([], [...messageListRef.current, data]));
            markMessageEnter(String(data.id));
            if (data.type !== 1) promptToneRef.current?.play();
            setTimeout(() => {
                if (nearBottomRef.current) void scrollToBottom();
                else setHasNewMessages(true);
            }, 0);
        }
    };
    const onOpen = () => {
        if (socketOpenedRef.current) void initAi();
        socketOpenedRef.current = true;
    };
    const onMessage = (event: any) => {
        if (!isJsonString(event.data)) {
            console.error("收到非JSON格式数据");
            return;
        }
        const data = JSON.parse(event.data);
        const first = Array.isArray(data.data) ? data.data[0] : data.data;

        if (data.type === "message") {
            if (data.data) {
                (Array.isArray(data.data) ? data.data : [data.data]).forEach((item: any) => formatMessage(item));
            }
        }
        if (data.type === "read") {
            updateMessageList(messageListRef.current.map((item: any) => (item.type === 1 ? { ...item, isRead: 1 } : item)));
        }
        if (data.type === "receptionState" && first && inCurrentConversation(first)) {
            const reception = normalizeReception(first);
            updateSession({ ...sessionRef.current, reception });
            if (reception.state !== "bot") aiTypingRef.current?.hide();
        }
        if (data.type === "aiCardUpdate") {
            // 后端推送体为 { messageId, conversationId, card }（不含 shopId），补齐后按 v6 口径解析
            const raw = first && first.shopId == null ? { ...first, shopId: filterParams.shopId } : first;
            const update = normalizeCardUpdate(raw);
            const target = update && inCurrentConversation(update) ? messageListRef.current.find((item: any) => Number(item.id) === update.messageId) : null;
            if (update && target) {
                setMessageCard(target, update.card);
                updateMessageList([...messageListRef.current]);
            }
        }
        if (data.type === "aiTyping") {
            // 兼容 Java v6 事件体与后端简化体 { conversationId, typing }
            const typing = normalizeTypingEvent(first);
            if (typing && inCurrentConversation(typing)) {
                if (typing.state === "start") aiTypingRef.current?.show(sessionRef.current.reception);
                else aiTypingRef.current?.hide();
            } else if (first && typeof first.typing === "boolean" && inCurrentConversation(first)) {
                if (first.typing) aiTypingRef.current?.show(sessionRef.current.reception);
                else aiTypingRef.current?.hide();
            }
        }
    };
    const onClose = () => {
        // 连接关闭
    };
    const onError = () => {
        // 连接错误
    };

    const getSocketUrl = () => {
        if (process.env.TARO_ENV === "h5") {
            if (process.env.TARO_APP_SOCKET_URL) return process.env.TARO_APP_SOCKET_URL;
            return location.origin ? location.origin.replace(/^http:/, "ws:").replace(/^https:/, "wss:") + "/ws" : "";
        }
        return process.env.TARO_APP_SOCKET_URL;
    };
    const startChat = async (token: string) => {
        void useUserStore.getState().getUserInfo();
        filterParams.userFrom = useConfigStore.getState().XClientType;
        const client = new WebSocketClient(`${getSocketUrl()}?token=${token}&platform=${platform || filterParams.userFrom}`);
        wsRef.current = client;
        client.onclose(onClose);
        client.onopen(onOpen);
        client.onerror(onError);
        client.onmessage(onMessage);
        client.connect();
        const sessionReady = await initAi();
        aiReadyRef.current = true;
        sessionLoadedRef.current = true;
        setSessionLoaded(true);
        await _getConversationMessage();
        if (filterParams.orderId && sessionReady && !sessionRef.current.aiEnabled) await _getOrderDetail(filterParams.orderId);
    };

    // 旧 onLoad
    useEffect(() => {
        const options: AnyObject = router.params || {};
        if (!options?.token && !Taro.getStorageSync("token")) {
            void Taro.navigateTo({ url: "/pages/login/index" });
            return;
        }
        const init = async () => {
            if (options.shopId !== undefined && options.shopId !== null && options.shopId !== "" && !Number.isNaN(Number(options.shopId))) {
                filterParams.shopId = Number(options.shopId);
                await _getShopDetail(filterParams.shopId);
            }
            if (options.productId && !!Number(options.productId)) {
                filterParams.productId = Number(options.productId);
                void _getProductDetail(options.productId);
            }
            if (options.orderId && !!Number(options.orderId)) {
                filterParams.orderId = Number(options.orderId);
            }
            if (options.conversationId && !!Number(options.conversationId)) {
                filterParams.conversationId = Number(options.conversationId);
            }
            if (options.platform) {
                setPlatform(options.platform);
                filterParams.platform = options.platform;
            }
            if (options.token) {
                await Taro.setStorage({ key: "token", data: options.token });
                await startChat(options.token);
            } else {
                const token = Taro.getStorageSync("token");
                if (token) await startChat(token);
            }
        };
        void init();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useUnload(() => {
        chatAliveRef.current = false;
        ++aiSeqRef.current;
        aiTypingRef.current?.hide();
        wsRef.current?.close();
        wsRef.current = null;
        if (voiceToastTimerRef.current) clearTimeout(voiceToastTimerRef.current);
        const start = voiceStartRef.current;
        if (start) {
            clearTimeout(start.timer);
            clearInterval(start.remainTimer);
            (Taro as any).getRecorderManager?.()?.stop?.();
            voiceStartRef.current = null;
        }
    });

    const headerTop = process.env.TARO_ENV === "weapp" ? `${Math.max(0, menuButtonInfo.top - 5)}px` : `${safeAreaInsets.top || 0}px`;
    const navStyle: AnyObject =
        process.env.TARO_ENV === "weapp"
            ? { height: `${menuButtonInfo.height + 10}px`, paddingRight: `${menuButtonInfo.width + 20}px` }
            : { height: "48px" };
    const footerStyle: AnyObject = showKeyboard && keyboardHeight ? { paddingBottom: `${keyboardHeight}px` } : {};
    const isEmojiText = (text: string) => /\[(.*?)\]/.test(text);
    const goodspicBg = `url(${staticResource("im/goodspic.png")})`;
    const typingProfile = {
        name: session.bot.name,
        avatar: session.bot.avatar ? imageFormat(session.bot.avatar) : ""
    };

    const renderMessageItem = (item: any, index: number) => {
        const itemKey = item.localKey || item.id;
        const key = String(itemKey);
        const enteringClass = enteringKeys.includes(key) ? "msg-enter" : "";

        // 从商品进来时的“发送宝贝”卡片
        if (item.messageType === "product") {
            return (
                <View className={`chat-item${enteringClass ? ` ${enteringClass}` : ""}`} key={key}>
                    <View className="im-goods-card">
                        <View className="im-content">
                            <View className="pic">
                                <TigImage mode="widthFix" src={pickPic(item)} />
                            </View>
                            <View className="desc">
                                <View className="im-title">{t(item.productName)}</View>
                                <View className="price">
                                    <FormatPrice
                                        fontStyle={{ fontSize: "32rpx" }}
                                        currencyStyle={{ fontSize: "22rpx" }}
                                        decimalsStyle={{ fontSize: "24rpx" }}
                                        priceData={item.productPrice}
                                    />
                                </View>
                            </View>
                        </View>
                        <View className="im-line" />
                        <View className="send" onClick={() => sendGoods(item)}>
                            {t("发送宝贝")}
                        </View>
                    </View>
                </View>
            );
        }

        return (
            <View className={`chat-item${enteringClass ? ` ${enteringClass}` : ""}`} key={key}>
                {showChatTime(item, chatMessages[index - 1]) && <View className="chat-time">{formatChatTime(item.sendTime)}</View>}

                {noticeCards[item.id] ? (
                    <AiHandoffCard
                        card={noticeCards[item.id]}
                        avatar={noticeAvatar(item)}
                        botName={profileOf(item).name}
                        busy={offlineBusy}
                        onChoose={(type) => void chooseOffline(item, type)}
                    />
                ) : item.type === 3 ? (
                    <View className="chat-sys">{systemText(item)}</View>
                ) : welcomeCards[item.id] ? (
                    <AiWelcome
                        card={welcomeCards[item.id]}
                        greeting={welcomeCards[item.id].greeting || session.greeting}
                        avatar={avatarOf(item)}
                        onAsk={(question) => void askWelcomeQuestion(item, question)}
                    />
                ) : guessCards[item.id]?.welcome ? (
                    <AiGuess
                        card={guessCards[item.id]}
                        greeting={guessCards[item.id].greeting || session.greeting}
                        avatar={avatarOf(item)}
                        onAsk={(question) => void askGuessQuestion(item, question)}
                    />
                ) : (
                    <View className={`msg-row${item.type === 1 ? " is-me" : ""}${isWideMessage(item) ? " is-wide" : ""}`}>
                        {avatarOf(item) ? (
                            <Image className={`msg-avatar${isBotMessage(item) ? " is-bot" : ""}`} mode="aspectFit" src={avatarOf(item)} />
                        ) : (
                            <View className={`msg-avatar is-empty${isBotMessage(item) ? " is-bot" : ""}`} />
                        )}
                        <View className="msg-body">
                            {item.type !== 1 && profileOf(item).name && <View className="msg-name">{profileOf(item).name}</View>}
                            {!guessCards[item.id] && (
                                <View className="msg-line">
                                    {item.type === 1 && (
                                        <View className={`msg-read${!item.isRead ? " unread" : ""}`}>{t(item.isRead ? "已读" : "未读")}</View>
                                    )}
                                    <View className={`msg-bubble${bubbleClass(item) ? ` ${bubbleClass(item)}` : ""}`}>
                                        {item.messageType === "text" && (
                                            <View className="msg-text">
                                                {!isEmojiText(messageText(item)) ? <Text>{messageText(item)}</Text> : <EmojiHtml content={messageText(item)} />}
                                            </View>
                                        )}
                                        {messageActions[item.id] && (
                                            <View className="msg-actions">
                                                {messageActions[item.id].map((action, actionIndex) => (
                                                    <View
                                                        key={actionIndex}
                                                        className={`msg-action${action.primary ? " is-primary" : ""}${actionDisabled(action) ? " is-disabled" : ""}`}
                                                        onClick={() => void runMessageAction(item, action)}
                                                    >
                                                        {action.text}
                                                    </View>
                                                ))}
                                            </View>
                                        )}
                                        {item.messageType === "image" && (
                                            <View className="message-image">
                                                <TigImage src={item.content.pic} mode="aspectFill" preview={true} />
                                            </View>
                                        )}
                                        {item.messageType === "video" && (
                                            <View className="message-video">
                                                {item.localPending ? (
                                                    <View className="video-sending">
                                                        {!!item.localCover && (
                                                            <Image className="video-sending-poster" src={item.localCover} mode="aspectFill" />
                                                        )}
                                                        <View className="video-sending-mask">
                                                            <View className="video-sending-spinner" />
                                                            <View className="video-sending-percent">
                                                                {item.localProcessing ? t("处理中") : (item.localPercent || 0) + "%"}
                                                            </View>
                                                        </View>
                                                    </View>
                                                ) : (
                                                    <Video
                                                        src={imageFormat(item.content.videoUrl)}
                                                        poster={item.content.videoCover ? imageFormat(item.content.videoCover) : ""}
                                                        className={`im-video${!fullscreenVideos.includes(key) ? " chat-video--compact" : ""}`}
                                                        controls
                                                        showProgress
                                                        objectFit="contain"
                                                        onFullscreenChange={(e: any) => {
                                                            if (e?.detail?.fullScreen) {
                                                                setFullscreenVideos((prev) => (prev.includes(key) ? prev : [...prev, key]));
                                                            } else {
                                                                setFullscreenVideos((prev) => prev.filter((v) => v !== key));
                                                            }
                                                        }}
                                                    />
                                                )}
                                            </View>
                                        )}
                                        {item.messageType === "custom" && (
                                            <View>
                                                {item.content?.product && (
                                                    <View className="custom-message-product">
                                                        <View className="product-img" onClick={() => handleLink("detail", item)}>
                                                            {item.content.product.picUrl && (
                                                                <TigImage mode="widthFix" src={pickPic(item.content.product)} />
                                                            )}
                                                        </View>
                                                        <View className="product-info">
                                                            <View className="product-name">{t(item.content.product.productName)}</View>
                                                            <View className="product-price">
                                                                <FormatPrice
                                                                    fontStyle={{ fontSize: "28rpx" }}
                                                                    currencyStyle={{ fontSize: "22rpx" }}
                                                                    decimalsStyle={{ fontSize: "24rpx" }}
                                                                    priceData={item.content.product.productPrice}
                                                                />
                                                            </View>
                                                        </View>
                                                    </View>
                                                )}
                                                {item.content?.order && (
                                                    <View className="custom-message-order" onClick={() => handleLink("order", item)}>
                                                        <View className="tit">{item.content.order.orderStatusName}</View>
                                                        <View className="info">
                                                            <View className="product-img">
                                                                {item.content.order.picUrl && <TigImage mode="widthFix" src={pickPic(item.content.order)} />}
                                                            </View>
                                                            <View className="product-info">
                                                                <View className="product-name">{t(item.content.order.productName)}</View>
                                                                <View className="product-txt">
                                                                    {isOverseas()
                                                                        ? formatI18nParams(t("共{0}件商品，合计"), [item.content.order.productNum])
                                                                        : `共${item.content.order.productNum}件商品，合计`}
                                                                    <FormatPrice
                                                                        fontStyle={{ fontSize: "28rpx" }}
                                                                        currencyStyle={{ fontSize: "22rpx" }}
                                                                        decimalsStyle={{ fontSize: "24rpx" }}
                                                                        priceData={item.content.order.totalAmount}
                                                                    />
                                                                </View>
                                                            </View>
                                                        </View>
                                                    </View>
                                                )}
                                            </View>
                                        )}
                                    </View>
                                </View>
                            )}
                            {orderCards[item.id] && (
                                <AiOrderCard
                                    card={orderCards[item.id]}
                                    busy={agentBusy?.messageId === Number(item.id) ? agentBusy.decision : ""}
                                    onPick={(order) => void pickCardOrder(item, order)}
                                    onOpen={openAiLink}
                                    onDecide={(decision) => void decideAgent(item, decision)}
                                />
                            )}
                            {assetsCards[item.id] && <AiAssetsCard card={assetsCards[item.id]} onOpen={(url) => redirect({ url })} />}
                            {guessCards[item.id] && (
                                <AiGuess card={guessCards[item.id]} inline onAsk={(question) => void askGuessQuestion(item, question)} />
                            )}
                            {productsCards[item.id] && <AiProductsCard card={productsCards[item.id]} onOpen={(url) => redirect({ url })} />}
                            {isBotMessage(item) && aiMetadata(item).canFeedback && (
                                <AiFeedback
                                    message={item}
                                    onChange={(feedback) => {
                                        const target = messageListRef.current.find((m: any) => String(m.id) === String(item.id));
                                        if (target) {
                                            setAiFeedback(target, feedback);
                                            updateMessageList([...messageListRef.current]);
                                        }
                                    }}
                                />
                            )}
                        </View>
                    </View>
                )}
            </View>
        );
    };

    return (
        <View className="chat-page" style={themeStyle as any}>
            <View className="chat-layout">
                <View className="chat-head" style={{ paddingTop: headerTop }}>
                    <View className="chat-nav" style={navStyle}>
                        <View className="chat-nav-back" onClick={returnFun}>
                            <ChatIcon name="back" size={22} />
                        </View>
                        <View className="chat-nav-title">{shopTitle}</View>
                        {!!shopHomeUrl && (
                            <View className="chat-nav-btn" onClick={openShopHome}>
                                <ChatIcon name="store" size={22} />
                            </View>
                        )}
                        <View className="chat-nav-btn" onClick={openConversationList}>
                            <ChatIcon name="more" size={22} />
                        </View>
                    </View>
                </View>
                {showServiceTime && <ServiceTimeBar hours={session.serviceTime.humanHours} onClose={() => setServiceTimeClosed(true)} />}
                <View className="chat-main" onClick={handleSetRead}>
                    <ScrollView className="message-scroll" scrollTop={scrollTop} scrollY onScroll={handleScroll}>
                        <View className="message-box">
                            {loadend && <View className="chat-empty">{t("已经没有更多消息了")}</View>}
                            {chatMessages.map((item, index) => renderMessageItem(item, index))}
                            {botTyping && (
                                <View className="chat-item msg-enter">
                                    <View className="msg-row">
                                        {typingProfile.avatar ? (
                                            <Image className="msg-avatar is-bot" mode="aspectFit" src={typingProfile.avatar} />
                                        ) : (
                                            <View className="msg-avatar is-bot is-empty" />
                                        )}
                                        <View className="msg-body">
                                            {!!typingProfile.name && <View className="msg-name">{typingProfile.name}</View>}
                                            <View className="msg-typing">
                                                <View className="msg-typing-dot" />
                                                <View className="msg-typing-dot" />
                                                <View className="msg-typing-dot" />
                                            </View>
                                        </View>
                                    </View>
                                </View>
                            )}
                        </View>
                    </ScrollView>
                </View>
                <View className="chat-footer" style={footerStyle}>
                    {hasNewMessages && (
                        <View className="new-messages" onClick={showLatest}>
                            {t("有新消息")} ↓
                        </View>
                    )}
                    {shownQuickEntries.length > 0 && (
                        <QuickEntries entries={shownQuickEntries} disabled={handingOff} onSelect={(entry) => void selectQuickEntry(entry)} />
                    )}
                    {pendingImage && (
                        <View className="chat-pending">
                            <View className="chat-pending-pic">
                                <Image className="chat-pending-img" mode="aspectFill" src={pendingImage.localUrl} />
                                {!pendingImage.picUrl && (
                                    <View className="chat-pending-mask">
                                        <View className="chat-pending-spin" />
                                    </View>
                                )}
                                <View className="chat-pending-del" onClick={removePendingImage}>
                                    <ChatIcon name="close" size={12} color="#fff" />
                                </View>
                            </View>
                        </View>
                    )}
                    <View className="chat-input-bar">
                        {showMic && (
                            <View className="chat-round-btn chat-voice-switch" onClick={() => (voiceOn ? switchToKeyboard() : switchToVoice())}>
                                <ChatIcon name={voiceOn ? "keyboard" : "mic"} size={20} />
                            </View>
                        )}
                        {voiceOn ? (
                            <View
                                className={`chat-hold${voiceView.phase !== "idle" ? " on" : ""}`}
                                onTouchStart={(e) => {
                                    voiceTouchAtRef.current = Date.now();
                                    voiceTouchStart(e);
                                }}
                                onTouchMove={(e) => voiceTouchMove(e)}
                                onTouchEnd={() => {
                                    voiceTouchAtRef.current = Date.now();
                                    voiceTouchEnd();
                                }}
                                onTouchCancel={voiceTouchEnd}
                                {...({ onMouseDown: voiceMouseDown } as any)}
                            >
                                {t("按住 说话")}
                            </View>
                        ) : (
                            <View className="chat-input">
                                <Input
                                    className="chat-input-field"
                                    value={textAreaValue}
                                    placeholder={t("请输入您的问题")}
                                    placeholderStyle="color: #bbb; font-size: 14px"
                                    confirmType="send"
                                    adjustPosition={process.env.TARO_ENV !== "weapp"}
                                    onInput={(e: any) => updateTextAreaValue(String(e?.detail?.value ?? ""))}
                                    onConfirm={() => void sendTxt()}
                                    onFocus={onFocus}
                                    onBlur={() => setShowKeyboard(false)}
                                    {...({ onKeyboardHeightChange: handleKeyboardheightchange } as any)}
                                />
                                <View className="chat-input-emoji" onClick={showEmojiHandle}>
                                    <ChatIcon name="smile" size={22} />
                                </View>
                            </View>
                        )}
                        {(hasTxt || !!pendingImage) && !voiceOn ? (
                            <View
                                className={`chat-send${sendingText || (pendingImage && !pendingImage.picUrl) ? " is-sending" : ""}`}
                                onClick={() => void sendTxt()}
                            >
                                {t(sendingText ? "发送中" : "发送")}
                            </View>
                        ) : (
                            <View className="chat-round-btn" onClick={showMoreHandle}>
                                <ChatIcon name="plus" size={20} />
                            </View>
                        )}
                    </View>
                    <View className="chat-plugin" style={{ display: moreHandle ? "block" : "none" }}>
                        <View className="file-inputer-plugin">
                            <View className="pic-item plugin-item" onClick={chooseMediaFile}>
                                <View className="photo icon" style={{ backgroundImage: goodspicBg }} />
                                <Text className="im-title">{t("相册")}</Text>
                            </View>
                            <View className="camera-item plugin-item" onClick={chooseCamera}>
                                <View className="photo icon camera-icon">
                                    <View className="camera-icon-body" />
                                </View>
                                <Text className="im-title">{t("拍照")}</Text>
                            </View>
                            <View className="order-item plugin-item" onClick={() => openOrderPicker()}>
                                <View className="photo icon order-icon">
                                    <View className="order-icon-paper" />
                                </View>
                                <Text className="im-title">{t("订单")}</Text>
                            </View>
                        </View>
                    </View>
                    <View className="chat-plugin" style={{ display: moreEmoji ? "block" : "none" }}>
                        <View className="file-emoji-plugin">
                            <Emoji onInsertEmoji={onInsertEmoji} />
                        </View>
                    </View>
                </View>
            </View>
            <PromptTone ref={promptToneRef} />
            <VoiceOverlay view={voiceView} />
            <VoiceToast text={voiceToastText} />
            <OrderPicker
                show={orderPickerShow}
                shopId={filterParams.shopId}
                status={orderPickerStatus}
                onUpdateShow={setOrderPickerShow}
                onSend={(order) => void sendPickedOrder(order)}
            />
        </View>
    );
}
