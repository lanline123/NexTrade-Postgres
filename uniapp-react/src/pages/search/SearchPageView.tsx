import { useEffect, useMemo, useRef, useState } from "react";
import { Image, Input, Swiper, SwiperItem, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import { getCategoryProduct } from "@/api/search/search";
import { redirect } from "@/utils";
import { imageFormat, urlFormat } from "@/utils/format";
import { t } from "@/utils/i18n";
import type { SearchGuessWord, SearchPageConfig, SearchRankTab } from "../../../../shared/search-page/model";

/**
 * 搜索入口页整页视图（type="searchPage"，小米式；我方新增模块）。
 *
 * 前台普通模式（pages/search/index）与编辑器预览（decoratePreview 的
 * SearchPageConfigPreview）共用同一呈现：预览传 preview + 示例历史，
 * 点击类跳转在预览下不执行（编辑器 iframe 本身也拦截点击）。
 * 榜单非 manual 走真实接口 getCategoryProduct（预览口径与 SearchConfigPreview
 * 一致：真实数据），manual 用装修快照；加载失败整块隐藏、不报错。
 *
 * 搜索历史：最多两行，按当前屏幕宽度实测标签排版（词长自适应），
 * 超出两行的最旧词经 onTrimHistory 真删存储，无折叠/展开按钮；
 * 预览同样实测只显前两行，但不 trim（示例词不落存储）。
 * 猜你想搜三层：手配词（config.guessWords）优先 → 个人历史相关 →
 * 全站热词 → 新品词（后三层由调用方经 recommendedWords 传入，
 * 后端已按 personal→hot→new 排序）；合并时去重且不与已显示历史重复。
 *
 * 类名根 .search-page-root 嵌套（index.scss），防与全站同名类撞车。
 */

export interface SearchPageViewProps {
    config: SearchPageConfig;
    /** 输入框占位文案（入口参数 placeholder 优先于 config.placeholder 时由调用方拼好） */
    placeholder: string;
    keyword: string;
    onKeywordChange: (value: string) => void;
    aiOn: boolean;
    onAiToggle: (on: boolean) => void;
    /** 提交当前输入（空词用占位热词的口径在调用方） */
    onSubmit: () => void;
    onBack: () => void;
    history: string[];
    onClearHistory: () => void;
    /**
     * 历史实测超出两行时回调保留词（前两行，顺序不变），调用方据此真删存储；
     * 不传则只在视图内截断显示。预览（preview）永不回调。
     */
    onTrimHistory?: (kept: string[]) => void;
    /**
     * 猜你想搜推荐层词条（个人→热词→新品，后端已排序/去重/排除历史）；
     * 视图内与手配词合并（手配优先）并再次去重、排除已显示历史。
     * 预览不传，只显手配示例层。
     */
    recommendedWords?: SearchGuessWord[];
    /** 历史 / 猜你想搜 / 联想词点击 */
    onWordClick: (word: string) => void;
    /** 输入联想词（防抖取数在调用方；无则不渲染下拉） */
    suggestions?: string[];
    /** 底部 AI 悬浮钮（无 q 进 aiGuide） */
    onAiButtonClick: () => void;
    /** 编辑器预览静态版：不跳转、AI 钮改文档流、根不撑满视口高 */
    preview?: boolean;
}

/** 历史标签实测的实例唯一类名序号：多实例同页时 selector 互不串扰 */
let historyMeasureSeq = 0;

interface RankRow {
    productId: number;
    productName: string;
    picUrl?: string;
    picThumb?: string;
    badge?: string;
}



/** 角标分档配色：新品深棕底、热橙描边、荐绿描边，其余灰 */
function badgeClass(badge: string): string {
    if (badge === "新品") return "search-page-badge search-page-badge--new";
    if (badge === "热") return "search-page-badge search-page-badge--hot";
    if (badge === "荐") return "search-page-badge search-page-badge--recommend";
    return "search-page-badge search-page-badge--plain";
}

export default function SearchPageView(props: SearchPageViewProps) {
    const { config, preview } = props;
    const accent = config.accentColor || "var(--general)";
    const rootStyle = {
        "--search-page-accent": accent,
        "--search-bg": config.backgroundColor,
        "--search-banner-height": `${config.bannerHeight / 7.5}vw`,
        "--search-banner-radius": `${config.bannerRadius / 7.5}vw`,
        backgroundColor: config.backgroundColor || "#ffffff"
    } as Record<string, string>;

    // ---- 搜索历史：最多两行，实测排版后超出真删（无折叠/展开） ----
    const historyWords = useMemo(
        () => props.history.filter((word) => typeof word === "string" && word.trim()).map((word) => word.trim()),
        [props.history]
    );
    const historyKey = historyWords.join("\u0001");
    // 实测结果：kept = 前两行容纳的词数；key/nonce 对不上当前历史/宽度即视为未测，
    // 未测时渲染全部标签但容器 visibility hidden（防闪），测后只显前两行。
    const [historyLayout, setHistoryLayout] = useState<{ key: string; kept: number; nonce: number } | null>(null);
    const [measureNonce, setMeasureNonce] = useState(0);
    const historyMeasured =
        historyLayout !== null && historyLayout.key === historyKey && historyLayout.nonce === measureNonce;
    const visibleHistory = useMemo(
        () => (historyMeasured && historyLayout ? historyWords.slice(0, historyLayout.kept) : historyWords),
        [historyWords, historyMeasured, historyLayout]
    );
    const measureClassRef = useRef("");
    if (!measureClassRef.current) {
        historyMeasureSeq += 1;
        measureClassRef.current = `search-page-history-tag--m${historyMeasureSeq}`;
    }
    const onTrimHistoryRef = useRef(props.onTrimHistory);
    onTrimHistoryRef.current = props.onTrimHistory;
    // 同一份历史只请求 trim 一次：调用方若未回写，也只在视图内截断，不循环回调
    const trimRequestedForRef = useRef("");

    useEffect(() => {
        if (!config.showHistory || historyWords.length === 0 || historyMeasured) return;
        let cancelled = false;
        let done = false;
        const finish = (keptWords: string[]) => {
            if (cancelled || done) return;
            done = true;
            if (
                !preview &&
                keptWords.length < historyWords.length &&
                onTrimHistoryRef.current &&
                trimRequestedForRef.current !== historyKey
            ) {
                trimRequestedForRef.current = historyKey;
                // 先按保留词预置实测结果：调用方回写 state+storage 后 key 正好对上，
                // 直接显示前两行，不再隐藏重测闪一帧。
                setHistoryLayout({ key: keptWords.join("\u0001"), kept: keptWords.length, nonce: measureNonce });
                onTrimHistoryRef.current(keptWords);
            } else {
                // 预览不 trim 只截断显示；无超出/无回调同理
                setHistoryLayout({ key: historyKey, kept: keptWords.length, nonce: measureNonce });
            }
        };
        const measure = () => {
            if (cancelled || done) return;
            try {
                Taro.createSelectorQuery()
                    .selectAll(`.${measureClassRef.current}`)
                    .boundingClientRect()
                    .exec((res: any) => {
                        const rects: any[] = Array.isArray(res?.[0]) ? res[0] : [];
                        // 量不到/数量对不上（异常环境）宁可全显，不许永久隐藏或误删
                        if (rects.length !== historyWords.length) {
                            finish(historyWords);
                            return;
                        }
                        // 按 top 分行（同行 top 一致，容差 4px）：第 3 行第一个词起即超出
                        let row = 1;
                        let rowTop = Number(rects[0]?.top ?? 0);
                        let kept = historyWords.length;
                        for (let i = 1; i < rects.length; i += 1) {
                            const top = Number(rects[i]?.top ?? rowTop);
                            if (top - rowTop > 4) {
                                row += 1;
                                rowTop = top;
                                if (row > 2) {
                                    kept = i;
                                    break;
                                }
                            }
                        }
                        finish(historyWords.slice(0, kept));
                    });
            } catch {
                finish(historyWords);
            }
        };
        // 等本帧布局落定再量（小程序 setData 异步）
        if (typeof Taro.nextTick === "function") Taro.nextTick(measure);
        else setTimeout(measure, 0);
        // 兜底：selector 永不回调时也必须显形（全显，不 trim）
        const fallback = setTimeout(() => finish(historyWords), 600);
        return () => {
            cancelled = true;
            clearTimeout(fallback);
        };
        // historyWords 身份变化必伴随 historyKey 变化，以 key 为准
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [config.showHistory, historyKey, historyMeasured, measureNonce, preview]);

    // 屏幕宽度变化（旋转/窗口缩放/预览框宽变化）后按新宽度重测两行
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const onResize = () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => setMeasureNonce((nonce) => nonce + 1), 150);
        };
        const win = (globalThis as any)?.window;
        if (win?.addEventListener) {
            win.addEventListener("resize", onResize);
            return () => {
                if (timer) clearTimeout(timer);
                win.removeEventListener("resize", onResize);
            };
        }
        const taroAny = Taro as any;
        if (typeof taroAny.onWindowResize === "function") {
            taroAny.onWindowResize(onResize);
            return () => {
                if (timer) clearTimeout(timer);
                taroAny.offWindowResize?.(onResize);
            };
        }
        return undefined;
    }, []);

    // ---- 猜你想搜：手配优先合并推荐层，去重且排除已显示历史；刷新轮换分批 + 眼睛隐藏 ----
    const [guessOffset, setGuessOffset] = useState(0);
    const [guessHidden, setGuessHidden] = useState(false);
    // 推荐层异步到达后从第一批（手配+个人优先）重新轮换
    useEffect(() => {
        setGuessOffset(0);
    }, [props.recommendedWords]);
    const guessWords = useMemo<SearchGuessWord[]>(() => {
        const seen = new Set(visibleHistory);
        const merged: SearchGuessWord[] = [];
        for (const word of [...config.guessWords, ...(props.recommendedWords ?? [])]) {
            const text = typeof word?.text === "string" ? word.text.trim() : "";
            if (!text || seen.has(text)) continue; // 同词一次、不与已显示历史重复
            seen.add(text);
            const entry: SearchGuessWord = { text };
            if (word.badge) entry.badge = word.badge;
            if (word.source) entry.source = word.source;
            merged.push(entry);
        }
        return merged;
    }, [config.guessWords, props.recommendedWords, visibleHistory]);
    const visibleGuess = useMemo(() => {
        if (guessWords.length <= config.guessCount) return guessWords;
        const start = guessOffset % guessWords.length;
        return Array.from({ length: config.guessCount }, (_, i) => guessWords[(start + i) % guessWords.length]);
    }, [guessWords, config.guessCount, guessOffset]);

    // ---- 榜单 ----
    const rankTabs = config.showRank ? config.rankTabs.filter((tab) => tab.title.trim()) : [];
    const [activeTab, setActiveTab] = useState(0);
    const safeActiveTab = activeTab < rankTabs.length ? activeTab : 0;
    const [rankRows, setRankRows] = useState<RankRow[]>([]);
    const [rankLoading, setRankLoading] = useState(false);
    const [rankFailed, setRankFailed] = useState(false);
    const rankCacheRef = useRef<Map<string, RankRow[]>>(new Map());
    const activeRankTab: SearchRankTab | undefined = rankTabs[safeActiveTab];
    const rankKey = activeRankTab
        ? `${activeRankTab.source}|${config.rankCount}|${JSON.stringify(activeRankTab.products ?? [])}`
        : "";

    useEffect(() => {
        if (!activeRankTab) return;
        if (activeRankTab.source === "manual") {
            setRankFailed(false);
            setRankLoading(false);
            setRankRows((activeRankTab.products || []).slice(0, config.rankCount));
            return;
        }
        const cached = rankCacheRef.current.get(rankKey);
        if (cached) {
            setRankFailed(false);
            setRankLoading(false);
            setRankRows(cached);
            return;
        }
        let cancelled = false;
        setRankLoading(true);
        // sale 按销量排序；hot/new/best 走 intro 标记筛选（后端 intro 值与 source 同名）
        const params =
            activeRankTab.source === "sale"
                ? { page: 1, size: config.rankCount, sort: "sale" }
                : { page: 1, size: config.rankCount, intro: activeRankTab.source };
        getCategoryProduct(params)
            .then((res: any) => {
                if (cancelled) return;
                const records: any[] = Array.isArray(res?.records) ? res.records : [];
                const rows: RankRow[] = records.slice(0, config.rankCount).map((item) => ({
                    productId: item.productId,
                    productName: item.productName || "",
                    picUrl: item.picUrl,
                    picThumb: item.picThumb,
                    badge: item.badge || (Number(item.isNew) === 1 ? "新品" : Number(item.isHot) === 1 ? "热" : undefined)
                }));
                rankCacheRef.current.set(rankKey, rows);
                setRankFailed(false);
                setRankRows(rows);
            })
            .catch(() => {
                // 加载失败整块隐藏、不报错（契约口径）
                if (!cancelled) setRankFailed(true);
            })
            .finally(() => {
                if (!cancelled) setRankLoading(false);
            });
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rankKey]);

    const banners = config.showBanner ? config.banners.filter((banner) => banner.picUrl) : [];

    const openBanner = (picLink?: string) => {
        if (preview || !picLink) return;
        const url = urlFormat(picLink);
        if (url) redirect({ url });
    };

    const openProduct = (productId: number) => {
        if (preview || !productId) return;
        redirect({ url: `/pages/product/index?id=${productId}` });
    };

    return (
        <View className={`search-page-root${preview ? " search-page-root--preview" : ""}`} style={rootStyle as any}>
            {/* 吸顶搜索卡：滚动时固定顶部，内容从其下滚过（小米口径） */}
            <View className="search-page-sticky">
                <View className="search-page-card">
                    <View className="search-page-card__top">
                        <View className="search-page-back" onClick={props.onBack}>
                            <Text className="search-page-back__icon">‹</Text>
                        </View>
                        <Input
                            className="search-page-input"
                            value={props.keyword}
                            focus={false}
                            type="text"
                            placeholder={t(props.placeholder)}
                            placeholderClass="search-page-placeholder"
                            confirmType="search"
                            onInput={(e) => props.onKeywordChange(e.detail.value)}
                            onConfirm={props.onSubmit}
                        />
                        {props.keyword ? (
                            <View className="search-page-clear" onClick={() => props.onKeywordChange("")}>
                                <Text className="iconfont-h5 icon-chacha" />
                            </View>
                        ) : null}
                    </View>
                    <View className="search-page-card__bottom">
                        {config.showAiToggle && <View
                            className={`search-page-ai-toggle${props.aiOn ? " search-page-ai-toggle--on" : ""}`}
                            onClick={() => props.onAiToggle(!props.aiOn)}
                        >
                            <Text className="search-page-ai-toggle__ai">Ai</Text>
                            <Text className="search-page-ai-toggle__label">{t("搜索")}</Text>
                            <View className="search-page-switch">
                                <View className="search-page-switch__dot" />
                            </View>
                        </View>}
                        <View className="search-page-submit" onClick={props.onSubmit}>
                            {t(config.submitLabel)}
                        </View>
                    </View>
                </View>
                {props.suggestions && props.suggestions.length > 0 ? (
                    <View className="search-page-suggestions">
                        {props.suggestions.map((word) => (
                            <View key={word} className="search-page-suggestion" onClick={() => props.onWordClick(word)}>
                                <Text className="iconfont-h5 icon-sousuo search-page-suggestion__icon" />
                                <Text className="search-page-suggestion__text">{word}</Text>
                            </View>
                        ))}
                    </View>
                ) : null}
            </View>

            <View className="search-page-body">
                {config.showHistory && historyWords.length > 0 ? (
                    <View className="search-page-section">
                        <View className="search-page-section__head">
                            <Text className="search-page-section__title">{t("搜索历史")}</Text>
                            <View className="search-page-section__action" onClick={props.onClearHistory}>
                                <Text className="iconfont-h5 icon-shanchu" />
                            </View>
                        </View>
                        {/* 未测完先隐藏（占两行高防下方跳动），实测后只显前两行；无展开按钮 */}
                        <View
                            className={`search-page-tags search-page-history-tags${
                                historyMeasured ? "" : " search-page-history-tags--measuring"
                            }`}
                        >
                            {visibleHistory.map((item, index) => (
                                <View
                                    key={`${item}-${index}`}
                                    className={`search-page-tag search-page-history__tag ${measureClassRef.current}`}
                                    onClick={() => props.onWordClick(item)}
                                >
                                    {item}
                                </View>
                            ))}
                        </View>
                    </View>
                ) : null}

                {config.showGuess && guessWords.length > 0 ? (
                    <View className="search-page-section">
                        <View className="search-page-section__head">
                            <Text className="search-page-section__title">{t("猜你想搜")}</Text>
                            <View className="search-page-section__actions">
                                <View
                                    className="search-page-section__action"
                                    onClick={() => setGuessOffset((offset) => offset + config.guessCount)}
                                >
                                    <Text className="search-page-refresh-icon">↻</Text>
                                </View>
                                <View className="search-page-section__divider" />
                                <View className="search-page-section__action" onClick={() => setGuessHidden(!guessHidden)}>
                                    <Text className={`iconfont-h5 ${guessHidden ? "icon-yincang" : "icon-xianshi"}`} />
                                </View>
                            </View>
                        </View>
                        {!guessHidden ? (
                            <View className="search-page-tags">
                                {visibleGuess.map((word) => (
                                    <View key={word.text} className="search-page-tag" onClick={() => props.onWordClick(word.text)}>
                                        <Text>{word.text}</Text>
                                        {word.badge ? <Text className={badgeClass(word.badge)}>{word.badge}</Text> : null}
                                    </View>
                                ))}
                            </View>
                        ) : null}
                    </View>
                ) : null}

                {preview && config.showBanner && banners.length === 0 && (
                    <View className="search-page-banner search-page-banner--empty">{t("在右侧「轮播图」中添加图片")}</View>
                )}
                {banners.length > 0 ? (
                    <View className="search-page-banner">
                        <Swiper
                            className="search-page-banner__swiper"
                            circular={banners.length > 1}
                            autoplay={config.bannerAutoplay && banners.length > 1}
                            interval={config.bannerInterval * 1000}
                            indicatorDots={config.bannerDots && banners.length > 1}
                            indicatorColor="rgba(255,255,255,0.45)"
                            indicatorActiveColor="#ffffff"
                        >
                            {banners.map((banner, index) => (
                                <SwiperItem key={`${banner.picUrl}-${index}`}>
                                    <View className="search-page-banner__item" onClick={() => openBanner(banner.picLink)}>
                                        <Image
                                            className="search-page-banner__img"
                                            src={imageFormat(banner.picUrl)}
                                            mode="aspectFill"
                                        />
                                        {banner.picTitle ? (
                                            <View className="search-page-banner__title">{banner.picTitle}</View>
                                        ) : null}
                                    </View>
                                </SwiperItem>
                            ))}
                        </Swiper>
                    </View>
                ) : null}

                {rankTabs.length > 0 && !rankFailed ? (
                    <View className="search-page-rank">
                        <View className="search-page-rank__tabs">
                            {rankTabs.map((tab, index) => (
                                <View
                                    key={`${tab.title}-${index}`}
                                    className={`search-page-rank__tab${index === safeActiveTab ? " search-page-rank__tab--active" : ""}`}
                                    onClick={() => setActiveTab(index)}
                                >
                                    <Text>{tab.title}</Text>
                                    {index === safeActiveTab ? <View className="search-page-rank__tab-line" /> : null}
                                </View>
                            ))}
                        </View>
                        {rankLoading && rankRows.length === 0 ? (
                            <View className="search-page-rank__empty">{t("加载中…")}</View>
                        ) : rankRows.length === 0 ? (
                            <View className="search-page-rank__empty">{t("暂无商品")}</View>
                        ) : (
                            rankRows.map((row, index) => (
                                <View
                                    key={row.productId}
                                    className={`search-page-rank__row${index < 3 ? ` search-page-rank__row--top${index + 1}` : ""}`}
                                    onClick={() => openProduct(row.productId)}
                                >
                                    <View className={`search-page-rank__no search-page-rank__no--${index < 3 ? index + 1 : "plain"}`}>
                                        {index + 1}
                                    </View>
                                    {row.picThumb || row.picUrl ? (
                                        <Image
                                            className="search-page-rank__img"
                                            src={imageFormat(row.picThumb || row.picUrl || "")}
                                            mode="aspectFit"
                                        />
                                    ) : (
                                        <View className="search-page-rank__img search-page-rank__img--empty" />
                                    )}
                                    <View className="search-page-rank__name">
                                        <Text className="search-page-rank__name-text">{row.productName}</Text>
                                        {row.badge ? <Text className={badgeClass(row.badge)}>{row.badge}</Text> : null}
                                    </View>
                                </View>
                            ))
                        )}
                    </View>
                ) : null}
            </View>

            {config.showAiButton ? (
                <View className="search-page-ai-button" onClick={props.onAiButtonClick} onLongPress={props.onAiButtonClick}>
                    <Text className="search-page-ai-button__ai">Ai</Text>
                    <Text className="search-page-ai-button__text">{t(config.aiLabel)}</Text>
                </View>
            ) : null}
        </View>
    );
}
