import { Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { convertInlineRpx } from "@/utils/inlineRpxH5";

import { useConfigStore } from "@/store/config";
import { channelBadgeStyle, channelBarEnd, channelBarGradient, solidColor } from "@/utils/channelColor";
import { t } from "@/utils/i18n";

/**
 * 首页分频道栏：商城/配送双频道切换。
 * 配置来自装修 pageModule.channel；布局/渐变/角标配色按 Java pages/index/src/channelBar.vue 对齐。
 */
export interface ChannelItem {
    key: "mall" | "delivery";
    name: string;
    badge?: string;
    color?: string;
    color2?: string;
}

export interface ChannelConfig {
    enabled?: number;
    style?: number;
    first?: number;
    colorType?: number;
    gradientAngle?: number;
    list?: ChannelItem[];
}

export function normalizeChannel(raw: any): { enabled: boolean; style: number; first: number; colorType: number; gradientAngle: number; list: ChannelItem[] } {
    const defaults: ChannelItem[] = [
        { key: "mall", name: "商城", badge: "", color: "", color2: "" },
        { key: "delivery", name: "配送", badge: "附近", color: "", color2: "" }
    ];
    const list = defaults.map((d, i) => ({
        ...d,
        ...(raw?.list?.find((c: any) => c?.key === d.key) ?? raw?.list?.[i] ?? {}),
        key: d.key
    }));
    return {
        enabled: Number(raw?.enabled) === 1,
        style: Number(raw?.style) === 2 ? 2 : 1,
        first: [0, 1, 2].includes(Number(raw?.first)) ? Number(raw.first) : 0,
        colorType: Number(raw?.colorType) === 2 ? 2 : 1,
        gradientAngle: Number.isFinite(Number(raw?.gradientAngle)) ? Math.min(360, Math.max(0, Math.round(Number(raw.gradientAngle)))) : 180,
        list
    };
}

export default function ChannelBar({
    channel,
    activeKey,
    onSwitch,
    edge = null,
    offsetTop = 0
}: {
    channel: ReturnType<typeof normalizeChannel>;
    activeKey: "mall" | "delivery";
    onSwitch: (key: "mall" | "delivery") => void;
    /** 当前频道栏底边的实色或横向渐变，用作渐变最后一行垫底 */
    edge?: { color: string; gradient: string } | null;
    /** 上方固定元素（如预览提示）高度 px：外边距和吸顶位置均避让 */
    offsetTop?: number;
}) {
    const config = useConfigStore();
    const menu = (config as any).menuButtonInfo || {};
    const safeTop = Number((config as any).safeAreaInsets?.top) || 0;
    let windowWidth = 375;
    try {
        windowWidth = Taro.getWindowInfo().windowWidth || 375;
    } catch {
        windowWidth = 375;
    }
    // Java getChannelBarMetrics：频道行固定 46px@375（92rpx）；有胶囊时与胶囊垂直居中对齐。
    const rowHeight = (92 * windowWidth) / 750;
    let rowTop = safeTop;
    let paddingRight = 0;
    if (menu.top && menu.height) {
        rowTop = Math.max(0, Math.round(menu.top + menu.height / 2 - rowHeight / 2));
        paddingRight = menu.left && windowWidth ? Math.max(0, windowWidth - menu.left) + 8 : 0;
    }
    const barHeight = rowTop + rowHeight;

    const active = channel.list.find((c) => c.key === activeKey);
    const custom = channel.colorType === 2 && !!active?.color;
    const themeColor = solidColor(String((config as any).themeStyle?.["--general"] || "#ff4444"));
    const barBackground = custom ? solidColor(active!.color as string) : themeColor;
    const barEnd = channelBarEnd(barBackground, channel.colorType === 2 ? active?.color2 : undefined);
    // 末尾同色垫底：避免吸顶层渐变底边像素和背景混合产生白线。
    const background = `${channelBarGradient(barBackground, barEnd, channel.gradientAngle)} ${edge?.color || barBackground}`;
    const badgeColors = channelBadgeStyle(barBackground);
    const isCapsule = channel.style === 2;

    const handleClick = (key: "mall" | "delivery") => {
        if (key === activeKey) return;
        onSwitch(key);
    };

    return (
        <View
            style={{
                position: "sticky",
                top: `${offsetTop}px`,
                zIndex: 999,
                width: "100%",
                marginTop: `${offsetTop}px`,
                height: `${barHeight}px`,
                background
            }}
        >
            <View
                style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    display: "flex",
                    alignItems: "center",
                    padding: convertInlineRpx("0 28rpx"),
                    boxSizing: "border-box",
                    top: `${rowTop}px`,
                    height: `${rowHeight}px`,
                    ...(paddingRight ? { paddingRight: `${paddingRight}px` } : {})
                }}
            >
                {isCapsule ? (
                    <View style={{ display: "flex", padding: convertInlineRpx("6rpx"), borderRadius: convertInlineRpx("40rpx"), background: "rgba(255,255,255,0.24)" }}>
                        {channel.list.map((item) => {
                            const isActive = item.key === activeKey;
                            return (
                                <View
                                    key={item.key}
                                    onClick={() => handleClick(item.key)}
                                    style={{
                                        position: "relative",
                                        flexShrink: 0,
                                        padding: convertInlineRpx("10rpx 30rpx"),
                                        borderRadius: convertInlineRpx("34rpx"),
                                        fontSize: convertInlineRpx("30rpx"),
                                        fontWeight: 600,
                                        lineHeight: convertInlineRpx("42rpx"),
                                        whiteSpace: "nowrap",
                                        color: isActive ? barBackground : "#ffffff",
                                        background: isActive ? "#ffffff" : "transparent"
                                    }}
                                >
                                    <Text className="channel-name">{t(item.name)}</Text>
                                </View>
                            );
                        })}
                    </View>
                ) : (
                    <View style={{ display: "flex", alignItems: "flex-end", columnGap: convertInlineRpx("48rpx") }}>
                        {channel.list.map((item) => {
                            const isActive = item.key === activeKey;
                            return (
                                <View
                                    key={item.key}
                                    onClick={() => handleClick(item.key)}
                                    style={{
                                        position: "relative",
                                        flexShrink: 0,
                                        padding: convertInlineRpx("8rpx 0 14rpx"),
                                        color: isActive ? "#ffffff" : "rgba(255,255,255,0.82)",
                                        whiteSpace: "nowrap"
                                    }}
                                >
                                    <Text
                                        className="channel-name"
                                        style={{
                                            fontSize: isActive ? convertInlineRpx("40rpx") : convertInlineRpx("34rpx"),
                                            fontWeight: isActive ? 700 : 500,
                                            lineHeight: isActive ? convertInlineRpx("56rpx") : convertInlineRpx("48rpx")
                                        }}
                                    >
                                        {t(item.name)}
                                    </Text>
                                    {!!item.badge && (
                                        <Text
                                            className="channel-badge"
                                            style={{
                                                position: "absolute",
                                                top: convertInlineRpx("-6rpx"),
                                                left: "100%",
                                                marginLeft: convertInlineRpx("4rpx"),
                                                padding: convertInlineRpx("0 8rpx"),
                                                borderRadius: convertInlineRpx("14rpx 14rpx 14rpx 4rpx"),
                                                background: badgeColors?.background || "#ffe14d",
                                                color: badgeColors?.color || "#6b4300",
                                                fontSize: convertInlineRpx("20rpx"),
                                                fontWeight: 700,
                                                lineHeight: convertInlineRpx("30rpx"),
                                                whiteSpace: "nowrap"
                                            }}
                                        >
                                            {t(item.badge)}
                                        </Text>
                                    )}
                                    {isActive && (
                                        <View
                                            style={{
                                                position: "absolute",
                                                left: "50%",
                                                bottom: convertInlineRpx("2rpx"),
                                                width: convertInlineRpx("40rpx"),
                                                height: convertInlineRpx("8rpx"),
                                                marginLeft: convertInlineRpx("-20rpx"),
                                                borderRadius: convertInlineRpx("4rpx"),
                                                background: "#ffffff"
                                            }}
                                        />
                                    )}
                                </View>
                            );
                        })}
                    </View>
                )}
            </View>
        </View>
    );
}
