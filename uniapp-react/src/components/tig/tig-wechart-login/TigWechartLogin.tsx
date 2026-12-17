import { useEffect, useState } from "react";
import { View, Text, Button } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { convertInlineRpx } from "@/utils/inlineRpxH5";

import TigPopup from "@/components/tig/tig-popup/TigPopup";

import { getOauthInfo, getOauthUrl, getQuickLoginSetting, getWechartMobile, setMiniProgramOpenid } from "@/api/login/login";
import { currentMiniAppId } from "@/store/miniShop";
import { useUserStore } from "@/store/user";
import { useConfigStore } from "@/store/config";
import TigCheckbox from "@/components/tig/tig-checkbox/TigCheckbox";
import { useWholesaleStore } from "@/store/wholesale";
import { currFullPath } from "@/utils";
import { loginReturnUrl } from "@/utils/loginReturn";
import { t } from "@/utils/i18n";

import "./TigWechartLogin.scss";

interface Props {
    /** 原 @login-success 事件（TigLayout 透传页面的 onLoginSuccess） */
    onLoginSuccess?: () => void;
}

/**
 * H5 微信授权登录弹层（自旧 components/tig/tig-wechart-login/tig-wechart-login.vue 移植）
 * - 展示条件：userStore.authType 非空（handleLogin 等入口 setAuthType("wechatLogin") 触发）
 * - H5：微信授权跳转（getOauthUrl → window.location.href）+ 回调 code 换登录态
 * - 小程序：手机号快捷登录（open-type=getPhoneNumber）
 * - 原 tig-popup v-model:show :z-index="10080" → NutUI Popup（层级需高于商品规格等业务弹窗）
 */
export default function TigWechartLogin({ onLoginSuccess }: Props) {
    const userStore = useUserStore();
    const configStore = useConfigStore();

    const isWechatH5 = configStore.XClientType === "wechat";

    // 微信 H5 其他登录方式开关（旧 configStore.wechatH5Mobile/PasswordLoginEnabled，
    // 默认 0、后台开启才为 1）：非微信 H5 恒显示；微信 H5 按快捷登录设置拉取
    const [wechatLoginFlags, setWechatLoginFlags] = useState({ mobile: 0, password: 0 });
    useEffect(() => {
        if (!isWechatH5) return;
        let alive = true;
        getQuickLoginSetting()
            .then((res: any) => {
                if (!alive || !res) return;
                setWechatLoginFlags({
                    mobile: Number(res.wechatH5MobileLoginEnabled ?? res.wechatH5MobileLogin) === 1 ? 1 : 0,
                    password: Number(res.wechatH5PasswordLoginEnabled ?? res.wechatH5PasswordLogin) === 1 ? 1 : 0
                });
            })
            .catch(() => {});
        return () => {
            alive = false;
        };
    }, [isWechatH5]);
    const showMobileLogin = !isWechatH5 || wechatLoginFlags.mobile === 1;
    const showPasswordLogin = !isWechatH5 || wechatLoginFlags.password === 1;
    const showOtherLogin = showMobileLogin || showPasswordLogin;

    // 原 computed show：get 读 userStore.authType，set 关闭即清空 authType（NutUI onClose 回调承接 set/close）
    const show = !!userStore.authType;

    const [isChecked, setIsChecked] = useState(false);
    const [loginLoading, setLoginLoading] = useState(false);

    const showAgreement = () => {
        userStore.setAuthType(""); // 关闭弹窗
        Taro.navigateTo({
            url: "/pages/login/mallAgreement?articleSn=fwxy&from=loginPopup"
        });
    };

    const mobileLogin = () => {
        if (!isChecked) {
            return Taro.showToast({
                title: t("请先同意用户协议"),
                duration: 1500,
                icon: "none"
            });
        }
    };

    //微信授权登录
    const wechatLogin = async () => {
        // const result = await getOauthUrl({ url: location.origin + location.pathname });
        const returnUrl = loginReturnUrl(currFullPath());
        if (returnUrl) Taro.setStorageSync("URL", returnUrl);
        const result = await getOauthUrl({ url: window.location.origin + window.location.pathname + window.location.search });
        window.location.href = result.url;
    };

    //获取用户信息
    const getWechatInfo = async (code: string) => {
        try {
            const result = await getOauthInfo({ code: code });
            if (result.type == 1 && result.needTwoFactor && result.twoFactorTicket) {
                // 已绑定 TOTP：只回挑战，暂存 ticket 跳登录页完成验证。
                Taro.setStorageSync("pendingTwoFactorTicket", result.twoFactorTicket);
                useUserStore.getState().setAuthType("");
                Taro.navigateTo({ url: "/pages/login/index" });
                return;
            }
            if (result.type == 1) {
                // 已注册过，直接登录
                useUserStore.getState().setToken(result.token);
                await useUserStore.getState().getUserInfo();
                // 登录后强制刷新批发身份，避免沿用启动时未登录态缓存
                void useWholesaleStore.getState().loadIdentity(true);
                Taro.removeStorageSync("URL");
                onLoginSuccess?.();
                useUserStore.getState().setAuthType("");
                return;
            }
            if (result.type == 2) {
                // 需要绑定手机号：存 openData 并跳转绑定页（是否需要绑定由后端判断）
                Taro.setStorageSync("openData", result.openData);
                Taro.navigateTo({
                    url: "/pages/user/bindMobilePhone/index"
                });
                return;
            }
        } catch (error: any) {
            Taro.showToast({
                title: error?.message || t("微信授权失败，请重试"),
                duration: 1500,
                icon: "none"
            });
        }
    };

    const handleLink = (type: string) => {
        userStore.setAuthType("");
        Taro.navigateTo({
            url: `/pages/login/index?loginType=${type}&url=${encodeURIComponent(loginReturnUrl(currFullPath()))}`
        });
    };

    const getPhoneNumber = async (e: any) => {
        try {
            const bindSalesmanId = Taro.getStorageSync("bindSalesmanId");
            // 店铺小程序带自身 appId：服务端按绑定 Secret 解密手机号
            const result = await getWechartMobile({
                code: e.detail.code,
                salesmanId: bindSalesmanId || undefined,
                appId: currentMiniAppId() || undefined
            });
            // 与 H5 注册页一致：登录成功后清除邀请人，避免后续换号注册时重复归属
            Taro.removeStorageSync("bindSalesmanId");
            useUserStore.getState().setToken(result);
            useUserStore.getState().getUserInfo();
            void useWholesaleStore.getState().loadIdentity(true);
            onLoginSuccess?.();
            useUserStore.getState().setAuthType("");
            if (process.env.TARO_ENV === "weapp") {
                // 原 #ifdef MP-WEIXIN
                updateUserOpenId();
            }
        } catch (error: any) {
            console.error(error);
            Taro.showToast({
                title: error.message,
                icon: "none"
            });
            useUserStore.getState().setAuthType("");
        }
    };

    const updateUserOpenId = async () => {
        Taro.login({
            success: async (res: any) => {
                await setMiniProgramOpenid({
                    code: res.code,
                    // 店铺小程序带自身 appId：openid 按 appid 分键落库
                    appId: currentMiniAppId() || undefined
                });
            },
            fail: (err: any) => {
                console.log(err);
            }
        });
    };

    const close = () => {
        userStore.setAuthType("");
    };

    const getUlParams = (url: string) => {
        const params: Record<string, string> = {};
        const urlParams = url.split("?")[1];
        if (urlParams) {
            urlParams.split("&").forEach((item: string) => {
                const [key, value] = item.split("=");
                params[key] = value;
            });
        }
        return params;
    };

    // 对应旧 onShow：微信 H5 场景检测授权回调 code 并换取登录态
    useDidShow(() => {
        if (configStore.XClientType === "wechat" && !Taro.getStorageSync("token")) {
            const params = getUlParams(window.location.href);
            if (params.code && params.code.length > 12) {
                //授权
                getWechatInfo(params.code);
            }
        }
    });

    return (
        <TigPopup visible={show} zIndex={10080} position="bottom" round closeable onClose={close}>
            {show && (
                <View className="wechart-login-content" style={!showOtherLogin ? { minHeight: "19vh" } : {}}>
                    <View className="wechart-login-box">
                        {process.env.TARO_ENV === "weapp" ? (
                            // 原 #ifdef MP-WEIXIN
                            isChecked ? (
                                <Button
                                    className="wechart-btn"
                                    openType="getPhoneNumber"
                                    onGetPhoneNumber={getPhoneNumber}
                                    style={{ borderRadius: convertInlineRpx("20rpx"), height: convertInlineRpx("95rpx"), width: "100%" }}
                                >
                                    {t("手机号快捷登入")}
                                </Button>
                            ) : (
                                <View className="wechart-btn" style={{ borderRadius: convertInlineRpx("20rpx"), height: convertInlineRpx("95rpx") }} onClick={mobileLogin}>
                                    {t("手机号快捷登入")}
                                </View>
                            )
                        ) : // 原 #ifndef MP-WEIXIN
                        isChecked ? (
                            <View
                                className="wechart-btn"
                                style={{ borderRadius: convertInlineRpx("20rpx"), height: convertInlineRpx("95rpx") }}
                                onClick={() => {
                                    if (loginLoading) return;
                                    setLoginLoading(true);
                                    void wechatLogin().finally(() => setLoginLoading(false));
                                }}
                            >
                                {t("微信授权")}
                            </View>
                        ) : (
                            <View className="wechart-btn" style={{ borderRadius: convertInlineRpx("20rpx"), height: convertInlineRpx("95rpx") }} onClick={mobileLogin}>
                                {t("微信授权")}
                            </View>
                        )}

                        <View className="rule-text">
                            <TigCheckbox checked={isChecked} onUpdateChecked={() => setIsChecked(!isChecked)} />
                            <View className="rule-xieyi">
                                <Text onClick={() => setIsChecked(!isChecked)}>{t("登录即为同意")}</Text>
                                <Text className="special-color" onClick={showAgreement}>
                                    {t("《商城用户服务协议》")}
                                </Text>
                            </View>
                        </View>

                        {showOtherLogin && (
                            <View className={`other-login${showMobileLogin && showPasswordLogin ? " has-both-logins" : ""}`}>
                                {showMobileLogin && (
                                    <View className="mobile-login" onClick={() => handleLink("mobile")}>
                                        {t("手机登录")}
                                    </View>
                                )}
                                {showPasswordLogin && (
                                    <View className="account-login" onClick={() => handleLink("password")}>
                                        {t("账号登录")}
                                    </View>
                                )}
                            </View>
                        )}
                    </View>
                </View>
            )}
        </TigPopup>
    );
}
