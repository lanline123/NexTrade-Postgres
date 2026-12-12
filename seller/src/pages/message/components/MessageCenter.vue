<template>
    <view class="msg-center">
        <view v-if="children.length > 1 || list.length > 0" class="cat-filter-row">
            <view v-if="children.length > 1" class="filter-pill" @click="showCatPopup = true">
                <text v-if="currentCat?.unreadCount > 0" class="unread-num">
                    {{ currentCat.unreadCount > 99 ? "99+" : currentCat.unreadCount }}
                </text>
                <text class="txt">{{ currentCat?.name || "全部" }}</text>
                <up-icon name="arrow-right" size="10" color="#999"></up-icon>
            </view>
            <view v-if="list.length > 0" class="clear-btn" @click="onReadAll">
                <up-icon name="trash" size="14" color="#999"></up-icon>
                <text class="clear-txt">全部已读</text>
            </view>
        </view>
        <view class="msg-list-wrap">
            <scroll-view scroll-y class="msg-list" @scrolltolower="loadMore">
                <view class="list-inner">
                    <template v-if="list.length > 0">
                        <MsgCell v-for="item in list" :key="item.msgId" :item="item" :type-name="typeName" @read="onRead"></MsgCell>
                        <view v-if="finished" class="list-end">没有更多了</view>
                    </template>
                    <empty-box v-else-if="!loading" text="当前暂无消息" :icon="staticResource('common/empty.png')"></empty-box>
                </view>
            </scroll-view>
        </view>
        <tig-popup v-model:show="showCatPopup" position="bottom" round="40rpx" :show-close="false" :z-index="1005">
            <view class="cat-popup">
                <view class="cp-content">
                    <view
                        v-for="(item, index) in children"
                        :key="item.msgType"
                        :class="['cp-item', { active: activeIndex === index }]"
                        @click="onCatSelect(index)"
                    >
                        <text class="cp-name">{{ item.name }}</text>
                        <text v-if="item.unreadCount > 0" class="cp-badge">{{ item.unreadCount > 99 ? "99+" : item.unreadCount }}</text>
                        <view v-if="activeIndex === index" class="cp-check">
                            <image class="cp-check-img" :src="checkIcon" mode="aspectFit"></image>
                        </view>
                    </view>
                    <view class="cp-cancel-btn" @click="showCatPopup = false">取消</view>
                </view>
            </view>
        </tig-popup>
    </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import MsgCell from "./MsgCell.vue";
import { getAdminMsgList, setAllAdminMsgReaded } from "@/api/page";
import { staticResource } from "@/utils/index";

const props = defineProps<{ cat: any; initialMsgType?: number }>();
const emit = defineEmits(["refresh"]);

const toArray = (value: any) => {
    if (!value) return [];
    if (Array.isArray(value)) return value;
    if (typeof value === "object") return Object.keys(value).map((key) => value[key]);
    return [];
};

const children = ref<any[]>(toArray(props.cat.child));
const activeIndex = ref(0);
const list = ref<any[]>([]);
const page = ref(1);
const loading = ref(false);
const finished = ref(false);
const showCatPopup = ref(false);
let generation = 0;

const checkIcon = computed(() => staticResource("im/gou.svg"));
const currentCat = computed(() => children.value[activeIndex.value]);
const msgType = computed(() => currentCat.value?.msgType ?? 0);
const typeName = computed(() => currentCat.value?.name ?? props.cat.catName);

const loadList = async (reset = false) => {
    if (!reset && loading.value) return;
    if (reset) {
        page.value = 1;
        finished.value = false;
        list.value = [];
    }
    const gen = ++generation;
    if (finished.value) return;
    if (!msgType.value) {
        loading.value = false;
        return;
    }
    const currentPage = page.value;
    const currentType = msgType.value;
    loading.value = true;
    try {
        const res: any = await getAdminMsgList({ page: currentPage, size: 20, msgType: currentType });
        if (gen !== generation) return;
        const records = res?.records || [];
        list.value = reset ? records : [...list.value, ...records];
        if (records.length < 20) finished.value = true;
        else page.value += 1;
    } catch {
        if (gen !== generation) return;
    } finally {
        if (gen === generation) loading.value = false;
    }
};
const loadMore = () => loadList();
const onRead = (msgId: any) => {
    const item = list.value.find((entry) => entry.msgId === msgId);
    if (item) item.isReaded = 1;
    const child = children.value[activeIndex.value];
    if (child && child.unreadCount > 0) child.unreadCount -= 1;
    emit("refresh");
};
const onReadAll = async () => {
    try {
        await setAllAdminMsgReaded(undefined as any);
        list.value.forEach((item) => (item.isReaded = 1));
        children.value.forEach((item) => (item.unreadCount = 0));
        uni.showToast({ title: "已全部标记已读", icon: "none" });
        emit("refresh");
    } catch (err: any) {
        uni.showToast({ title: err?.message || "操作失败", icon: "none" });
    }
};
const onCatSelect = (index: number) => {
    showCatPopup.value = false;
    if (activeIndex.value !== index) {
        activeIndex.value = index;
        loadList(true);
    }
};

watch(
    () => [props.cat.catId, props.initialMsgType],
    () => {
        children.value = toArray(props.cat.child);
        activeIndex.value = 0;
        if (props.initialMsgType) {
            const index = children.value.findIndex((item) => Number(item.msgType) === Number(props.initialMsgType));
            if (index >= 0) activeIndex.value = index;
        }
        showCatPopup.value = false;
        loadList(true);
    },
    { immediate: true }
);
</script>

<style scoped>
.msg-center {
    flex:1;
    min-height:0;
    height:100%;
    width:100%;
    display:flex;
    flex-direction:column;
    background-color:#fff;
    overflow:hidden;
}
.cat-filter-row {
    display:flex;
    align-items:center;
    justify-content:space-between;
    padding:32rpx 32rpx 30rpx;
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
}
.cat-filter-row .filter-pill {
    display:flex;
    align-items:center;
    height:52rpx;
    padding:0 20rpx;
    border-radius:8rpx;
    background-color:#f6f7f9;
    font-size:24rpx;
    color:#333;
    margin-right:24rpx;
}
.cat-filter-row .filter-pill .unread-num {
    color:#1890ff;
    font-weight:600;
    margin-right:6rpx;
}
.cat-filter-row .filter-pill .txt {
    margin:0 6rpx;
}
.cat-filter-row .clear-btn {
    display:flex;
    align-items:center;
    height:52rpx;
}
.cat-filter-row .clear-btn .clear-txt {
    font-size:24rpx;
    color:#999;
    margin-left:8rpx;
}
.msg-list-wrap {
    width:100%;
    overflow:hidden;
}
.msg-list {
    height:100%;
    width:100%;
    background-color:#fff;
}
.msg-list .list-inner {
    padding:0 24rpx;
}
.list-end {
    text-align:center;
    font-size:24rpx;
    color:#999;
    padding:24rpx 0;
}
.cat-popup {
    background-color:#fff;
    border-radius:40rpx 40rpx 0 0;
}
.cat-popup .cp-content {
    padding:40rpx 32rpx;
    padding-bottom:calc(40rpx + env(safe-area-inset-bottom));
}
.cat-popup .cp-item {
    display:flex;
    align-items:center;
    padding:32rpx 24rpx;
    border-radius:16rpx;
    margin-bottom:16rpx;
}
.cat-popup .cp-item.active {
    background-color:#f4f8ff;
}
.cat-popup .cp-item .cp-name {
    font-size:32rpx;
    color:#333;
}
.cat-popup .cp-item .cp-badge {
    margin-left:16rpx;
    min-width:36rpx;
    height:36rpx;
    padding:0 10rpx;
    box-sizing:border-box;
    border-radius:18rpx;
    background-color:#ff3b30;
    color:#fff;
    font-size:22rpx;
    line-height:36rpx;
    text-align:center;
}
.cat-popup .cp-item .cp-check {
    margin-left:auto;
    display:flex;
    align-items:center;
}
.cat-popup .cp-item .cp-check .cp-check-img {
    width:32rpx;
    height:32rpx;
}
.cat-popup .cp-cancel-btn {
    margin-top:40rpx;
    height:96rpx;
    line-height:96rpx;
    text-align:center;
    font-size:32rpx;
    color:#333;
    background-color:#f5f6f8;
    border-radius:48rpx;
}
</style>
