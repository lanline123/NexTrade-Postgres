<template>
    <view v-if="show" class="h5-scanner">
        <view class="h5-scanner__header">
            <text class="h5-scanner__title">扫码核销</text>
            <view class="h5-scanner__close" @click="close">关闭</view>
        </view>
        <view class="h5-scanner__body">
            <div :id="readerId" class="h5-scanner__reader"></div>
            <text class="h5-scanner__tip">将二维码/条码放入框内，即可自动识别</text>
        </view>
    </view>
</template>

<script setup lang="ts">
import { nextTick, onUnmounted, ref, watch } from "vue";
import { Html5Qrcode } from "html5-qrcode";

const props = withDefaults(defineProps<{ show?: boolean }>(), { show: false });
const emit = defineEmits(["update:show", "success", "close"]);

const readerId = `h5-scanner-reader-${Math.random().toString(36).slice(2, 10)}`;
const scanner = ref<any>(null);
const starting = ref(false);
const handled = ref(false);

const stopScanner = async () => {
    const instance = scanner.value;
    if (instance) {
        try {
            if (instance.isScanning) await instance.stop();
            instance.clear();
        } catch {
        } finally {
            scanner.value = null;
        }
    }
};
const close = async () => {
    await stopScanner();
    emit("update:show", false);
    emit("close");
};
const startScanner = async () => {
    if (starting.value || scanner.value?.isScanning) return;
    if (typeof window === "undefined" || (!window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1")) {
        uni.showToast({ title: "请在 HTTPS 环境下扫码", icon: "none" });
        emit("update:show", false);
        return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
        uni.showToast({ title: "当前浏览器不支持摄像头扫码", icon: "none" });
        emit("update:show", false);
        return;
    }
    starting.value = true;
    handled.value = false;
    await nextTick();
    await nextTick();
    if (!document.getElementById(readerId)) {
        starting.value = false;
        emit("update:show", false);
        uni.showToast({ title: "扫码组件初始化失败", icon: "none" });
        return;
    }
    try {
        const instance = new Html5Qrcode(readerId);
        scanner.value = instance;
        await instance.start(
            { facingMode: "environment" },
            {
                fps: 10,
                qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
                    const size = Math.floor(0.7 * Math.min(viewfinderWidth, viewfinderHeight));
                    return { width: size, height: size };
                }
            },
            async (decodedText: string) => {
                if (handled.value) return;
                const code = (decodedText || "").trim();
                if (code) {
                    handled.value = true;
                    await stopScanner();
                    emit("update:show", false);
                    emit("success", code);
                }
            },
            () => {}
        );
    } catch (err: any) {
        await stopScanner();
        emit("update:show", false);
        const message = String(err?.message || err || "");
        if (/NotAllowedError|Permission|permission|denied/i.test(message)) {
            uni.showToast({ title: "请允许使用摄像头后重试", icon: "none" });
        } else if (/NotFoundError|DevicesNotFound/i.test(message)) {
            uni.showToast({ title: "未检测到可用摄像头", icon: "none" });
        } else {
            uni.showToast({ title: "无法打开摄像头，请改用手动核销", icon: "none" });
        }
    } finally {
        starting.value = false;
    }
};

watch(
    () => props.show,
    async (value) => {
        if (value) await startScanner();
        else await stopScanner();
    }
);
onUnmounted(() => {
    stopScanner();
});
</script>

<style scoped>
.h5-scanner {
    position:fixed;
    top:0;
    right:0;
    bottom:0;
    left:0;
    z-index:9999;
    background:#000;
    display:flex;
    flex-direction:column;
}
.h5-scanner__header {
    flex-shrink:0;
    height:88rpx;
    padding:0 32rpx;
    padding-top:env(safe-area-inset-top);
    display:flex;
    align-items:center;
    justify-content:space-between;
    background:rgba(0,0,0,.85);
}
.h5-scanner__title {
    font-size:32rpx;
    color:#fff;
    font-weight:500;
}
.h5-scanner__close {
    font-size:28rpx;
    color:#fff;
    padding:12rpx 8rpx;
}
.h5-scanner__body {
    flex:1;
    display:flex;
    flex-direction:column;
    align-items:center;
    justify-content:center;
    padding:24rpx;
    box-sizing:border-box;
    min-height:0;
}
.h5-scanner__reader {
    width:100%;
    max-width:640rpx;
    aspect-ratio:1;
    overflow:hidden;
    border-radius:16rpx;
    background:#111;
}
.h5-scanner__tip {
    margin-top:32rpx;
    font-size:26rpx;
    color:rgba(255,255,255,.75);
    text-align:center;
}
:deep(uni-video) {
    width:100%!important;
    height:100%!important;
    -o-object-fit:cover;
    object-fit:cover;
}
:deep(#qr-shaded-region) {
    border-width:40px!important;
}
</style>
