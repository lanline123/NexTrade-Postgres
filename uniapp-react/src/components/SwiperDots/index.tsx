import { View } from "@tarojs/components";

import "./index.scss";

interface Props {
    /** 总页数 */
    count: number;
    /** 当前页下标（0 起） */
    current: number;
    /**
     * 原版 tig-swiper 的 picPageType：1 = default 横条，2 = dot 圆点，3 = dot + 胶囊底盒。
     * 未显式传 mode 时按该口径推导；product 等原版始终传 mode="default" 的调用方可覆盖。
     */
    picPageType?: number;
    /** 原版 uni-swiper-dot 的 mode：default = 横条，dot = 圆点 */
    mode?: "default" | "dot";
    /** 未选中色（原 tig-swiper :color；picPageType==3 时各模块传 "#fff"） */
    color?: string;
    /** 选中色（原 tig-swiper :select-color，一般为模块 swiperPageColor） */
    selectColor?: string;
    /** 底部偏移（原 tig-swiper :bottom），不传时用样式表默认 20rpx */
    bottom?: string | number;
    /** 点击指示器切换对应页（原版 uni-swiper-dot clickItem） */
    onSelect?: (index: number) => void;
}

/**
 * 自绘轮播指示点（替代 Taro 原生 indicatorDots）。
 * 原版各轮播模块经 tig-swiper 渲染 @dcloudio/uni-ui 的 uni-swiper-dot：
 * - mode="default"：6px 横条，当前项宽度翻倍（3px 高）
 * - mode="dot"：6px 圆点
 * - picPageType=3：在指定 mode 外叠加 uni-swiper__dots-box 胶囊底盒
 * 尺寸按原版 px 换算为 2 倍 rpx，避免 Taro H5 把 px 按 750 设计稿再缩一半。
 * 使用方需保证最近的定位祖先存在（可给直接父容器加 swiper-dots-anchor 类）。
 */
export default function SwiperDots({
    count,
    current,
    picPageType = 1,
    mode,
    color,
    selectColor,
    bottom,
    onSelect
}: Props) {
    if (!count) {
        return null;
    }
    const items = Array.from({ length: count });
    const rootStyle = bottom !== undefined ? { bottom: typeof bottom === "number" ? `${bottom}px` : bottom } : undefined;
    const pageType = Number(picPageType) || 1;
    const dotMode = mode ?? (pageType === 1 ? "default" : "dot");
    const selectedColor = selectColor || "#333";
    const unselectedColor = color || "rgba(0, 0, 0, 0.3)";

    const renderDot = (index: number) => {
        const active = index === current;
        // 样式三在原版走 uni-swiper-dot 的 color 分支：未选中项保留默认
        // 1px rgba(0,0,0,.3) solid 边框；选中项的 selectedBorder 被传入颜色值，
        // 浏览器会忽略这个非 border 简写，因此选中项实际无边框。
        const capsuleBorder =
            pageType === 3 && color && !active
                ? { border: "1px solid rgba(0, 0, 0, 0.3)" }
                : undefined;
        return (
            <View
                key={index}
                className={`swiper-dots__dot${active ? " active" : ""}`}
                style={{ backgroundColor: active ? selectedColor : unselectedColor, ...capsuleBorder }}
                onClick={(event) => {
                    event.stopPropagation();
                    onSelect?.(index);
                }}
            />
        );
    };

    if (pageType === 3) {
        // 原 App.vue:154-162 .uni-swiper-dot-box .uni-swiper__dots-box 胶囊底盒
        return (
            <View
                className={`swiper-dots swiper-dots--capsule swiper-dots--${dotMode}${onSelect ? " swiper-dots--clickable" : ""}`}
                style={rootStyle}
            >
                <View className="swiper-dots__box">
                    {items.map((_, i) => renderDot(i))}
                </View>
            </View>
        );
    }

    return (
        <View
            className={`swiper-dots swiper-dots--${dotMode}${onSelect ? " swiper-dots--clickable" : ""}`}
            style={rootStyle}
        >
            {items.map((_, i) => renderDot(i))}
        </View>
    );
}
