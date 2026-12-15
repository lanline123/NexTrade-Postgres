import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { getWholesaleBuyRule } from "@/api/wholesale/product";
import { useWholesaleStore } from "@/store/wholesale";
import { getRepresentativeMoq } from "@/utils/wholesale";
import type { BuyRule } from "@/types/wholesale/buyRule";
import type { WholesalePriceTier } from "@/types/wholesale/price";
import type { SkuList } from "@/types/product/product";

/**
 * 批发阶梯展示模型（由 WholesaleSkuPopup 广播，供详情页外部阶梯表同源渲染）
 */
export interface WholesaleDisplayModel {
    tiers: { tierMinQty: number; qtyText: string; displayPrice: string }[];
    singleRange: { minPrice: string; maxPrice: string; isRange: boolean } | null;
}

export interface UseWholesaleOptions {
    /** 商品详情（来自 useProductDetail） */
    product: any;
    /** SKU 列表（来自 useProductDetail） */
    skuList: SkuList[];
    /** SPU 兜底零售价（来自 useProductDetail） */
    productPrice: string;
}

/**
 * 商品详情页批发能力 Hook（自 Java pages/product/composables/useWholesale.ts 等价移植，Vue ref → React state）
 * 承载批发身份判定、阶梯价、起批规则与展示模型；与零售 specification 互斥（弹层批次完成后切换）。
 */
export function useWholesale({ product, skuList, productPrice }: UseWholesaleOptions) {
    const showWholesale = useWholesaleStore((s) => s.showWholesale);
    /** 批发阶梯价表（取自详情接口扩展字段；仅批发商身份返回） */
    const [wholesalePriceList, setWholesalePriceList] = useState<WholesalePriceTier[]>([]);
    /** 批发多规格定价模式（详情接口 wholesalePriceMode）：1=混批 / 2=SKU级 / null=未配置 */
    const [wholesaleProductPriceMode, setWholesaleProductPriceMode] = useState<number | null>(null);
    /** 批发阶梯展示模型（由 WholesaleSkuPopup 广播，供外部阶梯表同源渲染） */
    const [wholesaleDisplayModel, setWholesaleDisplayModel] = useState<WholesaleDisplayModel | null>(null);
    /** 起批规则（wholesale/product/buyRule），页面级拉取一次并下传弹层复用 */
    const [wholesaleBuyRule, setWholesaleBuyRule] = useState<BuyRule | null>(null);
    /** 起批规则是否已加载完成（成功/失败均算完成；失败时 moq=0 走档位区间兜底文案） */
    const [wholesaleBuyRuleLoaded, setWholesaleBuyRuleLoaded] = useState(false);
    const buyRuleLoadingRef = useRef(false);
    const loadedRef = useRef(false);
    loadedRef.current = wholesaleBuyRuleLoaded;

    /** 批发态判定：批发商身份 + 总开关 + 商品命中批发（wholesalePriceList 非空） */
    const isWholesaleMode = showWholesale && wholesalePriceList.length > 0;

    /** 零售最高价：各 SKU 原始零售价最高值，无 SKU 时退到 SPU 零售价 productPrice */
    const wholesaleRetailMax = useMemo(() => {
        let maxStr = "";
        let maxN = -Infinity;
        for (const sku of skuList || []) {
            const raw = (sku as any).skuPrice ?? (sku as any).price;
            const n = Number(raw);
            if (raw == null || Number.isNaN(n)) continue;
            if (n > maxN) {
                maxN = n;
                maxStr = String(raw);
            }
        }
        if (maxStr === "" && productPrice && !Number.isNaN(Number(productPrice))) {
            maxStr = String(productPrice);
        }
        return maxStr;
    }, [skuList, productPrice]);

    const loadWholesaleBuyRule = useCallback(async () => {
        const pid = product?.productId;
        if (!pid || buyRuleLoadingRef.current) return;
        buyRuleLoadingRef.current = true;
        try {
            const res = await getWholesaleBuyRule(Number(pid));
            setWholesaleBuyRule((res as unknown as BuyRule) || null);
        } catch (err) {
            console.error("[wholesale] loadWholesaleBuyRule failed:", err);
        } finally {
            buyRuleLoadingRef.current = false;
            // 无论成功失败都视为「已加载」：失败时 moq=0，阶梯表回退到档位区间兜底文案，避免永远等待
            setWholesaleBuyRuleLoaded(true);
        }
    }, [product?.productId]);

    // 批发身份：进页拉一次（未登录 noSkipLogin 不报错；切号/登出由 store reset 后重拉）
    useEffect(() => {
        void useWholesaleStore.getState().loadIdentity();
    }, []);

    // 批发态就绪即拉取起批规则：兼容「详情先回、批发身份后回」的竞态
    useEffect(() => {
        if (isWholesaleMode && !wholesaleBuyRule && !wholesaleBuyRuleLoaded) {
            void loadWholesaleBuyRule();
        }
    }, [isWholesaleMode, wholesaleBuyRule, wholesaleBuyRuleLoaded, loadWholesaleBuyRule]);

    /** 代表性起批量（阶梯表首档起批量展示用；0 时阶梯表回退到档位门槛） */
    const wholesaleMoq = useMemo(() => getRepresentativeMoq(wholesaleBuyRule), [wholesaleBuyRule]);

    /** 从详情原始响应落地批发字段（普通会员响应缺该字段，前端自动降级为零售态） */
    const populate = useCallback(
        (result: any) => {
            const wr = (result ?? {}) as {
                wholesalePriceList?: WholesalePriceTier[];
                wholesalePriceMode?: number | null;
                item?: { wholesalePriceMode?: number | null };
            };
            const list = Array.isArray(wr.wholesalePriceList) ? wr.wholesalePriceList : [];
            setWholesalePriceList(list);
            setWholesaleProductPriceMode(wr.wholesalePriceMode ?? wr.item?.wholesalePriceMode ?? null);
            if (list.length > 0 && useWholesaleStore.getState().showWholesale && !wholesaleBuyRule) {
                void loadWholesaleBuyRule();
            }
        },
        [loadWholesaleBuyRule, wholesaleBuyRule]
    );

    /** 批发加车成功回调：规格已在弹层内刷新，这里不强刷详情，避免视图闪烁 */
    const onWholesaleAddSuccess = useCallback(() => {}, []);

    return {
        wholesaleStore: useWholesaleStore,
        wholesalePriceList,
        wholesaleProductPriceMode,
        wholesaleDisplayModel,
        setWholesaleDisplayModel,
        wholesaleBuyRule,
        wholesaleBuyRuleLoaded,
        isWholesaleMode,
        wholesaleRetailMax,
        wholesaleMoq,
        loadWholesaleBuyRule,
        populate,
        onWholesaleAddSuccess
    };
}

export default useWholesale;
