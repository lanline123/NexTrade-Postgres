<template>
    <button
        :class="['tig-button2 reset-button flex justify-center align-center', { disabled: disabled, theme: theme, plain: plain, activeBg: !animation }]"
        hover-class="none"
        :hover-start-time="Number(hoverStartTime)"
        :hover-stay-time="Number(hoverStayTime)"
        :form-type="formType"
        :open-type="openType"
        :app-parameter="appParameter"
        :hover-stop-propagation="hoverStopPropagation"
        @getphonenumber="$emit('getphonenumber', $event)"
        @getuserinfo="$emit('getuserinfo', $event)"
        @error="$emit('error', $event)"
        @opensetting="$emit('opensetting', $event)"
        @launchapp="$emit('launchapp', $event)"
        @agreeprivacyauthorization="$emit('agreeprivacyauthorization', $event)"
        @click="onClick"
        @touchstart="onTouchStart"
        @touchend="onTouchEnd"
    >
        <slot></slot>
        <view v-show="rippleVisible" class="ripple" :style="{ ...rippleStyle, ...rippleBackground }"></view>
    </button>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, onMounted, onUnmounted, reactive, ref, watch } from "vue";
import { useThemeStore } from "@/store/theme";
import { queryRect } from "@/utils/index";

const props = withDefaults(
    defineProps<{
        hoverStartTime?: string | number;
        hoverStayTime?: string | number;
        formType?: string;
        openType?: string;
        appParameter?: string;
        hoverStopPropagation?: boolean;
        disabled?: boolean;
        loading?: boolean;
        theme?: boolean;
        plain?: boolean;
        rippleBgColor?: string;
        animation?: boolean;
        delay?: string | number;
    }>(),
    {
        hoverStartTime: 50,
        hoverStayTime: 600,
        formType: "",
        openType: "",
        appParameter: "",
        hoverStopPropagation: false,
        disabled: false,
        loading: false,
        theme: false,
        plain: false,
        rippleBgColor: "rgba(0, 0, 0, 0.2)",
        animation: true,
        delay: 0
    }
);
const emit = defineEmits(["getphonenumber", "getuserinfo", "error", "opensetting", "launchapp", "agreeprivacyauthorization", "click"]);

const themeStore = useThemeStore();
const rippleBackground = computed(() => {
    let background = props.rippleBgColor;
    if (props.theme || props.plain) {
        if (props.theme && !props.plain) background = "rgba(255, 255, 255, 0.2)";
        else if (props.plain) background = themeStore.hexToRgba(themeStore.themeStyle["--general"], 0.1);
    }
    return { background };
});

const rippleVisible = ref(false);
const rippleStyle = reactive({
    left: "0px",
    top: "0px",
    transform: "scale(0)",
    width: "0px",
    height: "0px",
    marginLeft: "0px",
    marginTop: "0px",
    opacity: "1"
});
const pendingClick = ref<any>(null);
const instance = getCurrentInstance();
const buttonRect = ref<any>(null);
const timers: any[] = [];

const measure = async () => {
    try {
        buttonRect.value = await queryRect(".tig-button2", instance);
    } catch {}
};
onMounted(() => {
    timers.push(setTimeout(measure, Number(props.delay) + 16));
});

let touchStartTime = 0;
const startRipple = async (x: number, y: number) => {
    if (!buttonRect.value || buttonRect.value.width === 0 || buttonRect.value.height === 0) {
        await measure();
        return;
    }
    touchStartTime = Date.now();
    const radius = Math.sqrt(Math.pow(Math.max(x, buttonRect.value.width - x), 2) + Math.pow(Math.max(y, buttonRect.value.height - y), 2));
    rippleStyle.left = `${x}px`;
    rippleStyle.top = `${y}px`;
    rippleStyle.width = 2 * radius + "px";
    rippleStyle.height = 2 * radius + "px";
    rippleStyle.marginLeft = -radius + "px";
    rippleStyle.marginTop = -radius + "px";
    rippleStyle.transform = "scale(0)";
    rippleStyle.opacity = "1";
    rippleVisible.value = true;
    timers.push(
        setTimeout(() => {
            rippleStyle.transform = "scale(1)";
        }, 16)
    );
};

const onTouchStart = (event: any) => {
    if (props.animation && !props.disabled && !props.loading && !rippleVisible.value && buttonRect.value) {
        const touch = event.touches[0];
        startRipple(touch.clientX - buttonRect.value.left, touch.clientY - buttonRect.value.top);
    }
};
const onTouchEnd = () => {
    if (!props.animation) return;
    if (props.disabled || props.loading || !rippleVisible.value) return;
    const elapsed = Date.now() - touchStartTime;
    const wait = Math.max(0, 250 - elapsed);
    timers.push(
        setTimeout(() => {
            rippleStyle.opacity = "0";
            timers.push(
                setTimeout(() => {
                    rippleVisible.value = false;
                }, 200)
            );
        }, wait)
    );
};
const onClick = (event: any) => {
    if (props.disabled || props.loading) return;
    if (!props.animation) {
        emit("click", event);
        return;
    }
    if (!rippleVisible.value && buttonRect.value) {
        const touch = event.touches?.[0] ?? event.changedTouches?.[0] ?? event;
        const clientX = touch.clientX ?? 0;
        const clientY = touch.clientY ?? 0;
        startRipple(clientX - buttonRect.value.left, clientY - buttonRect.value.top);
        timers.push(
            setTimeout(() => {
                rippleStyle.opacity = "0";
                emit("click", event);
                timers.push(
                    setTimeout(() => {
                        rippleVisible.value = false;
                    }, 200)
                );
            }, 250)
        );
    } else {
        pendingClick.value = event;
    }
};

const stopWatch = watch(rippleVisible, (visible) => {
    if (!visible && pendingClick.value) {
        emit("click", pendingClick.value);
        pendingClick.value = null;
    }
});
if (!props.animation) stopWatch();

onUnmounted(() => {
    timers.forEach((timer) => clearTimeout(timer));
    timers.length = 0;
});
</script>

<style scoped>
.tig-button2 {
    color:#1a1a1a;
    border-color:#e0e1e5;
    border-radius:4px;
    border-style:solid;
    border-width:1px;
    padding:3px 9px;
    font-size:24.5002rpx;
    position:relative;
    overflow:hidden;
    box-sizing:border-box;
    line-height:normal;
    background:none;
}
.tig-button2.disabled {
    opacity:.5;
    cursor:not-allowed;
}
.tig-button2.activeBg:active:after {
    background-color:rgba(0,0,0,.2);
}
.tig-button2 .ripple {
    position:absolute;
    border-radius:50%;
    pointer-events:none;
    z-index:1;
    will-change:transform;
    transform:translateZ(0);
    transition:transform .5s cubic-bezier(.4,0,.2,1),opacity .2s ease-out;
}
.tig-button2.theme .ripple {
    background-color:rgba(255,255,255,.3);
}
.tig-button2.plain .ripple {
    background-color:rgba(0,0,0,.5);
}
.tig-button2.theme {
    background-color:var(--main-bg);
    color:var(--main-text);
    border-color:var(--main-bg);
}
.tig-button2.plain {
    background-color:transparent;
    color:var(--main-bg);
}
</style>
