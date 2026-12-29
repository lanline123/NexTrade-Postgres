type Data = Record<string, any>;

// Only pass the source fields needed to fetch fresh products on the destination page.
export function suggestionUrl(source: Data, shopId: number, settings: Data) {
    const { productSelectType, productNumber, productIds, productCategoryId, productTag, productGroupId } = source;
    const type = Number(productSelectType);
    const products = {
        productSelectType: type, productNumber,
        productIds: type === 1 ? productIds : undefined,
        productCategoryId: type === 2 ? productCategoryId : undefined,
        productTag: type === 3 ? productTag : undefined,
        productGroupId: type === 5 ? productGroupId : undefined
    };
    const { showBadge, showPromotions, showMarketPrice } = settings;
    const config = { products, shopId, showBadge, showPromotions, showMarketPrice };
    return "/pages/search/suggestions?config=" + encodeURIComponent(JSON.stringify(config));
}

export function readSuggestionConfig(raw = "") {
    try {
        const data = JSON.parse(raw.startsWith("{") ? raw : decodeURIComponent(raw));
        if (![1, 2, 3, 4, 5].includes(data?.products?.productSelectType)) return null;
        const { products, shopId, showBadge, showPromotions, showMarketPrice } = data;
        return { products, shopId: Number(shopId) || -1, showBadge, showPromotions, showMarketPrice };
    } catch {
        return null;
    }
}
