<template>
    <label class="check" @click="onToggle">
        <up-checkbox
            :shape="shape"
            :used-alone="true"
            :disabled="disabled"
            :active-color="activeColor"
            :checked="checked"
            :size="size"
            @change="onToggle"
        ></up-checkbox>
        {{ checkedText }}
    </label>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useThemeStore } from "@/store/theme";

const props = withDefaults(
    defineProps<{
        checkedText?: string;
        checkedSize?: number;
        checked?: boolean;
        disabled?: boolean;
        shape?: string;
        size?: string;
    }>(),
    { checkedText: "", checkedSize: 0.8, checked: false, disabled: false, shape: "circle", size: "15" }
);
const emit = defineEmits(["update:checked", "change"]);

const themeStore = useThemeStore();
const activeColor = computed(() => themeStore.themeStyle["--general"] || "#3D5EFE");
const onToggle = () => {
    if (props.disabled) return;
    emit("update:checked", !props.checked);
    emit("change");
};
</script>

<style scoped>
:deep(.uni-checkbox-input) {
    padding: 6rpx;
}
.check {
    display: flex;
    align-items: center;
}
</style>
