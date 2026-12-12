<template>
    <tig-layout :need-safe-top="needSafeTop" safe-top-bg-color="transparent">
        <view class="cs-page">
            <image class="page-bg" :src="staticResource('panel/bg.png')" mode="aspectFill"></image>
            <view class="cs-header">
                <view class="status-bar"></view>
                <scroll-view
                    scroll-x
                    class="cs-tabs"
                    :show-scrollbar="false"
                    :scroll-left="tabsScrollLeft"
                    scroll-with-animation
                >
                    <view class="cs-tabs-inner">
                        <view
                            v-for="tab in tabs"
                            :key="tab.key"
                            :id="'tab-' + tab.key"
                            :class="['cs-tab', { active: activeKey === tab.key }]"
                            @click="onTabClick(tab.key)"
                        >
                            <text class="cs-tab-txt">{{ tab.name }}</text>
                            <text v-if="tab.unread > 0" class="cs-tab-badge">{{ tab.unread > 99 ? "99+" : tab.unread }}</text>
                        </view>
                    </view>
                </scroll-view>
            </view>
            <view class="cs-body" data-content-rev="dv-seller-0009">
                <ServiceConversation v-if="activeKey === 'service'" ref="serviceRef" class="chat-tab-wrapper"></ServiceConversation>
                <MessageCenter
                    v-else-if="activeCat"
                    :key="activeKey"
                    :cat="activeCat"
                    :initial-msg-type="initialMsgType"
                    class="chat-tab-wrapper"
                    @refresh="loadCats"
                ></MessageCenter>
            </view>
        </view>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, ref } from "vue";
import { onShow } from "@dcloudio/uni-app";
import MessageCenter from "./components/MessageCenter.vue";
import ServiceConversation from "./components/ServiceConversation.vue";
import { getAdminMsgTypeArr } from "@/api/page";
import { staticResource } from "@/utils/index";

// 原产物此处为恒真函数（主包 bf = () => true），catId=4 分类恒显示，照抄
const alwaysTrue = () => true;
const INITIAL_MSG_TYPE_KEY = "seller:message-initial-msgtype";

const activeKey = ref("service");
const needSafeTop = ref(true);
const serviceRef = ref<any>(null);
const cats = ref<any[]>([]);
const tabsScrollLeft = ref(0);
const instance = getCurrentInstance();
const initialMsgType = ref(0);

const tabs = computed(() => [
    { key: "service", name: "客服", unread: 0 },
    ...cats.value
        .filter((cat) => cat.catId !== 4 || alwaysTrue())
        .map((cat) => ({ key: `cat-${cat.catId}`, name: cat.catName.substring(0, 2), unread: cat.unreadCount || 0 }))
]);
const activeCat = computed(() => {
    if (activeKey.value === "service") return null;
    const catId = Number(activeKey.value.replace("cat-", ""));
    return cats.value.find((cat) => cat.catId === catId) || null;
});

const centerTab = (key: string) => {
    activeKey.value = key;
    uni
        .createSelectorQuery()
        .in(instance?.proxy as any)
        .select("#tab-" + key)
        .boundingClientRect()
        .select(".cs-tabs")
        .boundingClientRect()
        .select(".cs-tabs")
        .scrollOffset(() => {})
        .exec((res: any) => {
            if (res[0] && res[1] && res[2]) {
                const tabRect = res[0];
                const tabsRect = res[1];
                const scroll = res[2];
                const tabCenter = tabRect.left + tabRect.width / 2;
                const tabsCenter = tabsRect.left + tabsRect.width / 2;
                tabsScrollLeft.value = scroll.scrollLeft + (tabCenter - tabsCenter);
            }
        });
};
const onTabClick = (key: string) => {
    initialMsgType.value = 0;
    centerTab(key);
};
const loadCats = async () => {
    try {
        const res: any = await getAdminMsgTypeArr(undefined as any);
        cats.value = Array.isArray(res) ? res : [];
    } catch {
        cats.value = [];
    }
};
const openInitialMsgType = (msgType: number) => {
    if (!msgType) return false;
    const cat = cats.value.find((item) => {
        if (item.catId === 4 && !alwaysTrue()) return false;
        const child = item.child ? (Array.isArray(item.child) ? item.child : Object.keys(item.child).map((key) => item.child[key])) : [];
        return child.some((entry: any) => Number(entry.msgType) === Number(msgType));
    });
    if (!cat) return false;
    initialMsgType.value = msgType;
    nextTick(() => centerTab(`cat-${cat.catId}`));
    return true;
};

onShow(async () => {
    await loadCats();
    let opened = false;
    const stored = uni.getStorageSync(INITIAL_MSG_TYPE_KEY);
    if (stored) {
        uni.removeStorageSync(INITIAL_MSG_TYPE_KEY);
        opened = openInitialMsgType(Number(stored));
    }
    if (!opened && activeKey.value === "service") {
        serviceRef.value?.refresh?.();
    }
});
</script>

<style scoped>
uni-page-body {
    height:100%;
}
.cs-page {
    position:relative;
    display:flex;
    flex-direction:column;
    height:calc(100vh - var(--tabbar-height));
    box-sizing:border-box;
    background-color:#f5f5f7;
}
.cs-page .page-bg {
    position:absolute;
    top:0;
    height:400rpx;
    left:0;
    width:100%;
    z-index:0;
}
.cs-header {
    flex-shrink:0;
    position:relative;
}
.cs-header .status-bar {
    height:var(--status-bar-height);
}
.cs-header .cs-tabs {
    white-space:nowrap;
    width:100%;
    height:90rpx;
}
.cs-header .cs-tabs .cs-tabs-inner {
    display:flex;
    align-items:flex-end;
    padding:0 24rpx;
    height:100%;
    box-sizing:border-box;
}
.cs-header .cs-tabs .cs-tab {
    position:relative;
    width:120rpx;
    height:100%;
    display:flex;
    align-items:flex-end;
    justify-content:center;
    padding-bottom:20rpx;
    box-sizing:border-box;
    flex-shrink:0;
}
.cs-header .cs-tabs .cs-tab .cs-tab-txt {
    font-size:30rpx;
    line-height:1.2;
    color:#666;
    transition:all .15s;
}
.cs-header .cs-tabs .cs-tab .cs-tab-badge {
    position:absolute;
    top:18rpx;
    left:50%;
    margin-left:24rpx;
    min-width:28rpx;
    height:28rpx;
    padding:0 6rpx;
    box-sizing:border-box;
    border-radius:14rpx;
    background-color:#fa4350;
    color:#fff;
    font-size:18rpx;
    line-height:28rpx;
    text-align:center;
}
.cs-header .cs-tabs .cs-tab.active .cs-tab-txt {
    font-size:36rpx;
    font-weight:700;
    color:#1a1a1a;
}
.cs-body {
    flex:1;
    min-height:0;
    overflow:hidden;
    position:relative;
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
    margin-top:20rpx;
    display:flex;
    flex-direction:column;
}
.cs-body :deep(.chat-tab-wrapper) {
    flex:1!important;
    height:100%!important;
    width:100%!important;
    display:flex!important;
    flex-direction:column!important;
    min-height:0!important;
    overflow:hidden!important;
}
</style>
