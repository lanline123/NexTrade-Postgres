import { useState, type ReactNode } from "react";
import { Image, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import { addMessageAllRead } from "@/api/user/messageLog";
import TigLayout from "@/components/tig/tig-layout/TigLayout";
import { t } from "@/utils/i18n";

import "./MessageUI.scss";

function icon(body: string, size = 24) {
    return "data:image/svg+xml," + encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" fill="#fff">${body}</svg>`
    );
}

const icons = {
    order: icon(`<path fill-rule="evenodd" d="M1 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v2h3.7a2 2 0 0 1 1.7 1l2.3 4a2 2 0 0 1 .3 1v4a1 1 0 0 1-1 1h-.6a3.6 3.6 0 0 0-7.2 0H9.6a3.6 3.6 0 0 0-7.2 0H2a1 1 0 0 1-1-1zm15 4v4h5l-2.4-4z"/><circle cx="6" cy="18" r="2.4"/><circle cx="17.8" cy="18" r="2.4"/>`),
    notice: icon(`<path d="M10.4 3a1.6 1.6 0 1 1 3.2 0 7 7 0 0 1 5.3 6.8v3.1l2.1 3.5a1.2 1.2 0 0 1-1 1.8H4a1.2 1.2 0 0 1-1-1.8l2.1-3.5V9.8A7 7 0 0 1 10.4 3M9.2 20h5.6a2.9 2.9 0 0 1-5.6 0"/>`),
    news: icon(`<path fill-rule="evenodd" d="M4 3h13a2 2 0 0 1 2 2v13q0 2 1 3H5a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2m1 4v5h5V7zm7 0v1.6h4V7zm0 3.4V12h4v-1.6zM5 15v1.7h11V15z"/><path d="M20.5 7H22a1 1 0 0 1 1 1v10.5a1.25 1.25 0 0 1-2.5 0z"/>`),
    mail: icon(`<path d="M2 6q0-2 2-2h16q2 0 2 2l-9 6a1.8 1.8 0 0 1-2 0zM2 8.3l8 5.3a3.5 3.5 0 0 0 4 0l8-5.3V18q0 2-2 2H4q-2 0-2-2z"/>`),
    chat: icon(`<path fill-rule="evenodd" d="M12 2C6 2 1.5 6 1.5 11.2c0 2.5 1 4.6 3 6.4l-.7 3.1q-.3 1.3 1 .9l4.6-1.5c7.1 1.4 13.1-3.1 13.1-8.9C22.5 6 18 2 12 2M5.6 11.2a1.4 1.4 0 1 0 2.8 0 1.4 1.4 0 1 0-2.8 0m5 0a1.4 1.4 0 1 0 2.8 0 1.4 1.4 0 1 0-2.8 0m5 0a1.4 1.4 0 1 0 2.8 0 1.4 1.4 0 1 0-2.8 0"/>`)
};

const broom = icon(`<path fill="none" stroke="#34373d" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="m20 2-6 9M3 16l5-8 12 7-5 7zM6 11l12 7M7 18l1.4-2.2M11 20l1-1.6"/>`);
const empty = icon(`<circle cx="60" cy="60" r="60" fill="#edeef0"/>
    <path d="M60 29v9m-18-4 6 7m30-7-6 7M29 65l10-15q1-2 4-2h34q3 0 4 2l10 15" stroke="#c9cdd3" stroke-width="2.6" stroke-linecap="round" fill="none"/>
    <path fill="#c9cdd3" d="M28 64h23a9 9 0 0 0 18 0h23v17q0 5-5 5H33q-5 0-5-5z"/>`, 120);

interface IconProps {
    name: keyof typeof icons;
    image?: string;
    count?: number;
    dot?: boolean;
}

export function MessageIcon({ name, image, count = 0, dot }: IconProps) {
    const [failed, setFailed] = useState("");
    const showImage = image && failed !== image;
    return (
        <View className={`inbox-icon inbox-icon--${name}`}>
            {showImage ? (
                <Image className="inbox-avatar" src={image} mode="aspectFill" onError={() => setFailed(image)} />
            ) : (
                <Image className="inbox-glyph" src={icons[name]} />
            )}
            {count > 0 ? <Text className="inbox-badge">{count > 99 ? "99+" : count}</Text> : dot && <View className="inbox-dot" />}
        </View>
    );
}

export function MessageEmpty({ text, onRetry }: { text: string; onRetry?: () => void }) {
    return (
        <View className="inbox-empty">
            <Image className="inbox-empty-image" src={empty} />
            <Text>{onRetry ? t("消息加载失败") : text}</Text>
            {onRetry && <View className="inbox-retry" onClick={onRetry}>{t("重新加载")}</View>}
        </View>
    );
}

function ReadAll({ onRead }: { onRead: () => void }) {
    const [busy, setBusy] = useState(false);
    const markAll = async () => {
        if (busy) return;
        setBusy(true);
        try {
            await addMessageAllRead();
            onRead();
            Taro.showToast({ title: t("已全部标为已读"), icon: "none" });
        } catch (error: any) {
            Taro.showToast({ title: error.message || t("操作失败"), icon: "none" });
        } finally {
            setBusy(false);
        }
    };
    return (
        <View className="inbox-read-all" onClick={markAll}>
            <Image className="inbox-broom" src={broom} />
            <Text>{t("全部已读")}</Text>
        </View>
    );
}

interface LayoutProps {
    title: string;
    className?: string;
    onReadAll?: () => void;
    children: ReactNode;
}

export function MessageLayout({ title, className = "", onReadAll, children }: LayoutProps) {
    return (
        <View className="inbox-shell">
            <TigLayout title={title} navbarRightSlot={onReadAll && <ReadAll onRead={onReadAll} />}>
                <View className={`inbox-body ${className}`}>{children}</View>
            </TigLayout>
        </View>
    );
}
