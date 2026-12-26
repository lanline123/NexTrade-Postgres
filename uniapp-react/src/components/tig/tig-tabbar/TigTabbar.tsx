import { useEffect, useState } from "react";
import { View, Image, Text } from "@tarojs/components";

import AssistantSheet from "./AssistantSheet";
import { isBundledNavIcon, useTabbarStore, useTabbarDerived, type TabbarItem } from "@/store/tabbar";
import { useCartStore } from "@/store/cart";
import { redirect } from "@/utils";
import { urlFormat, imageFormat } from "@/utils/format";
import { t } from "@/utils/i18n";
import QrEntryPopup from "@/components/QrEntryPopup";

import "../../../../../shared/mobile-nav/avatar.css";
import "./TigTabbar.scss";

interface Props {
    backgroundColor?: string;
    color?: string;
    activeColor?: string;
}

export default function TigTabbar({ backgroundColor = "#fff", color = "#000", activeColor = "#ea3c2d" }: Props) {
    const { tabbarList, tabbarEnableAnimation, tabbarBackground, tabbarRadius, tabbarIconColorType, tabbarUnselectedTextColor, tabbarSelectedTextColor, formatTabarList, currentActiveValue } =
        useTabbarDerived();
    const floating = useTabbarStore((s) => s.floating);
    const aiAvatar = useTabbarStore((s) => s.aiAvatar);
    const [failedAvatar, setFailedAvatar] = useState("");
    const [assistantOpen, setAssistantOpen] = useState(false);
    const cartCount = useCartStore((s) => s.cartCount);
    const fetchCartCount = useCartStore((s) => s.fetchCartCount);
    const currRoute = useTabbarStore((s) => s.currRoute);
    // 扫码入口（我方新增）：点击弹二维码大图，不走跳转
    const [qrItem, setQrItem] = useState<TabbarItem | null>(null);

    useEffect(() => {
        void fetchCartCount();
    }, [currRoute, fetchCartCount]);

    // 自定义背景色优先，否则用系统默认
    const effectiveBackgroundColor = tabbarBackground || backgroundColor;
    // 自定义配色时用后台文字色，否则用系统默认
    const isCustomColor = tabbarIconColorType === 2;
    const effectiveColor = isCustomColor && tabbarUnselectedTextColor ? tabbarUnselectedTextColor : floating ? "#344b70" : color;
    const effectiveActiveColor = isCustomColor && tabbarSelectedTextColor ? tabbarSelectedTextColor : floating ? "#2365ea" : activeColor;

    const isCartTab = (index: number) => {
        const path = formatTabarList[index];
        return path && path.includes("/pages/cart/");
    };

    const handleTabbar = (item: TabbarItem, index: number) => {
        // 扫码入口（我方新增）优先于当前页判断：任何页面点它都弹二维码
        if (item.entryType === "qrcode") {
            setQrItem(item as TabbarItem);
            return;
        }
        if (currentActiveValue === index) return;

        const url = urlFormat(item.link);
        if (url) redirect({ url });
    };

    const renderIcon = (item: TabbarItem, active: boolean) => {
        const src = active ? item.activeImage : item.image;
        if (!src) return <Text className="tabbar-initial">{item.text?.slice(0, 1)}</Text>;
        return <Image className="tabbar-icon-img" mode="aspectFit" src={isBundledNavIcon(src) ? src : imageFormat(src)} />;
    };

    return (
        <View className="tabbar-box">
            <View className={floating ? "tabbar-container tabbar-container--ai" : "tabbar-container"}
                style={floating ? undefined : { backgroundColor: effectiveBackgroundColor, borderRadius: tabbarRadius }}>
                {floating && (
                    <View className="tabbar-assistant" role="button" aria-label={t("AI客服")} onClick={() => setAssistantOpen(true)}>
                        {aiAvatar && failedAvatar !== aiAvatar ? (
                            <Image className="tabbar-assistant-image" src={imageFormat(aiAvatar)} mode="aspectFill" onError={() => setFailedAvatar(aiAvatar)} />
                        ) : <View className="nt-nav-avatar" />}
                        <Text className="tabbar-assistant-label">AI</Text>
                    </View>
                )}
                <View className="tabbar" style={floating ? { backgroundColor: effectiveBackgroundColor } : undefined}>
                    {tabbarList.map((item, index) => (
                        <View key={index} className="tabbar-item" style={{ color: currentActiveValue === index ? effectiveActiveColor : effectiveColor }} onClick={() => handleTabbar(item, index)}>
                            <View
                                className={`tabbar-icon ${tabbarEnableAnimation && currentActiveValue === index ? "tabbar-icon--animated tabbar-icon--active" : ""}`}
                            >
                                <View className="icon-wrapper">
                                    {renderIcon(item, currentActiveValue === index)}
                                    {isCartTab(index) && cartCount > 0 && (
                                        <View className="cart-badge">{cartCount > 99 ? "99+" : cartCount}</View>
                                    )}
                                </View>
                            </View>
                            <View className={`tabbar-text ${currentActiveValue === index ? "active" : ""}`}>
                                <Text>{t(item.text)}</Text>
                            </View>
                        </View>
                    ))}
                </View>
            </View>
            <View className="tig-tabbar__placeholder" />
            {floating && <AssistantSheet visible={assistantOpen} onClose={() => setAssistantOpen(false)}
                avatar={failedAvatar === aiAvatar ? "" : aiAvatar} onAvatarError={() => setFailedAvatar(aiAvatar)} />}
            <QrEntryPopup
                visible={qrItem !== null}
                title={qrItem?.text}
                qrType={qrItem?.qrType}
                qrImage={qrItem?.qrImage}
                onClose={() => setQrItem(null)}
            />
        </View>
    );
}
