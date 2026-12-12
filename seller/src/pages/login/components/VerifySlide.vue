<template>
    <view class="verifyslide">
        <view class="verify-img-out" :style="{ height: parseInt(imgSize.height) + 'px' }">
            <view class="verify-img-panel" :style="{ width: imgSize.width, height: imgSize.height }">
                <image v-if="originalImageBase64" :src="'data:image/png;base64,' + originalImageBase64" class="img"></image>
                <view v-if="originalImageBase64" v-show="showRefresh" class="verify-refresh" @click="refresh">
                    <i class="iconfont-pc icon-refresh"></i>
                </view>
                <up-transition :show="!!tipText" mode="fade-up">
                    <text :class="'verify-tips ' + (tipSuccess ? 'suc-bg' : 'err-bg')">{{ tipText }}</text>
                </up-transition>
            </view>
        </view>
        <view
            class="verify-bar-area"
            :style="{ width: imgSize.width, height: barSize.height, 'line-height': barSize.height, marginTop: barMarginTop + 'px' }"
        >
            <text class="verify-msg">{{ explainText }}</text>
            <view
                class="verify-left-bar"
                :style="{
                    width: leftBarWidth !== undefined ? leftBarWidth : barSize.height,
                    height: barSize.height,
                    'border-color': barBorderColor,
                    'background-color': barBackgroundColor,
                    transition: leftBarTransition
                }"
            >
                <text class="verify-msg">{{ explainText }}</text>
                <view
                    class="verify-move-block"
                    :style="{ width: barSize.height, height: barSize.height, 'background-color': blockColor, left: blockLeft, transition: blockTransition }"
                    @touchstart="onTouchStart"
                    @touchmove.stop.prevent="onTouchMove"
                    @touchend="onTouchEnd"
                    @mousedown="onMouseDown"
                >
                    <i :class="['verify-icon iconfont-pc', iconClass]" :style="{ color: iconColor }"></i>
                    <view
                        class="verify-sub-block"
                        :style="{
                            width: Math.floor((47 * parseInt(imgSize.width)) / 310) + 'px',
                            height: imgSize.height,
                            top: '-' + (parseInt(imgSize.height) + barMarginTop) + 'px',
                            'background-size': imgSize.width + ' ' + imgSize.height
                        }"
                    >
                        <image v-if="jigsawImageBase64" :src="'data:image/png;base64,' + jigsawImageBase64" class="img"></image>
                    </view>
                </view>
            </view>
        </view>
    </view>
</template>

<script setup lang="ts">
import { getCurrentInstance, onMounted, onUnmounted, ref } from "vue";
import { getCaptcha, checkCaptcha } from "@/api/page";
import { encryptAes } from "@/utils/crypto";
import { queryRect } from "@/utils/index";

const props = withDefaults(
    defineProps<{
        captchaType?: string;
        imgSize?: { width: string; height: string };
        explain?: string;
        blockSize?: { width: number; height: number };
        barSize?: { width: string; height: string };
        barMarginTop?: number;
    }>(),
    {
        captchaType: "blockPuzzle",
        imgSize: () => ({ width: "310px", height: "155px" }),
        explain: "向右拖动滑块填充拼图",
        blockSize: () => ({ width: 50, height: 50 }),
        barSize: () => ({ width: "310px", height: "40px" }),
        barMarginTop: 8
    }
);
const emit = defineEmits(["close", "success"]);

const tipSuccess = ref(false);
const originalImageBase64 = ref("");
const jigsawImageBase64 = ref("");
const token = ref("");
const secretKey = ref("");
const tipText = ref("");
const startTime = ref(0);

const fetchCaptcha = async () => {
    try {
        const data: any = await getCaptcha({ captchaType: props.captchaType });
        originalImageBase64.value = data.originalImageBase64;
        jigsawImageBase64.value = data.jigsawImageBase64;
        token.value = data.token;
        secretKey.value = data.secretKey;
    } catch (error: any) {
        tipText.value = error.message;
    }
};

const showRefresh = ref(false);
const blockLeft = ref("");
const leftBarWidth = ref("");
const blockColor = ref("");
const barBorderColor = ref("#ddd");
const barBackgroundColor = ref("#d1e0f1");
const iconColor = ref("");
const iconClass = ref("icon-right");
const dragging = ref(false);
const verified = ref(false);
const blockTransition = ref("");
const leftBarTransition = ref("");
const startOffsetX = ref(0);
const explainText = ref("");
const barRect = ref({ left: 0, top: 0, width: 0, height: 0 });
const endTime = ref(0);
const instance = getCurrentInstance();

const colorThemes: Record<string, any> = {
    active: { block: "#1991fa", border: "#1991fa", background: "#d1e0f1", icon: "#fff" },
    success: { block: "#52ccba", border: "#52ccba", background: "#d2f4ef", icon: "#fff" },
    error: { block: "#d9534f", border: "#d9534f", background: "#fce1e1", icon: "#fff" },
    default: { block: "#fff", border: "#ddd", background: "#d1e0f1", icon: "#666" }
};
const applyTheme = (name: string) => {
    const theme = colorThemes[name];
    blockColor.value = theme.block;
    barBorderColor.value = theme.border;
    barBackgroundColor.value = theme.background;
    iconColor.value = theme.icon;
};

const dragStart = (clientX: number) => {
    startOffsetX.value = Math.floor(clientX - barRect.value.left);
    startTime.value = Date.now();
    explainText.value = "";
    applyTheme("active");
    dragging.value = true;
};
const dragMove = (clientX: number) => {
    const left = barRect.value?.left || 0;
    const halfBlock = parseInt(String(props.blockSize.width)) / 2;
    const maxX = (barRect.value?.width || 0) - halfBlock - 2;
    let x = clientX - left;
    x = Math.max(halfBlock, Math.min(x, maxX));
    const moveX = x - startOffsetX.value;
    blockLeft.value = `${moveX}px`;
    leftBarWidth.value = `${moveX + 40}px`;
};
const calcPointX = () => (310 * parseInt((blockLeft.value || "0").replace("px", ""))) / (parseInt(props.imgSize.width) || 310);

const onTouchStart = (event: any) => {
    try {
        if (verified.value) return;
        dragStart(event.touches[0].clientX);
    } catch {}
};
const onTouchMove = (event: any) => {
    try {
        if (!dragging.value || verified.value) return;
        dragMove(event.touches[0].clientX);
    } catch {}
};
const onTouchEnd = () => {
    try {
        endTime.value = Date.now();
        if (!dragging.value || verified.value) return;
        checkPoint(calcPointX());
    } catch {
        refresh();
    }
};
const onMouseDown = (event: any) => {
    try {
        if (verified.value) return;
        dragStart(event.clientX);
        document.addEventListener("mousemove", onMouseMove);
        document.addEventListener("mouseup", onMouseUp);
    } catch {}
};
const onMouseMove = (event: any) => {
    try {
        if (!dragging.value || verified.value) return;
        dragMove(event.clientX);
    } catch {}
};
const onMouseUp = () => {
    try {
        document.removeEventListener("mousemove", onMouseMove);
        document.removeEventListener("mouseup", onMouseUp);
        endTime.value = Date.now();
        if (!dragging.value || verified.value) return;
        checkPoint(calcPointX());
    } catch {
        refresh();
    }
};

const encryptPoint = (x: number) => {
    const point = { x, y: 5 };
    return secretKey.value ? encryptAes(JSON.stringify(point), secretKey.value) : JSON.stringify(point);
};
const checkPoint = async (x: number) => {
    try {
        const data: any = await checkCaptcha({ captchaType: props.captchaType, pointJson: encryptPoint(x), token: token.value });
        if (data.token) {
            applyTheme("success");
            iconClass.value = "icon-check";
            showRefresh.value = false;
            verified.value = true;
            tipSuccess.value = true;
            const seconds = ((endTime.value - startTime.value) / 1000).toFixed(2);
            tipText.value = `${seconds}s验证成功`;
            const pointJson = JSON.stringify({ x, y: 5 });
            const verifyToken = secretKey.value ? encryptAes(token.value + "---" + pointJson, secretKey.value) : token.value + "---" + pointJson;
            setTimeout(() => {
                tipText.value = "";
                emit("close");
                emit("success", { verifyToken });
            }, 1000);
        } else {
            onCheckFail();
        }
    } catch {
        onCheckFail();
    } finally {
        dragging.value = false;
    }
};
const onCheckFail = () => {
    applyTheme("error");
    iconClass.value = "icon-close";
    tipSuccess.value = false;
    setTimeout(() => refresh(), 1000);
    tipText.value = "验证失败";
    setTimeout(() => {
        tipText.value = "";
    }, 1000);
};
const refresh = () => {
    showRefresh.value = true;
    blockTransition.value = "left .3s";
    blockLeft.value = "";
    leftBarWidth.value = "";
    leftBarTransition.value = "width .3s";
    applyTheme("default");
    iconClass.value = "icon-right";
    verified.value = false;
    fetchCaptcha();
    setTimeout(() => {
        leftBarTransition.value = "";
        blockTransition.value = "";
        explainText.value = props.explain;
    }, 300);
};

onMounted(() => {
    fetchCaptcha();
    setTimeout(() => {
        (async () => {
            try {
                const rect = await queryRect(".verify-bar-area", instance);
                if (rect) barRect.value = rect;
            } catch {}
        })();
    }, 350);
});
onUnmounted(() => {
    document?.removeEventListener("mousemove", onMouseMove);
    document?.removeEventListener("mouseup", onMouseUp);
});

defineExpose({ refresh });
</script>

<style scoped>
.verifyslide {
    position:relative;
    padding-top:25rpx;
}
.verifyslide .img {
    width:100%;
    height:100%;
    display:block;
    border-radius:3px;
    overflow:hidden;
}
.verifybox .ant-modal-content {
    padding:0;
}
.verifybox .ant-modal-body {
    padding:15px!important;
}
.verifybox .ant-modal-header {
    padding:16px 24px;
    border-bottom:1px solid rgba(5,5,5,.06);
    margin-bottom:0;
}
.verifybox .ant-modal-header {
    padding:16px 15px!important;
}
.verifybox-top {
    padding:0 15px;
    height:50px;
    line-height:50px;
    text-align:left;
    font-size:16px;
    color:#45494c;
    border-bottom:1px solid #e4e7eb;
    box-sizing:border-box;
}
.verifybox-bottom {
    padding:15px;
    box-sizing:border-box;
}
.verifybox-close {
    position:absolute;
    top:13px;
    right:9px;
    width:24px;
    height:24px;
    text-align:center;
    cursor:pointer;
}
.mask {
    position:fixed;
    top:0;
    left:0;
    z-index:1001;
    width:100%;
    height:100vh;
    background:rgba(0,0,0,.3);
    transition:all .5s;
}
.verify-tips {
    position:absolute;
    left:0;
    bottom:0;
    width:100%;
    height:30px;
    transition:all .2s linear;
    line-height:30px;
    text-indent:10px;
    color:#fff;
}
.verify-tips.show {
    height:30px;
}
.suc-bg {
    background-color:rgba(92,184,92,.5);
    filter:progid:DXImageTransform.Microsoft.gradient(startcolorstr=#7f5CB85C,endcolorstr=#7f5CB85C);
}
.err-bg {
    background-color:rgba(217,83,79,.5);
    filter:progid:DXImageTransform.Microsoft.gradient(startcolorstr=#7fD9534F,endcolorstr=#7fD9534F);
}
.tips-enter,.tips-leave-to {
    bottom:-30px;
}
.tips-enter-active,.tips-leave-active {
    transition:bottom .5s;
}
.verify-code {
    font-size:20px;
    text-align:center;
    cursor:pointer;
    margin-bottom:5px;
    border:1px solid #ddd;
}
.cerify-code-panel {
    height:100%;
    overflow:hidden;
}
.verify-code-area {
    float:left;
}
.verify-input-area {
    float:left;
    width:60%;
    padding-right:10px;
}
.verify-change-area {
    line-height:30px;
    float:left;
}
.varify-input-code {
    display:inline-block;
    width:100%;
    height:25px;
}
.verify-change-code {
    color:#337ab7;
    cursor:pointer;
}
.verify-btn {
    width:200px;
    height:30px;
    background-color:#337ab7;
    color:#fff;
    border:none;
    margin-top:10px;
}
.verify-bar-area {
    position:relative;
    background:#f7f9fa;
    text-align:center;
    box-sizing:border-box;
    border:1px solid #ddd;
    border-radius:4px;
}
.verify-bar-area .verify-move-block {
    position:absolute;
    top:0;
    left:0;
    background:#fff;
    color:#666;
    cursor:pointer;
    box-sizing:content-box;
    box-shadow:0 0 3px rgba(0,0,0,.3);
    transition:background .2s linear;
    border-radius:1px;
    border:0;
}
.verify-bar-area .verify-move-block:hover {
    background-color:#1991fa;
    color:#fff;
}
.verify-bar-area .verify-left-bar {
    position:absolute;
    top:-1px;
    left:-1px;
    background:#d1e0f1;
    cursor:pointer;
    box-sizing:content-box;
    border:1px solid #ddd;
    border-radius:0 2px 2px 0;
}
.verify-img-panel {
    margin:0;
    box-sizing:content-box;
    position:relative;
}
.verify-img-panel .verify-refresh {
    width:25px;
    height:25px;
    text-align:center;
    padding:5px;
    cursor:pointer;
    position:absolute;
    top:0;
    right:0;
    z-index:2;
}
.verify-img-panel .icon-refresh {
    font-size:20px;
    color:#fff;
    text-shadow:1px 1px 3px rgba(0,0,0,.65);
}
.verify-img-panel .verify-gap {
    background-color:#fff;
    position:relative;
    z-index:2;
    border:1px solid #fff;
}
.verify-bar-area .verify-move-block .verify-sub-block {
    position:absolute;
    text-align:center;
    z-index:3;
}
.verify-bar-area .verify-move-block .verify-sub-block .img {
    width:100%;
    height:100%;
    display:block;
}
.verify-bar-area .verify-move-block .verify-icon {
    font-size:18px;
}
.verify-bar-area .verify-msg {
    z-index:3;
}
.icon-check:before {
    content:"";
    display:block;
    width:16px;
    height:16px;
    line-height:16px;
    position:absolute;
    margin:auto;
    left:0;
    right:0;
    top:0;
    bottom:0;
    z-index:9999;
    background-size:contain;
}
.icon-close:before {
    content:"";
    display:block;
    width:16px;
    height:16px;
    line-height:16px;
    position:absolute;
    margin:auto;
    left:0;
    right:0;
    top:0;
    bottom:0;
    z-index:9999;
    background-size:contain;
}
.icon-right:before {
    content:"";
    display:block;
    width:16px;
    height:16px;
    position:absolute;
    line-height:16px;
    margin:auto;
    left:0;
    right:0;
    top:0;
    bottom:0;
    background-size:cover;
    z-index:9999;
    background-size:contain;
}
.icon-refresh:before {
    content:"";
    display:block;
    width:16px;
    height:16px;
    line-height:16px;
    position:absolute;
    margin:auto;
    left:0;
    right:0;
    top:0;
    bottom:0;
    z-index:9999;
    background-size:contain;
}
</style>
