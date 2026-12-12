<template>
    <tig-popup v-model:show="visible" position="bottom" round="24rpx" :show-close="false" @close="emit('close')">
        <view class="album-picker">
            <view class="ap-header">
                <text class="ap-title">{{ activeTab === "image" ? "选择图片" : "选择视频" }}</text>
                <view class="ap-close" @click="close">✕</view>
            </view>
            <view class="ap-search">
                <image class="ap-search-icon" :src="searchIcon" mode="aspectFit"></image>
                <input
                    v-model="searchKeyword"
                    class="ap-search-input"
                    type="text"
                    placeholder="搜索名称"
                    placeholder-class="ap-search-ph"
                    confirm-type="search"
                    @input="onSearchInput"
                    @confirm="onSearchConfirm"
                />
            </view>
            <view class="ap-body">
                <scroll-view class="ap-side" scroll-y>
                    <view :class="['ap-side-item', { active: sideId === 0 }]" @click="selectSide(0)">全部</view>
                    <view
                        v-for="item in sideList"
                        :key="item.id"
                        :class="['ap-side-item', { active: sideId === item.id }]"
                        @click="selectSide(item.id)"
                    >
                        {{ item.name }}
                    </view>
                </scroll-view>
                <view class="ap-main">
                    <view class="ap-toolbar">
                        <view class="ap-tool-left">
                            <view class="ap-upload-btn" @click="onUpload">＋ {{ activeTab === "image" ? "上传图片" : "上传视频" }}</view>
                            <view v-if="parentId > 0" class="ap-back" @click="backToParent">返回上一级</view>
                        </view>
                        <view class="ap-sort" @click="toggleSort">{{ sortOrder === "desc" ? "最新优先" : "最早优先" }}</view>
                    </view>
                    <scroll-view class="ap-grid" scroll-y @scrolltolower="loadMore">
                        <view v-if="loading" class="ap-state">加载中...</view>
                        <template v-else>
                            <view class="ap-grid-inner">
                                <template v-if="showFolders">
                                    <view v-for="item in childGalleries" :key="'c' + item.id" class="ap-cell" @click="loadList(item.id, 1)">
                                        <view class="ap-thumb ap-folder-thumb">
                                            <image class="ap-folder-icon" :src="folderIcon" mode="aspectFit"></image>
                                        </view>
                                        <view class="ap-cell-name">{{ item.name }}</view>
                                    </view>
                                </template>
                                <view
                                    v-for="item in mediaList"
                                    :key="item.key"
                                    :class="['ap-cell', { selected: isSelected(item) }]"
                                    @click="toggleSelect(item)"
                                >
                                    <view class="ap-thumb">
                                        <view class="ap-thumb-fill">
                                            <tig-image :src="item.thumb" mode="aspectFill"></tig-image>
                                        </view>
                                        <image v-if="item.isVideo" class="ap-play" :src="staticResource('common/play.svg')" mode="aspectFit"></image>
                                        <view v-if="item.isVideo && item.duration" class="ap-duration">{{ item.duration }}</view>
                                        <view :class="['ap-check', { on: isSelected(item) }]">
                                            <text v-if="isSelected(item)">✓</text>
                                        </view>
                                    </view>
                                    <view class="ap-cell-name">{{ item.name }}</view>
                                </view>
                            </view>
                            <view v-if="loadingMore" class="ap-state">加载更多...</view>
                            <view v-else-if="!mediaList.length && !showFolders" class="ap-empty">暂无数据</view>
                        </template>
                    </scroll-view>
                </view>
            </view>
            <view class="ap-footer">
                <view :class="['ap-confirm', { disabled: !selected.length }]" @click="confirm">
                    确认选择{{ selected.length ? "(" + selected.length + ")" : "" }}
                </view>
            </view>
        </view>
    </tig-popup>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
    createGalleryVideoInfo,
    getGalleryList,
    getGalleryPicList,
    getGalleryVideoInfoList,
    getGalleryVideoList
} from "@/api/page";
import { staticResource } from "@/utils/index";
import { uploadGalleryImg, uploadGalleryVideo } from "@/utils/upload";

const props = withDefaults(defineProps<{ show?: boolean; multiple?: boolean; max?: number; defaultTab?: string }>(), {
    show: false,
    multiple: false,
    max: 0,
    defaultTab: "image"
});
const emit = defineEmits(["update:show", "confirm", "close"]);

const visible = computed({
    get: () => props.show,
    set: (value: boolean) => emit("update:show", value)
});
const activeTab = ref(props.defaultTab);
const sideList = ref<any[]>([]);
const sideId = ref(0);
const currentGalleryId = ref(0);
const parentId = ref(0);
const childGalleries = ref<any[]>([]);
const mediaList = ref<any[]>([]);
const page = ref(1);
const total = ref(0);
const sortOrder = ref("desc");
const loading = ref(false);
const loadingMore = ref(false);
const selected = ref<any[]>([]);
const searchIcon = staticResource("product/search.png");
const searchKeyword = ref("");
let searchTimer: any = null;

const folderIcon =
    "data:image/svg+xml;utf8,<svg viewBox='0 0 72 48' fill='none' xmlns='http://www.w3.org/2000/svg'><path d='M6 8C6 4.68629 8.68629 2 12 2H24.5858C25.6466 2 26.664 2.42143 27.4142 3.17157L31.8284 8.58579C32.5786 9.33593 33.596 9.75736 35.6569 9.75736H60C63.3137 9.75736 66 12.4437 66 15.7574V42C66 45.3137 63.3137 48 60 48H12C8.68629 48 6 45.3137 6 42V8Z' fill='%23FFB020'/><path d='M6 14C6 10.6863 8.68629 8 12 8H60C63.3137 8 66 10.6863 66 14V42C66 45.3137 63.3137 48 60 48H12C8.68629 48 6 45.3137 6 42V14Z' fill='%23FFC53D'/></svg>";

const showFolders = computed(() => !searchKeyword.value && currentGalleryId.value > 0 && childGalleries.value.length > 0);

watch(
    () => props.show,
    (value) => {
        if (value) resetAndLoad();
    }
);
const resetAndLoad = () => {
    activeTab.value = props.defaultTab;
    selected.value = [];
    searchKeyword.value = "";
    resetState();
    loadSideList();
    loadList(0, 1);
};
const resetState = () => {
    sideId.value = 0;
    currentGalleryId.value = 0;
    parentId.value = 0;
    page.value = 1;
    total.value = 0;
    childGalleries.value = [];
    mediaList.value = [];
};

const normalizeSide = (item: any) =>
    activeTab.value === "image" ? { id: item.galleryId, name: item.galleryName } : { id: item.id, name: item.name };
const normalizeChild = (item: any) =>
    activeTab.value === "image"
        ? { id: item.galleryId, name: item.galleryName, covers: (item.galleryPics || []).map((pic: any) => pic.picThumb).filter(Boolean) }
        : { id: item.id, name: item.name, covers: (item.galleryVideoInfoList || []).map((video: any) => video.videoCover).filter(Boolean) };
const normalizeMedia = (item: any) =>
    activeTab.value === "image"
        ? { key: item.picId, thumb: item.picThumb, url: item.picUrl, name: item.picName, isVideo: false }
        : {
              key: item.id,
              thumb: item.videoCover,
              url: item.videoUrl,
              name: item.videoName,
              isVideo: true,
              duration: item.duration,
              format: item.format
          };

const loadSideList = async () => {
    try {
        const result: any =
            activeTab.value === "image" ? await getGalleryList({ galleryId: 0 }) : await getGalleryVideoList({ galleryId: 0 });
        const records = result?.records || result?.list || (Array.isArray(result) ? result : []);
        sideList.value = (records || []).map(normalizeSide);
    } catch (error: any) {
        uni.showToast({ title: error?.message || "加载相册失败", icon: "none" });
    }
};

const loadList = async (galleryId: number, targetPage = 1, append = false) => {
    if (append) loadingMore.value = true;
    else loading.value = true;
    try {
        const idParam = galleryId === 0 ? undefined : galleryId;
        if (activeTab.value === "image") {
            const result: any = await getGalleryPicList({
                ...(idParam !== undefined ? { galleryId: idParam } : {}),
                page: targetPage,
                sortOrder: sortOrder.value,
                keyword: searchKeyword.value
            });
            const pageData = result?.galleryPicPage || result?.galleryPicList || result || {};
            const records = pageData?.records || pageData?.list || [];
            mediaList.value = append ? mediaList.value.concat(records.map(normalizeMedia)) : records.map(normalizeMedia);
            childGalleries.value = (result?.childGalleryList || []).map(normalizeChild);
            total.value = pageData?.total || 0;
            parentId.value = result?.galleryInfo?.parentId || 0;
        } else {
            const result: any = await getGalleryVideoInfoList({
                ...(idParam !== undefined ? { id: idParam } : {}),
                page: targetPage,
                sortOrder: sortOrder.value,
                size: 15,
                keyword: searchKeyword.value
            });
            const pageData = result?.galleryVideoInfoPage || result?.galleryVideoInfoList || result || {};
            const records = pageData?.records || pageData?.list || [];
            mediaList.value = append ? mediaList.value.concat(records.map(normalizeMedia)) : records.map(normalizeMedia);
            childGalleries.value = (result?.childGalleryList || []).map(normalizeChild);
            total.value = pageData?.total || 0;
            parentId.value = result?.galleryVideo?.parentId || 0;
        }
        currentGalleryId.value = galleryId;
        page.value = targetPage;
    } catch (error: any) {
        uni.showToast({ title: error?.message || "加载失败", icon: "none" });
    } finally {
        loading.value = false;
        loadingMore.value = false;
    }
};

const loadMore = () => {
    if (loading.value || loadingMore.value || mediaList.value.length >= total.value) return;
    loadList(currentGalleryId.value, page.value + 1, true);
};
const selectSide = (id: number) => {
    sideId.value = id;
    loadList(id, 1);
};
const backToParent = () => loadList(parentId.value, 1);
const toggleSort = () => {
    sortOrder.value = sortOrder.value === "desc" ? "asc" : "desc";
    loadList(currentGalleryId.value, 1);
};
const onSearchInput = () => {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadList(currentGalleryId.value, 1), 350);
};
const onSearchConfirm = () => {
    if (searchTimer) clearTimeout(searchTimer);
    loadList(currentGalleryId.value, 1);
};

const isSelected = (item: any) => selected.value.some((entry) => entry.key === item.key);
const toggleSelect = (item: any) => {
    const index = selected.value.findIndex((entry) => entry.key === item.key);
    if (index >= 0) selected.value.splice(index, 1);
    else if (props.multiple) {
        if (props.max > 0 && selected.value.length >= props.max) uni.showToast({ title: `最多选择${props.max}个`, icon: "none" });
        else selected.value.push(item);
    } else {
        selected.value = [item];
    }
};
const confirm = () => {
    if (!selected.value.length) return;
    const payload =
        activeTab.value === "image"
            ? selected.value.map((item) => ({ picId: item.key, picThumb: item.thumb, picUrl: item.url, picName: item.name }))
            : selected.value.map((item) => ({
                  id: item.key,
                  videoId: item.key,
                  videoCover: item.thumb,
                  videoUrl: item.url,
                  videoName: item.name,
                  format: item.format || ""
              }));
    emit("confirm", payload, activeTab.value);
    visible.value = false;
};
const close = () => {
    visible.value = false;
};

const formatDuration = (seconds: any) => {
    if (!seconds) return "";
    const totalSeconds = Math.round(seconds);
    const rest = totalSeconds % 60;
    return `${Math.floor(totalSeconds / 60)}:${rest < 10 ? "0" : ""}${rest}`;
};
const formatSize = (size: any) => (size ? (size / 1024 / 1024).toFixed(2) + "MB" : "");

const onUpload = () => {
    if (activeTab.value === "image") uploadImages();
    else uploadVideo();
};
const uploadImages = () => {
    uni.chooseImage({
        count: 9,
        success: (result: any) => {
            const paths = result.tempFilePaths || [];
            if (!paths.length) return;
            uni.showLoading({ title: "上传中...", mask: true });
            let done = 0;
            let failed = 0;
            paths.forEach((path: string) => {
                uploadGalleryImg(path, currentGalleryId.value)
                    .then((response: any) => {
                        if (!response || response.code !== 0) failed++;
                    })
                    .catch(() => {
                        failed++;
                    })
                    .finally(() => {
                        done++;
                        if (done === paths.length) {
                            uni.hideLoading();
                            uni.showToast({ title: failed ? `${failed}张上传失败` : "上传成功", icon: "none" });
                            loadList(currentGalleryId.value, 1);
                        }
                    });
            });
        }
    });
};
const uploadVideo = () => {
    uni.chooseVideo({
        success: async (result: any) => {
            uni.showLoading({ title: "上传中...", mask: true });
            try {
                const response: any = await uploadGalleryVideo(result.tempFilePath);
                if (!response || response.code !== 0) {
                    uni.hideLoading();
                    uni.showToast({ title: response?.message || "上传失败", icon: "none" });
                    return;
                }
                const data = response.data || {};
                await createGalleryVideoInfo({
                    galleryId: [currentGalleryId.value],
                    videoUrl: data.videoUrl,
                    videoName: data.videoName || "未命名视频",
                    videoCover: data.videoCover || "",
                    format: data.format || "",
                    duration: data.duration || formatDuration(result.duration),
                    size: data.size || formatSize(result.size)
                });
                uni.hideLoading();
                uni.showToast({ title: "上传成功", icon: "none" });
                loadList(currentGalleryId.value, 1);
            } catch (error: any) {
                uni.hideLoading();
                uni.showToast({ title: error?.message || "上传失败", icon: "none" });
            }
        }
    });
};
</script>

<style scoped>
.album-picker {
    display:flex;
    flex-direction:column;
    height:80vh;
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
    overflow:hidden;
}
.ap-header {
    position:relative;
    display:flex;
    align-items:center;
    justify-content:center;
    height:110rpx;
    padding:0 30rpx;
}
.ap-title {
    font-size:34rpx;
    font-weight:600;
    color:#1d2129;
}
.ap-close {
    position:absolute;
    right:30rpx;
    top:50%;
    transform:translateY(-50%);
    width:48rpx;
    height:48rpx;
    display:flex;
    align-items:center;
    justify-content:center;
    font-size:36rpx;
    color:#86909c;
    transition:all .2s;
}
.ap-close:active {
    opacity:.6;
}
.ap-search {
    display:flex;
    align-items:center;
    margin:10rpx 30rpx 20rpx;
    padding:0 28rpx;
    height:76rpx;
    background:#f2f3f5;
    border-radius:38rpx;
    flex-shrink:0;
}
.ap-search-icon {
    width:32rpx;
    height:32rpx;
    margin-right:14rpx;
    flex-shrink:0;
}
.ap-search-input {
    flex:1;
    font-size:28rpx;
    color:#1d2129;
}
.ap-search-ph {
    color:#86909c;
}
.ap-body {
    flex:1;
    display:flex;
    min-height:0;
}
.ap-side {
    width:188rpx;
    height:100%;
    background-color:#f7f8fa;
}
.ap-side-item {
    margin:12rpx 16rpx;
    padding:20rpx 12rpx;
    font-size:26rpx;
    color:#4e5969;
    text-align:center;
    line-height:1.3;
    word-break:break-all;
    border-radius:12rpx;
    transition:all .2s ease;
}
.ap-side-item.active {
    background-color:var(--main-bg, #3d5efe);
    color:#fff;
    font-weight:600;
}
.ap-main {
    flex:1;
    min-width:0;
    display:flex;
    flex-direction:column;
    background-color:#fff;
}
.ap-toolbar {
    display:flex;
    align-items:center;
    justify-content:space-between;
    padding:16rpx 24rpx;
}
.ap-tool-left {
    display:flex;
    align-items:center;
    gap:16rpx;
}
.ap-upload-btn {
    font-size:24rpx;
    color:var(--main-bg, #3d5efe);
    border:1rpx solid var(--main-bg, #3d5efe);
    border-radius:30rpx;
    padding:8rpx 24rpx;
    font-weight:500;
    transition:all .2s;
}
.ap-upload-btn:active {
    opacity:.8;
}
.ap-back {
    font-size:24rpx;
    color:#4e5969;
    background-color:#f2f3f5;
    border:none;
    border-radius:30rpx;
    padding:8rpx 24rpx;
    font-weight:500;
    transition:all .2s;
}
.ap-back:active {
    background-color:#e5e6eb;
}
.ap-sort {
    font-size:24rpx;
    color:#86909c;
    padding:8rpx 16rpx;
    display:flex;
    align-items:center;
    gap:4rpx;
}
.ap-grid {
    flex:1;
    min-height:0;
}
.ap-grid-inner {
    display:flex;
    flex-wrap:wrap;
    padding:8rpx 16rpx 24rpx;
    box-sizing:border-box;
}
.ap-cell {
    width:25%;
    box-sizing:border-box;
    padding:8rpx;
}
.ap-thumb {
    position:relative;
    width:100%;
    padding-bottom:100%;
    border-radius:16rpx;
    overflow:hidden;
    background-color:#f2f3f5;
    box-shadow:0 2rpx 8rpx rgba(0,0,0,.02);
}
.ap-thumb-fill {
    position:absolute;
    left:0;
    top:0;
    right:0;
    bottom:0;
}
.ap-cell.selected .ap-thumb-fill:after {
    content:"";
    position:absolute;
    left:0;
    top:0;
    right:0;
    bottom:0;
    border:4rpx solid var(--main-bg, #3d5efe);
    border-radius:16rpx;
    box-sizing:border-box;
}
.ap-folder-thumb {
    background-color:#f5f6f8;
    display:flex;
    align-items:center;
    justify-content:center;
}
.ap-folder-icon {
    position:absolute;
    left:50%;
    top:50%;
    transform:translate(-50%,-50%);
    width:70%;
    height:46%;
}
.ap-play {
    position:absolute;
    left:50%;
    top:50%;
    transform:translate(-50%,-50%);
    width:30rpx;
    height:30rpx;
}
.ap-duration {
    position:absolute;
    right:8rpx;
    bottom:8rpx;
    background-color:rgba(0,0,0,.5);
    color:#fff;
    font-size:18rpx;
    padding:0 8rpx;
    border-radius:4rpx;
}
.ap-check {
    position:absolute;
    right:10rpx;
    top:10rpx;
    width:36rpx;
    height:36rpx;
    border-radius:50%;
    border:2rpx solid #fff;
    background-color:rgba(0,0,0,.3);
    display:flex;
    align-items:center;
    justify-content:center;
    color:#fff;
    font-size:20rpx;
    box-sizing:border-box;
    transition:all .2s;
    box-shadow:0 2rpx 6rpx rgba(0,0,0,.15);
}
.ap-check.on {
    background-color:var(--main-bg, #3d5efe);
    border-color:var(--main-bg, #3d5efe);
}
.ap-cell-name {
    margin-top:10rpx;
    padding:0 4rpx;
    width:100%;
    font-size:22rpx;
    color:#4e5969;
    text-align:center;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
    box-sizing:border-box;
}
.ap-state {
    padding:24rpx 0;
    text-align:center;
    font-size:24rpx;
    color:#86909c;
}
.ap-empty {
    padding:100rpx 0;
    text-align:center;
    font-size:26rpx;
    color:#c9cdd4;
}
.ap-footer {
    padding:16rpx 24rpx;
    padding-bottom:calc(16rpx + constant(safe-area-inset-bottom));
    padding-bottom:calc(16rpx + env(safe-area-inset-bottom));
    border-top:1rpx solid #f2f3f5;
}
.ap-confirm {
    height:88rpx;
    border-radius:16rpx;
    background-color:var(--main-bg, #3d5efe);
    color:var(--main-text, #fff);
    display:flex;
    align-items:center;
    justify-content:center;
    font-size:30rpx;
    font-weight:600;
    box-shadow:0 4rpx 12rpx rgba(61,94,254,.2);
    transition:all .2s;
}
.ap-confirm.disabled {
    opacity:.4;
    box-shadow:none;
}
.ap-confirm:active:not(.disabled) {
    transform:scale(.98);
    opacity:.9;
}
</style>
