import { useEffect, useRef, useState } from "react";
import { View, Text, Input } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";

import TigLayout from "@/components/tig/tig-layout/TigLayout";
import MainHeader from "@/components/mainHeader";
import ImageSearchEntry from "@/components/imageSearchEntry";
import { redirect, isOverseas } from "@/utils";
import { useSearchDecorateStore } from "@/store/searchDecorate";
import { getSearchGuess, getSearchRecommend, recordSearchKeyword } from "@/api/search/search";
import { getH5SearchDecorate } from "@/api/home/home";
import {
    normalizeSearchPageConfig,
    type SearchGuessWord,
    type SearchPageConfig
} from "../../../../shared/search-page/model";
import { parseDecorateModule } from "@/utils/decorateModuleData";
import SearchPageView from "./SearchPageView";
// 通用工具：onLoad 无条件使用，必须放在皮肤裁剪块之外
import { decodeGroupQuery } from "@/utils/shopGroup";
import { t } from "@/utils/i18n";

import "./index.scss";

/**
 * 搜索页（自旧 pages/search/index.vue 移植）
 * - 普通模式（无 shopId/redirectPath/isSwitchTab 且非门店聚合/海外皮肤）：
 *   小米式整页（type="searchPage" 装修配置，无装修用 defaults 兜底）——
 *   大圆角橙边搜索卡（吸顶）/ 历史 / 猜你想搜 / 轮播 / 榜单 / AI 悬浮钮，
 *   见 SearchPageView；AI 开关开 + 提交跳 aiGuide?q=，空词用占位热词提交。
 *   历史最多两行实测、超出真删；猜你想搜手配优先 + 个人/热词/新品推荐层
 *   （进入时拉 recommend，提交时 record 上报热词，均失败静默）。
 * - 门店聚合 / 店铺内 / 回调 / 海外模式：保留现行简版行为不回归
 *   （历史口径不变，但真实搜索同样 record 上报）。
 * - 搜索提交/历史/结果链路复用现行 handleSearch。
 */
export default function SearchIndex() {
    const router = useRouter();
    // 外贸风皮肤开关：跨境构建为 true；纯 o2o 构建下本块被裁切，模板引用落 undefined → falsy → 分支隐藏
    const isOverseasSkin = isOverseas();

    const searchDecorateConfig = useSearchDecorateStore((s) => s.config);
    const searchDecorateHasDecorate = useSearchDecorateStore((s) => s.hasDecorate);
    const legacyPage = useSearchDecorateStore((s) => s.searchPageConfig);
    const [boxPage, setBoxPage] = useState<SearchPageConfig | null>(null);
    const searchPageConfig = boxPage ?? legacyPage;
    const fetchSearchDecorateConfig = useSearchDecorateStore((s) => s.fetchConfig);

    /** 布局样式：1-国内版，2-海外版 */
    const layoutStyle = Number(searchDecorateConfig.layoutStyle ?? 1);
    // 装修配置为门店聚合搜索时搜的是门店名称，不提供以图搜图
    const isStoreSearch = searchDecorateHasDecorate && Number(searchDecorateConfig.searchResultType) === 2;

    const [navbarTitle, setNavbarTitle] = useState(t("搜索商品"));
    const [placeholder, setPlaceholder] = useState("");
    const [keyWords, setKeyWords] = useState("");
    const [searchHistory, setSearchHistory] = useState<string[]>([]);
    const [shopId, setShopId] = useState("");
    const [isSwitchTab, setIsSwitchTab] = useState(false);
    /** 装修预览 id：从入口页再搜时透传给 result，避免丢掉草稿预览 */
    const [previewId, setPreviewId] = useState<string | number>("");
    // 需要返回的路径
    const [redirectPath, setRedirectPath] = useState("");
    /** 路由参数读完才渲染，避免店铺/回调模式先闪一帧普通整页 */
    const [ready, setReady] = useState(false);
    useEffect(() => {
        let disposed = false;
        const id = router.params?.previewId;
        if (!id) void fetchSearchDecorateConfig();
        getH5SearchDecorate(id, true).then(response => {
            if (disposed) return;
            const entry = response?.moduleList?.find(m => m.type === "searchPage");
            if (entry?.module) {
                setBoxPage(normalizeSearchPageConfig(parseDecorateModule(entry.module)));
                // 独立搜索框页的草稿 ID 不能传给搜索结果页。
                if (id) void fetchSearchDecorateConfig();
            } else if (id) {
                setPreviewId(id);
                void fetchSearchDecorateConfig(id);
            }
        }).catch(() => {
            if (!disposed && id) void fetchSearchDecorateConfig(id);
        });
        return () => { disposed = true; };
    }, [router.params?.previewId, fetchSearchDecorateConfig]);
    const [suggestions, setSuggestions] = useState<string[]>([]);
    /** 猜你想搜推荐层（个人→热词→新品）；失败/未拉到时为空，只显手配层 */
    const [recommendedWords, setRecommendedWords] = useState<SearchGuessWord[]>([]);
    // 需要查询的历史记录字段名称
    const searchHistoryKeyRef = useRef("searchHistory");
    // recommend 拉取时读最新历史（不进 effect 依赖，避免提交/trim 后重复拉取）
    const searchHistoryRef = useRef<string[]>([]);
    searchHistoryRef.current = searchHistory;

    // AI 搜索开关：初值跟随装修 aiDefaultOn，用户手动切换后不再被配置回写
    const [aiOn, setAiOn] = useState(false);
    const aiTouchedRef = useRef(false);
    useEffect(() => {
        if (!aiTouchedRef.current) setAiOn(!!searchPageConfig.aiDefaultOn);
    }, [searchPageConfig.aiDefaultOn]);

    /** 普通模式 = 小米式整页；其余模式保留现行简版 */
    const isSimpleMode = isStoreSearch || isOverseasSkin || !!shopId || !!redirectPath || isSwitchTab;

    // 对应旧 onLoad（useRouter.params + useEffect）
    useEffect(() => {
        const options: any = router.params;
        if (options) {
            if (options.shopId && options.shopId != "undefined") {
                setShopId(options.shopId);
                setNavbarTitle(t("店铺搜索"));
            }
            // 接收关键词并显示在输入框中
            if (options.keyWords) {
                setKeyWords(decodeGroupQuery(options.keyWords));
            }
            setRedirectPath(options.redirectPath || "");
            searchHistoryKeyRef.current = options.searchHistoryKey || "searchHistory";
            // 仅当入口显式传了 navbarTitle 才覆盖：否则会把上方 shopId 分支刚设的「店铺搜索」冲掉
            if (options.navbarTitle) {
                setNavbarTitle(options.navbarTitle);
            }
            setPlaceholder(options.placeholder || "");
            setIsSwitchTab(!!options.isSwitchTab);
        }
        const storedHistory = Taro.getStorageSync(searchHistoryKeyRef.current);
        if (Array.isArray(storedHistory)) {
            // 存量守卫：只留非空字符串、去重；暂存上限 20 防爆，
            // 真上限是整页实测两行 trim（超出最旧真删）。
            setSearchHistory(
                [...new Set(storedHistory.filter((w: any) => typeof w === "string" && w.trim()).map((w: string) => w.trim()))].slice(0, 20)
            );
        }
        setReady(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    /** 真实搜索词上报全站热词统计（fire-and-forget，失败静默不挡搜索链路） */
    const recordKeyword = (word: string) => {
        const keyword = word.trim();
        if (!keyword) return;
        try {
            void recordSearchKeyword(keyword)?.catch?.(() => {});
        } catch {
            /* 上报失败静默 */
        }
    };

    const recordHistory = (word: string) => {
        const keyword = word.trim();
        if (!keyword) return;
        // 暂存上限放宽到 20 防爆；真上限是整页两行实测 trim（见 onTrimHistory）
        const nextHistory = [...new Set([keyword, ...searchHistory])].slice(0, 20);
        setSearchHistory(nextHistory);
        Taro.setStorageSync(searchHistoryKeyRef.current, nextHistory);
        recordKeyword(keyword);
    };

    /** 历史超出两行：保留词回写 state+storage，超出最旧真删 */
    const trimHistory = (kept: string[]) => {
        setSearchHistory(kept);
        if (kept.length > 0) Taro.setStorageSync(searchHistoryKeyRef.current, kept);
        else Taro.removeStorageSync(searchHistoryKeyRef.current);
    };

    const handleSearch = (item: any) => {
        const encodedKeyword = encodeURIComponent(item);
        // 如果需要返回路径存在，则返回对应页面
        if (isSwitchTab) {
            const url = `${redirectPath}${redirectPath.includes("?") ? "&" : "?"}keyWords=${encodedKeyword}`;
            Taro.reLaunch({
                url
            });
            return;
        } else if (redirectPath) {
            // 有历史栈时：走事件通知 + navigateBack，避免"栈里叠两个上一页"导致返回按钮回不到进入前的页面
            const pages = Taro.getCurrentPages();
            if (pages.length > 1) {
                Taro.eventCenter.trigger("searchKeyWordsResult", {
                    redirectPath,
                    keyWords: item
                });
                Taro.navigateBack();
                return;
            }
            // 无历史栈（深链接直接进入搜索页）时：用 redirectTo 兜底
            const url = `${redirectPath}${redirectPath.includes("?") ? "&" : "?"}keyWords=${encodedKeyword}`;
            Taro.redirectTo({ url });
            return;
        }
        let url = `/pages/search/result?keyWords=${encodedKeyword}`;
        shopId && (url += `&shopId=${shopId}`);
        if (previewId !== "" && previewId !== undefined && previewId !== null) {
            url += `&previewId=${previewId}`;
        }
        redirect({
            url
        });
    };

    /** 占位热词：装修 placeholder 非默认「搜索商品」时，空词提交用它搜索（小米口径） */
    const hotWord =
        searchPageConfig.placeholder && searchPageConfig.placeholder !== "搜索商品"
            ? searchPageConfig.placeholder
            : "";

    /**
     * 普通模式统一提交：输入提交 / 历史 / 猜你想搜 / 联想词都走这里。
     * AI 开 → aiGuide?q=（进页自动发送）；AI 关 → 现行 handleSearch 结果链路。
     */
    const submitWord = (raw?: string) => {
        const word = (raw ?? keyWords).trim() || hotWord;
        if (!word) {
            Taro.showToast({
                title: t("请输入搜索内容"),
                icon: "none"
            });
            return;
        }
        setKeyWords(word);
        setSuggestions([]);
        recordHistory(word);
        if (aiOn) {
            Taro.navigateTo({ url: `/pages/aiGuide/index?q=${encodeURIComponent(word)}` }).catch(() => {});
            return;
        }
        handleSearch(word);
    };

    const searchSubmit = () => {
        if (isSimpleMode) {
            if (keyWords) {
                recordHistory(keyWords);
                handleSearch(keyWords);
            } else {
                // 门店入口进入搜索页时，允许空关键词提交（返回门店页展示全部商品）
                const isFromStore = typeof redirectPath === "string" && redirectPath.startsWith("/pages/store/index");
                if (
                    redirectPath === "/pages/buyerShow/index" ||
                    redirectPath.includes("/pages/groupon/list") ||
                    redirectPath === "/pages/groupon/mylist" ||
                    isFromStore
                ) {
                    handleSearch(keyWords);
                    return;
                }
                Taro.showToast({
                    title: t("请输入搜索内容"),
                    icon: "none"
                });
            }
            return;
        }
        submitWord();
    };

    const clearHistory = () => {
        setSearchHistory([]);
        Taro.removeStorageSync(searchHistoryKeyRef.current);
    };

    /** 普通模式清空历史先确认（简版保持现行直接清空） */
    const confirmClearHistory = () => {
        Taro.showModal({
            title: t("提示"),
            content: t("确定清空搜索历史吗？"),
            success: (res) => {
                if (res.confirm) clearHistory();
            }
        }).catch(() => {});
    };

    // ---- 输入联想（searchGuess，防抖；失败静默不破坏提交链路） ----
    const guessTokenRef = useRef(0);
    useEffect(() => {
        const word = keyWords.trim();
        if (isSimpleMode || !word) {
            setSuggestions([]);
            return;
        }
        const token = ++guessTokenRef.current;
        const timer = setTimeout(() => {
            getSearchGuess(word)
                .then((res: any) => {
                    if (guessTokenRef.current !== token) return;
                    const list: any[] = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
                    const words = list
                        .map((item) => (typeof item === "string" ? item : item?.keyword))
                        .filter((item: any) => typeof item === "string" && item.trim() && item.trim() !== word)
                        .slice(0, 8);
                    setSuggestions([...new Set(words)]);
                })
                .catch(() => {
                    if (guessTokenRef.current === token) setSuggestions([]);
                });
        }, 300);
        return () => clearTimeout(timer);
    }, [keyWords, isSimpleMode]);

    // ---- 猜你想搜推荐层（普通模式进入时拉取；手配层在视图内优先合并） ----
    // 开关/条数取装修 config：config 异步到达或开关变化时按新口径重拉；
    // 历史经 ref 读取（进入时本地历史已就绪），提交/trim 不触发重拉。
    // 无历史时 history=[]，后端靠热词+新品兜底。失败静默，只用手配词。
    const { showGuess, guessUsePersonal, guessUseHot, guessUseNew, guessCount } = searchPageConfig;
    const recommendTokenRef = useRef(0);
    useEffect(() => {
        const token = ++recommendTokenRef.current;
        if (!ready || isSimpleMode) return;
        if (!showGuess || (!guessUsePersonal && !guessUseHot && !guessUseNew)) {
            setRecommendedWords([]);
            return;
        }
        getSearchRecommend({
            history: searchHistoryRef.current.slice(0, 20),
            // 多拉几批供刷新轮换（每批 guessCount 条，视图内与手配合并后分批），封顶 24
            limit: Math.min(24, Math.max(guessCount * 3, guessCount)),
            usePersonal: guessUsePersonal,
            useHot: guessUseHot,
            useNew: guessUseNew
        })
            .then((res: any) => {
                if (recommendTokenRef.current !== token) return;
                const list: any[] = Array.isArray(res)
                    ? res
                    : Array.isArray(res?.data)
                      ? res.data
                      : Array.isArray(res?.list)
                        ? res.list
                        : [];
                const words: SearchGuessWord[] = [];
                for (const item of list) {
                    const text =
                        typeof item === "string"
                            ? item.trim()
                            : typeof item?.text === "string"
                              ? item.text.trim()
                              : typeof item?.keyword === "string"
                                ? item.keyword.trim()
                                : "";
                    if (!text) continue;
                    const word: SearchGuessWord = { text };
                    if (typeof item?.badge === "string" && item.badge.trim()) word.badge = item.badge.trim();
                    if (item?.source === "personal" || item?.source === "hot" || item?.source === "new") {
                        word.source = item.source;
                    }
                    words.push(word);
                }
                setRecommendedWords(words);
            })
            .catch(() => {
                if (recommendTokenRef.current === token) setRecommendedWords([]);
            });
    }, [ready, isSimpleMode, showGuess, guessUsePersonal, guessUseHot, guessUseNew, guessCount]);

    const handleBack = () => {
        // 优先返回上一页，避免用 navigateTo 二次入栈导致返回死循环
        const pages = Taro.getCurrentPages();
        if (pages.length > 1) {
            Taro.navigateBack();
            return;
        }
        // 无历史栈时兜底：有 redirectPath 则替换当前页跳过去；否则回首页
        if (redirectPath) {
            Taro.redirectTo({
                url: redirectPath
            });
            return;
        }
        Taro.switchTab({
            url: "/pages/index/index"
        });
    };

    if (!ready) {
        return (
            <TigLayout needSafeTop>
                <View />
            </TigLayout>
        );
    }

    if (!isSimpleMode) {
        return (
            <TigLayout needSafeTop>
                <SearchPageView
                    config={searchPageConfig}
                    placeholder={placeholder || searchPageConfig.placeholder}
                    keyword={keyWords}
                    onKeywordChange={setKeyWords}
                    aiOn={aiOn}
                    onAiToggle={(on) => {
                        aiTouchedRef.current = true;
                        setAiOn(on);
                    }}
                    onSubmit={searchSubmit}
                    onBack={handleBack}
                    history={searchHistory}
                    onClearHistory={confirmClearHistory}
                    onTrimHistory={trimHistory}
                    recommendedWords={recommendedWords}
                    onWordClick={(word) => submitWord(word)}
                    suggestions={suggestions}
                    onAiButtonClick={() => Taro.navigateTo({ url: "/pages/aiGuide/index" }).catch(() => {})}
                />
            </TigLayout>
        );
    }

    const simplePlaceholder = placeholder || "点击搜索商品";
    return (
        <TigLayout title={navbarTitle} customBack onBack={handleBack}>
            {/* 旧 <mainHeader v-if="isOverseasSkin" position="sticky" no-safe-top />（B6 批次已移植，实挂） */}
            {isOverseasSkin && <MainHeader position="sticky" noSafeTop />}
            <View className={`searchGood ${layoutStyle === 2 ? "searchGood--overseas" : ""}`}>
                {/* 国内版：灰底圆角框 + 框外「搜索」文字（无放大镜）；海外版：黑描边 + 框内 icon-neirongsousuo */}
                {layoutStyle === 1 ? (
                    <View className="search-warp acea-row">
                        <View className="search-input acea-row">
                            <Input
                                value={keyWords}
                                focus
                                type="text"
                                placeholder={t(simplePlaceholder)}
                                placeholderClass="search-placeholder"
                                placeholderStyle="color:#bbb"
                                onInput={(e) => setKeyWords(e.detail.value)}
                                onConfirm={() => searchSubmit()}
                            />
                            {!isStoreSearch && <ImageSearchEntry shopId={shopId} flushRight />}
                        </View>
                        <View className="bnt" onClick={searchSubmit}>
                            {t("搜索")}
                        </View>
                    </View>
                ) : (
                    <View className="search-warp search-warp--overseas acea-row">
                        <View className="search-input acea-row">
                            <Text className="iconfont icon-neirongsousuo search-ico" onClick={searchSubmit} />
                            <Input
                                value={keyWords}
                                focus
                                type="text"
                                placeholder={t(simplePlaceholder)}
                                placeholderClass="search-placeholder"
                                placeholderStyle="color:#bbb"
                                onInput={(e) => setKeyWords(e.detail.value)}
                                onConfirm={() => searchSubmit()}
                            />
                            {!isStoreSearch && <ImageSearchEntry shopId={shopId} flushRight color="#1a1a1a" />}
                        </View>
                    </View>
                )}
                {/* AI 导购入口（我方新增）：独立导购页，非 IM 会话；门店聚合搜索时不提供 */}
                {!isStoreSearch && (
                    <View
                        className="guide-entry"
                        onClick={() => Taro.navigateTo({ url: "/pages/aiGuide/index" }).catch(() => {})}
                    >
                        <View className="guide-entry__main">
                            <Text className="guide-entry__title">{t("AI 导购")}</Text>
                            <Text className="guide-entry__desc">{t("描述需求，帮你挑商品、查订单")}</Text>
                        </View>
                        <Text className="guide-entry__arrow">›</Text>
                    </View>
                )}
                {searchHistory.length > 0 && (
                    <View className="search_init_box">
                        <View className="search_history_box">
                            <View className="search-title">
                                {t("搜索历史")}
                                <View
                                    className="clear_history"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        clearHistory();
                                    }}
                                >
                                    <Text className="iconfont-h5 icon-shanchu" />
                                </View>
                            </View>
                            <View className="list acea-row">
                                {searchHistory.map((item, index) => (
                                    <View
                                        key={index}
                                        className="item line1"
                                        onClick={() => {
                                            // 简版历史口径不变（不重排/不两行 trim），但真实搜索照样上报热词
                                            recordKeyword(item);
                                            handleSearch(item);
                                        }}
                                    >
                                        {item}
                                    </View>
                                ))}
                            </View>
                        </View>
                    </View>
                )}
            </View>
        </TigLayout>
    );
}
