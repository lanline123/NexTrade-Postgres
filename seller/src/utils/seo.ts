// H5 SEO meta 写入（照抄原产物主包 vP/_P）
function setMeta(attr: string, key: string, content: string) {
    let el = document.querySelector(`meta[${attr}="${key}"]`);
    if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, key);
        document.head.appendChild(el);
    }
    el.setAttribute("content", content);
}

export function setSeo(options: { title?: string; description?: string; keywords?: string; image?: string; url?: string; type?: string; robots?: string }) {
    const { title, description, keywords, image, url, type, robots } = options;
    if (title) document.title = title;
    if (description) setMeta("name", "description", description);
    if (keywords) setMeta("name", "keywords", keywords);
    if (robots) setMeta("name", "robots", robots);
    if (title) setMeta("property", "og:title", title);
    if (description) setMeta("property", "og:description", description);
    if (image) setMeta("property", "og:image", image);
    if (type) setMeta("property", "og:type", type);
    const canonical = (() => {
        const target = url || window.location.href;
        try {
            const parsed = new URL(target);
            const params = new URLSearchParams();
            if (parsed.searchParams.has("id")) params.set("id", parsed.searchParams.get("id") as string);
            parsed.search = params.toString();
            return parsed.toString();
        } catch {
            return target;
        }
    })();
    setMeta("property", "og:url", canonical);
    let link = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!link) {
        link = document.createElement("link");
        link.rel = "canonical";
        document.head.appendChild(link);
    }
    link.href = canonical;
}
