import { useEffect, useRef, useState } from "react";
import { Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import { addMessageRead } from "@/api/user/messageLog";
import type { UserMsgFilterState } from "@/types/user/messageLog";
import { redirect } from "@/utils";
import { productImage, urlFormat } from "@/utils/format";
import { t } from "@/utils/i18n";

import { MessageIcon } from "./MessageUI";
import "./MessageCard.scss";

function messageLink(link: UserMsgFilterState["link"]) {
    try {
        return urlFormat(link);
    } catch {
        // 旧消息可能缺少链接落点所需的 data，仍允许阅读正文。
        return "";
    }
}

export default function MessageCard({ item, order = false }: { item: UserMsgFilterState; order?: boolean }) {
    const [read, setRead] = useState(item.isRead === 1);
    const [expanded, setExpanded] = useState(false);
    const [overflow, setOverflow] = useState(false);
    const copy = useRef<HTMLDivElement>(null);
    const info = item.orderInfo;
    const shop = info?.shop?.shopTitle || info?.shopName || info?.shopTitle;
    const target = messageLink(item.link);

    // H5 按实际换行测量，避免窄屏、换行符和中英文混排导致正文被截断后无法展开。
    useEffect(() => {
        const node = copy.current;
        if (process.env.TARO_ENV !== "h5" || !node || expanded) return;
        const measure = () => setOverflow(Array.from(node.children).some((el) => el.scrollHeight > el.clientHeight + 1));
        measure();
        const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
        observer?.observe(node);
        return () => observer?.disconnect();
    }, [expanded, item.title, item.content]);

    const foldable = process.env.TARO_ENV === "h5" ? overflow : (item.title || "").length > 24 || (item.content || "").length > 32;
    const open = async (followLink: boolean) => {
        try {
            if (!read) {
                await addMessageRead(item.messageId);
                setRead(true);
            }
            if (followLink && target) redirect({ url: target });
        } catch (error: any) {
            Taro.showToast({ title: error.message || t("操作失败"), icon: "none" });
        }
    };

    return (
        <View className="inbox-card" onClick={() => open(true)}>
            <MessageIcon name={order ? "order" : "mail"} image={order ? productImage(info?.items?.[0]) : undefined} dot={!read} />
            <View className="inbox-card-main">
                <View ref={copy} className={expanded || (process.env.TARO_ENV !== "h5" && !foldable) ? "" : "inbox-collapsed"}>
                    <View className={`inbox-card-title${read ? "" : " is-unread"}`}>{item.title || t(order ? "订单通知" : "站内消息")}</View>
                    {item.content && <View className="inbox-card-content">{item.content}</View>}
                </View>
                {order && (shop || info?.orderStatusName) && (
                    <View className="inbox-order-meta">{[shop, info?.orderStatusName].filter(Boolean).join(" · ")}</View>
                )}
                <View className="inbox-card-foot">
                    <Text>{item.addTime}</Text>
                    {foldable && (
                        <View
                            className="inbox-expand"
                            onClick={(event) => {
                                event.stopPropagation();
                                setExpanded(!expanded);
                                if (!expanded) void open(false);
                            }}
                        >
                            {expanded ? t("收起") : t("展开")}
                        </View>
                    )}
                    {order && target && <Text className="inbox-order-link">{t("查看详情")}</Text>}
                </View>
            </View>
        </View>
    );
}
