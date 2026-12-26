import { useCallback, useEffect, useRef, useState } from "react";
import { CoverView, Image, Video, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { chooseSplash, type SplashConfig, type SplashItem } from "../../../../shared/splash-ad/model";
import { useConfigStore } from "@/store/config";
import { useUserStore } from "@/store/user";
import { splashFrequency } from "./frequency";
import { redirect } from "@/utils";
import { imageFormat, urlFormat } from "@/utils/format";
import { t } from "@/utils/i18n";
import "./index.scss";

const historyKey = "splash:lastShown";
let lastShown = "";

function selectAd(config: SplashConfig) {
    try { lastShown = Taro.getStorageSync(historyKey) || lastShown; } catch { /* storage unavailable */ }
    return chooseSplash(config, lastShown);
}

// 链接抽屉的基础页面存的是 PC 路径，旧装修还可能使用无前导斜线的键。
const mobileRoutes: Record<string, string> = {
    "/": "/pages/index/index",
    "/member": "/pages/member/index",
    "/member/order/list": "/pages/user/order/list",
    "/member/wallet": "/pages/user/account/index",
    "/member/coupon/list": "/pages/coupon/index?type=2",
    "/member/point": "/pages/user/point/detail",
    "/member/collect": "/pages/user/collectProduct/index",
    "/member/address": "/pages/address/list",
    "/member/browsingHistory/list": "/pages/user/historyProduct/index",
    "/cart": "/pages/cart/index",
    "/shop": "/pages/shop/list",
    "/service": "/pages/im/index"
};

function destination(ad?: SplashItem): string {
    if (!ad?.redirectType) return "";
    const link = ad.redirectUrl;
    try {
        const path = link.path || "custom";
        const value = link.appLink || link.link || "";
        if (path === "base" && mobileRoutes[value]) return mobileRoutes[value];
        const url = urlFormat({ ...link, path, appLink: value, data: link.data ?? { id: link.id } })?.trim();
        if (!url || /^(?!https?:)[a-z][a-z\d+.-]*:/i.test(url)) return "";
        return mobileRoutes[url] || (url.startsWith("pages/") ? "/" + url : url);
    } catch {
        return "";
    }
}

interface Props {
    config: SplashConfig;
    onClose: () => void;
}

export default function SplashAd({ config, onClose }: Props) {
    const [frequency] = useState(() => {
        const { token, userInfo } = useUserStore.getState();
        return splashFrequency(config.h5IntervalHours, token ? userInfo?.userId : undefined);
    });
    const [blocked] = useState(() => frequency?.blocked());
    if (blocked) return null;
    return <SplashMedia config={config} onClose={onClose} onShown={frequency?.record} />;
}

function SplashMedia({ config, onClose, onShown }: Props & { onShown?: () => void }) {
    const counted = useRef(false);
    const [ad, setAd] = useState(() => selectAd(config));
    const [ready, setReady] = useState(false);
    const [logoFailed, setLogoFailed] = useState(false);
    const [seconds, setSeconds] = useState(config.maxWaitTime);
    const closed = useRef(false);
    const closeRef = useRef(onClose);
    closeRef.current = onClose;
    useConfigStore(s => s.storageUrl);
    const shopLogo = useConfigStore(s => s.baseInfo.shopLogo);
    const shopTitle = useConfigStore(s => s.baseInfo.shopTitle);
    const source = ad?.url || config.defaultImg;
    const logo = config.logoUrl || shopLogo;
    const url = destination(ad);
    const video = ad?.type === "video";
    const weapp = process.env.TARO_ENV === "weapp";
    const close = useCallback(() => {
        if (closed.current) return;
        closed.current = true;
        closeRef.current();
    }, []);

    const failed = useCallback(() => {
        if (!closed.current && ad && config.defaultImg && config.defaultImg !== ad.url) {
            setAd(undefined);
            setReady(false);
        } else close();
    }, [ad, config.defaultImg, close]);

    useEffect(() => {
        if (!source) { close(); return; }
        if (!ready) {
            const watchdog = setTimeout(failed, 3000);
            return () => clearTimeout(watchdog);
        }
        if (!counted.current) {
            counted.current = true;
            onShown?.();
        }
        if (ad) {
            lastShown = ad.url;
            try { Taro.setStorageSync(historyKey, ad.url); } catch { /* keep in memory */ }
        }
        const end = Date.now() + config.maxWaitTime * 1000;
        setSeconds(config.maxWaitTime);
        const timer = setInterval(() => {
            const left = Math.ceil((end - Date.now()) / 1000);
            if (left <= 0) close();
            else setSeconds(left);
        }, 250);
        return () => clearInterval(timer);
    }, [ad, ready, source, config.maxWaitTime, close, failed, onShown]);

    const open = () => {
        if (!ready || !url || closed.current) return;
        close();
        if (url === "/pages/index/index") return;
        if (/^https?:\/\//i.test(url)) {
            if (process.env.TARO_ENV === "h5") window.location.assign(url);
            else redirect({ url: "/pages/webviewPage/index?url=" + encodeURIComponent(url) });
        } else redirect({ url });
    };

    if (!source) return null;
    const skipClass = "splash-skip" + (weapp ? " splash-skip--mini" : "");
    const cta = ready && ad?.showButton && url;
    const label = ad?.buttonText || t("立即查看");
    const skip = t("跳过") + (ready ? " " + seconds : "");
    // 订阅存储域名，冷启动时相对路径也能随商城配置刷新。
    const media = imageFormat(source);
    return (
        <View className="splash-screen" catchMove onTouchMove={e => e.preventDefault?.()}>
            <View className="splash-stage">
                {video ? (
                    <Video key={media} className="splash-media" src={media} objectFit="cover" autoplay muted
                        controls={false} showCenterPlayBtn={false} showPlayBtn={false} showFullscreenBtn={false}
                        enableProgressGesture={false} onPlay={() => setReady(true)} onLoadedMetaData={() => weapp && setReady(true)}
                        onEnded={close} onError={failed} onClick={open}>
                        {weapp && <CoverView className={skipClass} onClick={e => { e.stopPropagation(); close(); }}>{skip}</CoverView>}
                        {weapp && cta && <CoverView className="splash-go" onClick={e => { e.stopPropagation(); open(); }}>
                            {label}<CoverView className="splash-arrow">GO›</CoverView>
                        </CoverView>}
                    </Video>
                ) : (
                    <Image key={source} className="splash-media" src={media} mode={ad ? "aspectFill" : "aspectFit"}
                        onLoad={() => setReady(true)} onError={failed} onClick={open} />
                )}
                {!(weapp && video) && <>
                    <View className={skipClass} onClick={close}>{skip}</View>
                    {cta && <View className="splash-go" onClick={open}>{label}<View className="splash-arrow">GO›</View></View>}
                </>}
            </View>
            {ad && (logo && !logoFailed || shopTitle) && (
                <View className="splash-brand">
                    {logo && !logoFailed
                        ? <Image className="splash-logo" src={imageFormat(logo)} mode="aspectFit" onError={() => setLogoFailed(true)} />
                        : <View className="splash-name">{shopTitle}</View>}
                </View>
            )}
        </View>
    );
}
