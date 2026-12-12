<template>
    <view :class="['media-upload', { disabled }]">
        <view class="mu-grid">
            <view v-for="(item, index) in list" :key="index" class="mu-item">
                <image class="mu-img" :src="imageUrl(thumbOf(item))" mode="aspectFill" @click="preview(index)"></image>
                <view v-if="mediaType === 'video'" class="mu-play">▶</view>
                <view v-if="!disabled" class="mu-del" @click.stop="removeItem(index)">✕</view>
            </view>
            <view v-if="canAdd" class="mu-add" @click="openPicker">
                <text class="mu-add-plus">+</text>
            </view>
        </view>
        <TigAlbumPicker
            v-model:show="pickerVisible"
            :multiple="mediaType === 'image'"
            :default-tab="mediaType"
            @confirm="onConfirm"
        ></TigAlbumPicker>
    </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import TigAlbumPicker from "./TigAlbumPicker.vue";
import { imageUrl } from "@/utils/index";

const props = withDefaults(defineProps<{ modelValue?: any[]; mediaType?: string; max?: number; disabled?: boolean }>(), {
    modelValue: () => [],
    mediaType: "image",
    max: 15,
    disabled: false
});
const emit = defineEmits(["update:modelValue", "change"]);

const pickerVisible = ref(false);
const list = computed(() => props.modelValue || []);
const canAdd = computed(() => !props.disabled && (props.mediaType === "video" ? list.value.length < 1 : list.value.length < props.max));
const thumbOf = (item: any) =>
    props.mediaType === "video" ? item.videoCover || item.cover || "" : item.picThumb || item.picUrl || item.pic || "";

const openPicker = () => {
    if (!props.disabled) pickerVisible.value = true;
};
const updateList = (value: any[]) => {
    emit("update:modelValue", value);
    emit("change", value);
};
const onConfirm = (items: any[], tab: string) => {
    if (props.disabled || tab !== props.mediaType) return;
    if (props.mediaType === "video") {
        updateList(items[0] ? [items[0]] : []);
        return;
    }
    const next = [...list.value];
    items.forEach((item) => {
        const exists = next.some((entry) => (entry.picId && item.picId ? entry.picId === item.picId : entry.picUrl === item.picUrl));
        if (!exists && next.length < props.max) next.push(item);
    });
    updateList(next);
};
const preview = (index: number) => {
    const item = list.value[index];
    if (props.mediaType === "video") {
        imageUrl(item.videoUrl || "");
        uni.previewImage({ urls: [imageUrl(thumbOf(item))], current: 0 });
        return;
    }
    const urls = list.value.map((entry) => imageUrl(entry.picUrl || entry.picThumb));
    uni.previewImage({ urls, current: urls[index] });
};
const removeItem = (index: number) => {
    if (props.disabled) return;
    const next = [...list.value];
    next.splice(index, 1);
    updateList(next);
};
</script>

<style scoped>
.mu-grid {
    display:flex;
    flex-wrap:wrap;
    gap:20rpx;
}
.mu-item {
    position:relative;
    width:160rpx;
    height:160rpx;
    border-radius:16rpx;
    overflow:hidden;
    background-color:#f2f3f5;
}
.mu-img {
    width:100%;
    height:100%;
    display:block;
}
.mu-del {
    position:absolute;
    right:6rpx;
    top:6rpx;
    width:36rpx;
    height:36rpx;
    border-radius:50%;
    background-color:rgba(0,0,0,.5);
    color:#fff;
    font-size:20rpx;
    display:flex;
    align-items:center;
    justify-content:center;
    z-index:10;
}
.mu-play {
    position:absolute;
    left:50%;
    top:50%;
    transform:translate(-50%,-50%);
    width:52rpx;
    height:52rpx;
    border-radius:50%;
    background-color:rgba(0,0,0,.45);
    color:#fff;
    font-size:22rpx;
    display:flex;
    align-items:center;
    justify-content:center;
}
.mu-add {
    width:160rpx;
    height:160rpx;
    border-radius:16rpx;
    background-color:#f7f8fa;
    border:1rpx dashed #d0d3d9;
    display:flex;
    align-items:center;
    justify-content:center;
}
.mu-add:active {
    background-color:#eef0f3;
}
.mu-add-plus {
    font-size:56rpx;
    color:#86909c;
    font-weight:300;
}
.media-upload.disabled .mu-item {
    opacity:.85;
}
</style>
