type Data = Record<string, any>;

export const gradientPresets = [
    { label: "暖橙雾白 · 三色", colorStops: [
        { color: "#fff0e3", position: 0 },
        { color: "#ffffff", position: 18 },
        { color: "#f3f3f3", position: 100 }
    ] },
    { label: "落霞晴空 · 四色", colorStops: [
        { color: "#fff3de", position: 0 },
        { color: "#ffdabd", position: 27 },
        { color: "#f5e8ff", position: 60 },
        { color: "#d8eaff", position: 100 }
    ] },
    { label: "白雾浅灰 · 三色", colorStops: [
        { color: "#ffffff", position: 0 },
        { color: "#f4f4f4", position: 16 },
        { color: "#f2f2f2", position: 100 }
    ] }
];

export function presetGradient(preset: typeof gradientPresets[number]) {
    return { gradient: 1, angle: 180, colorStops: preset.colorStops.map(stop => ({ ...stop })) };
}

export const cardColors = {
    cardColor: "#f8f8f8", titleColor: "#1c1c1c", nameColor: "#333333",
    briefColor: "#7c7c7c", priceColor: "#333333", marketColor: "#ababab",
    badgeColor: "#414141", badgeTextColor: "#ffffff", savingsColor: "#ff6900"
};

export const colorLabels: Record<keyof typeof cardColors, string> = {
    cardColor: "卡片底色", titleColor: "模块标题", nameColor: "商品名称",
    briefColor: "商品简介", priceColor: "商品售价", marketColor: "划线价",
    badgeColor: "标签底色", badgeTextColor: "标签文字", savingsColor: "优惠文字与边框"
};

export const defaults = {
    title: "精选推荐", showCover: 0, cover: { picUrl: "", picThumb: "" },
    waterfall: 1, portrait: 0, sortMode: "smart", backgroundColor: "#ffffff",
    ...cardColors, ...presetGradient(gradientPresets[0]),
    showBadge: 1, showBrief: 1, showSavings: 1, showMarketPrice: 1,
    showPromotions: 1, showSuggestions: 0, suggestionAfter: 4,
    suggestionProducts: { productSelectType: 4, productNumber: 0 }
};

type Promotion = { coupon?: string; gift?: boolean; discount?: boolean; discountLabel?: string };

export type Stop = { color: string; position: number };

export function gradientStops(d: Data): Stop[] {
    if (!Array.isArray(d.colorStops) || d.colorStops.length < 2) return defaults.colorStops;
    return d.colorStops.map((s: Stop) => ({
        color: s?.color || "#ffffff",
        position: Math.min(100, Math.max(0, Number(s?.position) || 0))
    }));
}

export function nextStop(stops: Stop[]): Stop {
    const sorted = [...stops].sort((a, b) => a.position - b.position);
    const edges = [{ ...sorted[0], position: 0 }, ...sorted, { ...sorted[sorted.length - 1], position: 100 }];
    let widest = -1;
    let next = sorted[0];
    for (let i = 1; i < edges.length; i++) {
        const gap = edges[i].position - edges[i - 1].position;
        if (gap > widest) {
            widest = gap;
            next = { color: edges[i - 1].color, position: Math.round(edges[i].position - gap / 2) };
        }
    }
    return next;
}

export function background(d: Data) {
    if (!Number(d.gradient)) return d.backgroundColor;
    const colors = gradientStops(d).sort((a, b) => a.position - b.position)
        .map(s => `${s.color} ${s.position}%`).join(", ");
    return `linear-gradient(${Number(d.angle ?? 180)}deg, ${colors})`;
}

const sales = (p: Data) => Number(p.sales ?? p.virtualSales) || 0;
const score = (p: Data) => 4 * Number(p.isBest === 1) + 2 * Number(p.isHot === 1) +
    Number(p.isNew === 1) + Math.log10(1 + Math.max(0, sales(p)));

export function orderProducts<T extends Data>(items: T[], mode: string) {
    if (mode === "source") return items;
    if (mode === "sales") return [...items].sort((a, b) => sales(b) - sales(a));
    return [...items].sort((a, b) =>
        Number(a.productStock === 0) - Number(b.productStock === 0) || score(b) - score(a));
}

export function cardInfo(p: Data, d: Data) {
    const badge = Number(d.showBadge) && (p.isNew === 1 ? "新品" : p.isHot === 1 ? "热销" : p.isBest === 1 ? "精选" : "");
    const partial = p.inquiryState === "partial";
    const inquiry = p.inquiryState === "all" || (!p.inquiryState && Number(p.isInquiry) === 1);
    const price = partial ? p.minPricedPrice : p.productPrice;
    const diff = Math.round((Number(p.marketPrice) - Number(price)) * 100);
    const reduced = !partial && !inquiry && p.priceVisible !== false && price != null && price !== "" && diff > 0;
    const promo: Promotion = p.priceVisible === false || inquiry || !Number(d.showPromotions) ? {} : p.cardPromotion ?? {};
    const coupon = typeof promo.coupon === "string" ? promo.coupon.trim() : "";
    const tags: string[] = [];
    if (promo.discount) tags.push(coupon || promo.gift ? "折" : promo.discountLabel || "折扣");
    if (promo.gift) tags.push("限赠");
    const showSavings = reduced && Number(d.showSavings) && !coupon && !tags.length;
    return { badge, price, inquiry, partial, coupon, tags, savings: showSavings ? diff / 100 : 0,
        market: reduced && Number(d.showMarketPrice) ? p.marketPrice : null };
}

// Measure the natural card height including its bottom gutter. Grid places each
// successive card in the first available column, preserving DOM reading order.
export function measureGrid(grid: HTMLElement | null, enabled: boolean) {
    if (!grid || !enabled || typeof ResizeObserver === "undefined") return;
    const cells = Array.from(grid.querySelectorAll<HTMLElement>(".sg-cell"));
    const observer = new ResizeObserver(entries => {
        for (const { target } of entries) {
            const cell = target as HTMLElement;
            cell.style.gridRowEnd = "span " + Math.max(1, Math.ceil(cell.offsetHeight));
        }
    });
    grid.classList.add("sg-flow");
    cells.forEach(cell => {
        cell.style.gridRowEnd = "span " + Math.max(1, cell.offsetHeight);
        observer.observe(cell);
    });
    return () => {
        observer.disconnect();
        grid.classList.remove("sg-flow");
        cells.forEach(cell => cell.style.removeProperty("grid-row-end"));
    };
}

export function suggestionPreview(d: Data) {
    const source = d.suggestionProducts;
    if (!Number(d.showSuggestions) || !source) return undefined;
    const limit = Number(source.productNumber);
    if (Number(source.productSelectType) !== 1 && limit > 0 && limit < 4) return undefined;
    return { ...source, productNumber: 4 };
}

export function suggestionIndex(d: Data, count: number) {
    return Math.min(count, Math.max(0, Math.floor(Number(d.suggestionAfter) || 0)));
}
