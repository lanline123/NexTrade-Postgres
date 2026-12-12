<template>
    <up-button
        :custom-style="customStyle"
        :type="type"
        :size="size"
        :plain="plain"
        :color="color"
        :shape="shape"
        :disabled="disabled"
        :text="text"
        :loading="loading"
        :loading-text="loadingText"
        :open-type="openType"
        @click="onClick"
        @getphonenumber="onGetPhoneNumber"
    >
        <slot></slot>
    </up-button>
</template>

<script setup lang="ts">
withDefaults(
    defineProps<{
        shape?: string;
        type?: string;
        color?: string;
        text?: string;
        disabled?: boolean;
        loading?: boolean;
        plain?: boolean;
        loadingText?: string;
        size?: string;
        customStyle?: Record<string, any>;
        openType?: string;
    }>(),
    {
        shape: "circle",
        type: "primary",
        color: "var(--main-bg)",
        text: "确定",
        disabled: false,
        loading: false,
        plain: false,
        loadingText: "",
        size: "normal",
        customStyle: () => ({}),
        openType: ""
    }
);
const emit = defineEmits(["click", "getPhoneNumber"]);
const onClick = (event: any) => emit("click", event);
const onGetPhoneNumber = (event: any) => emit("getPhoneNumber", event);
</script>

<style scoped>
.u-button--norma {
    font-size:24rpx;
}
</style>
