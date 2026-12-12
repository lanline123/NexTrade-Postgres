<template>
    <view v-if="modelValue" class="msg-mask" catchtouchmove @click="close"></view>
    <view v-if="modelValue" class="msg-popup">
        <view class="popup-header">
            <view class="popup-title">发表留言</view>
            <image class="popup-close" :src="closeIcon" mode="aspectFit" @click="close"></image>
        </view>
        <view class="field">
            <view class="field-label">留言内容</view>
            <view class="field-textarea-box">
                <textarea
                    v-model="logInfo"
                    class="field-textarea"
                    placeholder="你可以在这里给买家留言，为保证你的权益，请尽可能详细地说明"
                    placeholder-class="field-placeholder"
                    maxlength="300"
                    :show-confirm-bar="false"
                    :auto-height="false"
                ></textarea>
                <view class="field-count">{{ logInfo.length }}/300</view>
            </view>
        </view>
        <view class="field">
            <view class="field-label">上传凭证</view>
            <view class="pic-grid">
                <view v-for="(pic, index) in returnPic" :key="index" class="pic-item">
                    <image class="pic-img" :src="imageUrl(pic.picThumb || pic.picUrl || '')" mode="aspectFill" @click="previewPic(index)"></image>
                    <view class="pic-del" @click.stop="removePic(index)">
                        <text class="pic-del-x">×</text>
                    </view>
                </view>
                <view v-if="returnPic.length < 6" class="pic-add" @click="choosePic">
                    <text class="pic-add-plus">+</text>
                    <text class="pic-add-text">{{ returnPic.length }}/{{ 6 }}</text>
                </view>
            </view>
        </view>
        <view class="popup-actions">
            <tig-button2 class="popup-btn cancel" @click="close">取消</tig-button2>
            <tig-button2 theme class="popup-btn submit" :loading="submitting" @click="submit">发表留言</tig-button2>
        </view>
    </view>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";
import { useConfigStore } from "@/store/config";
import { uploadGalleryImg } from "@/utils/upload";
import { imageUrl, staticResource } from "@/utils/index";

const props = withDefaults(defineProps<{ modelValue?: boolean; submitting?: boolean }>(), { submitting: false });
const emit = defineEmits(["update:modelValue", "submit"]);

const closeIcon = staticResource("order/close.svg");
useConfigStore();
const logInfo = ref("");
const returnPic = ref<any[]>([]);

watch(
    () => props.modelValue,
    (value) => {
        if (!value) {
            logInfo.value = "";
            returnPic.value = [];
        }
    }
);

const close = () => emit("update:modelValue", false);
const choosePic = () => {
    const count = 6 - returnPic.value.length;
    if (count <= 0) return;
    uni.chooseImage({
        count,
        sizeType: ["original", "compressed"],
        success: (res: any) => {
            (res.tempFilePaths || []).forEach((filePath: string) => uploadPic(filePath));
        }
    });
};
const uploadPic = async (filePath: string) => {
    uni.showLoading({ title: "上传中..." });
    try {
        const result = await uploadGalleryImg(filePath);
        if (result.code === 0 && result.data && (result.data.picUrl || result.data.picThumb)) {
            returnPic.value.push({ picName: result.data.picName, picThumb: result.data.picThumb, picUrl: result.data.picUrl });
        } else {
            uni.showToast({ title: result.message || "图片上传失败", icon: "none" });
        }
    } catch {
        uni.showToast({ title: "图片上传失败", icon: "none" });
    } finally {
        uni.hideLoading();
    }
};
const previewPic = (index: number) => {
    const urls = returnPic.value.map((pic) => imageUrl(pic.picUrl || pic.picThumb || ""));
    uni.previewImage({ urls, current: urls[index] });
};
const removePic = (index: number) => {
    returnPic.value.splice(index, 1);
};
const submit = () => {
    if (logInfo.value.trim()) {
        emit("submit", { logInfo: logInfo.value.trim(), returnPic: returnPic.value });
    } else {
        uni.showToast({ title: "请输入留言内容", icon: "none" });
    }
};
</script>

<style scoped>
.msg-mask {
    position:fixed;
    top:0;
    right:0;
    bottom:0;
    left:0;
    background:rgba(0,0,0,.5);
    z-index:2000;
}
.msg-popup {
    position:fixed;
    left:0;
    right:0;
    bottom:0;
    z-index:2001;
    background:#fff;
    border-radius:24rpx 24rpx 0 0;
    padding:32rpx 32rpx calc(40rpx + env(safe-area-inset-bottom));
    box-sizing:border-box;
}
.popup-header {
    position:relative;
    display:flex;
    align-items:center;
    justify-content:center;
    height:64rpx;
    margin-bottom:32rpx;
}
.popup-header .popup-title {
    font-size:32rpx;
    font-weight:600;
    color:#000;
}
.popup-header .popup-close {
    position:absolute;
    right:0;
    top:50%;
    transform:translateY(-50%);
    width:34rpx;
    height:34rpx;
}
.field {
    margin-bottom:32rpx;
}
.field-label {
    font-size:28rpx;
    color:#000;
    margin-bottom:20rpx;
}
.field-textarea-box {
    position:relative;
    background:#f7f8fa;
    border-radius:12rpx;
    padding:20rpx 24rpx 44rpx;
}
.field-textarea {
    width:100%;
    height:200rpx;
    font-size:26rpx;
    color:#333;
    line-height:1.5;
    background:transparent;
}
.field-placeholder {
    color:#c0c4cc;
    font-size:26rpx;
}
.field-count {
    position:absolute;
    right:24rpx;
    bottom:16rpx;
    font-size:22rpx;
    color:#999;
}
.pic-grid {
    display:flex;
    flex-wrap:wrap;
    gap:20rpx;
}
.pic-item {
    position:relative;
    width:150rpx;
    height:150rpx;
}
.pic-item .pic-img {
    width:150rpx;
    height:150rpx;
    border-radius:12rpx;
    background:#f5f6f8;
}
.pic-item .pic-del {
    position:absolute;
    top:-12rpx;
    right:-12rpx;
    width:36rpx;
    height:36rpx;
    border-radius:50%;
    background:rgba(0,0,0,.5);
    display:flex;
    align-items:center;
    justify-content:center;
}
.pic-item .pic-del .pic-del-x {
    color:#fff;
    font-size:28rpx;
    line-height:1;
}
.pic-add {
    width:150rpx;
    height:150rpx;
    border-radius:12rpx;
    background:#f7f8fa;
    border:1rpx dashed #d7d9dd;
    display:flex;
    flex-direction:column;
    align-items:center;
    justify-content:center;
    gap:6rpx;
}
.pic-add .pic-add-plus {
    font-size:52rpx;
    color:#c0c4cc;
    line-height:1;
}
.pic-add .pic-add-text {
    font-size:22rpx;
    color:#c0c4cc;
}
.popup-actions {
    display:flex;
    gap:24rpx;
    margin-top:8rpx;
}
.popup-btn {
    flex:1;
    width:auto;
    margin:0;
    height:70rpx;
    padding:0;
    border-radius:42rpx;
    border:none;
    font-size:26rpx;
}
.popup-btn:after {
    border:none;
}
.popup-btn.cancel {
    background:#f5f6f8;
    color:#333;
}
.popup-btn.submit {
    background:var(--general);
    color:#fff;
}
</style>
