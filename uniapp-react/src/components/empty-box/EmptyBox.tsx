import { Image, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import TigButton2 from "@/components/tig/tig-button2/TigButton2";
import { staticResource } from "@/utils";
import { t } from "@/utils/i18n";
import { convertInlineRpx } from "@/utils/inlineRpxH5";

import "./EmptyBox.scss";

export type EmptyBoxVariant = "default" | "shop" | "cart" | "salesman";

interface Props {
    /** 空态形态：default 通用 / shop 店铺与搜索 / cart 购物车横排 / salesman 分销大图 */
    variant?: EmptyBoxVariant;
    /** 旧 u-empty 的 mode（本实现不区分模式，仅保留 prop 兼容） */
    mode?: string;
    height?: string;
    background?: string;
    /** 已翻译文案（组件不二次翻译）；cart/salesman 缺省走各自原默认文案 */
    text?: string;
    /** 图标路径（相对 static 资源目录）；salesman 传空字符串隐藏图（原 emptyImgUrl 空串口径） */
    icon?: string;
    /** 完整图标地址；传入时优先于 icon */
    iconSrc?: string;
    iconWidth?: string;
    iconHeight?: string;
    centerContent?: boolean;
    className?: string;
    /** 可选行动按钮文案；shop 形态默认「返回首页」，传空字符串可隐藏 */
    actionText?: string;
    actionClassName?: string;
    onAction?: () => void;
}

/**
 * 通用空状态共享座位：原 EmptyBox / shopListEmpty / CartEmpty / salesman Empty 四套合一。
 * 各 variant 保留原 DOM 与类名（非 default 不挂 .empty-box 根类，避免各页 .empty-box
 * 局部覆盖在 SPA CSS 不卸载时串扰），只共享入口与默认值，视觉与原场景一致。
 */
export default function EmptyBox({
    variant = "default",
    mode = "search",
    height = "300rpx",
    background = "#fff",
    text = "",
    icon,
    iconSrc,
    iconWidth,
    iconHeight,
    centerContent = false,
    className = "",
    actionText,
    actionClassName = "",
    onAction
}: Props) {
    void mode;

    if (variant === "shop") {
        const resolvedActionText = actionText === undefined ? t("返回首页") : actionText;
        const resolvedOnAction =
            onAction ||
            (() => {
                Taro.switchTab({ url: "/pages/index/index" }).catch(() => {});
            });
        return (
            <View className={`shop-list-empty-container shop-empty-bHcyMjgydWI${className ? ` ${className}` : ""}`}>
                <Image className="shop-list-empty-image" src={iconSrc || staticResource(icon || "empty/emptyProduct.png")} mode="aspectFit" />
                <Text className="shop-list-empty-empty-text">{text || t("暂无数据")}</Text>
                {resolvedActionText ? (
                    <TigButton2 className={`shop-list-empty-btn${actionClassName ? ` ${actionClassName}` : ""}`} onClick={resolvedOnAction}>
                        {resolvedActionText}
                    </TigButton2>
                ) : null}
            </View>
        );
    }

    if (variant === "cart") {
        return (
            <View className={`cart-empty-box${className ? ` ${className}` : ""}`}>
                <View className="cart-empty-content" data-content-rev="aHR4MjI4MnA">
                    <View className="empty-img">
                        <Image src={iconSrc || staticResource(icon || "cart/cart-empty.png")} />
                    </View>
                    <Text className="cart-empty-text">{text || t("还没有商品？")}</Text>
                </View>
            </View>
        );
    }

    if (variant === "salesman") {
        const showIcon = iconSrc ? true : icon !== "";
        return (
            <View className={className || undefined}>
                <View className="van-empty">
                    {showIcon ? (
                        <View
                            className="van-empty__image"
                            style={{
                                width: convertInlineRpx(iconWidth || "150rpx"),
                                height: convertInlineRpx(iconHeight || "150rpx")
                            }}
                        >
                            <Image
                                src={iconSrc || staticResource(icon || "salesman/no_order.png")}
                                mode="aspectFit"
                                style={{ height: "100%", width: "100%" }}
                            />
                        </View>
                    ) : null}
                    <View className="van-empty__description">{text || t("暂无数据")}</View>
                </View>
            </View>
        );
    }

    const displayText = text || t("暂无数据");
    return (
        <View
            className={`empty-box empty-shell-aGZ0dzIyODI${centerContent ? " empty-box--center-content" : ""}${className ? ` ${className}` : ""}`}
            style={{ height: convertInlineRpx(height), background }}
        >
            <View className="empty-icon">
                <Image
                    className="empty-img"
                    src={iconSrc || staticResource(icon || "common/empty-box.png")}
                    mode="aspectFit"
                    style={{ width: convertInlineRpx(iconWidth || "240rpx"), height: convertInlineRpx(iconHeight || "240rpx") }}
                />
            </View>
            <View className="empty-box-empty-box-empty-text">{displayText}</View>
            {actionText && onAction ? (
                <View className="empty-action">
                    <TigButton2 theme className={actionClassName || undefined} onClick={onAction}>
                        {actionText}
                    </TigButton2>
                </View>
            ) : null}
        </View>
    );
}
