<template>
    <view :class="['desc-editor', { disabled }]">
        <view v-if="!disabled" class="de-actions">
            <view class="de-act" @click="openAlbum('image')">
                <text class="de-act-icon iconfont icon-tianjiatupian"></text>
                <text class="de-act-text">添加图片</text>
            </view>
            <view class="de-act" @click="openAlbum('video')">
                <text class="de-act-icon iconfont icon-shipin"></text>
                <text class="de-act-text">添加视频</text>
            </view>
            <view class="de-act" @click="openText(-1)">
                <text class="de-act-icon iconfont icon-wenben"></text>
                <text class="de-act-text">添加文本</text>
            </view>
        </view>
        <view v-if="!blocks.length" class="de-empty">{{ disabled ? "暂无详情内容" : "点击上方按钮添加图片、视频或文本" }}</view>
        <view v-for="(item, index) in blocks" :key="index" class="de-block">
            <view class="de-block-main">
                <image
                    v-if="item.type === 'pic'"
                    class="de-thumb"
                    :src="imageUrl(item.pic || '')"
                    mode="aspectFill"
                    @click="previewPic(index)"
                ></image>
                <view v-else-if="item.type === 'video'" class="de-thumb de-video" @click="previewVideo(item)">
                    <image v-if="item.cover" class="de-thumb-img" :src="imageUrl(item.cover)" mode="aspectFill"></image>
                    <text class="de-video-play">▶</text>
                </view>
                <view v-else class="de-text" @click="openText(index)">
                    <text class="de-text-content">{{ htmlToText(item.html || "") || "（空文本）" }}</text>
                </view>
            </view>
            <view v-if="!disabled" class="de-block-ops">
                <text :class="['de-op', { disabled: index === 0 }]" @click="move(index, -1)">上移</text>
                <text :class="['de-op', { disabled: index === blocks.length - 1 }]" @click="move(index, 1)">下移</text>
                <text v-if="item.type === 'text'" class="de-op" @click="openText(index)">编辑</text>
                <text class="de-op del" @click="remove(index)">删除</text>
            </view>
        </view>
        <TigAlbumPicker v-model:show="albumVisible" :multiple="albumTab === 'image'" :default-tab="albumTab" @confirm="onAlbumConfirm"></TigAlbumPicker>
        <tig-popup v-model:show="textVisible" position="bottom" round="24rpx" :show-close="false">
            <view class="de-text-popup">
                <view class="de-tp-head">
                    <text class="de-tp-cancel" @click="textVisible = false">取消</text>
                    <text class="de-tp-title">{{ textIndex >= 0 ? "编辑文本" : "添加文本" }}</text>
                    <text class="de-tp-ok" @click="confirmText">完成</text>
                </view>
                <textarea v-model="textValue" class="de-tp-textarea" placeholder="请输入文本内容" :maxlength="-1" auto-height></textarea>
                <view class="de-tp-safe"></view>
            </view>
        </tig-popup>
    </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import TigAlbumPicker from "./TigAlbumPicker.vue";
import { escapeHtml } from "@/utils/escapeHtml";
import { imageUrl } from "@/utils/index";

const props = withDefaults(defineProps<{ modelValue?: any[]; disabled?: boolean }>(), { modelValue: () => [], disabled: false });
const emit = defineEmits(["update:modelValue"]);
const blocks = computed(() => props.modelValue || []);
const update = (value: any[]) => emit("update:modelValue", value);

const albumVisible = ref(false);
const albumTab = ref("image");
const openAlbum = (tab: string) => {
    if (props.disabled) return;
    albumTab.value = tab;
    albumVisible.value = true;
};
const onAlbumConfirm = (items: any[], tab: string) => {
    if (props.disabled) return;
    const list = [...blocks.value];
    if (tab === "image") items.forEach((item) => list.push({ type: "pic", pic: item.picUrl || item.picThumb }));
    else items.forEach((item) => list.push({ type: "video", videoUrl: item.videoUrl, cover: item.videoCover || item.cover }));
    update(list);
};

const textVisible = ref(false);
const textValue = ref("");
const textIndex = ref(-1);
const textToHtml = (value: string) => `<p>${escapeHtml(value).replace(/\n/g, "<br/>")}</p>`;
const htmlToText = (value: string) =>
    value
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(p|div)>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/g, " ")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, "&")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
const openText = (index: number) => {
    if (props.disabled) return;
    textIndex.value = index;
    textValue.value = index >= 0 ? htmlToText(blocks.value[index].html || "") : "";
    textVisible.value = true;
};
const confirmText = () => {
    if (props.disabled) return;
    const value = textValue.value.trim();
    if (!value) {
        textVisible.value = false;
        return;
    }
    const list = [...blocks.value];
    if (textIndex.value >= 0) list[textIndex.value] = { type: "text", html: textToHtml(value) };
    else list.push({ type: "text", html: textToHtml(value) });
    update(list);
    textVisible.value = false;
};

const move = (index: number, offset: number) => {
    if (props.disabled) return;
    const target = index + offset;
    if (target < 0 || target >= blocks.value.length) return;
    const list = [...blocks.value];
    [list[index], list[target]] = [list[target], list[index]];
    update(list);
};
const remove = (index: number) => {
    if (props.disabled) return;
    const list = [...blocks.value];
    list.splice(index, 1);
    update(list);
};
const previewPic = (index: number) => {
    const urls = blocks.value.filter((item) => item.type === "pic").map((item) => imageUrl(item.pic || ""));
    uni.previewImage({ urls, current: imageUrl(blocks.value[index].pic || "") });
};
const previewVideo = (item: any) => {
    if (imageUrl(item.videoUrl || "")) uni.previewImage({ urls: [imageUrl(item.cover || "")], current: 0 as any });
};
</script>

<style scoped>
.de-actions {
    display:flex;
    gap:16rpx;
}
.de-act {
    display:flex;
    align-items:center;
    padding:14rpx 24rpx;
    background-color:#f2f3f5;
    border-radius:8rpx;
}
.de-act-icon {
    margin-right:8rpx;
    font-size:28rpx;
    color:#4e5969;
}
.de-act-text {
    font-size:26rpx;
    color:#4e5969;
}
.de-empty {
    margin-top:24rpx;
    padding:60rpx 0;
    text-align:center;
    font-size:26rpx;
    color:#9a9a9a;
    background-color:#f7f8fa;
    border-radius:12rpx;
}
.desc-editor.disabled .de-empty {
    background-color:#f5f7fa;
    color:#c0c4cc;
}
.de-block {
    display:flex;
    align-items:center;
    justify-content:space-between;
    margin-top:20rpx;
    padding:20rpx;
    background-color:#f7f8fa;
    border-radius:12rpx;
}
.de-block-main {
    flex:1;
    min-width:0;
    margin-right:20rpx;
}
.de-thumb {
    width:140rpx;
    height:140rpx;
    border-radius:8rpx;
    background-color:#eef0f3;
    display:block;
}
.de-video {
    position:relative;
    display:flex;
    align-items:center;
    justify-content:center;
}
.de-thumb-img {
    width:100%;
    height:100%;
    border-radius:8rpx;
}
.de-video-play {
    position:absolute;
    width:48rpx;
    height:48rpx;
    border-radius:50%;
    background-color:rgba(0,0,0,.45);
    color:#fff;
    font-size:20rpx;
    display:flex;
    align-items:center;
    justify-content:center;
}
.de-text {
    padding:8rpx 0;
}
.de-text-content {
    font-size:26rpx;
    color:#1d2129;
    line-height:1.5;
    display:-webkit-box;
    -webkit-box-orient:vertical;
    -webkit-line-clamp:3;
    overflow:hidden;
}
.de-block-ops {
    display:flex;
    flex-shrink:0;
    gap:18rpx;
}
.de-op {
    position:relative;
    font-size:26rpx;
    color:var(--general);
}
.de-op.disabled {
    color:#c9cdd4;
}
.de-op.del {
    color:#f5222d;
}
.de-op:after {
    content:"";
    position:absolute;
    top:-25rpx;
    bottom:-25rpx;
    left:-10rpx;
    right:-10rpx;
}
.de-text-popup {
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
}
.de-tp-head {
    display:flex;
    align-items:center;
    justify-content:space-between;
    height:96rpx;
    padding:0 32rpx;
    border-bottom:1rpx solid #f2f3f5;
}
.de-tp-cancel {
    font-size:28rpx;
    color:#86909c;
}
.de-tp-title {
    font-size:32rpx;
    font-weight:600;
    color:#1d2129;
}
.de-tp-ok {
    font-size:28rpx;
    color:var(--general);
}
.de-tp-textarea {
    width:100%;
    min-height:320rpx;
    max-height:60vh;
    padding:28rpx 32rpx;
    box-sizing:border-box;
    font-size:28rpx;
    color:#1d2129;
    line-height:1.6;
}
.de-tp-safe {
    height:calc(20rpx + var(--safe-bottom, 0px));
}
</style>
