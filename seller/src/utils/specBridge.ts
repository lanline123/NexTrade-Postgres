import { ref } from "vue";
import request from "@/utils/request";
import { parseArray } from "@/utils/index";

// 商品编辑 <-> 规格页桥 + 商品相关 API（照抄原产物 specBridge chunk）
export const getProductDetailById = (id: number | string) => request({ url: "product/product/detail", method: "get", params: { id } });
export const getProductConfig = (params: any) => request({ url: "product/product/config", method: "get", params });
// action: create / copy / update
export const submitProduct = (action: string, data: any) => request({ url: "product/product/" + action, method: "post", data });
export const auditProductAgain = (data: any) => request({ url: "product/product/auditAgain", method: "post", data });
export const getAllCategory = (shopId?: number | string) => request({ url: "product/category/getAllCategory", method: "get", params: shopId ? { shopId } : {} });
export const searchBrand = () => request({ url: "product/brand/search", method: "get" });
export const getProductShippingTplList = () => request({ url: "product/product/shippingTplList", method: "get" });
export const getGiftCardGroups = (params: any) => request({ url: "promotion/giftCardGroups/getGiftCardGroups", method: "get", params });
export const getGiftCardGroupDetail = (params: any) => request({ url: "promotion/giftCardGroups/detail", method: "get", params });
export const getReservationTplList = (params: any) => request({ url: "o2o/reservationTpl/list", method: "get", params: params || {} });

export interface SkuAttr {
    attrName: string;
    attrValue: string;
}

export function emptySkuFields() {
    return { skuPrice: "", skuStock: "", marketPrice: "", costPrice: "", skuSn: "", skuTsn: "" };
}

export function parseSkuAttrs(sku: any): SkuAttr[] {
    const fromData = parseArray(sku.skuData)
        .map((item: any) => ({ attrName: item.name || "", attrValue: item.value || "" }))
        .filter((item: SkuAttr) => item.attrValue);
    if (fromData.length) return fromData;
    if (!sku.skuValue) return [];
    return String(sku.skuValue)
        .split("|")
        .map((part: string) => {
            const index = part.indexOf(":");
            return index < 0 ? { attrName: "", attrValue: part } : { attrName: part.slice(0, index), attrValue: part.slice(index + 1) };
        })
        .filter((item: SkuAttr) => item.attrValue);
}

export function normalizeSkuList(list: any[] = []): any[] {
    return list.map((sku) => {
        if (sku.attrs?.length || sku.attrValues?.length) return sku;
        const attrs = parseSkuAttrs(sku);
        if (!attrs.length) return sku;
        sku.attrs = attrs;
        sku.attrNames = attrs.map((attr) => attr.attrName);
        sku.attrValues = attrs.map((attr) => attr.attrValue);
        return sku;
    });
}

export function skuAttrText(sku: any): string {
    const fromAttrs = (sku.attrs || []).map((attr: SkuAttr) => attr.attrValue).filter(Boolean);
    if (fromAttrs.length) return fromAttrs.join(" / ");
    const fromValues = (sku.attrValues || []).filter(Boolean);
    if (fromValues.length) return fromValues.join(" / ");
    const parsed = parseSkuAttrs(sku).map((attr) => attr.attrValue).filter(Boolean);
    return parsed.length ? parsed.join(" / ") : "默认规格";
}

// 规格组合笛卡尔积，保留已有 sku 数据（按 skuValue 匹配）
export function buildSkuCombinations(attrGroups: any[], existing: any[] = []): any[] {
    const groups = (attrGroups || []).filter((group) => group.attrName?.trim() && group.attrList.length);
    if (!groups.length) return [];
    let combinations: SkuAttr[][] = [[]];
    for (const group of groups) {
        const next: SkuAttr[][] = [];
        for (const combination of combinations) {
            for (const item of group.attrList) {
                next.push([...combination, { attrName: group.attrName, attrValue: item.attrValue }]);
            }
        }
        combinations = next;
    }
    const existingMap = new Map((existing || []).map((sku) => [sku.skuValue, sku]));
    return combinations.map((attrs) => {
        const skuValue = attrs.map((attr) => `${attr.attrName}:${attr.attrValue}`).join("|");
        return {
            ...(existingMap.get(skuValue) || emptySkuFields()),
            attrs,
            attrNames: attrs.map((attr) => attr.attrName),
            attrValues: attrs.map((attr) => attr.attrValue),
            skuValue
        };
    });
}

// 市场价倍率（setting/config/productSettings，模块级缓存）
let marketPriceRate: number | null = null;
let marketPriceRatePromise: Promise<number> | null = null;
export function useMarketPriceRate() {
    const rate = ref(marketPriceRate ?? 0);
    (async () => {
        if (marketPriceRate === null) {
            if (!marketPriceRatePromise) {
                marketPriceRatePromise = request({ url: "setting/config/productSettings", method: "get" })
                    .then((data: any) => {
                        marketPriceRate = Number(data?.marketPriceRate) || 0;
                        return marketPriceRate;
                    })
                    .catch(() => {
                        marketPriceRate = 0;
                        return 0;
                    });
            }
            rate.value = await marketPriceRatePromise;
        } else {
            rate.value = marketPriceRate;
        }
    })();
    return {
        rate,
        recalcMarketPrice: (sku: any) => {
            if (!rate.value) return;
            if (sku.marketPrice !== "" && sku.marketPrice != null) return;
            if (sku.skuPrice === "" || sku.skuPrice == null) return;
            const price = Number(sku.skuPrice);
            if (!isNaN(price)) sku.marketPrice = (price * rate.value).toFixed(2);
        }
    };
}

// edit <-> spec 页间状态桥
let bridgeState: any = null;
export const setSpecBridge = (state: any) => {
    bridgeState = state;
};
export const getSpecBridge = () => bridgeState;
