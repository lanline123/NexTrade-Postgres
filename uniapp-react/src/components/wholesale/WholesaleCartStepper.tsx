import { useMemo, useState } from "react";
import { Input, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import { t } from "@/utils/i18n";
import { minusTargetWithMoq, normalizeWithMoq, plusTargetWithMoq, stepOf } from "@/utils/wholesaleQuantity";

import "./WholesaleCartStepper.scss";

export interface WholesaleCartStepperProps {
    /** 当前数量（v-model:value） */
    value?: number;
    /** 倍数；1=不限制（普通 ±1） */
    multiple?: number;
    /** 起批量（SKU 维度时传入）：>0 时合法值为 {0} ∪ {moq} ∪ {≥moq 的 multiple 倍数} */
    moq?: number;
    /** 库存上限；null/undefined=不限制 */
    max?: number | null;
    /** 整体禁用（售罄 / 已下架） */
    disabled?: boolean;
    onChangeValue?: (value: number) => void;
    onChange?: (value: number) => void;
    /** 减到 0 / 手输 0 时触发（交父级弹确认删除） */
    onDelete?: () => void;
}

/**
 * 购物车批发行数量步进器（自 Java components/wholesale/WholesaleCartStepper.vue 等价移植）：
 * 外观复用零售 tig-number-stepper，注入批发倍数逻辑
 * - 步长 = multiple（≥1，=1 退化普通 ±1）；点 +/- 基于当前值「先吸附后步进」
 * - 减到 0 走删除：减/手输得到 0 时 emit delete 交父级弹确认（减号在只剩一个步长时显示删除图标）
 * - 手输：聚焦走本地文本不打断，失焦静默吸附到最近合法倍数（得 0 同样触发删除）
 */
export default function WholesaleCartStepper({
    value = 0,
    multiple = 1,
    moq = 0,
    max = null,
    disabled = false,
    onChangeValue,
    onChange,
    onDelete
}: WholesaleCartStepperProps) {
    const [focused, setFocused] = useState(false);
    const [inputText, setInputText] = useState("");
    const displayValue = focused ? inputText : String(value);

    /** 步长 = multiple（≥1） */
    const step = useMemo(() => stepOf(multiple), [multiple]);

    /** 到上限：再加超库存无合法值 → 禁用加号 */
    const disablePlus = useMemo(
        () => disabled || plusTargetWithMoq(value, multiple, moq, max) === null,
        [disabled, value, multiple, moq, max]
    );

    const commitChange = (next: number) => {
        onChangeValue?.(next);
        onChange?.(next);
    };

    const onMinus = () => {
        if (disabled) return;
        const target = minusTargetWithMoq(value, multiple, moq);
        if (target <= 0) {
            onDelete?.();
            return;
        }
        commitChange(target);
    };

    const onPlus = () => {
        if (disabled) return;
        const target = plusTargetWithMoq(value, multiple, moq, max);
        if (target == null) {
            void Taro.showToast({ title: t("库存不足"), icon: "none" });
            return;
        }
        commitChange(target);
    };

    const onFocus = () => {
        setFocused(true);
        setInputText(value > 0 ? String(value) : "");
    };

    const onInput = (e: any) => {
        setInputText(String(e?.detail?.value ?? ""));
    };

    const onBlur = () => {
        setFocused(false);
        const raw = Number(inputText);
        const next = Number.isFinite(raw) ? normalizeWithMoq(raw, multiple, moq, max) : 0;
        setInputText("");
        if (next <= 0) {
            onDelete?.();
            return;
        }
        if (next !== value) commitChange(next);
    };

    return (
        <View className="tig-number-step flex">
            <View
                className={`minus btn flex align-center${wholesale-wholesale-cart-stepper-value <= step ? " del" : ""}${disabled ? " disabled" : ""}`}
                onClick={onMinus}
            />
            <View className="wholesale-wholesale-cart-stepper-value flex align-center">
                <Input
                    className="stepper-input"
                    value={displayValue}
                    disabled={disabled}
                    type="number"
                    onFocus={onFocus}
                    onInput={onInput}
                    onBlur={onBlur}
                />
            </View>
            <View className={`plus btn flex align-center${disablePlus ? " disabled" : ""}`} onClick={onPlus} />
        </View>
    );
}
