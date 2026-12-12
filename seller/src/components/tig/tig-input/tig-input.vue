<template>
    <up-input
        :key="inputKey"
        ref="inputRef"
        :model-value="modelValue"
        :type="inputType"
        :placeholder="placeholder"
        :maxlength="maxlength"
        :input-align="inputAlign"
        :border="border"
        :disabled="disabled"
        :readonly="readonly"
        :clearable="clearable"
        :focus="focused"
        :font-size="fontSize"
        :color="disabled ? disabledColor : color"
        :placeholder-style="placeholderStyle"
        :custom-style="customStyle"
        @update:model-value="onUpdate"
        @change="emit('change', $event)"
        @blur="onBlur"
        @focus="onFocus"
        @confirm="emit('confirm', $event)"
        @clear="emit('clear')"
    ></up-input>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from "vue";

const props = withDefaults(
    defineProps<{
        modelValue?: string | number;
        type?: string;
        numberMode?: string;
        min?: number | null;
        max?: number | null;
        decimalPlaces?: number;
        fixedDecimal?: boolean;
        allowNegative?: boolean;
        allowEmpty?: boolean;
        placeholder?: string;
        maxlength?: string | number;
        inputAlign?: string;
        border?: string;
        disabled?: boolean;
        readonly?: boolean;
        clearable?: boolean;
        fontSize?: string | number;
        color?: string;
        disabledColor?: string;
        placeholderStyle?: string | Record<string, any>;
        customStyle?: Record<string, any>;
    }>(),
    {
        modelValue: "",
        type: "text",
        numberMode: "",
        min: null,
        max: null,
        decimalPlaces: 2,
        fixedDecimal: false,
        allowNegative: false,
        allowEmpty: true,
        placeholder: "请输入",
        maxlength: -1,
        inputAlign: "left",
        border: "none",
        disabled: false,
        readonly: false,
        clearable: false,
        fontSize: "28rpx",
        color: "#333",
        disabledColor: "#c0c4cc",
        placeholderStyle: "color: #b5b8bd;",
        customStyle: () => ({})
    }
);
const emit = defineEmits(["update:modelValue", "change", "blur", "focus", "confirm", "clear"]);

const inputType = computed(() => (props.numberMode === "integer" ? "number" : props.numberMode === "decimal" ? "digit" : props.type));

function clamp(value: number): number {
    let result = value;
    if (props.min !== null && props.min !== undefined) result = Math.max(props.min, result);
    if (props.max !== null && props.max !== undefined) result = Math.min(props.max, result);
    return result;
}

// 输入中格式化（照抄原产物 tig-input）
function formatInput(raw: any): string {
    let value = raw == null ? "" : String(raw);
    if (props.numberMode === "integer") {
        value = value.replace(props.allowNegative ? /[^\d-]/g : /\D/g, "");
        if (props.allowNegative) {
            const negative = value.startsWith("-");
            value = (negative ? "-" : "") + value.replace(/-/g, "");
        }
        if (!value || value === "-") return value === "-" && props.allowNegative ? "-" : "";
        let parsed = parseInt(value, 10);
        if (!Number.isFinite(parsed)) return props.allowEmpty ? "" : "0";
        if (!props.allowNegative) parsed = Math.max(0, parsed);
        return String(clamp(parsed));
    }
    if (props.numberMode === "decimal") {
        value = value.replace(props.allowNegative ? /[^\d.-]/g : /[^\d.]/g, "");
        if (props.allowNegative) {
            const negative = value.startsWith("-");
            value = (negative ? "-" : "") + value.replace(/-/g, "");
        } else {
            value = value.replace(/-/g, "");
        }
        const parts = value.split(".");
        if (parts.length > 2) value = `${parts[0]}.${parts.slice(1).join("")}`;
        if (value.startsWith(".")) value = `0${value}`;
        let [integer, decimal] = value.split(".");
        integer = (() => {
            if (!integer || integer === "-") return integer;
            const negative = integer.startsWith("-");
            let digits = negative ? integer.slice(1) : integer;
            digits = digits.replace(/^0+(?=\d)/, "");
            return (negative ? "-" : "") + digits;
        })();
        if (decimal !== undefined && props.decimalPlaces >= 0) {
            decimal = decimal.slice(0, props.decimalPlaces);
            value = `${integer}.${decimal}`;
        } else {
            value = decimal !== undefined ? `${integer}.${decimal}` : integer;
        }
        if (!value || value === "-") return value === "-" && props.allowNegative ? "-" : "";
        if (value.endsWith(".")) return value;
        const parsed = parseFloat(value);
        if (!Number.isFinite(parsed)) return props.allowEmpty ? "" : "0";
        if (props.max !== null && props.max !== undefined && parsed > props.max) return String(props.max);
        if (props.min !== null && props.min !== undefined && parsed < props.min) return String(props.min);
        if (!props.allowNegative && parsed < 0) return "0";
        return value;
    }
    return value;
}

// 失焦格式化
function formatBlur(raw: any): string {
    let value = raw == null ? "" : String(raw).trim();
    if (props.numberMode === "integer") {
        if (!value && props.allowEmpty) return "";
        value = value.replace(props.allowNegative ? /[^\d-]/g : /\D/g, "");
        let parsed = value ? parseInt(value, 10) : 0;
        if (!Number.isFinite(parsed)) parsed = 0;
        if (!props.allowNegative) parsed = Math.max(0, parsed);
        return String(clamp(parsed));
    }
    if (props.numberMode === "decimal") {
        if ((!value || value === "." || value === "-") && props.allowEmpty) return "";
        value = value.replace(props.allowNegative ? /[^\d.-]/g : /[^\d.]/g, "");
        const parts = value.split(".");
        if (parts.length > 2) value = `${parts.shift()}.${parts.join("")}`;
        let parsed = value ? parseFloat(value) : 0;
        if (!Number.isFinite(parsed)) parsed = 0;
        if (!props.allowNegative) parsed = Math.max(0, parsed);
        parsed = clamp(parsed);
        if (props.decimalPlaces === -1) return String(parsed);
        if (props.decimalPlaces === 0) return String(Math.trunc(parsed));
        if (props.fixedDecimal) return parsed.toFixed(props.decimalPlaces);
        const factor = Math.pow(10, props.decimalPlaces);
        return String(Math.round(parsed * factor) / factor);
    }
    return value;
}

function isZeroValue(value: any): boolean {
    if (value == null || value === "") return false;
    if (typeof value === "number") return value === 0;
    const text = String(value).trim();
    if (props.numberMode === "integer") return /^0+$/.test(text) || text === "-0";
    return props.numberMode === "decimal" && /^-?0+(?:\.0+)?$/.test(text);
}

const onUpdate = (value: any) => {
    emit("update:modelValue", props.numberMode ? formatInput(value) : value);
};

const inputRef = ref<any>(null);
const inputKey = ref(0);
const focused = ref(false);
const focusing = ref(false);

const applyFormatter = () => {
    if (!props.numberMode) return;
    const input = inputRef.value;
    if (input && typeof input.setFormatter === "function") {
        input.setFormatter((value: any) => formatInput(value));
    }
};

const focus = () => {
    if (props.disabled || props.readonly || focusing.value) return;
    focused.value = true;
};
const onFocus = () => {
    focusing.value = true;
    if (props.numberMode && props.allowEmpty && isZeroValue(props.modelValue)) {
        emit("update:modelValue", "");
    }
    emit("focus");
};
const onBlur = (event: any) => {
    focusing.value = false;
    focused.value = false;
    if (props.numberMode) {
        const formatted = formatBlur(event);
        emit("update:modelValue", formatted);
        if (String(event ?? "").trim() !== String(formatted)) {
            nextTick(() => {
                inputKey.value += 1;
                nextTick(applyFormatter);
            });
        }
        emit("blur", formatted, event);
        return;
    }
    emit("blur", event, event);
};

const formRowActivate = inject<any>("formRowActivate", null);
let unregister: (() => void) | null = null;
onMounted(() => {
    applyFormatter();
    if (formRowActivate) unregister = formRowActivate.register(focus);
});
onUnmounted(() => {
    if (unregister) unregister();
});
watch(
    () => props.numberMode,
    () => nextTick(applyFormatter)
);

defineExpose({ focus });
</script>
