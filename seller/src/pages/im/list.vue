<template>
    <view class="page-content">
        <tig-layout title="消息列表">
            <view class="thanos-layout conversation-list-layout">
                <view class="thanos-layout-main-content">
                    <view class="thanos-waterfall conversation-list-wrap">
                        <template v-if="list.length > 0">
                            <view v-for="(item, index) in list" :key="index" class="main-list">
                                <view class="wapim-conversation-item" @click="onItemClick(item)">
                                    <figure class="bg-pic circle-bg-pic thanos-figure thanos-hairline--surround conversation-figure">
                                        <view
                                            class="bg-pic-content"
                                            :style="{
                                                backgroundImage: `url(${item.shop ? imageUrl(item.shop.shopLogo) : imageUrl(configStore.baseInfo.icoImg)})`
                                            }"
                                        ></view>
                                    </figure>
                                    <view class="wapim-conversation-item-content thanos-hairline--bottom">
                                        <view class="shop-name thanos-ellipsis">
                                            {{ item.shop ? item.shop.shopTitle : configStore.baseInfo.shopTitle }}
                                        </view>
                                        <view v-if="item.lastMessage[0].messageType == 'text'" class="last-message thanos-ellipsis">
                                            <text class="ellipsis">{{ lastText(item) }}</text>
                                        </view>
                                        <view v-else class="last-message thanos-ellipsis">[{{ item.lastMessage[0].messageTypeText }}]</view>
                                    </view>
                                    <view class="wapim-conversation-item-right">
                                        <span class="last-time">{{ item.lastUpdateTime }}</span>
                                    </view>
                                </view>
                            </view>
                        </template>
                        <view v-if="list.length === 0 && loaded" class="thanos-waterfall-finish-desc">{{ $t("已经没有更多消息了") }}</view>
                    </view>
                </view>
            </view>
        </tig-layout>
    </view>
</template>

<script setup lang="ts">
import { reactive, ref } from "vue";
import { onReachBottom, onShow } from "@dcloudio/uni-app";
import { getConversationList } from "@/api/im";
import { useConfigStore } from "@/store/config";
import { imageUrl } from "@/utils/index";

const configStore = useConfigStore();
const filterParams = reactive({ page: 1, size: 15 });
const total = ref(0);
const loaded = ref(false);
const list = ref<any[]>([]);

const loadList = async () => {
    try {
        const res: any = await getConversationList(filterParams);
        list.value = res.records;
        total.value = res.total;
    } catch {
    } finally {
        loaded.value = true;
    }
};
const lastText = (item: any) => {
    const last = item?.lastMessage?.[0];
    if (!last || last.messageType !== "text") return "";
    return String(last.content?.content ?? "").replace(/<[^>]+>/g, "");
};
const onItemClick = (item: any) => {
    uni.navigateTo({ url: `/pages/im/index?shopId=${item.shopId}&conversationId=${item.conversationId}` });
};

onShow(() => {
    loadList();
});
onReachBottom(() => {
    if (filterParams.page < Math.ceil(total.value / filterParams.size)) {
        filterParams.page++;
        loadList();
    }
});
</script>

<style scoped>
.page-content {
    height:100%;
    color:#333;
    width:100%;
}
.thanos-layout {
    position:relative;
    display:flex;
    flex-direction:column;
    box-sizing:border-box;
    width:100%;
    height:100%;
}
.thanos-layout .thanos-layout-main-content {
    flex:1;
    overflow:auto;
    display:flex;
    flex-direction:column;
    justify-content:center;
    justify-content:flex-start;
}
.thanos-layout .thanos-layout-footer {
    min-height:100rpx;
}
.wapim-conversation-list-banner {
    padding:14rpx 0;
    position:relative;
    background-color:#fff;
    text-align:center;
    line-height:52rpx;
}
.bg-pic {
    display:inline-block;
    width:90rpx;
    height:90rpx;
    overflow:hidden;
    margin:0;
}
.bg-pic .bg-pic-content {
    background-size:cover;
    width:100%;
    height:100%;
    background-position:center center;
    border-radius:50%;
}
.conversation-list-wrap .main-list {
    min-width:640rpx;
}
.conversation-list-wrap .main-list .wapim-conversation-item {
    display:flex;
    padding:10rpx 0 10rpx 30rpx;
    background-color:#fff;
    align-items:center;
    height:auto;
}
.conversation-list-wrap .main-list .wapim-conversation-item .conversation-figure {
    width:88rpx;
    height:88rpx;
    border:none;
    margin:0;
    border-radius:50%;
    flex-shrink:0;
}
.wapim-conversation-item {
    position:relative;
}
.wapim-conversation-item .wapim-conversation-item-content {
    padding:12rpx;
    width:100%;
}
.wapim-conversation-item .wapim-conversation-item-content .shop-name {
    font-size:32rpx;
    color:#333;
    line-height:48rpx;
    overflow:hidden;
    white-space:nowrap;
    text-overflow:ellipsis;
    width:60vw;
}
.wapim-conversation-item .wapim-conversation-item-content .last-message {
    font-size:24rpx;
    color:#999;
    line-height:40rpx;
    overflow:hidden;
    white-space:nowrap;
    text-overflow:ellipsis;
}
.wapim-conversation-item .wapim-conversation-item-right {
    position:absolute;
    top:20rpx;
    right:30rpx;
    font-size:20rpx;
    color:#999;
    line-height:48rpx;
}
.thanos-waterfall-finish-desc {
    font-size:24rpx;
    text-align:center;
    color:#666;
    margin:24rpx 0;
}
.thanos-hairline--bottom:after {
    content:"";
    position:absolute;
    top:0;
    left:0;
    width:200%;
    height:200%;
    transform:scale(.5);
    transform-origin:0 0;
    pointer-events:none;
    box-sizing:border-box;
    border:0 solid #e5e5e5;
    border-bottom-width:2rpx;
}
.thanos-hairline--bottom:after :deep(.emoji) {
    vertical-align:sub;
    cursor:default;
    height:40rpx;
    margin:0 4rpx;
}
.thanos-hairline--bottom .last-message {
    margin-top:10rpx;
}
.thanos-hairline--bottom .last-message .ellipsis {
    width:100%;
    white-space:nowrap;
    overflow:hidden;
    text-overflow:ellipsis;
}
.thanos-hairline--bottom .last-message :deep(.emoji) {
    vertical-align:sub;
    cursor:default;
    height:40rpx;
    margin:0 4rpx;
}
</style>
