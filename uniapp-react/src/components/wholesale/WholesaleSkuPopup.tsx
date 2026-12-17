import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Input, ScrollView, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import TigPopup from "@/components/tig/tig-popup/TigPopup";

import FormatPrice from "@/components/format-price/FormatPrice";
import TigButton2 from "@/components/tig/tig-button2/TigButton2";
import TigImage from "@/components/tig/tig-image/TigImage";
import { getWholesaleBuyRule } from "@/api/wholesale/product";
import { addToCart, getProductAmount } from "@/api/product/product";
import { useCartStore } from "@/store/cart";
import { isWholesaleBusinessError, getRepresentativeMoq, WHOLESALE_MOQ_NOT_MET_HINT } from "@/utils/wholesale";
import { isMoqMet, isMultipleValid } from "@/utils/wholesaleQuantity";
import type { BuyRule } from "@/types/wholesale/buyRule";
import type { WholesalePriceTier } from "@/types/wholesale/price";
import type { AttrList, ProductAmountItem, ProductItem, SkuList } from "@/types/product/product";
import { t } from "@/utils/i18n";
import { convertInlineRpx } from "@/utils/inlineRpxH5";

import WholesaleStepper from "./WholesaleStepper";
import type { WholesaleDisplayModel, RenderTier } from "./WholesalePriceTable";

import "./WholesaleSkuPopup.scss";

interface DimOption {
    optionId: number;
    label: string;
    image?: string;
}
interface FrontDim {
    specId: number;
    specName: string;
    options: DimOption[];
}
interface SkuPick {
    skuId: number;
    skuName: string;
    thumb: string;
    /** 单价文案（原始零售价，无阶梯时兜底） */
    unitPrice: string;
    stock: number;
    stockText: string;
    /** SKU 起订量门槛 */
    moqSku: number;
    /** SKU 倍数 */
    multiple: number;
}
interface GroupTier {
    tierMinQty: number;
    priceStr: string;
    qtyText: string;
}

export interface WholesaleSkuPopupProps {
    /** 商品基本信息（product/product/detail.item） */
    product: any;
    /** SKU 列表（product/product/detail.skuList） */
    skuList?: SkuList[];
    /** 规格属性表（product/product/detail.attrList） */
    attrList?: AttrList;
    /** 批发阶梯价（product/product/detail.wholesalePriceList） */
    priceList?: WholesalePriceTier[];
    /** 当前用户的批发等级 ID */
    currentGradeId?: number;
    /** 批发多规格定价模式：1=混批（全规格总数高亮）/ 2=SKU级（顶部不高亮）/ null=未配置 */
    wholesalePriceMode?: number | null;
    /** 起批规则（来自 wholesale/product/buyRule；父组件传入则不再内部拉取） */
    buyRule?: BuyRule | null;
    /** 列表加购态：true=底部「批量加入购物车 + 立即购买」；false=详情页唤起仅「确定」（由 isQuick 决定行为） */
    listMode?: boolean;
    onAddSuccess?: (successCount: number) => void;
    onClose?: () => void;
    onDisplayChange?: (model: WholesaleDisplayModel) => void;
}

export interface WholesaleSkuPopupRef {
    /** 打开弹层：true=立即购买（带 isQuick 进结算页）；false=仅加入购物车 */
    handleShowPopup: (isQuick?: boolean) => void;
}

/**
 * 批发 SKU 选购半屏弹层（自 Java components/wholesale/WholesaleSkuPopup.vue 等价移植）
 * - 顶部：商品缩略图 + 多档价并列（命中档主题色突出）+ 关闭
 * - 规格区：前 N-1 维图块/标签选择；末维 SKU 列表行（每行步进器）
 * - 底部：已选 K 款 J 个 / 商品金额（product/product/getProductAmount）+ 确定/批量加车/立即购买
 * - 确定 → 本地校验（起批量/倍数）→ addToCart 一次请求带 skuItem 数组
 */
const WholesaleSkuPopup = forwardRef<WholesaleSkuPopupRef, WholesaleSkuPopupProps>(function WholesaleSkuPopup(
    {
        product,
        skuList = [],
        attrList,
        priceList = [],
        currentGradeId = 0,
        wholesalePriceMode = null,
        buyRule = null,
        listMode = false,
        onAddSuccess,
        onClose,
        onDisplayChange
    },
    ref
) {
    const [show, setShow] = useState(false);
    const [quickBuy, setQuickBuy] = useState(false);
    const [internalBuyRule, setInternalBuyRule] = useState<BuyRule | null>(null);
    const rule = buyRule ?? internalBuyRule;

    const [frontSelection, setFrontSelection] = useState<Record<number, number>>({});
    const [activeSkuId, setActiveSkuId] = useState<number | null>(null);
    const [pickedQty, setPickedQty] = useState<Record<number, number>>({});
    const pickedQtyRef = useRef<Record<number, number>>({});
    const [productAmount, setProductAmount] = useState<ProductAmountItem>({ total: "0", count: 0 } as ProductAmountItem);
    const [submitting, setSubmitting] = useState(false);
    const [submittingAction, setSubmittingAction] = useState<"cart" | "buy" | null>(null);
    const amountTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const productImage = product?.picThumb || product?.picUrl || "";

    const dimensions = useMemo<FrontDim[]>(() => {
        const spe = attrList?.spe || [];
        return spe.map((d: any, idx: number) => ({
            specId: idx,
            specName: String(d.attrName || t("规格")),
            options: (d.attrList || []).map((opt: any) => ({
                optionId: opt.attributesId,
                label: opt.attrValue,
                image: opt.attrPicThumb || undefined
            }))
        }));
    }, [attrList]);
    const frontDims = useMemo(() => dimensions.slice(0, -1), [dimensions]);
    const lastDimName = useMemo(() => {
        const last = dimensions[dimensions.length - 1];
        return last ? last.specName || t("规格") : t("数量");
    }, [dimensions]);

    /** 初始默认前置维度选择（每维默认选第一个选项） */
    useEffect(() => {
        if (dimensions.length <= 1) return;
        setFrontSelection((prev) => {
            const next = { ...prev };
            dimensions.slice(0, -1).forEach((d) => {
                if (next[d.specId] == null && d.options.length > 0) next[d.specId] = d.options[0].optionId;
            });
            return next;
        });
    }, [dimensions]);

    const selectFrontOption = (specId: number, optionId: number) => {
        setFrontSelection((prev) => ({ ...prev, [specId]: optionId }));
    };

    /** 某前置维度选项的已选数量合计（模板中仅第一类前置规格展示） */
    const getOptionBadgeCount = (specName: string, optionLabel: string): number => {
        let sum = 0;
        for (const sku of skuList) {
            const qty = pickedQty[sku.skuId] || 0;
            if (qty <= 0) continue;
            const hasMatch = (sku.skuData || []).some((sd: any) => String(sd.name) === String(specName) && String(sd.value) === String(optionLabel));
            if (hasMatch) sum += qty;
        }
        return sum;
    };

    const buildSkuName = (sku: SkuList): string => {
        const seg = (sku.skuData || []).find((d: any) => String(d.name) === lastDimName);
        if (seg) return String((seg as any).value);
        if ((sku as any).skuValue) return (sku as any).skuValue;
        if (sku.skuData && sku.skuData.length > 0) return sku.skuData.map((d: any) => d.value).join(" / ");
        return (sku as any).title || product?.productName || t("默认");
    };
    const buildSkuThumb = (sku: SkuList): string => {
        const lastDim = dimensions[dimensions.length - 1];
        if (!lastDim) return "";
        const seg = (sku.skuData || []).find((d: any) => String(d.name) === lastDim.specName) as any;
        if (!seg) return "";
        const opt = lastDim.options.find((o) => String(o.label) === String(seg.value));
        return opt?.image || "";
    };

    /** 末维 SKU 列表（按前置维度过滤；单维度时返回全部 SKU） */
    const lastDimPicks = useMemo<SkuPick[]>(() => {
        const skus = skuList || [];
        if (skus.length === 0) {
            const rule0 = rule?.skuRules?.find((r) => r.skuId === 0);
            const repMoq = rule?.moq || 0;
            const p = product || {};
            const stock = Number(p.productStock ?? 0);
            return [
                {
                    skuId: 0,
                    skuName: p.productName || t("默认"),
                    thumb: productImage,
                    unitPrice: String(p.productPrice ?? "0"),
                    stock,
                    stockText: stock > 0 ? t("充足") : t("无货"),
                    moqSku: rule0?.moqSku && rule0.moqSku > 0 ? rule0.moqSku : repMoq,
                    multiple: rule0?.multiple ?? 1
                }
            ];
        }
        const dims = dimensions;
        const filtered = skus.filter((sku) => {
            if (dims.length <= 1) return true;
            const skuData = sku.skuData || [];
            return dims.slice(0, -1).every((dim) => {
                const selectedOptId = frontSelection[dim.specId];
                if (!selectedOptId) return true;
                const opt = dim.options.find((o) => o.optionId === selectedOptId);
                if (!opt) return false;
                return skuData.some((sd: any) => String(sd.name) === dim.specName && String(sd.value) === String(opt.label));
            });
        });
        const isSkuDim = rule?.dimension === 2;
        const repMoq = rule?.moq || 0;
        return filtered.map((sku) => {
            const skuRule = rule?.skuRules?.find((r) => r.skuId === sku.skuId);
            const moqSku = skuRule?.moqSku && skuRule.moqSku > 0 ? skuRule.moqSku : isSkuDim ? repMoq : 0;
            const stock = Number((sku as any).skuStock ?? (sku as any).stock ?? 0);
            return {
                skuId: sku.skuId,
                skuName: buildSkuName(sku),
                thumb: buildSkuThumb(sku),
                unitPrice: String((sku as any).skuPrice ?? (sku as any).price ?? "0"),
                stock,
                stockText: stock > 0 ? t("充足") : t("无货"),
                moqSku,
                multiple: skuRule?.multiple ?? 1
            };
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [skuList, dimensions, frontSelection, rule, product, productImage]);

    const displaySkuId = useMemo<number | null>(() => {
        if (!lastDimPicks.length) return null;
        if (activeSkuId != null && lastDimPicks.some((p) => p.skuId === activeSkuId)) return activeSkuId;
        return lastDimPicks[0].skuId;
    }, [lastDimPicks, activeSkuId]);
    const visibleSkuIds = useMemo(() => new Set(lastDimPicks.map((p) => p.skuId)), [lastDimPicks]);
    const productSkuIds = useMemo(() => (skuList || []).map((s) => s.skuId).filter((id) => id != null && id !== 0), [skuList]);
    const isMultiSpec = (skuList?.length || 0) > 1;

    const buildHeadQtyText = (idx: number, qtys: number[], moq: number): string => {
        const qty = qtys[idx];
        const isFirst = idx === 0;
        const isLast = idx === qtys.length - 1;
        if (isFirst) {
            if (moq > 0) return `${moq}${t("件起批")}`;
            if (isLast) return `${qty}${t("件")}`;
            const upper = qtys[idx + 1] - 1;
            return upper > qty ? `${qty}-${upper}${t("件")}` : `${qty}${t("件")}`;
        }
        if (isLast) return `≥${qty}${t("件")}`;
        const upper = qtys[idx + 1] - 1;
        return upper > qty ? `${qty}-${upper}${t("件")}` : `${qty}${t("件")}`;
    };

    const groupTiers = useMemo<GroupTier[]>(() => {
        const all = priceList || [];
        if (!all.length) return [];
        const sid = displaySkuId;
        const skuFiltered = all.filter((tier) => tier.skuId == null || tier.skuId === 0 || tier.skuId === sid);
        if (!skuFiltered.length) return [];
        const gid = currentGradeId;
        let graded = gid > 0 ? skuFiltered.filter((tier) => tier.gradeId === gid) : [];
        if (!graded.length) graded = skuFiltered.filter((tier) => tier.gradeId === 0);
        if (!graded.length) graded = skuFiltered.slice();
        const byQty = new Map<number, string>();
        for (const tier of graded) {
            if (tier.tierMinQty == null || tier.displayPrice == null) continue;
            const n = Number(tier.displayPrice);
            if (Number.isNaN(n)) continue;
            const exist = byQty.get(tier.tierMinQty);
            if (exist == null || n < Number(exist)) byQty.set(tier.tierMinQty, tier.displayPrice);
        }
        const repMoq = getRepresentativeMoq(rule);
        const firstQty = Math.min(...byQty.keys());
        const sku = skuList.find((item) => item.skuId === sid);
        const retailPrice = sku ? ((sku as any).skuPrice ?? (sku as any).price) : product?.productPrice;
        if (byQty.size && repMoq > 0 && repMoq < firstQty && retailPrice != null && Number.isFinite(Number(retailPrice))) {
            byQty.set(repMoq, String(retailPrice));
        }
        const qtys = Array.from(byQty.keys()).sort((a, b) => a - b);
        return qtys.map((qty, idx) => ({ tierMinQty: qty, priceStr: byQty.get(qty)!, qtyText: buildHeadQtyText(idx, qtys, repMoq) }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [priceList, displaySkuId, currentGradeId, rule, skuList, product]);

    const headTiers = useMemo<RenderTier[]>(
        () => groupTiers.map((g) => ({ tierMinQty: g.tierMinQty, qtyText: g.qtyText, displayPrice: g.priceStr })),
        [groupTiers]
    );

    const headSingleRange = useMemo(() => {
        const tiers = groupTiers;
        const g = tiers[0];
        if (!g) return null;
        if (tiers.length !== 1 || !isMultiSpec) return { minPrice: g.priceStr, maxPrice: g.priceStr, isRange: false };
        const all = priceList || [];
        const gid = currentGradeId;
        const graded = productSkuIds.flatMap((skuId) => {
            const rows = all.filter((tier) => tier.skuId == null || tier.skuId === 0 || tier.skuId === skuId);
            let effective = gid > 0 ? rows.filter((tier) => tier.gradeId === gid) : [];
            if (!effective.length) effective = rows.filter((tier) => tier.gradeId === 0);
            return effective.length ? effective : rows;
        });
        const productSkuTierRows = graded.filter(
            (tier) => tier.skuId != null && tier.skuId !== 0 && productSkuIds.includes(tier.skuId as number) && tier.tierMinQty != null && tier.displayPrice != null
        );
        const tierCountBySku = new Map<number, number>();
        for (const tier of productSkuTierRows) {
            const skuId = tier.skuId as number;
            tierCountBySku.set(skuId, (tierCountBySku.get(skuId) || 0) + 1);
        }
        const isProductSingleTier = productSkuIds.length > 0 && productSkuIds.every((skuId) => tierCountBySku.get(skuId) === 1);
        let minStr = g.priceStr;
        let minN = Number(minStr);
        let maxStr = minStr;
        let maxN = minN;
        const visible = visibleSkuIds;
        const rowsForRange = isProductSingleTier
            ? productSkuTierRows
            : graded.filter((tier) => {
                  if (tier.tierMinQty !== g.tierMinQty || tier.displayPrice == null) return false;
                  return tier.skuId == null || tier.skuId === 0 || visible.has(tier.skuId as number);
              });
        for (const tier of rowsForRange) {
            const n = Number(tier.displayPrice);
            if (Number.isNaN(n)) continue;
            if (n < minN) {
                minN = n;
                minStr = tier.displayPrice;
            }
            if (n > maxN) {
                maxN = n;
                maxStr = tier.displayPrice;
            }
        }
        const isRange = maxN > minN;
        return { minPrice: minStr, maxPrice: isRange ? maxStr : minStr, isRange };
    }, [groupTiers, isMultiSpec, priceList, currentGradeId, productSkuIds, visibleSkuIds]);

    const selectedSkuCount = useMemo(() => Object.values(pickedQty).filter((q) => q > 0).length, [pickedQty]);
    const totalQty = useMemo(() => Object.values(pickedQty).reduce((sum, q) => sum + (q || 0), 0), [pickedQty]);

    const displayModel = useMemo<WholesaleDisplayModel>(
        () => ({ tiers: headTiers, singleRange: headTiers.length === 1 ? headSingleRange : null }),
        [headTiers, headSingleRange]
    );
    useEffect(() => {
        onDisplayChange?.(displayModel);
    }, [displayModel, onDisplayChange]);

    const hitTierIndex = useMemo(() => {
        if (groupTiers.length === 0) return -1;
        const sid = displaySkuId;
        const qty = Number(wholesalePriceMode) === 1 ? totalQty : sid != null ? pickedQty[sid] || 0 : 0;
        if (qty <= 0) return -1;
        let hit = -1;
        groupTiers.forEach((tier, i) => {
            if (qty >= tier.tierMinQty) hit = i;
        });
        return hit;
    }, [groupTiers, wholesalePriceMode, totalQty, displaySkuId, pickedQty]);

    const rowUnitPrice = (skuId: number, fallback: string): string => {
        const all = priceList || [];
        if (!all.length) return fallback;
        const skuFiltered = all.filter((tier) => tier.skuId == null || tier.skuId === 0 || tier.skuId === skuId);
        const gid = currentGradeId;
        let graded = gid > 0 ? skuFiltered.filter((tier) => tier.gradeId === gid) : [];
        if (!graded.length) graded = skuFiltered.filter((tier) => tier.gradeId === 0);
        if (!graded.length) graded = skuFiltered.slice();
        const byQty = new Map<number, string>();
        for (const tier of graded) {
            if (tier.tierMinQty == null || tier.displayPrice == null) continue;
            const n = Number(tier.displayPrice);
            if (Number.isNaN(n)) continue;
            const exist = byQty.get(tier.tierMinQty);
            if (exist == null || n < Number(exist)) byQty.set(tier.tierMinQty, tier.displayPrice);
        }
        const qtys = Array.from(byQty.keys()).sort((a, b) => a - b);
        if (!qtys.length) return fallback;
        const matchQty = Number(wholesalePriceMode) === 1 ? totalQty : pickedQty[skuId] || 0;
        let hitQty: number | null = null;
        for (const q of qtys) if (matchQty >= q) hitQty = q;
        return hitQty === null ? fallback : byQty.get(hitQty) ?? fallback;
    };

    const headPriceStyle = (idx: number) => {
        const color = idx === hitTierIndex ? "var(--price)" : "#333";
        return {
            font: { fontSize: "40rpx", fontWeight: "bold", color },
            currency: { fontSize: "24rpx", fontWeight: "bold", color },
            decimals: { fontSize: "24rpx", fontWeight: "bold", color }
        };
    };

    const totalAmountText = useMemo(() => {
        if (totalQty <= 0) return "0.00";
        const raw = productAmount?.total;
        if (raw == null || raw === "") return "0.00";
        const n = Number(raw);
        return Number.isNaN(n) ? String(raw) : n.toFixed(2);
    }, [totalQty, productAmount]);

    const fetchProductAmount = useCallback(async (qtyMap: Record<number, number>) => {
        const skuItem = Object.entries(qtyMap)
            .filter(([, q]) => q > 0)
            .map(([skuIdStr, qty]) => ({ skuId: Number(skuIdStr), num: qty }));
        if (skuItem.length === 0) {
            setProductAmount({ total: "0", count: 0 } as ProductAmountItem);
            return;
        }
        try {
            const res = (await getProductAmount({ id: product?.productId, skuItem })) as unknown as ProductAmountItem;
            setProductAmount(res || ({ total: "0", count: 0 } as ProductAmountItem));
        } catch (err) {
            console.error("[wholesale-sku] getProductAmount failed:", err);
        }
    }, [product?.productId]);

    const scheduleFetchAmount = useCallback((qtyMap: Record<number, number>) => {
        if (amountTimerRef.current) clearTimeout(amountTimerRef.current);
        amountTimerRef.current = setTimeout(() => void fetchProductAmount(qtyMap), 200);
    }, [fetchProductAmount]);

    const resetAndClose = useCallback(() => {
        setShow(false);
        setSubmitting(false);
        setSubmittingAction(null);
        pickedQtyRef.current = {};
        setPickedQty({});
        setActiveSkuId(null);
        setProductAmount({ total: "0", count: 0 } as ProductAmountItem);
        if (amountTimerRef.current) {
            clearTimeout(amountTimerRef.current);
            amountTimerRef.current = null;
        }
    }, []);

    const handleClose = useCallback(() => {
        resetAndClose();
        onClose?.();
    }, [resetAndClose, onClose]);

    const loadBuyRule = useCallback(async () => {
        try {
            const res = await getWholesaleBuyRule(product?.productId);
            setInternalBuyRule((res as unknown as BuyRule) || null);
        } catch (err) {
            console.error("[wholesale-sku] loadBuyRule failed:", err);
        }
    }, [product?.productId]);

    useImperativeHandle(ref, () => ({
        handleShowPopup: (isQuick = false) => {
            setQuickBuy(isQuick);
            setShow(true);
            if (!rule) void loadBuyRule();
        }
    }));

    useEffect(() => () => { if (amountTimerRef.current) clearTimeout(amountTimerRef.current); }, []);

    const onQtyInput = (skuId: number, qty: number) => {
        const next = { ...pickedQtyRef.current, [skuId]: qty };
        pickedQtyRef.current = next;
        setPickedQty(next);
        setActiveSkuId(skuId);
    };

    const validateLocal = (): string | null => {
        if (totalQty <= 0) return t("请选择购买数量");
        if (!rule) return null; // 起批规则未拉到，跳过本地校验，由后端兜底
        if (rule.dimension === 1) {
            if (!isMoqMet(totalQty, rule.moq || 0)) return t(WHOLESALE_MOQ_NOT_MET_HINT);
        } else {
            const repMoq = rule.moq || 0;
            for (const [skuIdStr, qty] of Object.entries(pickedQty)) {
                if (!qty || qty <= 0) continue;
                const skuRule = rule.skuRules?.find((r) => r.skuId === Number(skuIdStr));
                const moqSku = skuRule?.moqSku && skuRule.moqSku > 0 ? skuRule.moqSku : repMoq;
                if (!isMoqMet(qty, moqSku)) return t(WHOLESALE_MOQ_NOT_MET_HINT);
            }
        }
        for (const [skuIdStr, qty] of Object.entries(pickedQty)) {
            if (!qty || qty <= 0) continue;
            const skuId = Number(skuIdStr);
            const skuRule = rule.skuRules?.find((r) => r.skuId === skuId);
            if (!skuRule || skuRule.multiple <= 1) continue;
            const exemptMoq =
                rule.dimension === 2 ? (skuRule.moqSku && skuRule.moqSku > 0 ? skuRule.moqSku : rule.moq || 0) : !isMultiSpec ? rule.moq || 0 : 0;
            if (!isMultipleValid(qty, skuRule.multiple, exemptMoq)) {
                const sku = lastDimPicks.find((p) => p.skuId === skuId);
                const skuName = sku?.skuName || `${t("规格")} #${skuId}`;
                return `${skuName} ${t("请按")}${skuRule.multiple}${t("件倍数购买")}`;
            }
        }
        return null;
    };

    const isFooterDisabled = submitting || totalQty <= 0;

    const handleConfirm = async (isQuickFlag: boolean | any = false) => {
        if (submitting) return;
        const localErr = validateLocal();
        if (localErr) {
            void Taro.showToast({ title: localErr, icon: "none" });
            return;
        }
        const entries = Object.entries(pickedQty).filter(([, q]) => q > 0);
        if (entries.length === 0) {
            void Taro.showToast({ title: t("请选择购买数量"), icon: "none" });
            return;
        }
        setSubmitting(true);
        const isQuick = listMode ? isQuickFlag === true : quickBuy;
        if (listMode) setSubmittingAction(isQuick ? "buy" : "cart");
        const skuItem = entries.map(([skuIdStr, qty]) => ({ skuId: Number(skuIdStr), num: qty }));
        const totalNumber = entries.reduce((s, [, q]) => s + q, 0);
        try {
            if (isQuick) {
                // React 侧结算页走 isQuick 加车 + flowType 跳转（同 components/product/buy 口径）
                const result: any = await addToCart({ id: product.productId, number: totalNumber, skuItem, isQuick: 1 });
                handleClose();
                void Taro.navigateTo({ url: `/pages/order/check?flowType=${result?.flowType ?? 1}` });
                return;
            }
            await addToCart({ id: product.productId, number: totalNumber, skuItem });
            try {
                await useCartStore.getState().fetchCartCount(true);
            } catch (err) {
                console.error(err);
            }
            onAddSuccess?.(skuItem.length);
            void Taro.showToast({ title: t("已加入购物车"), icon: "none" });
            handleClose();
        } catch (err: any) {
            const code = err?.code as number | undefined;
            const message = err?.message || t("加车失败");
            const prefix = isWholesaleBusinessError(code) ? "" : t("[错误] ");
            void Taro.showToast({ title: `${prefix}${message}`, icon: "none", duration: 2500 });
        } finally {
            setSubmitting(false);
            setSubmittingAction(null);
        }
    };

    return (
        <TigPopup
            visible={show}
            position="bottom"
            zIndex={9999}
            closeable={false}
            style={{ borderRadius: convertInlineRpx("24rpx 24rpx 0 0"), overflow: "hidden" }}
            onClose={handleClose}
        >
            <View className="wholesale-sku-popup">
                {/* 顶部：商品图 + 多档价 + 关闭 */}
                <View className="wholesale-sku-popup-head">
                    <View className="product-thumb">
                        <TigImage src={productImage} mode="aspectFill" />
                    </View>
                    <View className="head-price-wrap">
                        <ScrollView scrollX className="head-price-scroll" showScrollbar={false}>
                            <View className="head-price-list">
                                {headTiers.length === 1 && headSingleRange ? (
                                    <View
                                        className={`head-price-item${headSingleRange.isRange ? " head-range-inline" : ""}${hitTierIndex === 0 ? " head-price-primary" : ""}`}
                                    >
                                        <View className="head-price-val">
                                            <FormatPrice
                                                priceData={headSingleRange.minPrice}
                                                showText={false}
                                                fontStyle={headPriceStyle(0).font}
                                                currencyStyle={headPriceStyle(0).currency}
                                                decimalsStyle={headPriceStyle(0).decimals}
                                            />
                                            {headSingleRange.isRange && (
                                                <>
                                                    <Text className="head-range-sep">~</Text>
                                                    <FormatPrice
                                                        priceData={headSingleRange.maxPrice}
                                                        showText={false}
                                                        fontStyle={headPriceStyle(0).font}
                                                        currencyStyle={headPriceStyle(0).currency}
                                                        decimalsStyle={headPriceStyle(0).decimals}
                                                    />
                                                </>
                                            )}
                                        </View>
                                        <View className={`head-price-qty${hitTierIndex === 0 ? " active" : ""}`}>{headTiers[0].qtyText}</View>
                                    </View>
                                ) : (
                                    headTiers.map((tier, idx) => (
                                        <View key={tier.tierMinQty} className={`head-price-item${idx === hitTierIndex ? " head-price-primary" : ""}`}>
                                            <View className="head-price-val">
                                                <FormatPrice
                                                    priceData={tier.displayPrice}
                                                    showText={false}
                                                    fontStyle={headPriceStyle(idx).font}
                                                    currencyStyle={headPriceStyle(idx).currency}
                                                    decimalsStyle={headPriceStyle(idx).decimals}
                                                />
                                            </View>
                                            <View className={`head-price-qty${idx === hitTierIndex ? " active" : ""}`}>{tier.qtyText}</View>
                                        </View>
                                    ))
                                )}
                            </View>
                        </ScrollView>
                        <View className="head-price-fade" />
                    </View>
                    <View className="popup-close" onClick={handleClose}>
                        <Text className="iconfont-h5">×</Text>
                    </View>
                </View>

                {/* 规格区 */}
                <ScrollView scrollY className="wholesale-sku-popup-body">
                    {frontDims.map((dim, dimIdx) => (
                        <View key={dim.specId} className="wholesale-sku-dim-section">
                            <View className="dim-title">{dim.specName}</View>
                            <View className="dim-options">
                                {dim.options.map((opt) => (
                                    <View
                                        key={opt.optionId}
                                        className={`dim-option${frontSelection[dim.specId] === opt.optionId ? " active" : ""}`}
                                        onClick={() => selectFrontOption(dim.specId, opt.optionId)}
                                    >
                                        {dimIdx === 0 && getOptionBadgeCount(dim.specName, opt.label) > 0 && (
                                            <Text className="dim-badge">x{getOptionBadgeCount(dim.specName, opt.label)}</Text>
                                        )}
                                        {opt.image && (
                                            <View className="dim-option-img">
                                                <TigImage src={opt.image} mode="aspectFill" />
                                            </View>
                                        )}
                                        <Text className="dim-option-label">{opt.label}</Text>
                                    </View>
                                ))}
                            </View>
                        </View>
                    ))}

                    <View className="wholesale-sku-sku-section">
                        {lastDimPicks.length > 0 && <View className="dim-title">{lastDimName}</View>}
                        {lastDimPicks.map((pick) => (
                            <View key={pick.skuId} className="sku-row">
                                {pick.thumb && (
                                    <View className="sku-thumb">
                                        <TigImage src={pick.thumb} mode="aspectFill" />
                                        {(pickedQty[pick.skuId] || 0) > 0 && (
                                            <Text className="sku-thumb-badge">x{pickedQty[pick.skuId]}</Text>
                                        )}
                                    </View>
                                )}
                                <View className="sku-info">
                                    <View className="sku-name line2">{pick.skuName}</View>
                                    <View className="sku-meta">
                                        <FormatPrice
                                            priceData={rowUnitPrice(pick.skuId, pick.unitPrice)}
                                            showText={false}
                                            fontStyle={{ fontSize: "24rpx", color: "#999" }}
                                            currencyStyle={{ fontSize: "20rpx", color: "#999" }}
                                            decimalsStyle={{ fontSize: "22rpx", color: "#999" }}
                                        />
                                        <Text className="sku-divider">|</Text>
                                        <Text className="sku-stock">
                                            {t("库存")}
                                            {pick.stockText}
                                        </Text>
                                    </View>
                                </View>
                                <WholesaleStepper
                                    value={pickedQty[pick.skuId] || 0}
                                    moq={pick.moqSku || rule?.moq || 0}
                                    jumpToMoq={!!rule && (rule.dimension === 2 || !isMultiSpec)}
                                    multiple={pick.multiple}
                                    max={pick.stock}
                                    disabled={pick.stock === 0}
                                    onChangeValue={(v) => onQtyInput(pick.skuId, v)}
                                    onChange={() => scheduleFetchAmount(pickedQtyRef.current)}
                                />
                            </View>
                        ))}
                    </View>
                </ScrollView>

                {/* 底部：合计 + 操作按钮 */}
                <View className="wholesale-sku-popup-footer">
                    <View className="footer-summary">
                        <View className="summary-text">
                            {selectedSkuCount > 0 && (
                                <Text>
                                    {t("已选")}
                                    <Text className="summary-num">{selectedSkuCount}</Text>
                                    {t("款")}
                                    <Text className="summary-num">{totalQty}</Text>
                                    {t("个")}
                                </Text>
                            )}
                        </View>
                        <View className="summary-amount">
                            <Text className="amount-label">{t("商品金额")}:</Text>
                            <FormatPrice
                                priceData={totalAmountText}
                                showText={false}
                                fontStyle={{ fontSize: "40rpx", fontWeight: "bold", color: "var(--price)" }}
                                currencyStyle={{ fontSize: "22rpx", fontWeight: "bold", color: "var(--price)" }}
                                decimalsStyle={{ fontSize: "24rpx", fontWeight: "bold", color: "var(--price)" }}
                            />
                        </View>
                    </View>
                    {listMode ? (
                        <View className="footer-actions">
                            <View className="footer-btn-box">
                                <TigButton2
                                    disabled={isFooterDisabled}
                                    style={{ height: convertInlineRpx("70rpx"), borderColor: "#505259", borderWidth: "2px" } as any}
                                    onClick={() => void handleConfirm(false)}
                                >
                                    {submittingAction === "cart" ? t("处理中...") : t("批量加入购物车")}
                                </TigButton2>
                            </View>
                            <View className="footer-btn-box">
                                <TigButton2 disabled={isFooterDisabled} style={{ height: convertInlineRpx("70rpx") }} theme onClick={() => void handleConfirm(true)}>
                                    {submittingAction === "buy" ? t("处理中...") : t("立即购买")}
                                </TigButton2>
                            </View>
                        </View>
                    ) : (
                        <View className="footer-single">
                            <TigButton2 disabled={submitting} style={{ height: convertInlineRpx("70rpx") }} theme onClick={() => void handleConfirm()}>
                                {submitting ? t("处理中...") : t("确定")}
                            </TigButton2>
                        </View>
                    )}
                </View>
            </View>
        </TigPopup>
    );
});

export default WholesaleSkuPopup;
