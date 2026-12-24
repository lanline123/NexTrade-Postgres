import { useReducer, useRef, useState } from "react";
import { View, Text, ScrollView } from "@tarojs/components";
import TigPopup from "@/components/tig/tig-popup/TigPopup";

import TigButton from "@/components/tig/tig-button/TigButton";
import FormatPrice from "@/components/format-price/FormatPrice";

import TigCheckbox from "@/components/tig/tig-checkbox/TigCheckbox";
import type { CouponList } from "@/types/order/check";
import { useConfigStore } from "@/store/config";
import { useCurrencyStore } from "@/store/currency";
import { isOverseas } from "@/utils";
import { DEFAULT_PRICE_DISPLAY, formatDisplayPriceWithExact } from "@/utils/priceDisplay";
import { t } from "@/utils/i18n";

import "./CouponInfo.scss";
import "../../../styles/um-shared.scss";

interface Props {
    couponList?: CouponList | any;
    /** v-model:useCouponIds → useCouponIds + onUseCouponIdsChange */
    useCouponIds?: number[];
    onUseCouponIdsChange?: (ids: number[]) => void;
    /** v-model:selectUserCouponIds → selectUserCouponIds + onSelectUserCouponIdsChange */
    selectUserCouponIds?: number[];
    onSelectUserCouponIdsChange?: (ids: number[]) => void;
    couponAmount?: number;
    onChange?: () => void;
}

/**
 * 优惠券选择组件（自旧 pages/order/src/couponInfo.vue 移植）
 * - 显示可用/不可用优惠券列表，支持选择/取消选择
 * - 积分/余额/账期抵扣已拆分为 pointsCard / balanceCard / creditCard
 * - 旧 tig-checkbox（v-model:checked）→ 公共组件 TigCheckbox（选中翻转由行点击 handleCheck 处理）
 */
export default function CouponInfo({
    couponList = { enableCoupons: [], disableCoupons: [] } as any,
    onUseCouponIdsChange,
    onSelectUserCouponIdsChange,
    couponAmount = 0,
    onChange
}: Props) {
    // 旧 ref(couponListData) 为就地可变结构（item.selected 翻转后模板即时刷新），
    // 沿用工程先例：可变 ref + useReducer rerender
    const [, rerender] = useReducer((c: number) => c + 1, 0);

    const dollarSign = useConfigStore((s) => s.dollarSign);
    const priceDisplay = useConfigStore((s) => s.priceDisplay);
    const currentCurrencyData = useCurrencyStore((s) => s.currentCurrencyData);
    // 旧 useCurrency().currency：海外按当前货币符号，缺省回退后台 dollarSign（与 FormatPrice 取值一致）
    const currency = isOverseas() ? currentCurrencyData?.symbol || dollarSign || "￥" : dollarSign || "￥";

    // 对账双段（与 PC 结算页券抵扣额 formatDisplayPriceWithExact 同口径）：仅国内裸文本分支用——
    // 触发缩写时整串双段，未触发返回 null 回落原精确拼接（逐字不变）；海外分支走 FormatPrice 的 withExact
    const dualCouponAmount = isOverseas()
        ? null
        : formatDisplayPriceWithExact(Number(couponAmount), "CNY", priceDisplay ?? DEFAULT_PRICE_DISPLAY, currency);

    // 旧 ref(couponListData)：初始为空列表，打开弹层时深拷贝 props.couponList
    const couponListDataRef = useRef<CouponList | any>({ enableCoupons: [], disableCoupons: [] });
    const [show, setShow] = useState(false);
    const [tabsActive, setTabsActive] = useState("可用优惠券");

    const handleTabsActive = (str: string) => {
        setTabsActive(str);
    };

    const handleCoupon = () => {
        couponListDataRef.current = JSON.parse(JSON.stringify(couponList ?? {}));
        setTabsActive("可用优惠券");
        setShow(true);
    };

    const handleCheck = (item: any) => {
        const selected = !item.selected;
        for (const coupon of couponListDataRef.current.enableCoupons) {
            if (coupon === item) coupon.selected = selected;
            else if (selected && (coupon.shopId === item.shopId || coupon.id === item.id)) coupon.selected = false;
        }
        rerender();
    };

    const enableCoupons = couponListDataRef.current?.enableCoupons || [];
    const disableCoupons = couponListDataRef.current?.disableCoupons || [];

    const handleConfirm = () => {
        const selected = enableCoupons.filter((coupon: any) => coupon.selected);
        onUseCouponIdsChange?.(selected.map((coupon: any) => coupon.id));
        onSelectUserCouponIdsChange?.(selected.map((coupon: any) => coupon.userCouponId));
        onChange?.();
        setShow(false);
    };

    const availableTab = tabsActive === "可用优惠券";
    const isEmpty = !(availableTab ? enableCoupons : disableCoupons).length;
    return (
        <>
            <View className="coupon-info">
                <View className="coupon" onClick={handleCoupon}>
                    <View className="coupon-title">{t("优惠券")}</View>
                    <View className="coupon-content">
                        {couponAmount > 0 ? (
                            isOverseas() ? (
                                <View className="coupon-text">
                                    -
                                    <FormatPrice
                                        isBottom={false}
                                        fontStyle={{ fontSize: "24.5rpx" }}
                                        currencyStyle={{ fontSize: "24.5rpx" }}
                                        decimalsStyle={{ fontSize: "24.5rpx" }}
                                        withExact priceData={couponAmount}
                                    />
                                </View>
                            ) : (
                                <>
                                {/* 未触发缩写回落精确拼接：金额须精确到分（此前裸拼 Number 值，10.5 显示为 ￥10.5、10 显示为 ￥10，2026-11-22 体检修复） */}
                                <View className="coupon-text">-{dualCouponAmount ?? currency + Number(couponAmount).toFixed(2)}</View>
                                </>
                            )
                        ) : (
                            <Text className="checkout-count">
                                {couponList?.enableCoupons?.length ? `${couponList.enableCoupons.length}${t("张可用")}` : t("无可用")}
                            </Text>
                        )}
                        <View className="iconfont-h5 icon-fanhui" />
                    </View>
                </View>
            </View>

            <TigPopup position="bottom" round={16} closeable={false} visible={show} onClose={() => setShow(false)} style={{ backgroundColor: "#fff" } as any}>
                <View className="coupon-container">
                    <View className="checkout-sheet-title">
                        {t("优惠券")}
                        <View className="checkout-sheet-close" aria-label={t("关闭")} onClick={() => setShow(false)}>×</View>
                    </View>
                    <View className="coupon-menu">
                        <View className={`coupon-menu-item ${tabsActive === "可用优惠券" ? "active" : ""}`} onClick={() => handleTabsActive("可用优惠券")}>
                            {t("可用优惠券")}({enableCoupons.length})
                        </View>
                        <View
                            className={`coupon-menu-item ${tabsActive === "不可用优惠券" ? "active" : ""}`}
                            onClick={() => handleTabsActive("不可用优惠券")}
                        >
                            {t("不可用优惠券")}({disableCoupons.length})
                        </View>
                    </View>

                    {isEmpty ? (
                        <View className="checkout-coupon-empty">
                            <View className="empty-parcel"><View className="empty-parcel-lid" /></View>
                            <Text>{t(availableTab ? "暂无可用优惠券" : "暂无不可用优惠券")}</Text>
                        </View>
                    ) : (
                    <ScrollView key={tabsActive} scrollY className="checkout-coupon-scroll">
                        {tabsActive === "可用优惠券" && (
                            <View className="order-coupon-info-coupon-box">
                                {enableCoupons.map((item: any, idx: number) => (
                                    <View key={idx} className="coupon-item" onClick={() => handleCheck(item)}>
                                        <View className="coupon-click-area" />
                                        <View className="left">
                                            <View className="col-1">
                                                <View className="order-coupon-info-title">{item.couponName}</View>
                                            </View>
                                            {item.couponDesc && <View className="col-2">{item.couponDesc}</View>}
                                            <View className={`col-3 ${!item.couponDesc ? "special-col" : ""}`}>
                                                {" "}
                                                {t("有效期：")}
                                                {item.endDate}{" "}
                                            </View>
                                        </View>
                                        <View className="right">
                                            <View className="right-1">
                                                {item.couponType === 2 ? (
                                                    <>
                                                        <View className="zhekou"> {item.couponDiscount}</View>
                                                        <View className="zhe">{t("折")}</View>
                                                    </>
                                                ) : (
                                                    <FormatPrice
                                                        fontStyle={{ fontSize: "48rpx", lineHeight: "1" }}
                                                        currencyStyle={{ alignSelf: "flex-end", fontSize: "24rpx" }}
                                                        withExact priceData={item.couponMoney}
                                                    />
                                                )}
                                            </View>
                                            <View className="right-2">
                                                {/* 旧 tig-checkbox（已收敛到公共组件；选中翻转由行点击 handleCheck 处理） */}
                                                <TigCheckbox checked={item.selected} />
                                            </View>
                                        </View>
                                        <View className="dotted-line" />
                                    </View>
                                ))}
                            </View>
                        )}
                        {tabsActive === "不可用优惠券" && (
                            <View className="order-coupon-info-coupon-box">
                                {disableCoupons.map((item: any, idx: number) => (
                                    <View key={idx} className="coupon-item grayScaleDiv">
                                        <View className="left">
                                            <View className="col-1">
                                                <View className="order-coupon-info-title">{item.couponName}</View>
                                            </View>
                                            {item.disableReason && <View className="col-2">{item.disableReason}</View>}
                                            <View className={`col-3 ${!item.couponDesc ? "special-col" : ""}`}>
                                                {" "}
                                                {t("有效期：")}
                                                {item.endDate}{" "}
                                            </View>
                                        </View>
                                        <View className="right">
                                            <View className="right-1">
                                                {item.couponType === 2 ? (
                                                    <>
                                                        <View className="zhekou"> {item.couponDiscount}</View>
                                                        <View className="zhe">{t("折")}</View>
                                                    </>
                                                ) : (
                                                    <FormatPrice
                                                        fontStyle={{ fontSize: "48rpx", lineHeight: "1" }}
                                                        currencyStyle={{ alignSelf: "flex-end", fontSize: "24rpx" }}
                                                        withExact priceData={item.couponMoney}
                                                    />
                                                )}
                                            </View>
                                            <View className="right-2">
                                                {/* 旧 tig-checkbox（已收敛到公共组件，不可用券禁用态） */}
                                                <TigCheckbox checked={item.selected} disabled />
                                            </View>
                                        </View>
                                        <View className="dotted-line" />
                                    </View>
                                ))}
                            </View>
                        )}
                    </ScrollView>
                    )}
                    {!isEmpty && availableTab && (
                        <View className="checkout-sheet-actions">
                            <TigButton shape="circle" onClick={handleConfirm}>{t("确定")}</TigButton>
                        </View>
                    )}
                </View>
            </TigPopup>
        </>
    );
}
