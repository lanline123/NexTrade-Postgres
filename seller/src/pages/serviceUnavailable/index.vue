<template>
    <view class="service-unavailable">
        <view class="service-unavailable__glow service-unavailable__glow--one" />
        <view class="service-unavailable__glow service-unavailable__glow--two" />
        <view class="service-unavailable__card">
            <view class="service-unavailable__icon">
                <image class="service-unavailable__icon-img" :src="iconSrc" />
            </view>
            <text class="service-unavailable__title">服务暂时不可用</text>
            <text class="service-unavailable__subtitle">服务正在恢复中，请稍后再试</text>
            <view class="service-unavailable__status">
                <view class="service-unavailable__dot" />
                <text>{{ checking ? "正在重新连接…" : `${countdown} 秒后自动重试` }}</text>
            </view>
            <button
                class="service-unavailable__button"
                :class="{ 'service-unavailable__button--disabled': checking }"
                :disabled="checking"
                @click="retry"
            >
                立即重试
            </button>
        </view>
    </view>
</template>

<script setup lang="ts">
/**
 * 服务不可用独立提示页（我方新增）：接口不可达时由请求层切入，
 * 不依赖接口数据。10 秒倒计时自动重试探测，恢复后回首页/登录页。
 */
import { onHide, onShow, onUnload } from "@dcloudio/uni-app";
import { ref } from "vue";
import { apiBase } from "@/utils/request";
import { TOKEN_KEY } from "@/utils/storage";

const RETRY_SECONDS = 10;

/** 内联 SVG 图标（信号中断），不用 emoji、不依赖外部资源。 */
const iconSrc =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" stroke="#3d5efe" stroke-width="3.5" stroke-linecap="round">` +
            `<path d="M10 26a34 34 0 0 1 14-8.6"/><path d="M54 26a34 34 0 0 0-14-8.6"/>` +
            `<path d="M17.5 35a23 23 0 0 1 8-5.2"/><path d="M46.5 35a23 23 0 0 0-8-5.2"/>` +
            `<circle cx="32" cy="45" r="2.6" fill="#3d5efe" stroke="none"/>` +
            `<path d="M14 14l36 36" stroke="#f5a623"/></svg>`
    );

const countdown = ref(RETRY_SECONDS);
const checking = ref(false);
let timer: ReturnType<typeof setInterval> | null = null;

/** 探测接口是否恢复：拿到业务 JSON（任意 code，含 401）即视为已恢复。 */
function probeRecovered(): Promise<boolean> {
    return new Promise((resolve) => {
        uni.request({
            url: `${apiBase}/adminapi/setting/config/getAdminBase`,
            method: "GET",
            timeout: 8000,
            success: (res: any) => {
                const body = res.data;
                resolve(
                    res.statusCode >= 200 &&
                        res.statusCode < 500 &&
                        body !== null &&
                        typeof body === "object" &&
                        typeof body.code === "number"
                );
            },
            fail: () => resolve(false)
        });
    });
}

async function retry() {
    if (checking.value) return;
    checking.value = true;
    const recovered = await probeRecovered();
    checking.value = false;
    if (recovered) {
        stopTimer();
        const target = uni.getStorageSync(TOKEN_KEY) ? "/pages/index/index" : "/pages/login/index";
        uni.reLaunch({ url: target });
    } else {
        countdown.value = RETRY_SECONDS;
    }
}

function startTimer() {
    stopTimer();
    countdown.value = RETRY_SECONDS;
    timer = setInterval(() => {
        if (countdown.value <= 1) {
            countdown.value = RETRY_SECONDS;
            void retry();
        } else {
            countdown.value -= 1;
        }
    }, 1000);
}

function stopTimer() {
    if (timer) {
        clearInterval(timer);
        timer = null;
    }
}

onShow(startTimer);
onHide(stopTimer);
onUnload(stopTimer);
</script>

<style lang="scss" scoped>
/* 服务不可用独立提示页（我方新增）：现代化居中布局、柔和渐变与光晕、
   状态点呼吸动画。与 H5 端同规格。 */
.service-unavailable {
    position: fixed;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 48rpx;
    box-sizing: border-box;
    background: linear-gradient(160deg, #f7f9ff 0%, #eef3ff 55%, #e8efff 100%);
    overflow: hidden;

    &__glow {
        position: absolute;
        border-radius: 50%;
        filter: blur(60rpx);
        pointer-events: none;

        &--one {
            width: 520rpx;
            height: 520rpx;
            top: -180rpx;
            right: -140rpx;
            background: rgba(96, 140, 255, 0.28);
        }

        &--two {
            width: 460rpx;
            height: 460rpx;
            bottom: -160rpx;
            left: -160rpx;
            background: rgba(120, 200, 255, 0.22);
        }
    }

    &__card {
        position: relative;
        width: 100%;
        max-width: 640rpx;
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
    }

    &__icon {
        width: 168rpx;
        height: 168rpx;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.85);
        box-shadow: 0 24rpx 64rpx rgba(61, 94, 254, 0.16);
        display: flex;
        align-items: center;
        justify-content: center;
        margin-bottom: 48rpx;
    }

    &__icon-img {
        width: 88rpx;
        height: 88rpx;
    }

    &__title {
        font-size: 44rpx;
        font-weight: 600;
        color: #1c2440;
        letter-spacing: 1rpx;
    }

    &__subtitle {
        margin-top: 20rpx;
        font-size: 28rpx;
        line-height: 1.6;
        color: #6b7694;
    }

    &__status {
        margin-top: 40rpx;
        display: flex;
        align-items: center;
        gap: 14rpx;
        font-size: 26rpx;
        color: #8a94b5;
    }

    &__dot {
        width: 16rpx;
        height: 16rpx;
        border-radius: 50%;
        background: #f5a623;
        animation: service-unavailable-breathe 1.6s ease-in-out infinite;
    }

    &__button {
        margin-top: 56rpx;
        min-width: 360rpx;
        height: 92rpx;
        padding: 0 56rpx;
        border: none;
        border-radius: 46rpx;
        background: linear-gradient(90deg, #3d5efe 0%, #5b8cff 100%);
        box-shadow: 0 18rpx 40rpx rgba(61, 94, 254, 0.32);
        color: #ffffff;
        font-size: 30rpx;
        font-weight: 500;
        line-height: 92rpx;

        &::after {
            border: none;
        }

        &--disabled {
            opacity: 0.65;
        }
    }
}

@keyframes service-unavailable-breathe {
    0%,
    100% {
        opacity: 1;
        transform: scale(1);
    }
    50% {
        opacity: 0.35;
        transform: scale(0.78);
    }
}
</style>
