import { useRef } from "react";

import { getMessageList } from "@/api/user/messageLog";
import LoadingBox from "@/components/loading-box";
import MessageCard from "@/components/message/MessageCard";
import { MessageEmpty, MessageLayout } from "@/components/message/MessageUI";
import useList from "@/hooks/useList";
import { useI18nStore } from "@/store/i18n";
import type { UserMsgFilterState } from "@/types/user/messageLog";
import { t } from "@/utils/i18n";
import { usePageGuards } from "@/utils/pageMixin";

import "./index.scss";

export default function OrderMessageIndex() {
    usePageGuards();
    useI18nStore((s) => s.langCode);
    const params = useRef({ page: 1, size: 10, unread: 0, type: 1 }).current;
    const { data, isLoading, isLoadMore, error, resetState, getList } = useList<UserMsgFilterState>(getMessageList, {
        params,
        path: { dataKey: "records" },
        immediate: true
    });

    const retry = () => {
        resetState();
        void getList();
    };

    return (
        <MessageLayout title={t("订单通知")} className="inbox-orders">
            {data.map((item) => <MessageCard key={item.messageId} item={item} order />)}
            {!isLoading && !data.length && <MessageEmpty text={t("暂无订单通知")} onRetry={error ? retry : undefined} />}
            <LoadingBox modelValue={isLoading || isLoadMore} page={params.page} length={data.length} showFirstPage />
        </MessageLayout>
    );
}
