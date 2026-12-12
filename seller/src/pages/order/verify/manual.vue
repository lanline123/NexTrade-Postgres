<template>
    <tig-layout :show-left="false" :need-safe-top="false">
        <tig-navbar title="我要核销" :border-bottom="false"></tig-navbar>
        <view class="manual-page">
            <view class="input-card" @longpress="onLongpress">
                <view class="input-line">
                    <view class="input-bar"></view>
                    <text v-if="code" class="code-text">{{ code }}</text>
                    <text v-else class="code-placeholder">请输入核销码</text>
                </view>
                <image class="scan-icon" :src="scanIcon" mode="aspectFit" @click="openScanner"></image>
            </view>
        </view>
        <view class="footer-bar">
            <view class="num-keyboard">
                <view
                    v-for="(key, index) in keys"
                    :key="index"
                    :class="['num-key', { 'num-key--empty': key === '', 'num-key--del': key === 'del' }]"
                    :hover-class="key === '' ? '' : 'num-key--hover'"
                    :hover-start-time="0"
                    :hover-stay-time="80"
                    @click="onKey(key)"
                >
                    <image v-if="key === 'del'" class="num-key-del-icon" :src="delIcon" mode="aspectFit"></image>
                    <text v-else-if="key !== ''" class="num-key-text">{{ key }}</text>
                </view>
            </view>
            <tig-button2 theme :class="['footer-btn', { 'footer-btn--disabled': !canSubmit }]" :disabled="!canSubmit" :loading="submitting" @click="submit">验证</tig-button2>
        </view>
        <H5Scanner v-model:show="scannerShow" @success="onScanSuccess"></H5Scanner>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import H5Scanner from "./components/H5Scanner.vue";
import { writeOffOrder } from "@/api/order";
import { staticResource } from "@/utils/index";

const code = ref("");
const submitting = ref(false);
const scannerShow = ref(false);
const scanIcon = staticResource("order/scanCodeV2.svg");
const delIcon =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#666" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H8.5L3 12l5.5 7H21a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z"/><path d="M17 9l-5 6M12 9l5 6"/></svg>'
    );
const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"];
const canSubmit = computed(() => !!code.value.trim());

const appendCode = (value: string) => {
    const text = (value || "").trim();
    if (!text) return;
    const remain = 32 - code.value.length;
    if (remain <= 0) return;
    code.value += text.slice(0, remain);
};
const onLongpress = () => {
    if (submitting.value) return;
    uni.showActionSheet({
        itemList: ["粘贴"],
        success: (res: any) => {
            if (res.tapIndex === 0) {
                uni.getClipboardData({
                    success: (clip: any) => {
                        if (clip.data) appendCode(clip.data);
                        else uni.showToast({ title: "剪贴板为空", icon: "none" });
                    },
                    fail: () => {
                        uni.showToast({ title: "获取剪贴板失败", icon: "none" });
                    }
                });
            }
        }
    });
};
const onKey = (key: string) => {
    if (key === "" || submitting.value) return;
    if (key !== "del") {
        if (code.value.length >= 32) return;
        code.value += key;
    } else {
        code.value = code.value.slice(0, -1);
    }
};
const onScanSuccess = (value: string) => {
    const text = (value || "").trim();
    if (text) {
        code.value = text.slice(0, 32);
        submit();
    } else {
        uni.showToast({ title: "无法识别该二维码", icon: "none" });
    }
};
const openScanner = () => {
    scannerShow.value = true;
};
const onKeydown = (event: KeyboardEvent) => {
    if (submitting.value) return;
    if (event.key >= "0" && event.key <= "9") {
        event.preventDefault();
        onKey(event.key);
    } else if (event.key === "Backspace") {
        event.preventDefault();
        onKey("del");
    } else if (event.key === "Enter") {
        event.preventDefault();
        submit();
    }
};
const onPaste = (event: ClipboardEvent) => {
    if (submitting.value) return;
    const text = event.clipboardData?.getData("text") || "";
    if (text.trim()) {
        event.preventDefault();
        appendCode(text);
    }
};
onMounted(() => {
    window.addEventListener("keydown", onKeydown);
    window.addEventListener("paste", onPaste);
});
onUnmounted(() => {
    window.removeEventListener("keydown", onKeydown);
    window.removeEventListener("paste", onPaste);
});
const submit = async () => {
    const pickupSn = code.value.trim();
    if (!pickupSn) {
        uni.showToast({ title: "请输入核销码", icon: "none" });
        return;
    }
    if (submitting.value) return;
    try {
        submitting.value = true;
        await writeOffOrder({ pickupSn });
        uni.showToast({ title: "核销成功", icon: "success" });
        uni.$emit("order:refresh");
        setTimeout(() => {
            if (getCurrentPages().length > 1) uni.navigateBack();
            else uni.redirectTo({ url: "/pages/order/verify/index" });
        }, 600);
    } catch (err: any) {
        uni.showToast({ title: err?.message || "核销失败", icon: "none" });
    } finally {
        submitting.value = false;
    }
};
</script>

<style scoped>
.manual-page {
    background:#f5f6f8;
    box-sizing:border-box;
}
.input-card {
    position:relative;
    height:330rpx;
    background:linear-gradient(180deg,#5a6e9e,#5165a0);
    padding:90rpx 40rpx 40rpx;
    box-sizing:border-box;
    display:flex;
    align-items:flex-start;
}
.input-line {
    flex:1;
    display:flex;
    align-items:center;
    min-width:0;
}
.input-bar {
    flex-shrink:0;
    width:4rpx;
    height:32rpx;
    background:#fff;
    margin-right:16rpx;
    border-radius:2rpx;
}
.code-text {
    flex:1;
    min-width:0;
    font-size:34rpx;
    font-weight:500;
    color:#fff;
    word-break:break-all;
    line-height:1.4;
}
.code-placeholder {
    flex:1;
    min-width:0;
    font-family:PingFang-SC,PingFang-SC;
    font-weight:500;
    font-size:34rpx;
    color:#fff;
    font-style:normal;
    text-transform:none;
}
.scan-icon {
    flex-shrink:0;
    width:62rpx;
    height:62rpx;
    margin-left:16rpx;
    position:absolute;
    right:20rpx;
    top:20rpx;
}
.footer-bar {
    position:fixed;
    left:0;
    right:0;
    bottom:0;
    padding-bottom:env(safe-area-inset-bottom);
    background:#d1d4db;
    box-shadow:0 -4rpx 12rpx rgba(0,0,0,.04);
    box-sizing:border-box;
    z-index:100;
}
.num-keyboard {
    display:flex;
    flex-wrap:wrap;
    background:#d1d4db;
    padding-top:1rpx;
}
.num-key {
    box-sizing:border-box;
    width:33.3333333333%;
    height:110rpx;
    display:flex;
    align-items:center;
    justify-content:center;
    background:#fcfcfe;
    border-right:1rpx solid #d1d4db;
    border-bottom:1rpx solid #d1d4db;
}
.num-key:nth-child(3n) {
    border-right:none;
}
.num-key--empty, .num-key--del {
    background:#fcfcfe;
}
.num-key--hover {
    background:#c9ccd2!important;
}
.num-key-text {
    font-size:48rpx;
    color:#1a1a1a;
    font-weight:400;
    line-height:1;
}
.num-key-del-icon {
    width:56rpx;
    height:40rpx;
}
.footer-btn {
    width:100%;
    height:100rpx;
    margin:0;
    border:none;
    font-size:30rpx;
    color:#fff;
    border-radius:0!important;
}
.footer-btn:after {
    border:none;
}
.footer-btn--disabled {
    background:#b0b3c0!important;
    color:#fff!important;
}
</style>
