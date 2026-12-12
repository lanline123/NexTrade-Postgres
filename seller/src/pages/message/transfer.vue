<template>
    <tig-layout title="转接客服">
        <view class="transfer-page">
            <view class="search-bar">
                <view class="search-inner">
                    <up-icon name="search" size="16" color="#999"></up-icon>
                    <input v-model="keyword" class="search-input" placeholder="搜索客服" confirm-type="search" @confirm="onSearch" />
                </view>
                <text class="search-btn" @click="onSearch">搜索</text>
            </view>
            <scroll-view scroll-y class="servant-list">
                <view v-if="list.length > 0">
                    <view
                        v-for="item in list"
                        :key="item.servantId"
                        :class="['servant-item', { disabled: isMe(item) }]"
                        @click="onSelect(item)"
                    >
                        <view class="avatar-wrap">
                            <image class="avatar" :src="avatar" mode="aspectFill"></image>
                            <view class="dot" :style="{ backgroundColor: dotColor(item.status) }"></view>
                        </view>
                        <view class="info">
                            <view class="name">{{ item.user?.username || "客服" }}{{ isMe(item) ? "（我）" : "" }}</view>
                            <view class="count">当前接待人数：{{ item.conversationNum || 0 }}</view>
                        </view>
                        <up-icon
                            v-if="!isMe(item)"
                            :name="selectedId === item.servantId ? 'checkmark-circle-fill' : 'checkmark-circle'"
                            size="22"
                            :color="selectedId === item.servantId ? themeColor : '#ccc'"
                        ></up-icon>
                    </view>
                </view>
                <empty-box v-else-if="!loading" text="暂无可转接的客服" :icon="staticResource('common/empty.png')"></empty-box>
            </scroll-view>
            <view class="footer-bar">
                <view :class="['transfer-btn', { disabled: !selectedId || submitting }]" @click="onTransfer">
                    {{ submitting ? "转接中..." : "确认转接" }}
                </view>
            </view>
        </view>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { getTransferList, transferConversation } from "@/api/servant";
import { useConfigStore } from "@/store/config";
import { useThemeStore } from "@/store/theme";
import { useUserStore } from "@/store/user";
import { imageUrl, staticResource } from "@/utils/index";

const configStore = useConfigStore();
const userStore = useUserStore();
const themeStore = useThemeStore();
const themeColor = computed(() => themeStore.themeStyle["--general"] || "#3D5EFE");
const conversationId = ref(0);
const keyword = ref("");
const list = ref<any[]>([]);
const selectedId = ref(0);
const loading = ref(false);
const submitting = ref(false);

const myAdminId = computed(() => Number(userStore.userInfo?.adminId) || 0);
const isMe = (item: any) => myAdminId.value > 0 && Number(item.user?.adminId) === myAdminId.value;
const avatar = computed(
    () => imageUrl(userStore.shopInfo?.shopLogo || configStore.baseInfo?.icoImg || "") || staticResource("common/avatar.jpeg")
);
const dotColor = (status: any) => (status === 1 ? "#3ebd00" : status === 2 ? "#ff9f0a" : "#c0c0c0");

const loadList = async () => {
    loading.value = true;
    try {
        const res: any = await getTransferList({ page: 1, size: 9999, username: keyword.value });
        list.value = res?.records || [];
    } catch {
    } finally {
        loading.value = false;
    }
};
const onSearch = () => {
    selectedId.value = 0;
    loadList();
};
const onSelect = (item: any) => {
    if (!isMe(item)) selectedId.value = item.servantId;
};
const onTransfer = async () => {
    if (!selectedId.value || submitting.value) return;
    submitting.value = true;
    try {
        await transferConversation({ conversationId: conversationId.value, servantId: selectedId.value });
        uni.showToast({ title: "转接成功", icon: "none" });
        setTimeout(() => uni.navigateBack({ delta: 2 }), 300);
    } catch (err: any) {
        uni.showToast({ title: err?.message || "转接失败", icon: "none" });
    } finally {
        submitting.value = false;
    }
};

onLoad((options: any) => {
    if (options?.conversationId) conversationId.value = Number(options.conversationId);
    loadList();
});
</script>

<style scoped>
.transfer-page {
    display:flex;
    flex-direction:column;
    height:calc(100vh - var(--nav-height));
    background-color:#f5f5f7;
}
.search-bar {
    display:flex;
    align-items:center;
    padding:16rpx 32rpx;
    background-color:#fff;
}
.search-bar .search-inner {
    flex:1;
    display:flex;
    align-items:center;
    height:64rpx;
    padding:0 20rpx;
    background-color:#f5f5f7;
    border-radius:32rpx;
}
.search-bar .search-inner .search-input {
    flex:1;
    margin-left:10rpx;
    font-size:26rpx;
    color:#333;
}
.search-bar .search-btn {
    flex-shrink:0;
    margin-left:20rpx;
    font-size:28rpx;
    color:var(--general);
}
.servant-list {
    flex:1;
    height:0;
}
.servant-item {
    display:flex;
    align-items:center;
    padding:24rpx 32rpx;
    background-color:#fff;
    border-bottom:1rpx solid #f2f2f2;
}
.servant-item.disabled {
    opacity:.6;
}
.servant-item .avatar-wrap {
    position:relative;
    margin-right:20rpx;
}
.servant-item .avatar-wrap .avatar {
    width:84rpx;
    height:84rpx;
    border-radius:50%;
    background-color:#eee;
}
.servant-item .avatar-wrap .dot {
    position:absolute;
    right:0;
    top:0;
    width:18rpx;
    height:18rpx;
    border-radius:50%;
    border:2rpx solid #fff;
}
.servant-item .info {
    flex:1;
    overflow:hidden;
}
.servant-item .info .name {
    font-size:30rpx;
    color:#222;
    font-weight:500;
    margin-bottom:8rpx;
}
.servant-item .info .count {
    font-size:24rpx;
    color:#999;
}
.footer-bar {
    padding:16rpx 32rpx;
    padding-bottom:calc(16rpx + env(safe-area-inset-bottom));
    background-color:#fff;
    border-top:1rpx solid #f0f0f0;
}
.footer-bar .transfer-btn {
    height:88rpx;
    line-height:88rpx;
    text-align:center;
    font-size:30rpx;
    color:#fff;
    background-color:var(--general);
    border-radius:44rpx;
}
.footer-bar .transfer-btn.disabled {
    opacity:.5;
}
</style>
