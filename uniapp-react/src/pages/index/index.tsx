import { useEffect, useRef, useState } from "react";
import { View } from "@tarojs/components";
import Taro, {
    useDidShow,
    usePullDownRefresh,
    useReachBottom,
    useRouter,
    useShareAppMessage,
    useShareTimeline,
    useUnload
} from "@tarojs/taro";

import DecorateModules from "@/pages/customPage/components/DecorateModules";
import ChannelBar, { normalizeChannel } from "@/pages/index/src/ChannelBar";
import PreviewTip from "@/pages/index/src/previewTip";
import { splashEnabled } from "@/components/SplashAd/platform";
import SplashAd from "@/components/SplashAd";
import { splashConfig, type SplashConfig } from "../../../../shared/splash-ad/model";
import EmptyBox from "@/components/empty-box/EmptyBox";
import LoadingBox from "@/components/loading-box";
import TigLoadingPage from "@/components/tig/tig-loadingpage";
import Masonry from "@/components/masonry/Masonry";
import MainHeader from "@/components/mainHeader";
import { HeaderLangEntryContext, showHeaderLangIcon } from "@/components/mainHeader/langEntry";
import TigLayout from "@/components/tig/tig-layout/TigLayout";
import { getSplashAd, getCateProduct } from "@/api/home/home";
import type { GetProductFilterResult } from "@/types/home/home";
import { usecatnavStore } from "@/store/catnav";
import { useConfigStore } from "@/store/config";
import { useCurrencyStore } from "@/store/currency";
import { useI18nStore } from "@/store/i18n";
import { useMiniShopStore } from "@/store/miniShop";
import { useThemeStore } from "@/store/theme";
import { channelBarEdge, channelBarEnd, normalizeGradientAngle, solidColor } from "@/utils/channelColor";
import { isOverseas, isDesktopBrowser, parseQueryString } from "@/utils";
import { setPageMeta } from "@/utils/seo";
import { handleDecorateLoadError } from "@/utils/handleDecorateLoadError";
import { usePageGuards } from "@/utils/pageMixin";
import checkAppUpdate from "@/utils/checkAppUpdate";
import { useScrollTop, useProductStyle } from "@/hooks";

import "./index.scss";

/**
 * 商城首页（自旧 pages/index/index.vue 1766 行移植：template 41 + script 303 + scss 1420）
 * - 开屏广告（SplashAd）→ 装修模块渲染 → catNav 分类商品瀑布流
 * - 外贸风皮肤（isOverseas）下顶置 mainHeader + 占位块
 * - 支持 previewId 预览；H5 端命中 bindDecorateId 时跳 PC 对应活动页
 *
 * 未平移项（均为旧代码中的死逻辑或无对应机制）：
 * - 旧 `showCatNav` ref 只被赋值、模板无消费，不迁；
 * - 旧 `bottomLoading` 仅服务于 `!bottomLoading && commodityList.length === 0` 空态分支，
 *   而该分支外层已限定 `commodityList.length > 0`，条件恒假，不迁；
 * - 旧 onShow 末尾 `uni.hideTabBar()` 面向原生 tabBar，Phase 1 不声明（MIGRATION §3.4），跳过；
 * - 旧 `#ifdef APP-PLUS` 的 checkAppUpdate 已随 H5 壳定案接线（utils/checkAppUpdate，壳桥读版本）。
 */
export default function Index() {
    usePageGuards();
    const router = useRouter();

    // 店铺独立绑定小程序：店铺模式下平台首页不落地，解析一完成即转到
    // 本店店铺页作首页（平台小程序 resolved 后 mode=platform，不触发）
    const miniShopResolved = useMiniShopStore((s) => s.resolved);
    const miniShopMode = useMiniShopStore((s) => s.mode);
    const miniShopId = useMiniShopStore((s) => s.shopId);
    useEffect(() => {
        if (miniShopResolved && miniShopMode === "shop" && miniShopId > 0) {
            Taro.redirectTo({ url: `/pages/shop/index?shopId=${miniShopId}` });
        }
    }, [miniShopResolved, miniShopMode, miniShopId]);
    const { scrollTop } = useScrollTop();
    const resetCatnav = usecatnavStore((s) => s.reset);
    const previewId = useConfigStore((s) => s.previewId);
    const pageModules = useConfigStore((s) => s.pageModules);
    const commonHeaderHeight = useConfigStore((s) => s.commonHeaderHeight);

    const [loading, setLoading] = useState(false);
    /** 首屏装修数据加载失败（区别于「无数据」）：渲染错误态+重试，不再白屏 */
    const [loadError, setLoadError] = useState(false);
    /** 分类商品流加载中/已到底（此前切换分类与触底全程无任何指示） */
    const [cateLoading, setCateLoading] = useState(false);
    const [cateFinished, setCateFinished] = useState(false);
    const [modulesData, setModulesData] = useState<any[]>([]);
    const [refreshVersion, setRefreshVersion] = useState(0);
    /** 配送频道模块【原版有·v6.0.1 分频道】与当前频道（first=0 记上次看的） */
    const [deliveryModulesData, setDeliveryModulesData] = useState<any[]>([]);
    const [activeChannel, setActiveChannel] = useState<"mall" | "delivery">("mall");
    const [pageModulesData, setPageModulesData] = useState<any>({});
    const [currentCategoryId, setCurrentCategoryId] = useState(0);
    const [commodityList, setCommodityList] = useState<GetProductFilterResult[]>([]);
    const { styleMap } = useProductStyle(commodityList);

    const [splash, setSplash] = useState<SplashConfig | null>(null);

    /** 外贸风皮肤开关：跨境构建 true；纯 o2o 构建下分支隐藏 */
    const isOverseasSkin = isOverseas();
    // 顶部语言入口占位信号【原版有·v5.8.67】：与 MainHeader 同一判定函数，保证
    // 图标显隐与模块去重信号同帧一致（列表到达前计数 0，两边同时不显）
    const langCount = useI18nStore((s) => s.langList.length);
    const currencyCount = useCurrencyStore((s) => s.currencyList.length);
    const hasHeaderLangEntry = showHeaderLangIcon({
        showLang: true,
        overseas: isOverseasSkin,
        langCount,
        currencyCount
    });

    const pageRef = useRef(1);
    const loadendRef = useRef(false);
    const loadingRef = useRef(false);
    const currentCategoryIdRef = useRef(0);

    const getProductList = async () => {
        setCateLoading(true);
        try {
            const result = await getCateProduct({ categoryId: currentCategoryIdRef.current, page: pageRef.current });
            if (result.records && result.records.length > 0) {
                setCommodityList((prev) => [...prev, ...result.records]);
                loadendRef.current = false;
                setCateFinished(false);
            } else {
                loadendRef.current = true;
                setCateFinished(true);
            }
        } catch (error) {
            console.error(error);
        } finally {
            setCateLoading(false);
        }
    };

    const loadGoodsList = (categoryId: number) => {
        currentCategoryIdRef.current = categoryId;
        setCurrentCategoryId(categoryId);
        if (categoryId === 0) return;
        pageRef.current = 1;
        loadendRef.current = false;
        setCateFinished(false);
        setCommodityList([]);
        void getProductList();
    };

    // H5 端 PC 跳转：装修页绑定 PC 活动页且为桌面浏览器时直接跳 PC
    const handlerToPc = (id: number) => {
        if (process.env.TARO_ENV !== "h5") return;
        try {
            if (window.self !== window.top) return;
        } catch {
            return;
        }
        if (isDesktopBrowser() && process.env.NODE_ENV !== "development") {
            const configStore = useConfigStore.getState();
            const url = `${configStore.baseInfo.pcDomain ? configStore.baseInfo.pcDomain : window.location.origin}/activity?id=${id}`;
            window.location.replace(url);
        }
    };

    // 仅在进入首页时请求一次。装修预览和店铺独立小程序不展示平台开屏。
    const allowSplash = !(previewId > 0 || Number(router.params?.previewId) > 0) &&
        (process.env.TARO_ENV !== "weapp" || (miniShopResolved && miniShopMode !== "shop"));
    useEffect(() => {
        if (!allowSplash) return;
        let active = true;
        const timeout = setTimeout(() => { active = false; }, 3000);
        void getSplashAd().then(raw => {
            if (!active) return;
            const config = splashConfig(raw);
            if (splashEnabled(config) && (config.defaultImg || config.ads.some(ad => ad.enabled && ad.url))) setSplash(config);
        }).catch(error => console.error("获取开屏广告失败:", error))
          .finally(() => clearTimeout(timeout));
        return () => { active = false; clearTimeout(timeout); };
    }, [allowSplash]);

    // 分频道首页频道上下文（同 Java pages/index/index.vue channelBarColorOf/channelEdgeOf 口径）：
    // 自定义色（colorType=2 且该频道填了颜色）用频道色，否则用主题 --general；底边色按频道栏高度与角度求，
    // 供首焦轮播A2「跟随频道栏」画频道色 220rpx 渐变带；未开启分频道时为空、模块走缺省逻辑。
    const themeStyle = useThemeStore((s) => s.themeStyle);
    const channelCfg = normalizeChannel(pageModulesData?.channel);
    const channelCtx = (() => {
        if (!channelCfg.enabled) return null;
        const active = channelCfg.list.find((c) => c.key === activeChannel);
        const rawColor = channelCfg.colorType === 2 && active?.color ? active.color : themeStyle?.["--general"] || "#ff4444";
        const barColor = solidColor(rawColor);
        const end = channelBarEnd(barColor, channelCfg.colorType === 2 ? active?.color2 || "" : "");
        const angle = normalizeGradientAngle(channelCfg.gradientAngle);
        let windowWidth = 375;
        try {
            windowWidth = Taro.getWindowInfo().windowWidth || 375;
        } catch {
            windowWidth = 375;
        }
        // 频道栏行高 92 设计稿 rpx（同 Java CHANNEL_ROW_HEIGHT_RPX）换算为设备 px
        const barHeight = (92 * windowWidth) / 750;
        return {
            key: activeChannel,
            barColor,
            barEdge: channelBarEdge(barColor, end, angle, windowWidth, barHeight),
            pageBg: pageModulesData?.backgroundColor || "#f6f6f6",
            // 同 Java channelStickyTop：预览提示偏移 + 频道栏高度（px）。
            stickyTop: (previewId > 0 ? (100 * windowWidth) / 750 : 0) + barHeight
        };
    })();

    const getIndexData = async (forceRefresh = false) => {
        setLoading(true);
        setLoadError(false);
        loadingRef.current = true;
        try {
            const configStore = useConfigStore.getState();
            let res: any = forceRefresh ? null : configStore.homeDecorateData;
            if (!res) {
                res = await configStore.fetchHomeDecorateData(configStore.previewId);
            }
            if (process.env.TARO_ENV === "h5" && res.bindDecorateId) {
                handlerToPc(res.bindDecorateId);
            }
            // 部分商品模块仅在挂载时取数。新配置就绪后再重建，失败时保留原分类和内容。
            if (forceRefresh) {
                currentCategoryIdRef.current = 0;
                setCurrentCategoryId(0);
                resetCatnav();
                setRefreshVersion(value => value + 1);
            }
            setModulesData(res.moduleList);
            setDeliveryModulesData(Array.isArray(res.deliveryModuleList) ? res.deliveryModuleList : []);
            const channel = normalizeChannel(res.pageModule?.channel);
            // 刷新保留用户正在浏览的频道，首次进入才应用默认频道。
            if (channel.enabled && !channelCfg.enabled) {
                const last = Taro.getStorageSync("homeChannel");
                setActiveChannel(
                    channel.first === 1 ? "mall" : channel.first === 2 ? "delivery" : last === "delivery" ? "delivery" : "mall"
                );
            }
            setPageModulesData(res.pageModule);
            useConfigStore.setState({ pageModules: res.pageModule });
        } catch (error) {
            if (await handleDecorateLoadError(error)) {
                return;
            }
            console.error(error);
            setLoadError(true);
        } finally {
            setLoading(false);
            loadingRef.current = false;
        }
    };

    useEffect(() => {
        const configStore = useConfigStore.getState();
        // 旧 #ifdef APP-PLUS || APP-HARMONY 的 checkAppUpdate：H5 壳形态下经桥读版本，
        // 非壳环境（浏览器/微信）getAppUpdateStatus 直接 reject 静默
        checkAppUpdate();
        // MP-WEIXIN scene 参数解析
        if (process.env.TARO_ENV === "weapp" && router.params?.scene) {
            Object.assign(router.params, parseQueryString(decodeURIComponent(router.params.scene)));
        }
        if (router.params?.previewId) {
            useConfigStore.setState({ previewId: Number(router.params.previewId) });
        }
        resetCatnav();
        void getIndexData();
        if (process.env.TARO_ENV === "h5") {
            setPageMeta({
                title: configStore.baseInfo.shopTitle,
                description: configStore.baseInfo.shopDesc,
                // SEO-3 子线 C：首页 keywords 取后台 shopKeywords（此前误取 shopTitle）；未配置则不输出
                keywords: configStore.baseInfo.shopKeywords || undefined,
                type: "website",
                siteName: configStore.baseInfo.shopTitle
            });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useUnload(() => {
        resetCatnav();
    });

    // 旧 onShow：返回本页时恢复滚动位置（延时 20ms）
    useDidShow(() => {
        if (scrollTop > 0) {
            setTimeout(() => {
                void Taro.pageScrollTo({ scrollTop, duration: 0 });
            }, 20);
        }
    });

    usePullDownRefresh(() => {
        void getIndexData(true).finally(() => Taro.stopPullDownRefresh());
    });

    useReachBottom(() => {
        if (currentCategoryIdRef.current > 0 && !loadingRef.current && !loadendRef.current) {
            pageRef.current += 1;
            void getProductList();
        }
    });

    useShareAppMessage(() => {
        return {
            title: useConfigStore.getState().baseInfo.shopTitle
        };
    });

    useShareTimeline(() => {
        return {
            title: useConfigStore.getState().baseInfo.shopTitle
        };
    });

    const cssVariable: Record<string, string> = {
        background: pageModules?.backgroundColor || undefined,
        backgroundImage: pageModules?.backgroundImage?.picUrl ? `url("${pageModules.backgroundImage.picUrl}")` : undefined,
        backgroundSize: (pageModules as any)?.backgroundSize,
        backgroundRepeat: (pageModules as any)?.backgroundRepeat
    } as any;

    return (
        <>
            {allowSplash && splash && <SplashAd config={splash} onClose={() => setSplash(null)} />}

            <TigLayout>
                {/* 旧注释：layout sticky 失效，用 fixed + 占位 */}
                {isOverseasSkin && <MainHeader position="fixed" showLang />}
                {isOverseasSkin && <View className="main-header-spacer" style={{ height: `${commonHeaderHeight || 0}px` }} />}

                {previewId > 0 && <PreviewTip />}

                {loading && !modulesData.length && !deliveryModulesData.length ? (
                    <TigLoadingPage modelValue />
                ) : loadError && !modulesData.length && !deliveryModulesData.length ? (
                    <EmptyBox
                        height="auto"
                        text="首页加载失败，请检查网络后重试"
                        actionText="重新加载"
                        onAction={() => void getIndexData(true)}
                    />
                ) : (
                    <View className="index">
                        <View className="decorate-page-window" style={cssVariable as any}>
                            {(() => {
                                const channel = normalizeChannel(pageModulesData?.channel);
                                if (!channel.enabled) return null;
                                return (
                                    <ChannelBar
                                        channel={channel}
                                        activeKey={activeChannel}
                                        edge={channelCtx?.barEdge || null}
                                        // 预览提示 fixed 高度 100rpx；频道栏外边距与 sticky top 同时避让
                                        offsetTop={previewId > 0 ? (100 * (Taro.getWindowInfo().windowWidth || 375)) / 750 : 0}
                                        onSwitch={(key) => {
                                            setActiveChannel(key);
                                            Taro.setStorageSync("homeChannel", key);
                                            setCurrentCategoryId(0);
                                        }}
                                    />
                                );
                            })()}
                            <HeaderLangEntryContext.Provider value={hasHeaderLangEntry}>
                                <DecorateModules
                                    key={refreshVersion}
                                    modules={
                                        normalizeChannel(pageModulesData?.channel).enabled && activeChannel === "delivery"
                                            ? deliveryModulesData
                                            : modulesData
                                    }
                                    pageModles={pageModulesData}
                                    scrollTop={scrollTop}
                                    onLoadGoodsList={loadGoodsList}
                                    channelContext={channelCtx}
                                />
                            </HeaderLangEntryContext.Provider>
                            {currentCategoryId > 0 && commodityList.length > 0 && <Masonry commodityList={commodityList} styleMap={styleMap} />}
                            {currentCategoryId > 0 && cateLoading && <LoadingBox modelValue page={2} length={commodityList.length} />}
                            {currentCategoryId > 0 && !cateLoading && (
                                <LoadingBox modelValue={false} page={2} length={commodityList.length} finished={cateFinished} />
                            )}
                        </View>
                    </View>
                )}
            </TigLayout>
        </>
    );
}
