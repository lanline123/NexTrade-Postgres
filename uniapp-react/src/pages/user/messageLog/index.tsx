import { useRef, useState } from "react";
import { Image, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { Swipe } from "@nutui/nutui-react-taro";

import LoadingBox from "@/components/loading-box";
import TigLayout from "@/components/tig/tig-layout/TigLayout";
import { addMessageAllRead, addMessageRead, delMessage, getMessageList } from "@/api/user/messageLog";
import useList from "@/hooks/useList";
import { useI18nStore } from "@/store/i18n";
import type { UserMsgFilterParams, UserMsgFilterState } from "@/types/user/messageLog";
import { redirect, staticResource } from "@/utils";
import { urlFormat } from "@/utils/format";
import { t } from "@/utils/i18n";
import { usePageGuards } from "@/utils/pageMixin";

import "./index.scss";

/**
 * 站内信列表页（自旧 pages/user/messageLog/index.vue 逐行移植）
 * - 全部消息 / 只看未读 Tab 切换
 * - 支持一键已读
 * - 左滑删除消息
 * - 点击消息标记已读并跳转链接
 */
export default function MessageLog() {
    usePageGuards();

    // 订阅语言，切换语言时重算 t() 文案
    const langCode = useI18nStore((s) => s.langCode);
    void langCode;

    // 旧 reactive filterParams：与 useList 共享同一份对象并原地改写
    const filterParams = useRef<UserMsgFilterParams>({
        // 初始化用于查询的参数
        page: 1,
        size: 10,
        unread: 0
    }).current;

    const {
        data: messageList,
        isLoading,
        isLoadMore,
        total,
        resetState,
        getList
    } = useList<UserMsgFilterState>(getMessageList as any, {
        params: filterParams,
        path: {
            dataKey: "records"
        },
        immediate: true
    });

    // 旧实现直接改 data.isRead（Vue 响应式），React 用覆盖表保持同样的未读点显隐
    const [readIds, setReadIds] = useState<Record<number, number>>({});
    // 原版标题/正文各最多 2 行、超出展开/收起；React 侧以文本长度估算是否可折叠
    const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});
    const isFoldable = (item: UserMsgFilterState) => (item.title || "").length > 40 || (item.content || "").length > 54;
    const toggleFold = async (item: UserMsgFilterState) => {
        const next = !expandedIds[item.messageId];
        setExpandedIds((prev) => ({ ...prev, [item.messageId]: next }));
        // 展开即看完了全文，标记已读但不跳转（原版口径）
        if (next && item.isRead !== 1 && !readIds[item.messageId]) {
            try {
                await addMessageRead(item.messageId);
                setReadIds((prev) => ({ ...prev, [item.messageId]: 1 }));
            } catch (error: any) {
                Taro.showToast({ title: error.message, icon: "none", duration: 1000 });
            }
        }
    };

    const __delMessage = (id: number, index: number) => {
        Taro.showModal({
            title: t("提示"),
            content: t("确定删除此条站内信吗？"),
            confirmText: t("确定"),
            cancelText: t("取消"),
            success: async (res) => {
                if (res.confirm) {
                    void deleteMsg(id, index);
                }
            }
        });
    };

    const deleteMsg = async (id: number, index: number) => {
        void index;
        try {
            await delMessage({ id: id });
            resetState();
            await getList();
            Taro.showToast({
                title: t("删除成功"),
                icon: "none"
            });
        } catch (error: any) {
            Taro.showToast({
                title: error.message,
                icon: "none",
                duration: 1000
            });
        }
    };

    const __addMessageRead = async (data: UserMsgFilterState) => {
        try {
            if (data.isRead !== 1) {
                await addMessageRead(data.messageId);
                setReadIds((prev) => ({ ...prev, [data.messageId]: 1 }));
            }

            const target = urlFormat(data.link as any);
            // 无真实落点（如存量询价信）只置已读、不跳死路由
            if (target) {
                redirect({ url: target });
            }
        } catch (error: any) {
            Taro.showToast({
                title: error.message,
                icon: "none",
                duration: 1000
            });
        }
    };

    const addMessageAllReadFn = async () => {
        if (isLoading || isLoadMore) return;
        try {
            await addMessageAllRead();
            filterParams.unread = 0;
            resetState();
            await getList();
        } catch (error: any) {
            Taro.showToast({
                title: error.message,
                icon: "none",
                duration: 1000
            });
        }
    };

    const readReadFn = async (type: number) => {
        if (isLoading || isLoadMore) return;
        filterParams.unread = type;
        try {
            resetState();
            await getList();
        } catch (error: any) {
            Taro.showToast({
                title: error.message,
                icon: "none",
                duration: 1000
            });
        }
    };

    return (
        <TigLayout title={t("站内信")}>
            <View className="message-main" data-panel-rev="bHcyMjgyc2E">
                <View className="head-tabs-box">
                    <View className="tabs flex align-center justify-between">
                        <View className="flex align-end">
                            <View className={`tab${filterParams.unread === 0 ? " active" : ""}`} onClick={() => readReadFn(0)}>
                                {t("全部消息")}
                            </View>
                            <View className={`tab${filterParams.unread === 1 ? " active" : ""}`} onClick={() => readReadFn(1)}>
                                {t("只看未读")}
                            </View>
                        </View>
                        <View className="clear-unread flex align-end" onClick={addMessageAllReadFn}>
                            <Text>{t("一键已读")}</Text>
                            <Text className="iconfont-h5 icon-auth" style="font-size: 36rpx; color: #999" />
                        </View>
                    </View>
                </View>
                {messageList.length > 0 && (
                    <View className="messages-list">
                        {messageList.map((item, index) => (
                            <View className="move-item" key={item.messageId}>
                                <Swipe
                                    name={item.messageId}
                                    rightAction={
                                        <View className="message-move-box">
                                            <View className="btn-del" onClick={() => __delMessage(item.messageId, index)}>
                                                <Text>{t("删除")}</Text>
                                            </View>
                                        </View>
                                    }
                                >
                                    <View className="mitem" onClick={() => __addMessageRead(item)}>
                                        <View className="message">
                                            <View className="user-message-log-title">
                                                {item.isRead === 0 && !readIds[item.messageId] && <Text className="dot" />}
                                                <Text className={`title-text${expandedIds[item.messageId] ? "" : " msglog-folded"}`}>{item.title}</Text>
                                            </View>
                                            <View className={`txt${expandedIds[item.messageId] ? "" : " msglog-folded"}`}>{item.content}</View>
                                            <View className="msglog-foot">
                                                <Text className="msglog-time">{item.addTime}</Text>
                                                {isFoldable(item) && (
                                                    <View
                                                        className="msglog-fold-btn"
                                                        onClick={(e: any) => {
                                                            e.stopPropagation?.();
                                                            void toggleFold(item);
                                                        }}
                                                    >
                                                        <Text>{expandedIds[item.messageId] ? t("收起") : t("展开")}</Text>
                                                        <Text className={`msglog-fold-arrow iconfont-h5 icon-up${expandedIds[item.messageId] ? "" : " is-down"}`} />
                                                    </View>
                                                )}
                                            </View>
                                        </View>
                                    </View>
                                </Swipe>
                            </View>
                        ))}
                    </View>
                )}
                {!isLoading && total === 0 && (
                    <View className="msglog-empty-box">
                        <View className="msglog-empty-pic">
                            <Image src={staticResource("common/data_empty.png")} />
                        </View>
                        <View className="msglog-empty-txt">{t("暂无站内消息！")}</View>
                    </View>
                )}
                <LoadingBox modelValue={!isLoading} page={filterParams.page} length={messageList.length} />
            </View>
        </TigLayout>
    );
}
