<template>
    <tig-layout title="客户资料">
        <view class="detail-page">
            <view class="profile-card">
                <image class="avatar" :src="avatar" mode="aspectFill"></image>
                <view class="pinfo">
                    <view class="uname">{{ detail.user?.username || "客户" }}</view>
                    <view class="unick">昵称：{{ detail.user?.nickname || "-" }}</view>
                </view>
            </view>
            <view class="info-container" data-panel-rev="dv-seller-0010">
                <view class="info-block">
                    <view class="info-row">
                        <text class="label">会话来源</text>
                        <text class="value">{{ detail.userFrom || "-" }}</text>
                    </view>
                </view>
                <view class="edit-block">
                    <view class="edit-title">会话总结</view>
                    <textarea v-model="summary" class="edit-area" placeholder="请输入会话总结" :maxlength="500" @blur="autoSave"></textarea>
                </view>
                <view class="edit-block">
                    <view class="edit-title">会话备注</view>
                    <textarea v-model="remark" class="edit-area" placeholder="请输入会话备注" :maxlength="500" @blur="autoSave"></textarea>
                </view>
            </view>
            <view class="footer-bar">
                <view :class="['save-btn', { disabled: saving }]" @click="onSave">{{ saving ? "保存中..." : "保存" }}</view>
            </view>
        </view>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { getConversationDetail, saveConversationRemark } from "@/api/servant";
import { imageUrl, staticResource } from "@/utils/index";

const conversationId = ref(0);
const detail = ref<any>({});
const summary = ref("");
const remark = ref("");
const saving = ref(false);
let savedSummary = "";
let savedRemark = "";

const avatar = computed(() => (detail.value.user?.avatar ? imageUrl(detail.value.user.avatar) : staticResource("common/avatar.jpeg")));

const doSave = async () => {
    await saveConversationRemark({ conversationId: conversationId.value, remark: remark.value, summary: summary.value });
    savedSummary = summary.value;
    savedRemark = remark.value;
};
const onSave = async () => {
    if (saving.value) return;
    saving.value = true;
    try {
        await doSave();
        uni.showToast({ title: "保存成功", icon: "none" });
    } catch (err: any) {
        uni.showToast({ title: err?.message || "保存失败", icon: "none" });
    } finally {
        saving.value = false;
    }
};
const autoSave = async () => {
    if (saving.value || !conversationId.value || (summary.value === savedSummary && remark.value === savedRemark)) return;
    saving.value = true;
    try {
        await doSave();
    } catch (err: any) {
        uni.showToast({ title: err?.message || "自动保存失败", icon: "none" });
    } finally {
        saving.value = false;
    }
};

onLoad((options: any) => {
    if (options?.conversationId) conversationId.value = Number(options.conversationId);
    (async () => {
        if (!conversationId.value) return;
        try {
            const res: any = await getConversationDetail({ conversationId: conversationId.value });
            detail.value = res || {};
            summary.value = res?.summary || "";
            remark.value = res?.remark || "";
            savedSummary = summary.value;
            savedRemark = remark.value;
        } catch {}
    })();
});
</script>

<style scoped>
.detail-page {
    min-height:calc(100vh - var(--nav-height));
    background-color:#f5f5f7;
    padding-bottom:160rpx;
    padding:20rpx;
}
.profile-card {
    display:flex;
    align-items:center;
    background-color:#fff;
    padding:40rpx 32rpx;
    border-radius:var(--radius);
    margin-bottom:20rpx;
}
.profile-card .avatar {
    width:120rpx;
    height:120rpx;
    border-radius:50%;
    background-color:#eee;
    margin-right:24rpx;
}
.profile-card .pinfo {
    flex:1;
    overflow:hidden;
}
.profile-card .pinfo .uname {
    font-size:34rpx;
    font-weight:600;
    color:#1a1a1a;
    margin-bottom:12rpx;
}
.profile-card .pinfo .unick {
    font-size:26rpx;
    color:#999;
}
.info-container {
    background-color:#fff;
    border-radius:var(--radius);
    padding:24rpx 32rpx;
}
.info-block {
    margin-top:20rpx;
    padding-bottom:20rpx;
}
.info-block .info-row {
    display:flex;
    align-items:center;
    justify-content:space-between;
}
.info-block .info-row .label,
.info-block .info-row .value {
    font-size:28rpx;
    color:#333;
}
.edit-block {
    margin-top:20rpx;
    background-color:#fff;
}
.edit-block .edit-title {
    font-size:28rpx;
    color:#333;
    margin-bottom:16rpx;
}
.edit-block .edit-area {
    width:100%;
    min-height:160rpx;
    font-size:28rpx;
    color:#333;
    line-height:1.5;
    background-color:#f7f7f8;
    border-radius:10rpx;
    padding:20rpx;
    box-sizing:border-box;
}
.footer-bar {
    position:fixed;
    left:0;
    right:0;
    bottom:0;
    padding:16rpx 32rpx;
    padding-bottom:calc(16rpx + env(safe-area-inset-bottom));
    border-top:1rpx solid #f0f0f0;
}
.footer-bar .save-btn {
    height:88rpx;
    line-height:88rpx;
    text-align:center;
    font-size:30rpx;
    color:#fff;
    background-color:var(--general);
    border-radius:44rpx;
}
.footer-bar .save-btn.disabled {
    opacity:.6;
}
</style>
