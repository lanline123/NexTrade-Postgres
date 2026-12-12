<template>
    <up-popup
        :show="showValue"
        :close-on-click-overlay="maskClick"
        :overlay="overlay"
        :mode="position"
        :round="round"
        :bg-color="backgroundColor"
        :custom-style="{ ...customStyle }"
        :z-index="zIndex"
        :safe-area-inset-top="false"
        :safe-area-inset-bottom="false"
        :closeable="showClose"
        @close="onClose"
        @update:show="showValue = $event"
    >
        <slot></slot>
    </up-popup>
</template>

<script setup lang="ts">
import { computed, onUnmounted, watch } from "vue";

const props = withDefaults(
    defineProps<{
        show?: boolean;
        showClose?: boolean;
        overlay?: boolean;
        position?: string;
        round?: string | number;
        backgroundColor?: string;
        customStyle?: Record<string, any>;
        maskClick?: boolean;
        zIndex?: number;
        height?: string;
        lockScroll?: boolean;
    }>(),
    {
        show: false,
        showClose: true,
        overlay: true,
        position: "bottom",
        round: 10,
        backgroundColor: "#fff",
        customStyle: () => ({}),
        maskClick: true,
        zIndex: 201,
        height: "50vh",
        lockScroll: true
    }
);
const emit = defineEmits(["update:show", "change", "handleShade", "close"]);

// body 滚动锁计数（照抄原产物 tig-popup）
let lockCount = 0;
const lockBody = () => {
    lockCount += 1;
    if (lockCount === 1 && typeof document !== "undefined") document.body.style.overflow = "hidden";
};
const unlockBody = () => {
    if (lockCount <= 0) return;
    lockCount -= 1;
    if (lockCount === 0 && typeof document !== "undefined") document.body.style.overflow = "";
};

const showValue = computed({
    get: () => props.show,
    set: (value: boolean) => emit("update:show", value)
});

let locked = false;
watch(
    () => props.show,
    (value) => {
        if (!props.lockScroll) return;
        if (value && !locked) {
            lockBody();
            locked = true;
        } else if (!value && locked) {
            unlockBody();
            locked = false;
        }
    },
    { immediate: true }
);
watch(
    () => props.lockScroll,
    (value) => {
        if (!value && locked) {
            unlockBody();
            locked = false;
            return;
        }
        if (value && props.show && !locked) {
            lockBody();
            locked = true;
        }
    }
);
onUnmounted(() => {
    if (locked) {
        unlockBody();
        locked = false;
    }
});

const onClose = () => {
    emit("close");
    emit("update:show", false);
};
</script>
