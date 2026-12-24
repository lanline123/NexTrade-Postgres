import { useState } from "react";
import { View, Text, Input } from "@tarojs/components";
import TigPopup from "@/components/tig/tig-popup/TigPopup";
import Taro from "@tarojs/taro";

import TigButton from "@/components/tig/tig-button/TigButton";
import { useConfigStore } from "@/store/config";
import { useCurrencyStore } from "@/store/currency";
import { isOverseas, moneyFormat } from "@/utils";
import { currencyCodeFrom, DEFAULT_PRICE_DISPLAY, formatDisplayPriceWithExact } from "@/utils/priceDisplay";
import { t } from "@/utils/i18n";

import "./PointsCard.scss";
import "../../../styles/um-shared.scss";

interface Props {
    points: number;
    availablePoints: number;
    pointsAmount: number;
    /** v-model:usePoint → usePoint + onUsePointChange */
    usePoint: number;
    onUsePointChange?: (val: number) => void;
    onChange?: () => void;
}

/**
 * 积分抵扣卡片（自旧 pages/order/src/pointsCard.vue 移植）
 * - 展示当前账户积分与本单抵扣金额
 * - 弹层内输入本单使用的积分数量
 * - 旧 uni-forms/uni-easyinput 校验 → Taro Input + 提交时手动校验（规则逐条保留，TODO(MIGRATION) 表单错误改为 toast 展示）
 */
export default function PointsCard({ points, availablePoints, pointsAmount, usePoint, onUsePointChange, onChange }: Props) {
    const configIntegralName = useConfigStore((s) => s.integralName);
    const dollarSign = useConfigStore((s) => s.dollarSign);
    const priceDisplay = useConfigStore((s) => s.priceDisplay);
    const currentCurrencyData = useCurrencyStore((s) => s.currentCurrencyData);

    // 旧 useCurrency().currency：海外按当前货币符号，缺省回退后台 dollarSign（与 FormatPrice 取值一致）
    const currency = isOverseas() ? currentCurrencyData?.symbol || dollarSign || "￥" : dollarSign || "￥";

    // 跨境积分减免金额：按当前币种汇率换算后展示；国内走裸 pointsAmount 分支，此计算不参与展示
    const displayPointsAmount = (() => {
        let num = String(pointsAmount);
        if (isOverseas() && (currentCurrencyData as any)?.rate) {
            num = moneyFormat((Number(pointsAmount) * Number((currentCurrencyData as any).rate)).toString());
        }
        return num;
    })();

    // 对账双段（与 PC 结算页积分抵扣金额 formatDisplayPriceWithExact 同口径）：
    // 触发缩写时为整串「符号+缩写（符号+精确）」；未触发返回 null，下方回落原精确拼接（逐字不变）
    const dualPointsAmount = formatDisplayPriceWithExact(
        Number(displayPointsAmount),
        isOverseas() ? currencyCodeFrom(currentCurrencyData?.name, currentCurrencyData?.symbol) : "CNY",
        priceDisplay ?? DEFAULT_PRICE_DISPLAY,
        currency
    );

    const [showPoints, setShowPoints] = useState(false);
    const [draft, setDraft] = useState("");
    const limit = Math.max(0, Math.min(Number(points) || 0, Number(availablePoints) || 0));
    const handlePoints = () => {
        setDraft(usePoint ? String(usePoint) : "");
        setShowPoints(true);
    };
    const applyPoints = (amount: number) => {
        if (!Number.isInteger(amount) || amount < 0 || amount > limit) {
            Taro.showToast({ title: t("请输入0到{0}之间的整数", { 0: limit }), icon: "none" });
            return;
        }
        onUsePointChange?.(amount);
        onChange?.();
        setShowPoints(false);
    };
    const onSubmit = () => {
        if (draft.trim() && limit) applyPoints(Number(draft));
    };

    return (
        // 单根包裹：避免多根时 popup 被拍平进 num-card，多出一次 row-gap
        <View>
            <View className="points" onClick={handlePoints}>
                <View className="points-title">
                    {t(configIntegralName)}
                    <View className="points-text">
                        {`${t("当前账户")}${configIntegralName}`}：<Text className="special-text">{String(points)}</Text>
                    </View>
                </View>
                <View className="points-content">
                    {pointsAmount > 0 ? (
                        <View className="points-text">
                            {/* 未触发缩写回落精确拼接：金额须精确到分（此前裸拼 Number 值，10.5 显示为 ￥10.5、10 显示为 ￥10；displayPointsAmount 已经 moneyFormat 两位小数，逐字不变，2026-11-22 体检修复） */}
                            -{dualPointsAmount ?? (isOverseas() ? currency + displayPointsAmount : currency + Number(pointsAmount).toFixed(2))}
                        </View>
                    ) : (
                        points === 0 && pointsAmount === 0 && <View className="points-text">{`${t("暂无可用")}${configIntegralName}`}</View>
                    )}
                    <View className="iconfont-h5 icon-fanhui" />
                </View>
            </View>

            <TigPopup position="bottom" round={16} closeable={false} visible={showPoints} onClose={() => setShowPoints(false)}>
                <View className="checkout-points-sheet">
                    <View className="checkout-sheet-title">
                        {configIntegralName}{t("抵扣")}
                        <View className="checkout-sheet-close" aria-label={t("关闭")} onClick={() => setShowPoints(false)}>×</View>
                    </View>
                    <View className="checkout-points-body">
                        <View>{t("本单最多可用")} {limit} {configIntegralName}</View>
                        <View className="checkout-points-field">
                            <Input type="number" value={draft} disabled={!limit} maxlength={10} placeholder={t("请输入使用数量")}
                                onInput={(e) => setDraft(e.detail.value)} onConfirm={onSubmit} confirmType="done" />
                            <View className="checkout-points-all" onClick={() => setDraft(String(limit))}>{t("全部使用")}</View>
                        </View>
                    </View>
                    <View className="checkout-sheet-actions">
                        <TigButton shape="circle" plain onClick={() => applyPoints(0)}>{t("不使用")}</TigButton>
                        <TigButton shape="circle" disabled={!limit || !draft} onClick={onSubmit}>{t("确定")}</TigButton>
                    </View>
                </View>
            </TigPopup>
        </View>
    );
}
