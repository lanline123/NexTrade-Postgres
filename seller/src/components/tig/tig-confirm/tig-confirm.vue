<template>
    <tig-popup :show="visible" position="bottom" round="24rpx" :show-close="false" :mask-click="merged.maskClick" :z-index="zIndex" @update:show="visible = $event">
        <view class="tig-confirm confirm-panel-kseller0010">
            <image v-if="merged.type === 'warning'" class="tig-confirm__icon-img" src="/static/images/confirm-warning.png" mode="aspectFit"></image>
            <view v-else-if="merged.type !== 'none'" :class="['tig-confirm__icon', `is-${merged.type}`]">
                <text class="tig-confirm__icon-symbol">{{ iconSymbol }}</text>
            </view>
            <view v-if="merged.title" class="tig-confirm__title">{{ merged.title }}</view>
            <view v-if="merged.content" class="tig-confirm__content">{{ merged.content }}</view>
            <slot></slot>
            <view class="tig-confirm__footer">
                <view v-if="merged.showCancel" class="tig-confirm__btn is-cancel" hover-class="tig-confirm__btn--hover" :hover-stay-time="80" @click="onCancel">
                    {{ merged.cancelText }}
                </view>
                <view class="tig-confirm__btn is-confirm" hover-class="tig-confirm__btn--hover" :hover-stay-time="80" @click="onConfirm">
                    {{ merged.confirmText }}
                </view>
            </view>
        </view>
    </tig-popup>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";

export interface ConfirmOptions {
    title?: string;
    content?: string;
    confirmText?: string;
    cancelText?: string;
    type?: string;
    showCancel?: boolean;
    maskClick?: boolean;
}

const props = withDefaults(
    defineProps<{
        show?: boolean;
        title?: string;
        content?: string;
        confirmText?: string;
        cancelText?: string;
        type?: string;
        showCancel?: boolean;
        maskClick?: boolean;
        zIndex?: number;
    }>(),
    { show: false, title: "提示", content: "", confirmText: "确定", cancelText: "取消", type: "warning", showCancel: true, maskClick: false, zIndex: 201 }
);
const emit = defineEmits(["update:show", "confirm", "cancel", "close"]);

const visible = ref(false);
const options = ref<ConfirmOptions | null>(null);
let action: "confirm" | "cancel" | null = null;
let resolveModal: ((value: boolean) => void) | null = null;

const merged = computed<Required<ConfirmOptions>>(() => ({
    title: options.value?.title ?? props.title,
    content: options.value?.content ?? props.content,
    confirmText: options.value?.confirmText ?? props.confirmText,
    cancelText: options.value?.cancelText ?? props.cancelText,
    type: options.value?.type ?? props.type,
    showCancel: options.value?.showCancel ?? props.showCancel,
    maskClick: options.value?.maskClick ?? props.maskClick
}));
const iconSymbol = computed(() => (merged.value.type === "success" ? "✓" : "!"));

const onConfirm = () => {
    action = "confirm";
    visible.value = false;
};
const onCancel = () => {
    action = "cancel";
    visible.value = false;
};
const open = (opts?: ConfirmOptions) => {
    options.value = opts ? { ...opts } : {};
    action = null;
    visible.value = true;
};

watch(visible, (value, oldValue) => {
    if (oldValue && !value) {
        const confirmed = action === "confirm";
        emit(confirmed ? "confirm" : "cancel");
        if (resolveModal) {
            resolveModal(confirmed);
            resolveModal = null;
        }
        emit("update:show", false);
        emit("close");
        action = null;
    }
});
watch(
    () => props.show,
    (value) => {
        if (value && !visible.value) {
            options.value = null;
            action = null;
            visible.value = true;
        } else if (!value && visible.value) {
            action = "cancel";
            visible.value = false;
        }
    }
);

defineExpose({
    open,
    close: () => {
        action = "cancel";
        visible.value = false;
    },
    showModal: (opts?: ConfirmOptions) =>
        new Promise<boolean>((resolve) => {
            resolveModal = resolve;
            open(opts);
        })
});
</script>

<style scoped>
.tig-confirm {
    width:100%;
    box-sizing:border-box;
    padding:56rpx 40rpx 40rpx;
    padding-bottom:calc(40rpx + env(safe-area-inset-bottom));
    display:flex;
    flex-direction:column;
    align-items:center;
}
.tig-confirm__icon {
    position:relative;
    width:96rpx;
    height:96rpx;
    display:flex;
    align-items:center;
    justify-content:center;
    margin-bottom:28rpx;
}
.tig-confirm__icon.is-error {
    background-color:#fa5151;
    border-radius:50%;
}
.tig-confirm__icon.is-success {
    background-color:#07c160;
    border-radius:50%;
}
.tig-confirm__icon-img {
    width:96rpx;
    height:96rpx;
    margin-bottom:28rpx;
}
.tig-confirm__icon-symbol {
    color:#fff;
    font-size:60rpx;
    font-weight:700;
    line-height:1;
}
.tig-confirm__title {
    font-size:34rpx;
    font-weight:600;
    color:#1a1a1a;
    line-height:48rpx;
    text-align:center;
    width:100%;
    word-break:break-all;
}
.tig-confirm__content {
    margin-top:20rpx;
    font-size:28rpx;
    color:#9a9a9a;
    line-height:40rpx;
    text-align:center;
    width:100%;
    word-break:break-all;
}
.tig-confirm__footer {
    display:flex;
    width:100%;
    margin-top:56rpx;
}
.tig-confirm__btn {
    flex:1;
    height:88rpx;
    border-radius:44rpx;
    display:flex;
    align-items:center;
    justify-content:center;
    font-size:32rpx;
    font-weight:500;
}
.tig-confirm__btn.is-cancel {
    background-color:#f2f3f5;
    color:#333;
}
.tig-confirm__btn.is-confirm {
    background-color:var(--main-bg, #3d5efe);
    color:var(--main-text, #ffffff);
}
.tig-confirm__btn+.tig-confirm__btn {
    margin-left:24rpx;
}
.tig-confirm__btn--hover {
    opacity:.85;
}
</style>
