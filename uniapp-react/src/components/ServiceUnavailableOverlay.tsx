/**
 * 服务不可用整页提示（我方新增）。挂在 App 根部；请求层判定接口不可达
 * （网络失败 / 502 / 503 / 504 / 超时）时整页覆盖提示，不依赖接口数据。
 * 10 秒倒计时自动重试探测，恢复后刷新页面回正常；也可立即重试。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Image, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import { baseUrl } from "@/utils/requestBaseUrl";
import {
    clearServiceUnavailable,
    isServiceUnavailableVisible,
    subscribeServiceUnavailable
} from "@/utils/serviceUnavailable";

import "./ServiceUnavailableOverlay.scss";

const RETRY_SECONDS = 10;

/** 内联 SVG 图标（信号中断），不用 emoji、不依赖外部资源。 */
const ICON_SRC =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" stroke="#3d5efe" stroke-width="3.5" stroke-linecap="round">` +
            `<path d="M10 26a34 34 0 0 1 14-8.6"/><path d="M54 26a34 34 0 0 0-14-8.6"/>` +
            `<path d="M17.5 35a23 23 0 0 1 8-5.2"/><path d="M46.5 35a23 23 0 0 0-8-5.2"/>` +
            `<circle cx="32" cy="45" r="2.6" fill="#3d5efe" stroke="none"/>` +
            `<path d="M14 14l36 36" stroke="#f5a623"/></svg>`
    );

/** 探测接口是否恢复：拿到业务 JSON（任意 code，含 401）即视为已恢复。 */
function probeRecovered(): Promise<boolean> {
    return new Promise((resolve) => {
        Taro.request({
            url: `${baseUrl}/api/common/config/base`,
            method: "GET",
            timeout: 8000,
            success: (res) => {
                const body: any = res.data;
                resolve(
                    res.statusCode >= 200 &&
                        res.statusCode < 500 &&
                        body !== null &&
                        typeof body === "object" &&
                        typeof body.code === "number"
                );
            },
            fail: () => resolve(false)
        });
    });
}

export default function ServiceUnavailableOverlay() {
    const [visible, setVisible] = useState(isServiceUnavailableVisible());
    const [countdown, setCountdown] = useState(RETRY_SECONDS);
    const [checking, setChecking] = useState(false);
    const checkingRef = useRef(false);

    useEffect(() => subscribeServiceUnavailable(setVisible), []);

    const retry = useCallback(async () => {
        if (checkingRef.current) return;
        checkingRef.current = true;
        setChecking(true);
        const recovered = await probeRecovered();
        checkingRef.current = false;
        setChecking(false);
        if (recovered) {
            clearServiceUnavailable();
            if (process.env.TARO_ENV === "h5") {
                window.location.reload();
            }
        } else {
            setCountdown(RETRY_SECONDS);
        }
    }, []);

    useEffect(() => {
        if (!visible) return;
        setCountdown(RETRY_SECONDS);
        const timer = setInterval(() => {
            setCountdown((prev) => {
                if (prev <= 1) {
                    void retry();
                    return RETRY_SECONDS;
                }
                return prev - 1;
            });
        }, 1000);
        return () => clearInterval(timer);
    }, [visible, retry]);

    if (!visible) return null;

    return (
        <View className="service-unavailable">
            <View className="service-unavailable__glow service-unavailable__glow--one" />
            <View className="service-unavailable__glow service-unavailable__glow--two" />
            <View className="service-unavailable__card">
                <View className="service-unavailable__icon">
                    <Image className="service-unavailable__icon-img" src={ICON_SRC} />
                </View>
                <Text className="service-unavailable__title">服务暂时不可用</Text>
                <Text className="service-unavailable__subtitle">
                    服务正在恢复中，请稍后再试
                </Text>
                <View className="service-unavailable__status">
                    <View className="service-unavailable__dot" />
                    <Text>
                        {checking ? "正在重新连接…" : `${countdown} 秒后自动重试`}
                    </Text>
                </View>
                <Button
                    className={
                        "service-unavailable__button" +
                        (checking ? " service-unavailable__button--disabled" : "")
                    }
                    disabled={checking}
                    onClick={() => void retry()}
                >
                    立即重试
                </Button>
            </View>
        </View>
    );
}
