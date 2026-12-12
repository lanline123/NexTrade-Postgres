/**
 * 会员双因素认证绑定页（原版有 · v6.0.1，对应 v6 uniapp 两步验证页）。
 * 状态/绑定（身份确认→扫码→动态码确认→备用码一次性展示）/
 * 重新生成备用码/解绑。密钥与备用码只放内存，离开页面即清空。
 */
import { useCallback, useEffect, useState } from "react";
import { Image, Input, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import TigButton2 from "@/components/tig/tig-button2/TigButton2";
import TigLayout from "@/components/tig/tig-layout/TigLayout";
import {
    disableTwoFactor,
    enableTwoFactor,
    getTwoFactorStatus,
    regenerateBackupCodes,
    sendTwoFactorCode,
    setupTwoFactor,
    type TwoFactorSetup,
    type TwoFactorStatus
} from "@/api/user/twoFactor";
import type { TwoFactorCodeType } from "@/utils/twoFactorStepUp";
import { t } from "@/utils/i18n";
import { usePageGuards } from "@/utils/pageMixin";

const card: React.CSSProperties = {
    backgroundColor: "#fff",
    borderRadius: "12rpx",
    padding: "30rpx",
    margin: "30rpx",
    display: "flex",
    flexDirection: "column",
    gap: "24rpx"
};

const inputStyle: React.CSSProperties = {
    border: "1rpx solid #ddd",
    borderRadius: "8rpx",
    padding: "16rpx"
};

function toastError(error: any, fallback: string) {
    void Taro.showToast({ title: error?.message || error?.msg || t(fallback), icon: "none" });
}

export default function SecurityTwoFactor() {
    usePageGuards();

    const [status, setStatus] = useState<TwoFactorStatus | null>(null);
    const [method, setMethod] = useState<"password" | "mobile" | "email">("password");
    const [password, setPassword] = useState("");
    const [verifyCode, setVerifyCode] = useState("");
    const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
    const [bindCode, setBindCode] = useState("");
    const [showSecret, setShowSecret] = useState(false);
    const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
    const [action, setAction] = useState<"disable" | "regenerate" | null>(null);
    const [actionCode, setActionCode] = useState("");
    const [actionCodeType, setActionCodeType] = useState<TwoFactorCodeType>("totp");
    const [saving, setSaving] = useState(false);

    const reload = useCallback(async () => {
        try {
            setStatus(await getTwoFactorStatus());
        } catch (error) {
            toastError(error, "获取两步验证状态失败");
        }
    }, []);

    useEffect(() => {
        void reload();
    }, [reload]);

    const startSetup = async () => {
        setSaving(true);
        try {
            const result =
                method === "password"
                    ? await setupTwoFactor({ password })
                    : await setupTwoFactor({ channel: method, verifyCode });
            setSetup(result);
            setPassword("");
            setVerifyCode("");
        } catch (error) {
            toastError(error, "获取二维码失败");
        } finally {
            setSaving(false);
        }
    };

    const confirmEnable = async () => {
        if (!setup || !bindCode.trim()) {
            void Taro.showToast({ title: t("请输入 6 位动态码"), icon: "none" });
            return;
        }
        setSaving(true);
        try {
            const codes = await enableTwoFactor(setup.setupToken, bindCode.trim());
            setSetup(null);
            setBindCode("");
            setShowSecret(false);
            setBackupCodes(codes);
            void Taro.showToast({ title: t("两步验证已绑定"), icon: "success" });
            void reload();
        } catch (error) {
            toastError(error, "绑定失败");
        } finally {
            setSaving(false);
        }
    };

    const confirmAction = async () => {
        if (!action || !actionCode.trim()) {
            void Taro.showToast({ title: t("请输入验证码"), icon: "none" });
            return;
        }
        setSaving(true);
        try {
            if (action === "disable") {
                await disableTwoFactor(actionCode.trim(), actionCodeType);
                void Taro.showToast({ title: t("两步验证已关闭"), icon: "success" });
            } else {
                setBackupCodes(await regenerateBackupCodes(actionCode.trim()));
                void Taro.showToast({ title: t("备用码已重新生成，旧备用码失效"), icon: "success" });
            }
            setAction(null);
            setActionCode("");
            void reload();
        } catch (error) {
            toastError(error, "操作失败");
        } finally {
            setSaving(false);
        }
    };

    const methods = status?.identityMethods || ["password"];

    return (
        <TigLayout title={t("两步验证")}>
            <View style={card}>
                {!status ? (
                    <Text>{t("加载中...")}</Text>
                ) : !status.featureEnabled ? (
                    <Text>{t("两步验证未开启")}</Text>
                ) : backupCodes ? (
                    <>
                        <Text style={{ fontWeight: "bold" }}>{t("备用码")}</Text>
                        <Text style={{ color: "#666" }}>
                            {t("备用码仅显示这一次，每个只能使用一次，请妥善保存。")}
                        </Text>
                        <View style={{ display: "flex", flexWrap: "wrap", gap: "16rpx" }}>
                            {backupCodes.map((code) => (
                                <Text
                                    key={code}
                                    style={{
                                        backgroundColor: "#f5f5f5",
                                        borderRadius: "8rpx",
                                        padding: "16rpx",
                                        width: "42%",
                                        textAlign: "center"
                                    }}
                                >
                                    {code}
                                </Text>
                            ))}
                        </View>
                        <TigButton2 onClick={() => setBackupCodes(null)}>{t("我已保存")}</TigButton2>
                    </>
                ) : status.bound ? (
                    <>
                        <Text>
                            {t("已绑定")}（{t("剩余备用码")} {status.backupCodeRemaining} {t("个")}）
                        </Text>
                        {!action ? (
                            <>
                                <TigButton2
                                    onClick={() => {
                                        setAction("regenerate");
                                        setActionCodeType("totp");
                                    }}
                                >
                                    {t("重新生成备用码")}
                                </TigButton2>
                                <TigButton2
                                    onClick={() => {
                                        setAction("disable");
                                        setActionCodeType("totp");
                                    }}
                                >
                                    {t("关闭两步验证")}
                                </TigButton2>
                            </>
                        ) : (
                            <>
                                <Text style={{ fontWeight: "bold" }}>
                                    {action === "disable" ? t("关闭两步验证") : t("重新生成备用码")}
                                </Text>
                                {action === "disable" && (
                                    <View style={{ display: "flex", gap: "32rpx" }}>
                                        <Text
                                            onClick={() => setActionCodeType("totp")}
                                            style={{ color: actionCodeType === "totp" ? "#e4393c" : "#333" }}
                                        >
                                            {t("动态码")}
                                        </Text>
                                        <Text
                                            onClick={() => setActionCodeType("backup")}
                                            style={{ color: actionCodeType === "backup" ? "#e4393c" : "#333" }}
                                        >
                                            {t("备用码")}
                                        </Text>
                                    </View>
                                )}
                                <Input
                                    value={actionCode}
                                    onInput={(e) => setActionCode(e.detail.value)}
                                    placeholder={
                                        actionCodeType === "totp" ? t("6 位动态码") : t("备用码（XXXXX-XXXXX）")
                                    }
                                    maxlength={actionCodeType === "totp" ? 6 : 11}
                                    style={inputStyle}
                                />
                                <TigButton2 onClick={() => void confirmAction()}>
                                    {saving ? t("处理中...") : t("确认")}
                                </TigButton2>
                                <Text onClick={() => setAction(null)} style={{ textAlign: "center", color: "#666" }}>
                                    {t("取消")}
                                </Text>
                            </>
                        )}
                    </>
                ) : !setup ? (
                    <>
                        <Text>{t("绑定前先确认本人身份。")}</Text>
                        <View style={{ display: "flex", gap: "32rpx" }}>
                            {methods.map((item) => (
                                <Text
                                    key={item}
                                    onClick={() => setMethod(item as typeof method)}
                                    style={{ color: method === item ? "#e4393c" : "#333" }}
                                >
                                    {item === "password"
                                        ? t("登录密码")
                                        : item === "mobile"
                                          ? t("手机验证码")
                                          : t("邮箱验证码")}
                                </Text>
                            ))}
                        </View>
                        {method === "password" ? (
                            <Input
                                password
                                value={password}
                                onInput={(e) => setPassword(e.detail.value)}
                                placeholder={t("请输入登录密码")}
                                style={inputStyle}
                            />
                        ) : (
                            <>
                                <Input
                                    value={verifyCode}
                                    onInput={(e) => setVerifyCode(e.detail.value)}
                                    placeholder={t("请输入验证码")}
                                    style={inputStyle}
                                />
                                <Text
                                    style={{ color: "#e4393c" }}
                                    onClick={async () => {
                                        try {
                                            await sendTwoFactorCode(method);
                                            void Taro.showToast({ title: t("验证码已发送"), icon: "success" });
                                        } catch (error) {
                                            toastError(error, "发送失败");
                                        }
                                    }}
                                >
                                    {t("获取验证码")}
                                </Text>
                            </>
                        )}
                        <TigButton2 onClick={() => void startSetup()}>
                            {saving ? t("处理中...") : t("下一步")}
                        </TigButton2>
                    </>
                ) : (
                    <>
                        {setup.qrCode ? (
                            <Image
                                src={setup.qrCode}
                                style={{ width: "440rpx", height: "440rpx", alignSelf: "center" }}
                            />
                        ) : null}
                        <Text style={{ textAlign: "center", color: "#666" }}>
                            {t("使用验证器 App 扫描二维码，然后输入 6 位动态码。")}
                        </Text>
                        {showSecret ? (
                            <Text style={{ wordBreak: "break-all", textAlign: "center" }}>{setup.secret}</Text>
                        ) : (
                            <Text
                                onClick={() => setShowSecret(true)}
                                style={{ textAlign: "center", color: "#e4393c" }}
                            >
                                {t("无法扫码？手动输入密钥")}
                            </Text>
                        )}
                        <Input
                            value={bindCode}
                            onInput={(e) => setBindCode(e.detail.value)}
                            placeholder={t("6 位动态码")}
                            maxlength={6}
                            style={inputStyle}
                        />
                        <TigButton2 onClick={() => void confirmEnable()}>
                            {saving ? t("处理中...") : t("确认绑定")}
                        </TigButton2>
                    </>
                )}
            </View>
        </TigLayout>
    );
}
