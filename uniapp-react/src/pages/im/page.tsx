import { useRef, useState } from "react";
import { Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";

import { getConversation, setRead } from "@/api/im/im";
import { updateOrderMessageRead } from "@/api/user/messageLog";
import { getUnreadCount } from "@/api/user/user";
import LoadingBox from "@/components/loading-box";
import { MessageEmpty, MessageIcon, MessageLayout } from "@/components/message/MessageUI";
import useList from "@/hooks/useList";
import { useConfigStore } from "@/store/config";
import { useI18nStore } from "@/store/i18n";
import { imageFormat } from "@/utils/format";
import { t } from "@/utils/i18n";
import { usePageGuards } from "@/utils/pageMixin";

import "./page.scss";

interface Conversation {
    conversationId: number;
    lastServantId: number;
    shopId: number;
    shop?: { shopTitle: string; shopLogo: string };
    lastUpdateTime?: string;
    unreadServantMessageCount: number;
    lastMessage?: { messageType: string; messageTypeText?: string; content?: { content?: string } }[];
}

function preview(item: Conversation) {
    const last = item.lastMessage?.[0];
    if (last?.messageType === "text") {
        return last.content?.content?.replace(/<[^>]+>/g, "").trim() || t("暂无消息");
    }
    return last?.messageTypeText ? `[${last.messageTypeText}]` : t("暂无消息");
}

function formatTime(value = "") {
    if (!value) return "";
    const date = new Date(value.replace(" ", "T"));
    if (Number.isNaN(date.getTime())) return value;
    const today = new Date();
    const time = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
    if (date.toDateString() === today.toDateString()) return time;
    today.setDate(today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return `${t("昨天")} ${time}`;
    return value.slice(0, 10);
}

export default function ImPage() {
    usePageGuards();
    useI18nStore((s) => s.langCode);
    const baseInfo = useConfigStore((s) => s.baseInfo);
    const params = useRef({ page: 1, size: 15 }).current;
    const { data, isLoading, isLoadMore, error, resetState, getList } = useList<Conversation>(getConversation, {
        params,
        path: { dataKey: "records" }
    });
    const [unread, setUnread] = useState({ orderMessageCount: 0, userMessageCount: 0, imMessageCount: 0 });

    const refresh = () => {
        resetState();
        void getList();
        void getUnreadCount().then(setUnread).catch(console.error);
    };
    useDidShow(refresh);

    // 站内信总未读数包含订单，默认列表则排除订单。
    const shortcuts = [
        { name: "order", title: t("订单通知"), count: unread.orderMessageCount, path: "/pages/user/ordermessage/index" },
        { name: "notice", title: t("站内消息"), count: Math.max(0, unread.userMessageCount - unread.orderMessageCount), path: "/pages/user/messageLog/index" },
        { name: "news", title: t("资讯中心"), count: 0, path: "/pages/article/news/list?id=bzgg" }
    ] as const;

    const openShortcut = async (item: (typeof shortcuts)[number]) => {
        if (item.name === "order" && item.count) {
            await updateOrderMessageRead().catch(console.error);
        }
        void Taro.navigateTo({ url: item.path });
    };

    const openChat = (item: Conversation) => {
        if (item.unreadServantMessageCount > 0) {
            void setRead({ shopId: item.shopId, servantId: item.lastServantId }).catch(console.error);
        }
        void Taro.navigateTo({ url: `/pages/im/index?shopId=${item.shopId}&conversationId=${item.conversationId}` });
    };

    return (
        <MessageLayout title={unread.imMessageCount > 0 ? `${t("消息")} (${unread.imMessageCount})` : t("消息")} onReadAll={refresh}>
            <View className="inbox-shortcuts">
                {shortcuts.map((item) => (
                    <View className="inbox-shortcut" key={item.name} onClick={() => openShortcut(item)}>
                        <MessageIcon name={item.name} count={item.count} />
                        <Text>{item.title}</Text>
                    </View>
                ))}
            </View>
            {data.map((item) => (
                <View className="inbox-chat" key={item.conversationId} onClick={() => openChat(item)}>
                    <MessageIcon
                        name="chat"
                        image={imageFormat(item.shop?.shopLogo || (item.shopId === 0 ? baseInfo.icoImg : ""))}
                        count={item.unreadServantMessageCount}
                    />
                    <View className="inbox-chat-copy">
                        <View className="inbox-chat-top">
                            <Text className="inbox-chat-name line1">{item.shop?.shopTitle || baseInfo.shopTitle || t("平台自营")}</Text>
                            {item.shopId === 0 && <Text className="inbox-official">{t("官方")}</Text>}
                            <Text className="inbox-chat-time">{formatTime(item.lastUpdateTime)}</Text>
                        </View>
                        <View className="inbox-chat-preview line1">{preview(item)}</View>
                    </View>
                </View>
            ))}
            {!isLoading && !data.length && <MessageEmpty text={t("暂无会话")} onRetry={error ? refresh : undefined} />}
            <LoadingBox modelValue={isLoading || isLoadMore} page={params.page} length={data.length} showFirstPage />
        </MessageLayout>
    );
}
