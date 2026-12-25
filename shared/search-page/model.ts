// 搜索页模块（type="searchPage"）共享模型：admin 编辑器与 uniapp 前台共引，纯 TS、无框架依赖。
//
// 引用路径口径（与 shared/aurora-header 先例一致：两边 tsconfig 的 include 都只有 src、
// 无 shared 别名，靠相对路径跨出工程根目录被 bundler/taro 解析；import 不带扩展名）：
//   admin  admin-semi/src/pages/decorateEditorH5/modules/search/searchPage/*
//          -> "../../../../../../../shared/search-page/model"        （7 级 ../，同 auroraHeader）
//   uniapp uniapp-react/src/store/* -> "../../../shared/search-page/model"（3 级 ../）
//          uniapp-react/src/pages/search/* -> "../../../../shared/search-page/model"（4 级）
//          uniapp-react/src/pages/decoratePreview/configPages/*
//          -> "../../../../../shared/search-page/model"              （5 级 ../）
// 文件不在上述位置时按所在目录深度数 ../ 到仓库根再接 shared/search-page/model。

/**
 * 猜你想搜词条来源（千人千面三层 + 手配）：
 * manual = 装修手配词（优先展示）；personal = 个人历史相关；
 * hot = 全站热词；new = 新品词。后三者由后端
 * POST search/searchGuess/recommend 按 personal→hot→new 顺序返回。
 */
export type SearchGuessSource = "manual" | "personal" | "hot" | "new";

export interface SearchGuessWord {
    text: string;
    badge?: string; // 新品 / 荐 / 热 / 自定义短字
    source?: SearchGuessSource; // 手配词可省略（等同 manual）；推荐接口词条带来源
}

export interface SearchBanner {
    picUrl: string;
    picThumb?: string;
    picLink?: string;
    picTitle?: string;
}

export type SearchRankSource = "sale" | "hot" | "new" | "best" | "manual";

export interface SearchRankProduct {
    productId: number;
    productName: string;
    picUrl?: string;
    picThumb?: string;
    badge?: string;
}

export interface SearchRankTab {
    title: string;
    source: SearchRankSource;
    products?: SearchRankProduct[]; // manual 手选快照；非 manual 时保留以便切回 manual 不丢
}

export interface SearchPageConfig {
    placeholder: string; // 占位热词，空提交用它搜索
    aiDefaultOn: boolean;
    showHistory: boolean;
    showGuess: boolean;
    /** 手配猜词：猜你想搜第一层，优先于个人/热词/新品展示 */
    guessWords: SearchGuessWord[];
    /** 猜你想搜来源开关（手配层恒开，不受此三开关影响） */
    guessUsePersonal: boolean; // 个人历史相关
    guessUseHot: boolean; // 全站热词
    guessUseNew: boolean; // 新品词
    showAiToggle: boolean;
    submitLabel: string;
    aiLabel: string;
    /**
     * @deprecated 不再使用：历史固定最多两行、按当前屏幕宽度实测排版，
     * 超出两行的最旧词真删存储（无折叠/展开）。字段保留仅为兼容存量装修数据，
     * normalize 仍守卫钳制，但任何渲染/设置面都不应再读它。
     */
    historyCount: number;
    guessCount: number; // 猜你想搜每批条数（刷新轮换分批）
    bannerHeight: number;
    bannerRadius: number;
    bannerInterval: number;
    bannerAutoplay: boolean;
    bannerDots: boolean;
    showBanner: boolean;
    banners: SearchBanner[];
    showRank: boolean;
    rankTabs: SearchRankTab[];
    rankCount: number; // 每榜条数，默认 10，钳制 3–30
    showAiButton: boolean;
    accentColor: string; // 默认 #ff6900；空串 = 跟随主题 --general
    backgroundColor: string; // 默认 #ffffff
}

// 编辑器/前台做数量上限提示时共用，避免各写一份数字。
export const SEARCH_PAGE_LIMITS = {
    guessWords: 24,
    banners: 10,
    rankTabs: 6,
    rankProducts: 30,
    rankCountMin: 3,
    rankCountMax: 30
} as const;

// 只读常量：要可编辑副本请用 normalizeSearchPageConfig(undefined)（深拷贝），不要直接改它。
export const defaultSearchPageConfig: SearchPageConfig = {
    placeholder: "搜索商品",
    aiDefaultOn: false,
    showHistory: true,
    showGuess: true,
    guessWords: [
        { text: "无线耳机", badge: "热" },
        { text: "快充充电宝", badge: "荐" },
        { text: "保温杯", badge: "新品" },
        { text: "蓝牙音箱" },
        { text: "机械键盘", badge: "热" },
        { text: "电动牙刷", badge: "荐" },
        { text: "折叠雨伞" },
        { text: "护眼台灯", badge: "新品" }
    ],
    guessUsePersonal: true,
    guessUseHot: true,
    guessUseNew: true,
    showAiToggle: true,
    submitLabel: "搜索",
    aiLabel: "问AI或按住说话",
    historyCount: 3, // @deprecated 见 SearchPageConfig.historyCount，仅兼容存量数据
    guessCount: 4,
    bannerHeight: 209,
    bannerRadius: 14,
    bannerInterval: 3,
    bannerAutoplay: true,
    bannerDots: false,
    showBanner: true,
    banners: [],
    showRank: true,
    rankTabs: [
        { title: "热销榜", source: "sale" },
        { title: "新品榜", source: "new" },
        { title: "精品榜", source: "best" }
    ],
    rankCount: 10,
    showAiButton: true,
    accentColor: "#ff6900",
    backgroundColor: "#ffffff"
};

const GUESS_SOURCES: readonly SearchGuessSource[] = ["manual", "personal", "hot", "new"];
const RANK_SOURCES: readonly SearchRankSource[] = ["sale", "hot", "new", "best", "manual"];
const RANK_SOURCE_TITLES: Record<SearchRankSource, string> = {
    sale: "热销榜",
    hot: "热门榜",
    new: "新品榜",
    best: "精品榜",
    manual: "精选榜"
};

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

// 字符串守卫：非字符串/空白回退 fallback；maxLen 防脏数据撑爆存储与版面。
function text(value: unknown, fallback: string, maxLen: number): string {
    if (typeof value !== "string") return fallback;
    const trimmed = value.trim();
    return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

// 可选字符串：无有效值时返回 undefined，调用方据此省略字段（不留空串占位）。
function optionalText(value: unknown, maxLen: number): string | undefined {
    if (typeof value !== "string") return undefined;
    const trimmed = value.trim();
    return trimmed ? trimmed.slice(0, maxLen) : undefined;
}

// 布尔守卫：装修数据里常见 1/0 写法，一并接受；其余回退默认。
function bool(value: unknown, fallback: boolean): boolean {
    if (typeof value === "boolean") return value;
    if (value === 1) return true;
    if (value === 0) return false;
    return fallback;
}

function normalizeGuessWords(value: unknown): SearchGuessWord[] {
    if (!Array.isArray(value)) return defaultSearchPageConfig.guessWords.map(word => ({ ...word }));
    const words: SearchGuessWord[] = [];
    for (const item of value) {
        if (words.length >= SEARCH_PAGE_LIMITS.guessWords) break;
        // 容忍纯字符串词条（手写/旧数据），统一成对象形态。
        const wordText = typeof item === "string" ? optionalText(item, 30)
            : isRecord(item) ? optionalText(item.text, 30) : undefined;
        if (!wordText) continue;
        const badge = isRecord(item) ? optionalText(item.badge, 6) : undefined;
        const source = isRecord(item) && GUESS_SOURCES.includes(item.source as SearchGuessSource)
            ? (item.source as SearchGuessSource) : undefined;
        const word: SearchGuessWord = { text: wordText };
        if (badge) word.badge = badge;
        if (source) word.source = source;
        words.push(word);
    }
    return words;
}

function normalizeBanners(value: unknown): SearchBanner[] {
    if (!Array.isArray(value)) return [];
    const banners: SearchBanner[] = [];
    for (const item of value) {
        if (banners.length >= SEARCH_PAGE_LIMITS.banners) break;
        if (!isRecord(item)) continue;
        const picUrl = optionalText(item.picUrl, 2048);
        if (!picUrl) continue; // 无图横幅无渲染意义，直接丢弃
        const banner: SearchBanner = { picUrl };
        const picThumb = optionalText(item.picThumb, 2048);
        const picLink = optionalText(item.picLink, 2048);
        const picTitle = optionalText(item.picTitle, 60);
        if (picThumb) banner.picThumb = picThumb;
        if (picLink) banner.picLink = picLink;
        if (picTitle) banner.picTitle = picTitle;
        banners.push(banner);
    }
    return banners;
}

function normalizeRankProducts(value: unknown): SearchRankProduct[] | undefined {
    if (!Array.isArray(value)) return undefined;
    const products: SearchRankProduct[] = [];
    const seen = new Set<number>();
    for (const item of value) {
        if (products.length >= SEARCH_PAGE_LIMITS.rankProducts) break;
        if (!isRecord(item)) continue;
        // productId 容忍数字字符串（接口/旧快照常见），必须是正整数。
        const productId = typeof item.productId === "string" ? Number(item.productId) : item.productId;
        if (typeof productId !== "number" || !Number.isInteger(productId) || productId <= 0) continue;
        if (seen.has(productId)) continue; // 手选榜单去重，防列表 key 撞车
        const productName = optionalText(item.productName, 120);
        if (!productName) continue;
        seen.add(productId);
        const product: SearchRankProduct = { productId, productName };
        const picUrl = optionalText(item.picUrl, 2048);
        const picThumb = optionalText(item.picThumb, 2048);
        const badge = optionalText(item.badge, 6);
        if (picUrl) product.picUrl = picUrl;
        if (picThumb) product.picThumb = picThumb;
        if (badge) product.badge = badge;
        products.push(product);
    }
    return products.length ? products : undefined;
}

function normalizeRankTabs(value: unknown): SearchRankTab[] {
    if (!Array.isArray(value)) {
        return defaultSearchPageConfig.rankTabs.map(tab => ({ ...tab }));
    }
    const tabs: SearchRankTab[] = [];
    for (const item of value) {
        if (tabs.length >= SEARCH_PAGE_LIMITS.rankTabs) break;
        if (!isRecord(item)) continue;
        const source = RANK_SOURCES.includes(item.source as SearchRankSource)
            ? (item.source as SearchRankSource)
            : "sale"; // 枚举外/缺失回退热销榜，保住这个页签可用
        const title = text(item.title, RANK_SOURCE_TITLES[source], 12);
        const tab: SearchRankTab = { title, source };
        const products = normalizeRankProducts(item.products);
        if (products) tab.products = products;
        tabs.push(tab);
    }
    return tabs;
}

function normalizeRankCount(value: unknown): number {
    const count = typeof value === "string" ? Number(value) : value;
    if (typeof count !== "number" || !Number.isFinite(count)) return defaultSearchPageConfig.rankCount;
    return Math.min(SEARCH_PAGE_LIMITS.rankCountMax,
        Math.max(SEARCH_PAGE_LIMITS.rankCountMin, Math.round(count)));
}

/**
 * 深合并 + 类型守卫 + 钳制。未知字段一律丢弃（逐字段重建，不 spread 原始数据）。
 * 数组字段给了数组就尊重其内容（含空数组 = 用户已清空）；没给/类型不对才回退 defaults。
 * 返回值永远是全新对象，可直接当编辑器工作副本改。
 */
export function normalizeSearchPageConfig(raw: unknown): SearchPageConfig {
    const data: Raw = isRecord(raw) ? raw : {};
    const base = defaultSearchPageConfig;
    const bounded = (key: keyof SearchPageConfig, min: number, max: number) => {
        const n = Number(data[key]);
        return data[key] == null || data[key] === "" || !Number.isFinite(n)
            ? Number(base[key]) : Math.min(max, Math.max(min, Math.round(n)));
    };
    return {
        placeholder: text(data.placeholder, base.placeholder, 30),
        aiDefaultOn: bool(data.aiDefaultOn, base.aiDefaultOn),
        showHistory: bool(data.showHistory, base.showHistory),
        showGuess: bool(data.showGuess, base.showGuess),
        guessWords: normalizeGuessWords(data.guessWords),
        guessUsePersonal: bool(data.guessUsePersonal, base.guessUsePersonal),
        guessUseHot: bool(data.guessUseHot, base.guessUseHot),
        guessUseNew: bool(data.guessUseNew, base.guessUseNew),
        showAiToggle: bool(data.showAiToggle, base.showAiToggle),
        submitLabel: text(data.submitLabel, base.submitLabel, 6),
        aiLabel: text(data.aiLabel, base.aiLabel, 18),
        historyCount: bounded("historyCount", 1, 10),
        guessCount: bounded("guessCount", 1, 12),
        bannerHeight: bounded("bannerHeight", 80, 500),
        bannerRadius: bounded("bannerRadius", 0, 60),
        bannerInterval: bounded("bannerInterval", 2, 15),
        bannerAutoplay: bool(data.bannerAutoplay, base.bannerAutoplay),
        bannerDots: bool(data.bannerDots, base.bannerDots),
        showBanner: bool(data.showBanner, base.showBanner),
        banners: normalizeBanners(data.banners),
        showRank: bool(data.showRank, base.showRank),
        rankTabs: normalizeRankTabs(data.rankTabs),
        rankCount: normalizeRankCount(data.rankCount),
        showAiButton: bool(data.showAiButton, base.showAiButton),
        // accentColor 空串有语义（跟随主题 --general），显式给空串时保留，不回退默认橙。
        accentColor: typeof data.accentColor === "string"
            ? data.accentColor.trim().slice(0, 64)
            : base.accentColor,
        backgroundColor: text(data.backgroundColor, base.backgroundColor, 64)
    };
}
