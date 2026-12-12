<template>
    <tig-popup
        v-model:show="visible"
        :mask-click="false"
        :custom-style="{ width: imgSize.width, 'box-sizing': 'content-box', padding: '10rpx 30rpx' }"
        position="center"
    >
        <view class="content">
            <view class="title">{{ $t("请完成安全验证") }}</view>
            <VerifySlide
                v-if="visible"
                ref="instanceRef"
                :captcha-type="captchaType"
                type="2"
                :figure="figure"
                :arith="arith"
                :mode="mode"
                :v-space="vSpace"
                :explain="explain"
                :img-size="imgSize"
                :block-size="blockSize"
                :bar-size="barSize"
                @close="onClose"
                @success="onSuccess"
            ></VerifySlide>
        </view>
    </tig-popup>
</template>

<script setup lang="ts">
import { ref, toRefs } from "vue";
import VerifySlide from "./VerifySlide.vue";

const props = withDefaults(
    defineProps<{
        captchaType: string;
        figure?: number;
        arith?: number;
        mode?: string;
        vSpace?: number;
        explain?: string;
        imgSize?: { width: string; height: string };
        blockSize?: { width: number; height: number };
        barSize?: { width: string; height: string };
        close?: () => void;
    }>(),
    {
        mode: "pop",
        imgSize: () => ({ width: "310px", height: "155px" })
    }
);
const emit = defineEmits(["okCallback"]);
const { captchaType, figure, arith, mode, vSpace, explain, imgSize, blockSize, barSize } = toRefs(props);

const instanceRef = ref<any>({});
const visible = ref(false);
const onClose = () => {
    visible.value = false;
    instanceRef.value.refresh && instanceRef.value.refresh();
};
const onSuccess = (data: any) => {
    emit("okCallback", data);
};

defineExpose({
    show: () => {
        visible.value = true;
    }
});
</script>

<style scoped>
.content {
    width:100%;
    height:280px;
}
.content .title {
    width:97%;
    font-size:18px;
    font-weight:700;
    text-align:left;
    background:#fff;
    padding:15px 0 10px;
    border-bottom:1px solid #eee;
    white-space:nowrap;
    overflow:hidden;
    text-overflow:ellipsis;
}
</style>
