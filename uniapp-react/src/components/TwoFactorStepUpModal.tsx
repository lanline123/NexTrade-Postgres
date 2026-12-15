/**
 * 双因素 step-up 二次验证弹窗（原版有 · v6.0.1）。
 * 挂在 App 根部；request 层收到业务码 5010 时经注册表唤起，
 * 收集动态码/备用码后由 request 层换取凭证并重试原请求。
 */
import { useEffect, useRef, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import { t } from "@/utils/i18n";
import { convertInlineRpx } from "@/utils/inlineRpxH5";
import { setStepUpHandler, type TwoFactorCodeType } from "@/utils/twoFactorStepUp";

type Resolver = (value: { code: string; codeType: TwoFactorCodeType } | null) => void;

export default function TwoFactorStepUpModal() {
    const [visible, setVisible] = useState(false);
    const [code, setCode] = useState("");
    const [codeType, setCodeType] = useState<TwoFactorCodeType>("totp");
    const resolver = useRef<Resolver | null>(null);

    useEffect(() => {
        setStepUpHandler(
            () =>
                new Promise((resolve) => {
                    resolver.current = resolve;
                    setCode("");
                    setCodeType("totp");
                    setVisible(true);
                })
        );
        return () => setStepUpHandler(null);
    }, []);

    const finish = (value: { code: string; codeType: TwoFactorCodeType } | null) => {
        setVisible(false);
        setCode("");
        resolver.current?.(value);
        resolver.current = null;
    };

    if (!visible) return null;

    return (
        <View
            style={{
                position: "fixed",
                inset: 0,
                backgroundColor: "rgba(0,0,0,0.45)",
                zIndex: 9999,
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
            }}
        >
            <View style={{ backgroundColor: "#fff", borderRadius: convertInlineRpx("16rpx"), padding: convertInlineRpx("40rpx"), width: "80%" }}>
                <Text style={{ fontSize: convertInlineRpx("32rpx"), fontWeight: "bold" }}>{t("两步验证")}</Text>
                <Text style={{ display: "block", marginTop: convertInlineRpx("16rpx"), color: "#666" }}>
                    {t("该操作需要二次验证，请输入验证器动态码或备用码")}
                </Text>
                <View style={{ display: "flex", gap: convertInlineRpx("32rpx"), marginTop: convertInlineRpx("24rpx") }}>
                    <Text onClick={() => setCodeType("totp")} style={{ color: codeType === "totp" ? "#e4393c" : "#333" }}>
                        {t("动态码")}
                    </Text>
                    <Text onClick={() => setCodeType("backup")} style={{ color: codeType === "backup" ? "#e4393c" : "#333" }}>
                        {t("备用码")}
                    </Text>
                </View>
                <Input
                    value={code}
                    onInput={(e) => setCode(e.detail.value)}
                    placeholder={codeType === "totp" ? t("6 位动态码") : t("备用码（XXXXX-XXXXX）")}
                    maxlength={codeType === "totp" ? 6 : 11}
                    style={{ border: convertInlineRpx("1rpx solid #ddd"), borderRadius: convertInlineRpx("8rpx"), padding: convertInlineRpx("16rpx"), marginTop: convertInlineRpx("24rpx") }}
                />
                <View style={{ display: "flex", gap: convertInlineRpx("24rpx"), marginTop: convertInlineRpx("32rpx") }}>
                    <View
                        onClick={() => finish(null)}
                        style={{ flex: 1, textAlign: "center", padding: convertInlineRpx("20rpx"), border: convertInlineRpx("1rpx solid #ddd"), borderRadius: convertInlineRpx("8rpx") }}
                    >
                        <Text>{t("取消")}</Text>
                    </View>
                    <View
                        onClick={() => {
                            if (!code.trim()) {
                                void Taro.showToast({ title: t("请输入验证码"), icon: "none" });
                                return;
                            }
                            finish({ code: code.trim(), codeType });
                        }}
                        style={{ flex: 1, textAlign: "center", padding: convertInlineRpx("20rpx"), backgroundColor: "#e4393c", borderRadius: convertInlineRpx("8rpx") }}
                    >
                        <Text style={{ color: "#fff" }}>{t("验证")}</Text>
                    </View>
                </View>
            </View>
        </View>
    );
}
