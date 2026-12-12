import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * SEO-3 子线 C（H5 注入四缺陷）回归测试：
 * robots 输出 / canonical 对象参数白名单 / 跨页残留清除 / og:site_name + Twitter 卡。
 * seo.ts 的 IS_H5 在模块加载时求值，故逐用例 stubEnv 后动态导入，
 * 同时隔离 rememberedSiteName / pageMetaAppliedFor 等模块级状态。
 */
async function loadSeo() {
    vi.resetModules();
    vi.stubEnv("TARO_ENV", "h5");
    return import("./seo");
}

function metaContent(attr: string, key: string): string | null {
    return document.querySelector(`meta[${attr}="${key}"]`)?.getAttribute("content") ?? null;
}

function canonicalHref(): string | null {
    return document.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? null;
}

describe("utils/seo (H5 meta 注入)", () => {
    beforeEach(() => {
        document.head.innerHTML = "";
        document.title = "";
        window.history.pushState(null, "", "/mobile/pages/index/index");
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it("robots 传了才输出，未传时清除上一页残留", async () => {
        const { setPageMeta } = await loadSeo();
        setPageMeta({ title: "搜索结果", description: "d", robots: "noindex,follow" });
        expect(metaContent("name", "robots")).toBe("noindex,follow");

        setPageMeta({ title: "商品", description: "d2" });
        expect(metaContent("name", "robots")).toBeNull();
    });

    it("canonical 保留对象参数白名单，剥追踪/分页/搜索词/变体参数与 hash", async () => {
        const { getCanonicalUrl } = await loadSeo();
        expect(
            getCanonicalUrl(
                "https://example.com/mobile/pages/shop/index?shopId=7&utm_source=x&page=2&salesmanId=9&previewId=1#frag"
            )
        ).toBe("https://example.com/mobile/pages/shop/index?shopId=7");
        expect(getCanonicalUrl("https://example.com/mobile/pages/product/index?sn=ABC&skuId=3&type=exchange")).toBe(
            "https://example.com/mobile/pages/product/index?sn=ABC"
        );
        expect(
            getCanonicalUrl("https://example.com/mobile/pages/search/result?categoryId=5&brandId=6&keyWords=phone&sort=price")
        ).toBe("https://example.com/mobile/pages/search/result?categoryId=5&brandId=6");
        expect(getCanonicalUrl("https://example.com/mobile/pages/article/news/detail?id=42&from=share")).toBe(
            "https://example.com/mobile/pages/article/news/detail?id=42"
        );
        // 空值对象参数不进 canonical
        expect(getCanonicalUrl("https://example.com/mobile/pages/product/index?id=&shopId=2")).toBe(
            "https://example.com/mobile/pages/product/index?shopId=2"
        );
    });

    it("setPageMeta 全量替换：未提供的 keywords/og/twitter 旧标签被移除，canonical 按当前页重算", async () => {
        const { setPageMeta } = await loadSeo();
        window.history.pushState(null, "", "/mobile/pages/product/index?id=1&utm_source=x");
        setPageMeta({
            title: "商品 - 站点",
            description: "商品描述",
            keywords: "商品词",
            image: "https://example.com/p.jpg",
            type: "product",
            robots: "noindex,follow"
        });
        expect(metaContent("name", "keywords")).toBe("商品词");
        expect(canonicalHref()).toContain("id=1");
        expect(canonicalHref()).not.toContain("utm_source");

        window.history.pushState(null, "", "/mobile/pages/coupon/index");
        setPageMeta({ title: "优惠券中心 - 站点", description: "领取优惠券" });
        expect(document.title).toBe("优惠券中心 - 站点");
        expect(metaContent("name", "description")).toBe("领取优惠券");
        expect(metaContent("name", "keywords")).toBeNull();
        expect(metaContent("name", "robots")).toBeNull();
        expect(metaContent("property", "og:image")).toBeNull();
        expect(metaContent("property", "og:type")).toBeNull();
        expect(metaContent("name", "twitter:image")).toBeNull();
        expect(canonicalHref()).toBe(`${window.location.origin}/mobile/pages/coupon/index`);
        expect(metaContent("property", "og:url")).toBe(canonicalHref());
    });

    it("og:site_name 与 Twitter 卡随页面 meta 输出，有图大图卡、无图 summary", async () => {
        const { setPageMeta } = await loadSeo();
        setPageMeta({
            title: "商品 - 站点",
            description: "描述",
            image: "https://example.com/p.jpg",
            type: "product",
            siteName: "站点"
        });
        expect(metaContent("property", "og:site_name")).toBe("站点");
        expect(metaContent("name", "twitter:card")).toBe("summary_large_image");
        expect(metaContent("name", "twitter:title")).toBe("商品 - 站点");
        expect(metaContent("name", "twitter:description")).toBe("描述");
        expect(metaContent("name", "twitter:image")).toBe("https://example.com/p.jpg");

        // 未传 siteName 时沿用记住的站点名；无图降为 summary 且 twitter:image 移除
        setPageMeta({ title: "资讯 - 站点", description: "资讯描述", type: "article" });
        expect(metaContent("property", "og:site_name")).toBe("站点");
        expect(metaContent("name", "twitter:card")).toBe("summary");
        expect(metaContent("name", "twitter:image")).toBeNull();
    });

    it("setSiteMeta 不冲掉当前页已设的页面级 meta，只补 og:site_name", async () => {
        const { setPageMeta, setSiteMeta } = await loadSeo();
        window.history.pushState(null, "", "/mobile/pages/search/result?keyWords=phone");
        setPageMeta({ title: "搜索结果 - 站点", description: "搜索描述", robots: "noindex,follow" });

        // 基础配置回前台刷新走到站点级兜底：页面 meta 必须原样保留
        setSiteMeta({ siteName: "站点", title: "站点", description: "站点描述", keywords: "站点词" });
        expect(document.title).toBe("搜索结果 - 站点");
        expect(metaContent("name", "description")).toBe("搜索描述");
        expect(metaContent("name", "robots")).toBe("noindex,follow");
        expect(metaContent("name", "keywords")).toBeNull();
        expect(metaContent("property", "og:site_name")).toBe("站点");
    });

    it("setSiteMeta 在当前页无页面级 meta 时落站点 title/description/keywords", async () => {
        const { setSiteMeta } = await loadSeo();
        setSiteMeta({ siteName: "站点", title: "站点", description: "站点描述", keywords: "站点词" });
        expect(document.title).toBe("站点");
        expect(metaContent("name", "description")).toBe("站点描述");
        expect(metaContent("name", "keywords")).toBe("站点词");
        expect(metaContent("property", "og:site_name")).toBe("站点");
        expect(canonicalHref()).toBe(`${window.location.origin}/mobile/pages/index/index`);
    });

    it("clearPageMeta 清除页面级残留并恢复 og:site_name，不动 document.title", async () => {
        const { setPageMeta, setSiteMeta, clearPageMeta } = await loadSeo();
        setSiteMeta({ siteName: "站点", title: "站点", description: "站点描述", keywords: "站点词" });
        window.history.pushState(null, "", "/mobile/pages/product/index?id=1");
        setPageMeta({ title: "商品 - 站点", description: "描述", keywords: "词", image: "https://example.com/p.jpg", type: "product" });

        // 路由切换到未设 meta 的页面
        window.history.pushState(null, "", "/mobile/pages/member/index");
        clearPageMeta();
        expect(metaContent("name", "description")).toBeNull();
        expect(metaContent("name", "keywords")).toBeNull();
        expect(metaContent("property", "og:title")).toBeNull();
        expect(metaContent("property", "og:image")).toBeNull();
        expect(metaContent("name", "twitter:card")).toBeNull();
        expect(canonicalHref()).toBeNull();
        expect(metaContent("property", "og:site_name")).toBe("站点");
        expect(document.title).toBe("商品 - 站点");
    });

    it("clearPageMeta 不清当前页自己已设的 meta（useLoad 同步设 meta 早于守卫 effect 的时序）", async () => {
        const { setPageMeta, clearPageMeta } = await loadSeo();
        window.history.pushState(null, "", "/mobile/pages/article/news/list");
        setPageMeta({ title: "资讯列表 - 站点", description: "资讯描述" });
        clearPageMeta();
        expect(metaContent("name", "description")).toBe("资讯描述");
        expect(canonicalHref()).toBe(`${window.location.origin}/mobile/pages/article/news/list`);
    });
});
