import { useEffect, useRef, useState } from "react";
import { Input, View } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";

import TigButton2 from "@/components/tig/tig-button2/TigButton2";
import TigLayout from "@/components/tig/tig-layout/TigLayout";
import TigMobileAreacode from "@/components/tig/tig-mobile-areacode/TigMobileAreacode";
import VerificationCode from "@/components/verificationCode/VerificationCode";
import { mobileMobile, mobileValidate, sendMobileCodeByMobileMobile, sendMobileCodeByMobileValidate } from "@/api/user/security";
import { useConfigStore } from "@/store/config";
import { isOverseas, redirect } from "@/utils";
import { t } from "@/utils/i18n";
import { usePageGuards } from "@/utils/pageMixin";

import "./phone.scss";
import "../../../styles/um-shared.scss";

/**
 * 手机号绑定/换绑页（自旧 pages/user/security/phone.vue 逐行移植）
 * - 已绑定：验证原手机号短信验证码，跳转换绑新手机
 * - 未绑定：直接输入新手机号并验证绑定
 */
export default function SecurityPhone() {
    usePageGuards();

    const router = useRouter();
    const isOpenMobileAreaCode = useConfigStore((s) => s.isOpenMobileAreaCode);

    const [mobileCode, setMobileCode] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [mobile, setMobile] = useState("");
    const [mobileAreaCode, setMobileAreaCode] = useState("86");
    const [verifyToken, setVerifyToken] = useState("");
    const [isChecked] = useState(true);
    const [hasMobile, setHasMobile] = useState(false);
    const loadedRef = useRef(false);

    useEffect(() => {
        if (loadedRef.current) return;
        loadedRef.current = true;
        const mobileParam = router.params?.mobile;
        if (mobileParam) {
            setHasMobile(true);
            setMobile(mobileParam);
        } else {
            setHasMobile(false);
        }
        // 仅挂载执行一次（对应旧 onLoad）
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const isRegisterDisabled = !mobileCode || !verifyToken;

    const mobileForRequest = !hasMobile && isOverseas() && isOpenMobileAreaCode ? mobileAreaCode + mobile : mobile;

    const mobileErrorCallback = (msg: string) => {
        Taro.showToast({
            title: msg,
            duration: 1500,
            icon: "none"
        });
    };

    const onNext = async () => {
        if (submitting) return;
        setSubmitting(true);
        try {
            let temp = {
                mobile: mobile,
                code: mobileCode
            };
            if (hasMobile) {
                await mobileValidate({ code: mobileCode });
                redirect({
                    url: "/pages/user/security/newPhone"
                });
            } else {
                await mobileMobile({ ...temp, mobile: mobileForRequest });
                Taro.showToast({
                    title: t("绑定成功"),
                    icon: "success"
                });
                redirect({
                    url: "/pages/member/index"
                });
            }
        } catch (error: any) {
            Taro.showToast({
                title: error.message,
                icon: "none"
            });
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <TigLayout title={t("账户安全")}>
            <View className="user-security-phone-profile-edit-main">
                <View style={{ padding: "12px 14px", margin: "12px 0", fontSize: "13px", lineHeight: 1.65, textAlign: "left", color: "#315475", background: "#eff6ff", borderRadius: "10px" }}>
                    <View style={{ fontWeight: 600 }}>{t("账号合并说明")}</View>
                    {t("手机号、邮箱和用户名绑定在同一账号下时，共用订单、余额和积分。不同账号不会自动合并，联系方式已占用时，请登录原账号。")}
                </View>
                <View className="profile-edit-content">
                    {hasMobile ? (
                        <View className="item">
                            <View className="user-security-phone-title">
                                <View>{t("请输入")}</View>
                                <View className="info">{mobile.replace(/(\d{2})\d*(\d{4})$/, "$1*****$2")}</View>
                                <View>{t("收到的短信验证码")}</View>
                            </View>
                        </View>
                    ) : (
                        <>
                            <View className="item">
                                <View className="user-security-phone-title">
                                    <View>{t("您还未绑定手机号，请输入手机号绑定")}</View>
                                </View>
                            </View>
                            <View className="item special-item user-security-phone-line">
                                <View className="mobile-input-wrap">
                                    {isOverseas() && isOpenMobileAreaCode === 1 && (
                                        <TigMobileAreacode value={mobileAreaCode} onChange={setMobileAreaCode} />
                                    )}
                                    <Input
                                        value={mobile}
                                        focus={!hasMobile}
                                        className="item-input"
                                        placeholder={t("请输入手机号")}
                                        onInput={(e) => setMobile(e.detail.value)}
                                    />
                                </View>
                            </View>
                        </>
                    )}

                    <View className="flex align-center">
                        <View className="item user-security-phone-line">
                            <Input
                                value={mobileCode}
                                focus={hasMobile}
                                placeholder={t("手机短信验证码")}
                                onInput={(e) => setMobileCode(e.detail.value)}
                            />
                        </View>
                        {hasMobile ? (
                            <VerificationCode
                                isChecked={isChecked}
                                verifyTokenData={verifyToken}
                                mobile={mobileForRequest}
                                requestApi={sendMobileCodeByMobileValidate}
                                needMobile={false}
                                onVerifyTokenDataChange={setVerifyToken}
                                onMobileErrorCallback={mobileErrorCallback}
                            />
                        ) : (
                            <VerificationCode
                                isChecked={isChecked}
                                verifyTokenData={verifyToken}
                                mobile={mobileForRequest}
                                requestApi={sendMobileCodeByMobileMobile}
                                onVerifyTokenDataChange={setVerifyToken}
                                onMobileErrorCallback={mobileErrorCallback}
                            />
                        )}
                    </View>

                    <View className="item um-h60" >
                        <TigButton2 theme className="next" loading={submitting} disabled={isRegisterDisabled || submitting} onClick={onNext}>
                            {t("下一步")}
                        </TigButton2>
                    </View>
                </View>

                <View className="profile-edit-content">
                    <View className="btn-item">
                        <View className="user-security-phone-title">
                            <View className="big-title">{t("为什么要进行身份验证")}？</View>
                        </View>
                        <View className="info">1. {t("为保障您的账户信息安全，在变更账户中的重要信息时需要进行身份验证，感谢您的理解和支持")}。</View>
                        <View className="info">2. {t("验证身份遇到问题？您可以通知我们的客服，我们将尽快联系您")}。</View>
                    </View>
                </View>
            </View>
        </TigLayout>
    );
}