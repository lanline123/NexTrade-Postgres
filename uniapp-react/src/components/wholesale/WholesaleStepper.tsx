import { useMemo, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import { t } from "@/utils/i18n";
import {
    minusTarget,
    minusTargetWithMoq,
    normalizeWithMoq,
    plusTarget,
    plusTargetWithMoq,
    snapToValid
} from "@/utils/wholesaleQuantity";

import "./WholesaleStepper.scss";

export interface WholesaleStepperProps {
    /** 当前数量（v-model:value） */
    value?: number;
    /** 起订量门槛（buyRule.skuRules[].moqSku 或 SPU 维度兜底）；从 0 点 + 时使用 */
    moq?: number;
    /** 非混批在 0 与起批量之间跳转 */
    jumpToMoq?: boolean;
    /** 倍数；1=不限制（普通 ±1） */
    multiple?: number;
    /** 库存上限（封顶值）；null=不限制 */
    max?: number | null;
    /** 整体禁用（如售罄 / 已下架） */
    disabled?: boolean;
    onChangeValue?: (value: number) => void;
    onChange?: (value: number, prev: number) => void;
}

/**
 * 批发步进器（数量控件，自 Java components/wholesale/WholesaleStepper.vue 等价移植）
 * - 默认值 0（混批多 SKU 场景，0 = 不购买该 SKU，合法）
 * - 合法值集合：{0} ∪ {multiple 整数倍}；jumpToMoq 时额外允许 moq 本身
 * - 步进跳变（jumpToMoq）：0 → moq → 下一个 multiple 倍数 …；减号对称
 * - 手输失焦：静默吸附到最近合法值，吸附后 emit change；+/- 点击立即 emit change
 */
export default function WholesaleStepper({
    value = 0,
    moq = 0,
    jumpToMoq = false,
    multiple = 1,
    max = null,
    disabled = false,
    onChangeValue,
    onChange
}: WholesaleStepperProps) {
    /** 聚焦时走本地文本，避免删除即变 0 / 受控回填导致数字跳变 */
    const [focused, setFocused] = useState(false);
    const [inputText, setInputText] = useState("");

    const displayValue = focused ? inputText : String(value);

    /**
     * 把任意输入值吸附到最近的合法值
     * - jumpToMoq：(0, moq] 吸附到 moq，> moq 吸附到 multiple 倍数
     * - 否则仅按 multiple 倍数吸附；multiple=1 时为任意正整数
     */
    const snapToValidValue = (raw: number): number =>
        jumpToMoq ? normalizeWithMoq(raw, multiple, moq, max) : snapToValid(raw, Math.max(multiple, 1), max);

    /** 点「+」后的目标数量；无法再增加时返回 null（库存不足 / 售罄） */
    const getPlusTarget = (): number | null => {
        if (disabled) return null;
        if (jumpToMoq) return plusTargetWithMoq(value, multiple, moq, max);
        return plusTarget(value, multiple, max);
    };

    const isPlusDisabled = useMemo(() => getPlusTarget() === null, [disabled, jumpToMoq, value, multiple, moq, max]);

    const setValue = (next: number) => {
        const prev = value;
        if (next === prev) return;
        onChangeValue?.(next);
        onChange?.(next, prev);
    };

    const handleMinus = () => {
        if (disabled || value <= 0) return;
        const next = jumpToMoq ? minusTargetWithMoq(value, multiple, moq) : minusTarget(value, multiple);
        setValue(next);
    };

    const handlePlus = () => {
        const target = getPlusTarget();
        if (target === null) {
            void Taro.showToast({ title: t("库存不足"), icon: "none" });
            return;
        }
        setValue(target);
    };

    const handleFocus = () => {
        setFocused(true);
        // 进入编辑：0 显示为空，方便直接输入；非 0 回填当前值
        setInputText(value > 0 ? String(value) : "");
    };

    const handleInput = (e: any) => {
        // 编辑期只缓存本地文本：不回传父级、不吸附（删除可变空而非立刻 0，数字不跳变）
        setInputText(String(e?.detail?.value ?? ""));
    };

    const handleBlur = () => {
        // 完全失焦后再统一处理倍数：就近吸附到最近合法值
        setFocused(false);
        const raw = Number(inputText);
        const next = Number.isFinite(raw) ? snapToValidValue(raw) : 0;
        setInputText("");
        setValue(next);
    };

    return (
        <View className="wholesale-stepper">
            <View className={`btn minus${wholesale-wholesale-cart-stepper-value <= 0 || disabled ? " disabled" : ""}`} onClick={handleMinus}>
                <Text className="iconfont-h5">−</Text>
            </View>
            <Input
                className="wholesale-wholesale-cart-stepper-value"
                type="number"
                value={displayValue}
                disabled={disabled}
                confirmType="done"
                onFocus={handleFocus}
                onInput={handleInput}
                onBlur={handleBlur}
            />
            <View className={`btn plus${isPlusDisabled ? " disabled" : ""}`} onClick={handlePlus}>
                <Text className="iconfont-h5" style={{ color: isPlusDisabled ? "#ccc" : "#2a3145" }}>
                    +
                </Text>
            </View>
        </View>
    );
}
