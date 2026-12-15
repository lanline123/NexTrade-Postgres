import { useMemo } from "react";
import { ScrollView, Text, View } from "@tarojs/components";

import FormatPrice from "@/components/format-price/FormatPrice";
import type { WholesalePriceTier } from "@/types/wholesale/price";
import { t } from "@/utils/i18n";

import "./WholesalePriceTable.scss";

/** 阶梯展示项（与 WholesaleSkuPopup 顶部同源） */
export interface RenderTier {
    tierMinQty: number;
    qtyText: string;
    displayPrice: string;
}

/** 展示模型（由 WholesaleSkuPopup 广播） */
export interface WholesaleDisplayModel {
    tiers: RenderTier[];
    singleRange: { minPrice: string; maxPrice: string; isRange: boolean } | null;
}

export interface WholesalePriceTableProps {
    /** 展示模型（优先级最高）：由 WholesaleSkuPopup 经 index 下传，保证「内外同源、随选中规格联动」 */
    model?: WholesaleDisplayModel | null;
    /** 详情接口 wholesalePriceList，由父组件传入（model 缺省时的兜底自算） */
    priceList?: WholesalePriceTier[];
    /** 当前用户的批发等级 ID（来自 wholesaleStore.identity.gradeId） */
    currentGradeId?: number;
    /** 已选 SKU；未传或 null 聚合全部 SKU（SPU 维度），传入仅展示该 SKU（含通用组 skuId=null） */
    selectedSkuId?: number | null;
    /** 零售最高价（一级阶梯区间上界）；仅单档时用作区间上界（零售价 ≥ 阶梯价才覆盖，避免倒挂） */
    retailMaxPrice?: string;
    /** 代表性起批量（来自 wholesale/product/buyRule，父组件算好传入）；0 时回退阶梯首档 tierMinQty */
    moq?: number;
}

/** 价格字号（单档区间 + 多档阶梯条共用） */
const PRICE_COLOR = "var(--product-price-color, #2a3145)";
const priceFontStyle = { fontSize: "48rpx", fontWeight: "bold", color: PRICE_COLOR };
const priceCurrencyStyle = { fontSize: "28rpx", fontWeight: "bold", color: PRICE_COLOR };
const priceDecimalsStyle = { fontSize: "32rpx", fontWeight: "bold", color: PRICE_COLOR };

/**
 * 批发价阶梯表（仅展示一组「生效阶梯」，自 Java components/wholesale/WholesalePriceTable.vue 等价移植）
 * - 数据流：priceList 取自详情接口 wholesalePriceList[]（仅批发商身份返回）
 * - 阶梯优先级：当前等级（gradeId===currentGradeId 且 >0）有配置则用之，否则回退通用（gradeId=0）
 * - 同一 tierMinQty 去重取最低 displayPrice
 * - 仅 1 档时退化为「批发最低价 ~ 零售最高价」区间（零售价 ≥ 阶梯价才作为上界）
 * - 多档时横向阶梯条 + scroll-x 滑动
 */
export default function WholesalePriceTable({
    model = null,
    priceList = [],
    currentGradeId = 0,
    selectedSkuId = null,
    retailMaxPrice = "",
    moq = 0
}: WholesalePriceTableProps) {
    /** 生效阶梯：优先当前等级，回退通用（gradeId=0），按 tierMinQty 升序去重 */
    const displayTiers = useMemo<WholesalePriceTier[]>(() => {
        const list = priceList || [];
        // SKU 维度过滤：传入 selectedSkuId 时仅保留对应 SKU + 通用（skuId=null）
        const filtered = selectedSkuId ? list.filter((tier) => tier.skuId === null || tier.skuId === selectedSkuId) : list;

        // 1）当前等级阶梯（仅在 currentGradeId>0 时生效）
        let tiers = currentGradeId > 0 ? filtered.filter((tier) => tier.gradeId === currentGradeId) : [];
        // 2）回退通用阶梯
        if (tiers.length === 0) tiers = filtered.filter((tier) => tier.gradeId === 0);
        // 3）兜底：避免数据异常时完全不显示
        if (tiers.length === 0) tiers = filtered.slice();

        // 同一 tierMinQty 去重，取最低 displayPrice
        const minTier = new Map<number, WholesalePriceTier>();
        tiers.forEach((tier) => {
            const exist = minTier.get(tier.tierMinQty);
            if (!exist || Number(tier.displayPrice) < Number(exist.displayPrice)) minTier.set(tier.tierMinQty, tier);
        });
        return Array.from(minTier.values()).sort((a, b) => a.tierMinQty - b.tierMinQty);
    }, [priceList, currentGradeId, selectedSkuId]);

    /** 单档区间：最低 = 阶梯价，最高 = 零售价（仅在 ≥ 阶梯价时作为上界） */
    const singleRange = useMemo(() => {
        const tier = displayTiers[0];
        if (!tier) return null;
        const minStr = tier.displayPrice;
        const minN = Number(minStr);
        let maxStr = minStr;
        let maxN = minN;
        const retailN = retailMaxPrice !== "" ? Number(retailMaxPrice) : NaN;
        if (!Number.isNaN(retailN) && retailN >= minN) {
            maxStr = retailMaxPrice;
            maxN = retailN;
        }
        return { minPrice: minStr, maxPrice: maxStr, isRange: !Number.isNaN(minN) && !Number.isNaN(maxN) && minN !== maxN };
    }, [displayTiers, retailMaxPrice]);

    /**
     * 阶梯数量文案：
     * - 第一级：已设起批量（moq）→「{moq}件起批」；未设 → 单档「{N}件」/ 多档「a~b-1件」
     * - 中间档：a~b-1 件；最后一档：≥a 件
     */
    const formatTierQty = (tier: WholesalePriceTier, tiers: WholesalePriceTier[]): string => {
        const idx = tiers.findIndex((item) => item.priceId === tier.priceId);
        const isLast = idx === tiers.length - 1;
        if (idx === 0) {
            if (moq > 0) return `${moq}${t("件起批")}`;
            if (isLast) return `${tier.tierMinQty}${t("件")}`;
            return `${tier.tierMinQty}~${tiers[idx + 1].tierMinQty - 1}${t("件")}`;
        }
        if (isLast) return `≥${tier.tierMinQty}${t("件")}`;
        return `${tier.tierMinQty}~${tiers[idx + 1].tierMinQty - 1}${t("件")}`;
    };

    /** 最终渲染阶梯：优先 model（与半窗同源），否则自算；已有起批量时首档一律改回「N件起批」 */
    const renderTiers = useMemo<RenderTier[]>(() => {
        const tiers =
            model && Array.isArray(model.tiers)
                ? model.tiers.map((tier) => ({ ...tier }))
                : displayTiers.map((item) => ({
                      tierMinQty: item.tierMinQty,
                      qtyText: formatTierQty(item, displayTiers),
                      displayPrice: item.displayPrice
                  }));
        if (moq > 0 && tiers.length > 0) {
            tiers[0] = { ...tiers[0], qtyText: `${moq}${t("件起批")}` };
        }
        return tiers;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [model, displayTiers, moq]);

    /** 最终单档区间：model 优先，否则自算 */
    const renderSingle = model ? model.singleRange : singleRange;

    if (renderTiers.length === 0) {
        return null;
    }

    return (
        <View className="wholesale-price-table">
            {renderTiers.length === 1 && renderSingle ? (
                <View className={`tier-range${!renderSingle.isRange ? " vertical" : ""}`}>
                    <View className="tier-range-price">
                        <FormatPrice
                            showText={false}
                            fontStyle={priceFontStyle}
                            currencyStyle={priceCurrencyStyle}
                            decimalsStyle={priceDecimalsStyle}
                            priceData={renderSingle.minPrice}
                        />
                        {renderSingle.isRange && (
                            <>
                                <Text className="range-sep">~</Text>
                                <FormatPrice
                                    showText={false}
                                    fontStyle={priceFontStyle}
                                    currencyStyle={priceCurrencyStyle}
                                    decimalsStyle={priceDecimalsStyle}
                                    priceData={renderSingle.maxPrice}
                                />
                            </>
                        )}
                    </View>
                    <View className="tier-range-qty">{renderTiers[0].qtyText}</View>
                </View>
            ) : (
                <ScrollView scrollX className="tier-scroll" showScrollbar={false}>
                    <View className="tier-list">
                        {renderTiers.map((tier) => (
                            <View key={tier.tierMinQty} className="tier-item">
                                <FormatPrice
                                    showText={false}
                                    fontStyle={priceFontStyle}
                                    currencyStyle={priceCurrencyStyle}
                                    decimalsStyle={priceDecimalsStyle}
                                    priceData={tier.displayPrice}
                                />
                                <View className="tier-qty">{tier.qtyText}</View>
                            </View>
                        ))}
                    </View>
                </ScrollView>
            )}
        </View>
    );
}
