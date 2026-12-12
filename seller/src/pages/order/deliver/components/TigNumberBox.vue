<template>
    <up-number-box
        v-model="value"
        :icon-style="iconStyle"
        :button-size="buttonSize"
        :min="min"
        :max="max"
        :input-width="inputWidth"
        :disabled="disabled"
        @overlimit="onOverlimit"
        @change="() => {}"
    ></up-number-box>
</template>

<script setup lang="ts">
import { computed, useCssVars } from "vue";

const props = withDefaults(
    defineProps<{
        modelValue?: number;
        max?: number;
        min?: number;
        inputWidth?: string | number;
        buttonSize?: string | number;
        buttonWidth?: string | number;
        iconStyle?: string;
        disabled?: boolean;
    }>(),
    { modelValue: 1, max: 99, min: 1, inputWidth: 35, buttonSize: 30, buttonWidth: 35, iconStyle: "", disabled: false }
);
const emit = defineEmits(["update:modelValue", "overlimit", "change"]);

const value = computed({
    get: () => props.modelValue,
    set: (val: number) => {
        emit("update:modelValue", val);
        emit("change", val);
    }
});
const onOverlimit = (val: any) => {
    emit("overlimit", val);
};
const buttonWidthPx = computed(() => props.buttonWidth + "px");
useCssVars(() => ({
    "280613e4": buttonWidthPx.value
}));
</script>

<style scoped>
.u-number-box :deep(.u-number-box__plus), .u-number-box :deep(.u-number-box__minus) {
    width:var(--280613e4);
}
</style>
