<template>
    <view class="base-image-box">
        <image v-if="!isError" :class="['base-image', { 'loading-end': !loading }]" :src="imageSrc" :mode="mode" @error="onError" @load="onLoad" @click="onPreview"></image>
        <image v-if="!loading && isError" class="base-image empty" :src="staticResource('common/empty-img-bg3.png')" :mode="mode"></image>
    </view>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";
import { staticResource, imageUrl } from "@/utils/index";

const props = withDefaults(defineProps<{ src: string; mode?: string; preview?: boolean }>(), {
    src: "",
    mode: "",
    preview: false
});
const emit = defineEmits(["error", "load"]);

const isError = ref(false);
const loading = ref(true);
const imageSrc = ref("");

watch(
    () => props.src,
    (value) => {
        if (value) {
            isError.value = false;
            loading.value = true;
            imageSrc.value = imageUrl(value);
        } else {
            isError.value = true;
            loading.value = false;
        }
    },
    { immediate: true }
);

const onLoad = (event: any) => {
    loading.value = false;
    isError.value = false;
    emit("load", event);
};
const onError = (event: any) => {
    isError.value = true;
    loading.value = false;
    emit("error", event);
};
const onPreview = () => {
    if (props.preview) uni.previewImage({ urls: [imageSrc.value], indicator: "none", loop: false });
};
</script>

<style scoped>
.base-image-box {
    width:100%;
    height:100%;
}
.base-image-box .base-image {
    width:100%;
    height:100%;
    display:block;
    opacity:0;
    transition:opacity .4s ease-in-out;
}
.base-image-box .base-image.loading-end,.base-image-box .base-image.empty {
    opacity:1;
}
</style>
