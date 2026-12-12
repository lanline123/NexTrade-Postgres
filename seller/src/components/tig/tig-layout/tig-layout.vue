<template>
    <view :class="['layout layout-root-kseller0001', { 'not-zh': !isZh && isOverseas() }]" :style="{ ...layoutStyle }">
        <view v-if="needSafeTop" class="safe-top-box"></view>
        <tig-navbar
            v-if="title"
            :title="title"
            :border-bottom="borderBottom"
            :show-left="showLeft"
            :background="background"
            :color="color"
            :custom-back="customBack"
            @back="emit('back')"
        ></tig-navbar>
        <slot></slot>
        <view v-if="tabbarStore.currentActiveValue === -1 && needSafeBottom" class="layout-safe-bottom"></view>
        <view v-show="tabbarStore.currentActiveValue > -1">
            <tig-tabbar></tig-tabbar>
        </view>
        <tig-wechart-login
            v-if="(configStore.XClientType === 'miniProgram' || configStore.XClientType === 'wechat') && configStore.openWechatRegister === 1"
            @login-success="$emit('loginSuccess')"
        ></tig-wechart-login>
    </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import { useTabbarStore } from "@/store/tabbar";
import { useConfigStore } from "@/store/config";
import { useThemeStore } from "@/store/theme";

const props = withDefaults(
    defineProps<{
        needSafeTop?: boolean;
        needSafeBottom?: boolean;
        safeTopBgColor?: string;
        title?: string;
        customBack?: boolean;
        borderBottom?: boolean;
        showLeft?: boolean;
        background?: string;
        color?: string;
    }>(),
    {
        needSafeTop: false,
        needSafeBottom: true,
        safeTopBgColor: "#fff",
        title: undefined,
        customBack: false,
        borderBottom: false,
        showLeft: true,
        background: "#fff",
        color: "#000"
    }
);
const emit = defineEmits(["loginSuccess", "back"]);

const tabbarStore = useTabbarStore();
const configStore = useConfigStore();
const themeStore = useThemeStore();
const isZh = ref(true);
const isOverseas = () => false;

watch(
    () => configStore.baseInfo.shopTitle,
    (title) => {
        if (props.title === undefined && title) configStore.setH5Title();
    },
    { immediate: true }
);

const { safeBottom } = storeToRefs(configStore);
const safeTopHeight = computed(() => configStore.safeAreaInsets.top + 0);
const layoutStyle = computed(() => ({
    ...themeStore.themeStyle,
    "--tabbar-height": tabbarStore.tabbarHeight,
    "--safe-bottom": `${safeBottom.value}px`,
    "--safe-top": `${safeTopHeight.value}px`,
    "--nav-height": `${configStore.navHeight}rpx`
}));
const safeTopBg = computed(() => props.safeTopBgColor);

defineExpose({ isZh });
</script>

<style scoped>
.layout {
    max-width: 100%;
    overflow: hidden;
}
.layout .layout-safe-bottom {
    width: 100%;
    height: 0;
    padding-top: var(--safe-bottom);
}
.safe-top-box {
    height: var(--safe-top);
    background: v-bind(safeTopBg);
}
</style>
