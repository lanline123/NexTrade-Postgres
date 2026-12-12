<template>
    <view class=""></view>
</template>

<script setup lang="ts">
import { onUnmounted } from "vue";
import { staticResource } from "@/utils/index";

const audio = uni.createInnerAudioContext();
let playing = false;
audio.src = staticResource("promptTone.wav");
audio.onEnded(() => {
    playing = false;
});

defineExpose({
    play: () => {
        if (!audio || playing) return;
        audio.seek(1);
        audio.play();
        playing = true;
    }
});

onUnmounted(() => {
    if (audio) audio.destroy();
});
</script>
