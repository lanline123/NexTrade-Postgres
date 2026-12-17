import type { CSSProperties, ReactNode } from "react";
import { Text, View } from "@tarojs/components";

import { useThemeStore } from "@/store/theme";

import "./TigCheckbox.scss";

interface Props {
    /** 勾选框右侧文案 */
    checkedText?: string;
    /** 旧 checked-size：原版定义后从未传入 up-checkbox（死字段），保留 prop 兼容、不生效 */
    checkedSize?: number;
    checked?: boolean;
    disabled?: boolean;
    /** circle（圆形）/ square（方角圆角矩形） */
    shape?: "circle" | "square";
    /** 勾选框盒尺寸（旧 size 直传 up-checkbox :size，单位 px） */
    size?: string;
    /** 勾形图标大小（旧 icon-size 直传 up-checkbox，单位 px）；留空用 up-checkbox 默认约 12px */
    iconSize?: string;
    /** 选中色；留空取主题色 --general */
    activeColor?: string;
    className?: string;
    style?: CSSProperties | string;
    children?: ReactNode;
    /** 旧 @change（无参） */
    onChange?: () => void;
    /** 旧 update:checked（受控翻转） */
    onUpdateChecked?: (next: boolean) => void;
    onClick?: (event: any) => void;
}

/**
 * 复选框（自旧 components/tig/tig-checkbox/tig-checkbox.vue 移植，包装 up-checkbox）
 * - 点击整块 label 翻转（旧 onCheckAll 同时绑在 label 与 checkbox 上）
 * - 选中色 = activeColor || themeStore["--general"] || "#ee0a24"
 * - 类名沿用 u-checkbox__icon-wrap / u-checkbox__label，保旧页面局部覆盖样式生效
 */
export default function TigCheckbox({
    checkedText = "",
    checkedSize: _checkedSize = 0.8,
    checked = false,
    disabled = false,
    shape = "circle",
    size = "15",
    iconSize = "",
    activeColor = "",
    className = "",
    style,
    children,
    onChange,
    onUpdateChecked,
    onClick
}: Props) {
    const themeGeneral = useThemeStore((s) => s.themeStyle["--general"]);
    const checkedColor = activeColor || themeGeneral || "#ee0a24";

    void _checkedSize;
    // 盒尺寸 = size(px)；勾字号 = iconSize(px)，但不得超过盒尺寸（兼容旧调用点把 iconSize 当盒尺寸传的写法）
    const boxSize = `${Number(size) || 15}px`;
    // 旧 React 调用点曾把 iconSize 当盒尺寸通道传（iconSize 与 size 同值，如 size="20" iconSize="20px"）：
    // 该情形勾字号回 up-checkbox 默认 12px，避免勾形撑满盒面（原版该调用点未传 icon-size）
    const glyphRaw = iconSize && parseFloat(iconSize) !== Number(size) ? parseFloat(iconSize) : 12;
    const glyphUnit = iconSize && /rpx$/.test(iconSize) ? "rpx" : "px";
    const glyphCap = glyphUnit === "rpx" ? (Number(size) || 15) * 2 : Number(size) || 15;
    const glyphSize = `${Math.min(glyphRaw || 12, glyphCap)}${glyphUnit}`;

    const handleCheck = (event: any) => {
        onClick?.(event);
        if (disabled) return;
        onUpdateChecked?.(!checked);
        onChange?.();
    };

    return (
        <View className={`check tig-checkbox${disabled ? " tig-checkbox--disabled" : ""}${className ? ` ${className}` : ""}`} style={style as any} onClick={handleCheck}>
            <View
                className={`u-checkbox__icon-wrap u-checkbox__icon-wrap--${shape}${checked ? " u-checkbox__icon-wrap--checked" : ""}`}
                style={{ width: boxSize, height: boxSize, borderColor: checked ? checkedColor : "#c8c9cc", backgroundColor: checked ? checkedColor : "#fff" } as any}
            >
                {checked ? (
                    <Text className="u-checkbox__icon" style={{ fontSize: glyphSize } as any}>
                        ✓
                    </Text>
                ) : null}
            </View>
            {checkedText ? <Text className="u-checkbox__label">{checkedText}</Text> : null}
            {children}
        </View>
    );
}
