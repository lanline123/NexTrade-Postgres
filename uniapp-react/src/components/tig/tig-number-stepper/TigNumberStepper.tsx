import { useEffect, useState } from "react";
import { Input, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import { t } from "@/utils/i18n";

import "./TigNumberStepper.scss";

interface Props {
    /** 当前值（旧 modelValue） */
    value?: number;
    /** 旧 disabled：原版组件自身不消费（容器层拦截），此处保留并拦截点击、无视觉变化 */
    disabled?: boolean;
    max?: number;
    min?: number;
    integer?: boolean;
    /** 减到 min 时显示删除图标（旧 isDelete，触发 onDelete） */
    isDelete?: boolean;
    /** 旧 change 事件 { value, type }，type 为 "minus" | "add" | ""（输入） */
    onChange?: (value: number, type?: string) => void;
    onUpdateValue?: (value: number) => void;
    onDelete?: () => void;
}

/**
 * 数字步进器（自旧 tig-number-stepper.vue 移植）。
 * 形态与旧版一致：#f7f8fc 底、47rpx 图片按钮（minus/plus，del/disabled 换图）、
 * 61×47rpx 可编辑输入框；减到 min 且 isDelete 触发删除，加到 max toast「库存不足」。
 * 注意与 tig-number-box（规格弹窗用）及购物车 pages/cart/src/NumberStepper 不同物。
 */
export default function TigNumberStepper({
    value = 1,
    disabled = false,
    max = 100,
    min = 1,
    integer = true,
    isDelete = false,
    onChange,
    onUpdateValue,
    onDelete
}: Props) {
    const filter = (val: string | number) => {
        let text = String(val).replace(/[^0-9.-]/g, "");
        if (integer && text.indexOf(".") !== -1) {
            text = text.split(".")[0];
        }
        return text;
    };

    const format = (val: string | number) => {
        const filtered = filter(val);
        const num = filtered === "" ? 0 : +filtered;
        return Math.max(Math.min(max, num), min);
    };

    const [currentValue, setCurrentValue] = useState(() => format(value));
    const [focused, setFocused] = useState(false);
    const [inputText, setInputText] = useState("");

    useEffect(() => {
        if (value !== currentValue) {
            setCurrentValue(format(value));
        }
        if (focused) {
            const textNum = Number(inputText);
            if (!(inputText !== "" && Number.isFinite(textNum) && textNum === value)) {
                setInputText(String(format(value)));
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value]);

    const emitChange = (next: number, type = "") => {
        setCurrentValue(next);
        onUpdateValue?.(next);
        onChange?.(next, type);
    };

    const step = (type: "minus" | "add") => {
        if (disabled) return;
        if (currentValue <= min && type === "minus") {
            if (isDelete) {
                onDelete?.();
            }
            return;
        }
        if (currentValue >= max && type === "add") {
            Taro.showToast({
                icon: "none",
                title: t("库存不足")
            });
            return;
        }
        const diff = type === "minus" ? -1 : +1;
        const cardinal = Math.pow(10, 10);
        const next = format(Math.round((+currentValue + diff) * cardinal) / cardinal);
        emitChange(next, type);
    };

    const onFocus = () => {
        setFocused(true);
        setInputText(String(currentValue));
    };

    const onInput = (e: any) => {
        const text = String(e.detail?.value ?? e.target?.value ?? "");
        setInputText(text);
        if (text === "") return;
        emitChange(format(text));
    };

    const onBlur = () => {
        setFocused(false);
        const next = inputText === "" ? min : format(inputText);
        setInputText("");
        if (next === currentValue) return;
        emitChange(next);
    };

    return (
        <View className="tig-number-stepper flex">
            {/* 图标态条件与旧版一致：写死 <= 1（非 min），del/disabled 换图 */}
            <View
                className={`tig-number-stepper__minus tig-number-stepper__btn flex align-center${
                    currentValue <= 1 && isDelete ? " del" : currentValue <= 1 && !isDelete ? " disabled" : ""
                }`}
                onClick={(e) => {
                    e.stopPropagation();
                    step("minus");
                }}
            />
            <View className="tig-number-stepper__value flex align-center">
                <Input
                    className="tig-number-stepper__input"
                    value={focused ? inputText : String(currentValue)}
                    type="number"
                    placeholder=""
                    onFocus={onFocus}
                    onInput={onInput}
                    onBlur={onBlur}
                />
            </View>
            <View
                className={`tig-number-stepper__plus tig-number-stepper__btn flex align-center${currentValue >= max ? " disabled" : ""}`}
                onClick={(e) => {
                    e.stopPropagation();
                    step("add");
                }}
            />
        </View>
    );
}
