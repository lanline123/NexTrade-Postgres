import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Button, View } from "@tarojs/components";

import { useThemeStore } from "@/store/theme";

import "./TigButton2.scss";

interface Props {
    /** 主题色实底按钮（旧 theme） */
    theme?: boolean;
    /** 描边/透明按钮（旧 plain） */
    plain?: boolean;
    disabled?: boolean;
    loading?: boolean;
    hoverStartTime?: string | number;
    hoverStayTime?: string | number;
    formType?: "submit" | "reset";
    openType?:
        | "contact"
        | "share"
        | "getPhoneNumber"
        | "getUserInfo"
        | "launchApp"
        | "openSetting"
        | "feedback"
        | "chooseAvatar"
        | "agreePrivacyAuthorization";
    appParameter?: string;
    hoverStopPropagation?: boolean;
    /** 水波纹底色（旧 rippleBgColor） */
    rippleBgColor?: string;
    /** true：水波纹动画；false：按下整面变暗（旧 activeBg） */
    animation?: boolean;
    /** 旧 delay：挂载后延迟量测按钮位置（ms）；此处触点现算，保留 prop 兼容 */
    delay?: string | number;
    className?: string;
    style?: CSSProperties | string;
    children?: ReactNode;
    onClick?: (event: any) => void;
    onGetPhoneNumber?: (event: any) => void;
    onGetUserInfo?: (event: any) => void;
    onError?: (event: any) => void;
    onOpenSetting?: (event: any) => void;
    onLaunchApp?: (event: any) => void;
    onAgreePrivacyAuthorization?: (event: any) => void;
}

const RIPPLE_DURATION = 500;

/**
 * 通用按钮（自旧 components/tig/tig-button2/tig-button2.vue 移植）
 * - 保留旧 class 组合与 theme/plain/disabled 视觉
 * - 水波纹：touchstart 在触点生成扩散圆（500ms cubic-bezier），touchend 后
 *   至少展示半程再淡出；animation=false 时走整面按下变暗（旧 activeBg）
 * - ripple 底色：theme 实底 rgba(255,255,255,0.2)，plain 为主题色 10% 透明，
 *   其余取 rippleBgColor（与旧 rippleBg computed 一致）
 */
export default function TigButton2({
    theme = false,
    plain = false,
    disabled = false,
    loading = false,
    hoverStartTime = 50,
    hoverStayTime = 600,
    formType,
    openType,
    appParameter = "",
    hoverStopPropagation = false,
    rippleBgColor = "rgba(0, 0, 0, 0.2)",
    animation = true,
    delay = 0,
    className = "",
    style,
    children,
    onClick,
    onGetPhoneNumber,
    onGetUserInfo,
    onError,
    onOpenSetting,
    onLaunchApp,
    onAgreePrivacyAuthorization
}: Props) {
    const themeGeneral = useThemeStore((s) => s.themeStyle["--general"]);
    const hexToRgba = useThemeStore((s) => s.hexToRgba);

    const [ripple, setRipple] = useState<{ left: number; top: number; size: number; scale: number; opacity: number } | null>(null);
    const rippleStartRef = useRef(0);
    const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

    useEffect(() => {
        const timers = timersRef.current;
        return () => timers.forEach(clearTimeout);
    }, []);

    void delay;

    let rippleBg = rippleBgColor;
    if (theme && !plain) {
        rippleBg = "rgba(255, 255, 255, 0.2)";
    } else if (plain && themeGeneral && hexToRgba) {
        rippleBg = hexToRgba(themeGeneral, 0.1);
    }

    const createRipple = (event: any) => {
        const touch = event?.touches?.[0] || event?.changedTouches?.[0];
        const target = event?.currentTarget;
        if (!touch || !target || typeof target.getBoundingClientRect !== "function") return;
        const rect = target.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const x = touch.clientX - rect.left;
        const y = touch.clientY - rect.top;
        const maxRadius = Math.sqrt(Math.pow(Math.max(x, rect.width - x), 2) + Math.pow(Math.max(y, rect.height - y), 2));
        rippleStartRef.current = Date.now();
        setRipple({ left: x, top: y, size: maxRadius * 2, scale: 0, opacity: 1 });
        timersRef.current.push(
            setTimeout(() => {
                setRipple((r) => (r ? { ...r, scale: 1 } : r));
            }, 16)
        );
    };

    const fadeRipple = () => {
        const elapsed = Date.now() - rippleStartRef.current;
        const remaining = Math.max(0, RIPPLE_DURATION / 2 - elapsed);
        timersRef.current.push(
            setTimeout(() => {
                setRipple((r) => (r ? { ...r, opacity: 0 } : r));
                timersRef.current.push(setTimeout(() => setRipple(null), 200));
            }, remaining)
        );
    };

    const classNames = [
        "tig-button2",
        "reset-button",
        "flex",
        "justify-center",
        "align-center",
        disabled || loading ? "disabled" : "",
        theme ? "theme" : "",
        plain ? "plain" : "",
        !animation ? "activeBg" : "",
        className
    ]
        .filter(Boolean)
        .join(" ");

    return (
        <Button
            className={classNames}
            style={style as any}
            disabled={disabled || loading}
            hoverClass="none"
            hoverStartTime={Number(hoverStartTime)}
            hoverStayTime={Number(hoverStayTime)}
            formType={formType}
            openType={openType}
            appParameter={appParameter}
            hoverStopPropagation={hoverStopPropagation}
            onGetPhoneNumber={onGetPhoneNumber}
            onGetUserInfo={onGetUserInfo}
            onError={onError}
            onOpenSetting={onOpenSetting}
            onLaunchApp={onLaunchApp}
            onAgreePrivacyAuthorization={onAgreePrivacyAuthorization}
            onTouchStart={(event) => {
                if (!animation || disabled || loading || ripple) return;
                createRipple(event);
            }}
            onTouchEnd={() => {
                if (!animation || disabled || loading || !ripple) return;
                fadeRipple();
            }}
            onClick={(event) => {
                if (disabled || loading) return;
                onClick?.(event);
            }}
        >
            {loading ? <View className="tig-button2__spinner" /> : null}
            {children}
            {ripple ? (
                <View
                    className="tig-button2__ripple"
                    style={
                        {
                            left: `${ripple.left}px`,
                            top: `${ripple.top}px`,
                            width: `${ripple.size}px`,
                            height: `${ripple.size}px`,
                            marginLeft: `${-ripple.size / 2}px`,
                            marginTop: `${-ripple.size / 2}px`,
                            transform: `scale(${ripple.scale})`,
                            opacity: ripple.opacity,
                            background: rippleBg
                        } as any
                    }
                />
            ) : null}
        </Button>
    );
}
