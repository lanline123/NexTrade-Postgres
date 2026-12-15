import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import Taro from "@tarojs/taro";

import WholesaleSkuPopup, { type WholesaleSkuPopupRef, type WholesaleSkuPopupProps } from "./WholesaleSkuPopup";
import { getProductDetail } from "@/api/product/product";
import { getWholesaleBuyRule } from "@/api/wholesale/product";
import { useWholesaleStore } from "@/store/wholesale";
import type { BuyRule } from "@/types/wholesale/buyRule";
import type { WholesalePriceTier } from "@/types/wholesale/price";
import type { AttrList, ProductItem, SkuList } from "@/types/product/product";
import { t } from "@/utils/i18n";

export interface WholesaleListSpecRef {
    /** 打开半窗（与零售 specification 的 handleShowPopup 约定一致） */
    handleShowPopup: (isQuick?: boolean) => void;
}

export interface WholesaleListSpecProps {
    /** 商品 ID（父组件设置后拉详情并打开半窗） */
    productId?: number;
    onClose?: () => void;
    onLoadEnd?: (payload: { wholesale: boolean }) => void;
    onAddSuccess?: (count: number) => void;
    onDisplayChange?: WholesaleSkuPopupProps["onDisplayChange"];
}

/**
 * 列表页批发 SKU 半窗宿主（自 Java components/wholesale/WholesaleListSpec.vue 等价移植）
 * - 父组件设置 productId 后拉详情；loadEnd 回调里调 handleShowPopup 打开半窗
 * - wholesalePriceList 为空时 onLoadEnd({ wholesale: false })，父组件可回退零售 specification
 */
const WholesaleListSpec = forwardRef<WholesaleListSpecRef, WholesaleListSpecProps>(function WholesaleListSpec(
    { productId = 0, onClose, onLoadEnd, onAddSuccess, onDisplayChange },
    ref
) {
    const popupRef = useRef<WholesaleSkuPopupRef | null>(null);
    const [ready, setReady] = useState(false);
    const [product, setProduct] = useState<ProductItem | null>(null);
    const [skuList, setSkuList] = useState<SkuList[]>([]);
    const [attrList, setAttrList] = useState<AttrList>({ normal: [], spe: [] } as unknown as AttrList);
    const [wholesalePriceList, setWholesalePriceList] = useState<WholesalePriceTier[]>([]);
    const [buyRule, setBuyRule] = useState<BuyRule | null>(null);
    const gradeId = useWholesaleStore((s) => s.identity.gradeId);

    const reset = useCallback(() => {
        setReady(false);
        setBuyRule(null);
        setWholesalePriceList([]);
    }, []);

    useEffect(() => {
        let cancelled = false;
        const loadDetail = async (id: number) => {
            reset();
            try {
                const result: any = await getProductDetail(id);
                if (cancelled) return;
                setProduct(result.item);
                setSkuList(result.skuList || []);
                setAttrList(result.attrList || ({ normal: [], spe: [] } as unknown as AttrList));
                const list: WholesalePriceTier[] = Array.isArray(result.wholesalePriceList) ? result.wholesalePriceList : [];
                setWholesalePriceList(list);

                if (list.length === 0) {
                    onLoadEnd?.({ wholesale: false });
                    return;
                }
                try {
                    const rule = await getWholesaleBuyRule(id);
                    if (!cancelled) setBuyRule((rule as unknown as BuyRule) || null);
                } catch (err) {
                    console.error("[wholesale-list-spec] loadBuyRule failed:", err);
                }
                if (cancelled) return;
                setReady(true);
                onLoadEnd?.({ wholesale: true });
            } catch (err: any) {
                if (cancelled) return;
                void Taro.showToast({ title: err?.message || t("加载失败"), icon: "none" });
                onLoadEnd?.({ wholesale: false });
            }
        };
        if (productId && productId > 0) void loadDetail(productId);
        else reset();
        return () => {
            cancelled = true;
        };
    }, [productId, reset, onLoadEnd]);

    useImperativeHandle(ref, () => ({
        handleShowPopup: (isQuick = false) => {
            popupRef.current?.handleShowPopup(isQuick);
        }
    }));

    if (!ready || !product) return null;

    return (
        <WholesaleSkuPopup
            ref={popupRef}
            listMode
            product={product}
            skuList={skuList}
            attrList={attrList}
            priceList={wholesalePriceList}
            currentGradeId={gradeId}
            buyRule={buyRule}
            onAddSuccess={onAddSuccess}
            onDisplayChange={onDisplayChange}
            onClose={() => onClose?.()}
        />
    );
});

export default WholesaleListSpec;
