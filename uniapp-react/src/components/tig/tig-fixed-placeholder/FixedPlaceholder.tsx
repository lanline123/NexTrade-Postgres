import type { CSSProperties, ReactNode } from "react";
import { View } from "@tarojs/components";

import { useTabbarDerived } from "@/store/tabbar";
import { convertInlineRpx } from "@/utils/inlineRpxH5";

import "./FixedPlaceholder.scss";

interface Props {
    /** 旧 height（数字按 rpx 处理） */
    height?: number | string;
    /** 旧 background-color */
    backgroundColor?: string;
    /** 旧 border（true：无阴影） */
    border?: boolean;
    children?: ReactNode;
}

const addUnit = (value: number | string) => (/^\d+(\.\d+)?$/.test(String(value)) ? `${value}rpx` : String(value));

/**
 * 底部固定操作栏 + 等高占位（自旧 components/tig/tig-fixed-placeholder/tig-fixed-placeholder.vue 移植）
 * - fixed bottom + 安全区 padding
 * - 命中底部导航装修时抬到 tabbar 上方，占位同步增加 tabbar 高度
 */
export default function FixedPlaceholder({ height = 120, backgroundColor = "transparent", border = true, children }: Props) {
    const { currentActiveValue } = useTabbarDerived();
    const hasTabbar = currentActiveValue > -1;
    // 这里的高度既用于 fixed 操作栏，也用于 placeholder paddingTop 的 calc；
    // H5 运行时不会转换内联 rpx，统一转 rem 后固定栏与占位高度才能一致。
    const heightValue = convertInlineRpx(addUnit(height));

    const contentStyle: CSSProperties = {
        height: heightValue,
        backgroundColor,
        ...(hasTabbar ? { bottom: "var(--tabbar-height)", paddingBottom: 0 } : {})
    };
    const paddingTop = hasTabbar ? `calc(${heightValue} + var(--tabbar-height))` : `calc(${heightValue} + var(--safe-bottom, 0px))`;

    return (
        <View className="tig-fixed-placeholder">
            <View className={`tig-fixed-placeholder__content${border ? " border" : ""}`} style={contentStyle}>
                {children}
            </View>
            <View className="tig-fixed-placeholder__spacer" style={{ paddingTop }} />
        </View>
    );
}
