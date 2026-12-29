/** One ordered list for the editor, live preview and storefront. Missing = legacy, [] = intentionally empty. */
export const detailLabels = {
    image: "商品主图", price: "商品价格", title: "商品标题", brief: "商品卖点", detail: "图文详情",
    coupon: "领券优惠", activity: "拼团活动", sku: "规格选择", spec: "规格参数", delivery: "配送信息",
    service: "服务保障", shop: "店铺信息", review: "商品评价", questions: "商品问答",
    afterSale: "售后服务", related: "商品推荐", recommend: "猜你喜欢", buy: "底部购买栏"
};

export type DetailKey = keyof typeof detailLabels;
export interface DetailBlock { key: DetailKey; visible: boolean }
export const detailKeys = Object.keys(detailLabels) as DetailKey[];
export const detailPresets: { name: string; description: string; cards?: boolean; keys: DetailKey[] }[] = [
    { name: "标准版", cards: true, description: "通栏主图、卡片与页签", keys: ["image", "price", "coupon", "title", "brief", "activity", "sku", "delivery", "service", "review", "questions", "related", "detail", "spec", "afterSale", "recommend", "buy"] },
    { name: "极简版", description: "突出商品与购买入口", keys: ["image", "title", "price", "sku", "detail", "buy"] },
    { name: "营销版", description: "优惠、拼团与商品推荐", keys: ["image", "price", "coupon", "activity", "title", "brief", "sku", "review", "recommend", "detail", "service", "buy"] },
    { name: "品牌版", description: "优先展示卖点与图文", keys: ["image", "title", "brief", "price", "shop", "detail", "spec", "service", "afterSale", "review", "buy"] }
];

export function makeBlocks(keys: DetailKey[]): DetailBlock[] {
    return keys.map(key => ({ key, visible: true }));
}

export function readBlocks(raw: unknown): DetailBlock[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const blocks: DetailBlock[] = [];
    const seen = new Set<DetailKey>();
    for (const item of raw) {
        if (!detailKeys.includes(item?.key) || seen.has(item.key)) continue;
        seen.add(item.key);
        blocks.push({ key: item.key, visible: ![false, 0, "0", "false"].includes(item.visible) });
    }
    // The fixed action bar is always last, even after dragging in another block.
    return [...blocks.filter(b => b.key !== "buy"), ...blocks.filter(b => b.key === "buy")];
}

export function insertBlock(blocks: DetailBlock[], key: DetailKey, index = blocks.length): DetailBlock[] {
    if (blocks.some(b => b.key === key)) return blocks.map(b => b.key === key ? { key, visible: true } : b);
    const next = blocks.slice();
    next.splice(index, 0, { key, visible: true });
    return readBlocks(next)!;
}

/** Card-specific defaults are stored separately so changing presets never overwrites legacy styles. */
export const cardDefaults = {
    imageRatio: "1:1", imageMargin: 0, imageMode: 2, imageRadiusStyle: "square",
    titleSize: "medium", titleMaxLines: 2, titleColor: "#181818",
    priceColor: "#ed6c30", marketPriceColor: "#aaa", backgroundColor: "#f5f5f5",
    contentBackgroundColor: "#ffffff", showHome: false, showCollect: true,
    showCart: true, showService: true, buyBarStyle: 1, buttonRadius: 40
};

export function resolveDetailStyle<T extends { cardLayout?: boolean; cardSettings?: object }>(data: T): T {
    return data.cardLayout ? { ...data, ...cardDefaults, ...data.cardSettings } : data;
}
