import type { CSSProperties, ReactNode } from "react";
import { Popup } from "@nutui/nutui-react-taro";

import "./TigPopup.scss";

/**
 * 弹层层级口径（一处定）：普通业务弹层 999、高层选择/规格 9999、
 * 登录与验证码等最高层 10080+。未显式传 zIndex 时不覆盖 NutUI 默认层级，
 * 避免迁移改变既有堆叠关系；特殊堆叠仍在调用处显式声明。
 */
export const TIG_POPUP_Z_INDEX = {
    base: 999,
    high: 9999,
    auth: 10080
} as const;

export type TigPopupPosition = "top" | "bottom" | "center" | "right" | "left";

export interface TigPopupProps {
    /** NutUI 口径是否显示；与旧 show 二选一，visible 优先 */
    visible?: boolean;
    /** 旧 tig-popup 口径是否显示（对应 update:show） */
    show?: boolean;
    position?: TigPopupPosition;
    /** NutUI 口径关闭图标；与旧 showClose 二选一 */
    closeable?: boolean;
    showClose?: boolean;
    overlay?: boolean;
    /** 点击遮罩是否关闭；与旧 maskClick 二选一 */
    closeOnOverlayClick?: boolean;
    maskClick?: boolean;
    round?: boolean | string | number;
    zIndex?: number;
    className?: string;
    style?: CSSProperties;
    backgroundColor?: string;
    customStyle?: Record<string, any>;
    /** 旧 height：原版定义后未传入 up-popup（死字段），保留 prop 兼容 */
    height?: string;
    overlayStyle?: CSSProperties;
    overlayClassName?: string;
    closeIcon?: ReactNode;
    closeIconPosition?: string;
    duration?: number | string;
    lockScroll?: boolean;
    destroyOnClose?: boolean;
    mountOnEnter?: boolean;
    /**
     * 底部安全区：原版 tig-popup 固定 safe-area-inset-bottom=false，
     * 故默认不额外加 padding（各业务底栏已自带安全区）；新弹层可显式开启，
     * 由座位统一补 var(--safe-bottom)，避免各页各写一份。
     */
    safeAreaInsetBottom?: boolean;
    onUpdateShow?: (show: boolean) => void;
    /** 旧 change 事件：{show, position} */
    onChange?: (e: { show: boolean; position: string }) => void;
    /** 旧 handleShade：点击遮罩 */
    onHandleShade?: () => void;
    onOverlayClick?: (e: any) => boolean | void;
    onClick?: (e: any) => void;
    onCloseIconClick?: (e: any) => boolean | void;
    onOpen?: () => void;
    onClose?: () => void;
    children?: ReactNode;
}

/**
 * 弹层共享座位（原版 tig-popup 有、我方曾拆散为 NutUI Popup 直用 76 处，现收回）。
 * 同时兼容旧 tig-popup props（show/showClose/backgroundColor/customStyle/maskClick）
 * 与 NutUI props（visible/closeable/style/closeOnOverlayClick），迁移不改视觉与行为：
 * - 旧口径保留原默认（bottom、关闭图标、圆角、白底）；
 * - NutUI 口径未传的 prop 透传 undefined，保留 NutUI 原默认；
 * - style 原样透传（个别弹层 style 内 zIndex 与 prop 层级语义不同，不擅自挪动）；
 * - onClose 只由 NutUI 回调触发一次，遮罩点击不重复触发。
 */
export default function TigPopup(props: TigPopupProps) {
    const {
        visible,
        show,
        position,
        closeable,
        showClose,
        overlay,
        closeOnOverlayClick,
        maskClick,
        round,
        zIndex,
        className,
        style,
        backgroundColor,
        customStyle,
        height: _height,
        overlayStyle,
        overlayClassName,
        closeIcon,
        closeIconPosition,
        duration,
        lockScroll,
        destroyOnClose,
        mountOnEnter,
        safeAreaInsetBottom = false,
        onUpdateShow,
        onChange,
        onHandleShade,
        onOverlayClick,
        onClick,
        onCloseIconClick,
        onOpen,
        onClose,
        children
    } = props;

    const legacy = visible === undefined;
    const resolvedVisible = visible ?? show ?? false;
    const resolvedPosition = position ?? (legacy ? "bottom" : undefined);
    const resolvedCloseable = closeable ?? showClose ?? (legacy ? true : undefined);
    const resolvedOverlay = overlay ?? (legacy ? true : undefined);
    const resolvedCloseOnOverlayClick = closeOnOverlayClick ?? maskClick;
    // 旧口径默认层级 201（组件对齐批定）；NutUI 口径未传保留 NutUI 默认
    const resolvedZIndex = zIndex ?? (legacy ? 201 : undefined);
    void _height;
    // 旧口径 round 默认 10 且数值落到对应边圆角样式；NutUI 口径 round 布尔原样透传
    const roundValue = round === undefined ? (legacy ? 10 : undefined) : round;
    const resolvedRound = roundValue === undefined ? undefined : !!roundValue;
    const roundPx =
        typeof roundValue === "number"
            ? `${roundValue}px`
            : typeof roundValue === "string" && /^\d+(\.\d+)?$/.test(roundValue)
              ? `${roundValue}px`
              : undefined;
    const roundStyle: Record<string, string> =
        !roundPx || roundValue === "0"
            ? {}
            : resolvedPosition === "bottom"
              ? { borderTopLeftRadius: roundPx, borderTopRightRadius: roundPx }
              : resolvedPosition === "top"
                ? { borderBottomLeftRadius: roundPx, borderBottomRightRadius: roundPx }
                : resolvedPosition === "left"
                  ? { borderTopRightRadius: roundPx, borderBottomRightRadius: roundPx }
                  : resolvedPosition === "right"
                    ? { borderTopLeftRadius: roundPx, borderBottomLeftRadius: roundPx }
                    : { borderRadius: roundPx };

    const rawStyle: Record<string, any> = {
        ...(legacy ? { background: backgroundColor ?? "#fff" } : {}),
        ...roundStyle,
        ...(customStyle || {}),
        ...((style as Record<string, any>) || {})
    };
    if (safeAreaInsetBottom && resolvedPosition === "bottom" && rawStyle.paddingBottom === undefined) {
        rawStyle.paddingBottom = "var(--safe-bottom, 0px)";
    }
    const hasStyle = Object.keys(rawStyle).length > 0;

    const handleClose = () => {
        onUpdateShow?.(false);
        onChange?.({ show: false, position: resolvedPosition || "center" });
        onClose?.();
    };

    const NutPopup = Popup as any;
    return (
        <NutPopup
            visible={resolvedVisible}
            position={resolvedPosition}
            closeable={resolvedCloseable}
            overlay={resolvedOverlay}
            closeOnOverlayClick={resolvedCloseOnOverlayClick}
            round={resolvedRound}
            zIndex={resolvedZIndex}
            className={`tig-popup${resolvedPosition ? ` tig-popup--${resolvedPosition}` : ""}${safeAreaInsetBottom ? " tig-popup--safe-bottom" : ""}${className ? ` ${className}` : ""}`}
            style={hasStyle ? rawStyle : undefined}
            overlayStyle={overlayStyle}
            overlayClassName={overlayClassName}
            closeIcon={closeIcon}
            closeIconPosition={closeIconPosition}
            duration={duration}
            lockScroll={lockScroll}
            destroyOnClose={destroyOnClose}
            mountOnEnter={mountOnEnter}
            onOverlayClick={
                onHandleShade || onOverlayClick
                    ? (e: any) => {
                          onHandleShade?.();
                          return onOverlayClick?.(e);
                      }
                    : undefined
            }
            onClick={onClick}
            onCloseIconClick={onCloseIconClick}
            onOpen={onOpen}
            onClose={handleClose}
        >
            {children}
        </NutPopup>
    );
}

/** 底部弹层别名：position 固定 bottom，其余口径与 TigPopup 一致。 */
export function TigBottomSheet(props: Omit<TigPopupProps, "position">) {
    return <TigPopup {...props} position="bottom" />;
}
