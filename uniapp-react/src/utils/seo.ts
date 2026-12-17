export interface PageMetaOptions {
    title?: string;
    description?: string;
    keywords?: string;
    image?: string;
    url?: string;
    type?: string;
    robots?: string;
    /** og:site_name；未传时沿用 setSiteMeta 记住的站点名（站点级信息不随页面清除） */
    siteName?: string;
}

export interface SiteMetaOptions {
    /** 站点名（shopTitle），同时作为 og:site_name 的记忆值 */
    siteName?: string;
    title?: string;
    description?: string;
    keywords?: string;
}

const IS_H5 = process.env.TARO_ENV === "h5";

/**
 * canonical 保留的对象参数白名单（SEO-3 子线 C，逐页核实际路由参数）：
 * - id：商品/文章（资讯·帮助）详情等对象页的通用对象键
 * - shopId：店铺首页、商品详情（门店维度）、搜索结果（店内搜索）
 * - sn：商品详情按货号进入（product/productV1 的 option.sn）
 * - categoryId / cat：搜索结果的分类维度（option.categoryId / option.cat，两形态并存）
 * - brandId：搜索结果的品牌维度（option.brandId）
 * - shopCategoryId：搜索结果的店铺分类维度（option.shopCategoryId）
 * - articleSn：协议页按文章标识进入（login/mallAgreement 的 option.articleSn）
 * 其余一律剥除：追踪（utm_* / salesmanId / s / scene / from）、分页排序
 * （page / size / sort / order）、搜索词（keyWords，搜索页本就 noindex）、
 * 变体与预览（skuId / previewId / stamp）、页面形态（type，如 exchange
 * 兑换详情与普通商品详情同商品，canonical 归一到商品本身）。
 * 注：articleId 只是文章数据字段、不是路由参数（详情路由用 id），不入白名单。
 */
export const CANONICAL_ALLOWED_PARAMS = ["id", "shopId", "sn", "categoryId", "cat", "brandId", "shopCategoryId", "articleSn"] as const;

/** setSiteMeta 记住的站点名：页面级 setPageMeta 未传 siteName 时复用，避免 og:site_name 跨页消失 */
let rememberedSiteName = "";
/** 已应用页面级 meta 的 URL（pathname+search）：站点级兜底不得冲掉当前页已设的 meta */
let pageMetaAppliedFor = "";

export function setMetaTag(attr: string, key: string, content: string): void {
    if (!IS_H5) return;
    let el = document.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
    if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, key);
        document.head.appendChild(el);
    }
    el.setAttribute("content", content);
}

export function removeMetaTag(attr: string, key: string): void {
    if (!IS_H5) return;
    document.querySelector(`meta[${attr}="${key}"]`)?.remove();
}

/** 有值则输出、无值（未提供或空串）则移除旧标签：setPageMeta 的全量替换语义靠它清残留 */
function applyMetaTag(attr: string, key: string, content?: string): void {
    if (content && content.trim()) {
        setMetaTag(attr, key, content);
    } else {
        removeMetaTag(attr, key);
    }
}

function setLinkTag(rel: string, href: string): void {
    if (!IS_H5) return;
    let el = document.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
    if (!el) {
        el = document.createElement("link");
        el.rel = rel;
        document.head.appendChild(el);
    }
    el.href = href;
}

function removeLinkTag(rel: string): void {
    if (!IS_H5) return;
    document.querySelector(`link[rel="${rel}"]`)?.remove();
}

export function getCanonicalUrl(url?: string): string {
    if (!IS_H5) return url || "";
    const raw = url || window.location.href;
    try {
        const u = new URL(raw);
        const cleaned = new URLSearchParams();
        for (const key of CANONICAL_ALLOWED_PARAMS) {
            const value = u.searchParams.get(key);
            if (value) {
                cleaned.set(key, value);
            }
        }
        u.search = cleaned.toString();
        u.hash = "";
        return u.toString();
    } catch {
        return raw;
    }
}

function currentUrlKey(): string {
    return window.location.pathname + window.location.search;
}

/** Twitter 卡与 OG 同源镜像：有图用大图卡、无图用 summary；标题与描述皆无则整卡移除 */
function applyTwitterCard(title?: string, description?: string, image?: string): void {
    if (!title?.trim() && !description?.trim()) {
        removeMetaTag("name", "twitter:card");
        removeMetaTag("name", "twitter:title");
        removeMetaTag("name", "twitter:description");
        removeMetaTag("name", "twitter:image");
        return;
    }
    setMetaTag("name", "twitter:card", image?.trim() ? "summary_large_image" : "summary");
    applyMetaTag("name", "twitter:title", title);
    applyMetaTag("name", "twitter:description", description);
    applyMetaTag("name", "twitter:image", image);
}

/**
 * 页面级 meta：全量替换语义。本次未提供（或为空）的
 * description/keywords/robots/og/twitter 旧标签一律移除，上一页的 meta
 * 不再残留到本页；robots 传了才输出（如搜索页 noindex,follow），
 * 未传即清除上一页的 robots。
 * 例外：document.title 未传时不清空（回落由 TigLayout/setH5Title 的站点名兜底负责，
 * 清空只会留下空标题）；canonical/og:url 未传 url 时按当前地址重算
 * （白名单剥参），因此同样不会残留上一页的 canonical。
 */
export function setPageMeta(options: PageMetaOptions): void {
    if (!IS_H5) return;
    const { title, description, keywords, image, url, type, robots, siteName } = options;

    if (title && title.trim()) {
        document.title = title;
    }

    applyMetaTag("name", "description", description);
    applyMetaTag("name", "keywords", keywords);
    applyMetaTag("name", "robots", robots);

    applyMetaTag("property", "og:title", title);
    applyMetaTag("property", "og:description", description);
    applyMetaTag("property", "og:image", image);
    applyMetaTag("property", "og:type", type);
    if (siteName?.trim()) {
        rememberedSiteName = siteName;
    }
    applyMetaTag("property", "og:site_name", rememberedSiteName);

    const canonicalUrl = getCanonicalUrl(url);
    setMetaTag("property", "og:url", canonicalUrl);
    setLinkTag("canonical", canonicalUrl);

    applyTwitterCard(title, description, image);

    // 标题与描述皆空多半是配置未就绪时的空调用（如首页抢在基础配置前挂载），
    // 不登记为已应用，留给随后到达的站点级兜底补齐
    if (title?.trim() || description?.trim()) {
        pageMetaAppliedFor = currentUrlKey();
    }
}

/**
 * 站点级 meta 兜底（基础配置到达/刷新时由 store/config 调用）：
 * 当前页已应用页面级 meta 时只补 og:site_name，绝不冲掉页面自己的
 * title/description/keywords/robots（配置回前台刷新也会走到这里）；
 * 当前页尚无页面级 meta 时才把站点 title/description/keywords 落下去。
 */
export function setSiteMeta(options: SiteMetaOptions): void {
    if (!IS_H5) return;
    const { siteName, title, description, keywords } = options;

    if (siteName && siteName.trim()) {
        rememberedSiteName = siteName;
    }
    applyMetaTag("property", "og:site_name", rememberedSiteName);

    if (pageMetaAppliedFor && pageMetaAppliedFor === currentUrlKey()) {
        return;
    }

    if (title && title.trim()) {
        document.title = title;
    }
    applyMetaTag("name", "description", description);
    applyMetaTag("name", "keywords", keywords);
    applyMetaTag("property", "og:title", title);
    applyMetaTag("property", "og:description", description);
    applyMetaTag("property", "og:type", "website");

    const canonicalUrl = getCanonicalUrl();
    setMetaTag("property", "og:url", canonicalUrl);
    setLinkTag("canonical", canonicalUrl);

    applyTwitterCard(title, description);
}

/**
 * 路由切换时清除上一页注入的页面级 meta（description/keywords/robots/og/
 * twitter/canonical），未调用 setPageMeta 的页面不再继承上一页的 meta。
 * document.title 不在此清（新页 TigLayout/页面 meta 会接管）；
 * og:site_name 是站点级信息，清后按记忆值立即恢复。
 */
export function clearPageMeta(): void {
    if (!IS_H5) return;
    // 本页已设过页面级 meta（如文章列表在 useLoad 里同步 setPageMeta，
    // 可能早于守卫 effect 执行）时不清，避免把当前页自己的 meta 抹掉
    if (pageMetaAppliedFor && pageMetaAppliedFor === currentUrlKey()) {
        return;
    }
    pageMetaAppliedFor = "";
    removeMetaTag("name", "description");
    removeMetaTag("name", "keywords");
    removeMetaTag("name", "robots");
    removeMetaTag("property", "og:title");
    removeMetaTag("property", "og:description");
    removeMetaTag("property", "og:image");
    removeMetaTag("property", "og:type");
    removeMetaTag("property", "og:url");
    removeMetaTag("name", "twitter:card");
    removeMetaTag("name", "twitter:title");
    removeMetaTag("name", "twitter:description");
    removeMetaTag("name", "twitter:image");
    removeLinkTag("canonical");
    applyMetaTag("property", "og:site_name", rememberedSiteName);
}

export function setJsonLd(data: Record<string, any>): void {
    if (!IS_H5) return;
    const id = "seo-json-ld";
    let script = document.getElementById(id) as HTMLScriptElement | null;
    if (!script) {
        script = document.createElement("script");
        script.id = id;
        script.type = "application/ld+json";
        document.head.appendChild(script);
    }
    script.textContent = JSON.stringify(data);
}

export function clearJsonLd(): void {
    if (!IS_H5) return;
    const el = document.getElementById("seo-json-ld");
    if (el) {
        el.remove();
    }
}

export function extractDescription(html: string, maxLength: number = 150): string {
    if (!html) return "";
    const text = html
        .replace(/<[^>]+>/g, "")
        .replace(/\s+/g, " ")
        .trim();
    return text.length > maxLength ? text.substring(0, maxLength) + "..." : text;
}
