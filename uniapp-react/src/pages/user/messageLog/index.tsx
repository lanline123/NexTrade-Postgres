import { useRef } from "react";
import { View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { Swipe } from "@nutui/nutui-react-taro";

import { delMessage, getMessageList } from "@/api/user/messageLog";
import LoadingBox from "@/components/loading-box";
import MessageCard from "@/components/message/MessageCard";
import { MessageEmpty, MessageLayout } from "@/components/message/MessageUI";
import useList from "@/hooks/useList";
import { useI18nStore } from "@/store/i18n";
import type { UserMsgFilterParams, UserMsgFilterState } from "@/types/user/messageLog";
import { t } from "@/utils/i18n";
import { usePageGuards } from "@/utils/pageMixin";

import "./index.scss";

export default function MessageLog() {
    usePageGuards();
    useI18nStore((s) => s.langCode);
    const params = useRef<UserMsgFilterParams>({ page: 1, size: 10, unread: 0 }).current;
    const { data, isLoading, isLoadMore, error, resetState, getList } = useList<UserMsgFilterState>(getMessageList, {
        params,
        path: { dataKey: "records" },
        immediate: true
    });

    const refresh = (unread: number) => {
        params.unread = unread;
        resetState();
        void getList();
    };

    const remove = async (id: number) => {
        const result = await Taro.showModal({
            title: t("提示"),
            content: t("确定删除此条站内信吗？"),
            confirmText: t("确定"),
            cancelText: t("取消")
        });
        if (!result.confirm) return;
        try {
            await delMessage({ id });
            refresh(params.unread);
            Taro.showToast({ title: t("删除成功"), icon: "none" });
        } catch (error: any) {
            Taro.showToast({ title: error.message || t("删除失败"), icon: "none" });
        }
    };

    return (
        <MessageLayout title={t("站内信")} onReadAll={() => refresh(0)} className="inbox-mailbox">
            <View className="inbox-tabs">
                {[t("全部消息"), t("只看未读")].map((label, unread) => (
                    <View
                        key={unread}
                        className={`inbox-tab${params.unread === unread ? " is-active" : ""}`}
                        onClick={() => {
                            if (!isLoading && !isLoadMore && params.unread !== unread) refresh(unread);
                        }}
                    >
                        {label}
                    </View>
                ))}
            </View>
            {data.map((item) => (
                <View className="inbox-swipe" key={item.messageId}>
                    <Swipe name={item.messageId} rightAction={
                        <View className="inbox-delete" onClick={() => remove(item.messageId)}>{t("删除")}</View>
                    }>
                        <MessageCard item={item} />
                    </Swipe>
                </View>
            ))}
            {!isLoading && !data.length && (
                <MessageEmpty text={params.unread ? t("暂无未读消息") : t("暂无站内消息")} onRetry={error ? () => refresh(params.unread) : undefined} />
            )}
            <LoadingBox modelValue={isLoading || isLoadMore} page={params.page} length={data.length} showFirstPage />
        </MessageLayout>
    );
}
