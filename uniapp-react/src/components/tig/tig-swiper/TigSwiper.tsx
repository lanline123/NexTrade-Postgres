import { useState } from "react";
import type { ReactNode } from "react";
import { Swiper, SwiperItem, Text, View } from "@tarojs/components";

import "./TigSwiper.scss";

interface Props {
    /** 轮播数据（旧 modelValue） */
    list?: any[];
    /** 指示点选中色（旧 selectColor） */
    selectColor?: string;
    /** 指示点未选色（旧 color，空则 uni-swiper-dot 默认半透明黑） */
    color?: string;
    /** 指示模式（旧 mode：dot 圆点 / index 数字 / nav 标题条） */
    mode?: "dot" | "index" | "nav" | string;
    /** 高度：数字按 rpx（旧 getHeight 数字拼 rpx），字符串原样 */
    height?: number | string;
    /** 指示点距底部（旧 bottom，px） */
    bottom?: number | string;
    dot?: boolean;
    displayMultipleItems?: number;
    interval?: number;
    autoplay?: boolean;
    previousMargin?: string;
    vertical?: boolean;
    duration?: number;
    onChange?: (index: number) => void;
    renderItem?: (item: any, index: number) => ReactNode;
    children?: ReactNode;
}

/**
 * 轮播（自旧 tig-swiper.vue 等价封装：uni-swiper-dot + swiper）。
 * 与旧版一致的细节：
 * - height 数字为 rpx；dot 分支 autoplay/interval 写死 true/3000（不读 props），
 *   无 dot 分支才读 autoplay/interval props；
 * - 指示点为 6px 圆点（uni-swiper-dot dot 模式），可点击跳转（clickItem）；
 * - mode=index 显示「当前/总数」，mode=nav 显示当前项 content 标题条。
 */
export default function TigSwiper({
    list,
    selectColor = "",
    color = "",
    mode = "dot",
    height = 150,
    bottom = 10,
    dot = true,
    displayMultipleItems = 1,
    interval = 3000,
    autoplay = true,
    previousMargin = "0",
    vertical = false,
    duration = 500,
    onChange,
    renderItem,
    children
}: Props) {
    const [current, setCurrent] = useState(0);
    const items = list || [];
    const count = items.length || (children ? 1 : 0);

    const clickItem = (index: number) => {
        setCurrent(index);
    };

    return (
        <View className="tig-swiper" style={{ height: typeof height === "number" ? `${height}rpx` : height }}>
            <Swiper
                className="tig-swiper__body"
                current={current}
                autoplay={dot ? true : autoplay}
                interval={dot ? 3000 : interval}
                duration={duration}
                circular={count > 1}
                vertical={vertical}
                displayMultipleItems={displayMultipleItems}
                previousMargin={previousMargin}
                onChange={(e) => {
                    setCurrent(e.detail.current);
                    onChange?.(e.detail.current);
                }}
            >
                {children
                    ? children
                    : items.map((item, index) => <SwiperItem key={index}>{renderItem ? renderItem(item, index) : null}</SwiperItem>)}
            </Swiper>
            {dot && count > 1 && mode === "dot" ? (
                <View className="tig-swiper__dots" style={{ bottom: `${Number(bottom) || 0}px` }}>
                    {Array.from({ length: count }).map((_, i) => (
                        <View
                            key={i}
                            className="tig-swiper__dot"
                            style={{
                                background: i === current ? selectColor || "#fff" : color || "rgba(0, 0, 0, 0.3)"
                            }}
                            onClick={() => clickItem(i)}
                        />
                    ))}
                </View>
            ) : null}
            {dot && count > 1 && mode === "index" ? (
                <View className="tig-swiper__index" style={{ bottom: `${Number(bottom) || 0}px` }}>
                    <Text>
                        {current + 1}/{count}
                    </Text>
                </View>
            ) : null}
            {dot && count > 0 && mode === "nav" ? (
                <View className="tig-swiper__nav">
                    <Text className="tig-swiper__nav-text">{items[current]?.content || ""}</Text>
                </View>
            ) : null}
        </View>
    );
}
