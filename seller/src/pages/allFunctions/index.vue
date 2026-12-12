<template>
    <page-meta :page-style="dragging ? 'overflow: hidden;' : ''"></page-meta>
    <tig-layout title="全部功能">
        <view :class="['all-func', { 'is-editing': editing, 'is-dragging': dragging }]">
            <view class="home-show" data-panel-rev="dv-seller-0003">
                <view class="hs-head">
                    <text class="hs-label">首页展示</text>
                    <text v-if="editing" class="hs-sub">最多 {{ MAX_PINNED }} 个，长按可拖动排序</text>
                    <view v-else class="hs-edit" @click="startEdit">编辑</view>
                </view>
                <view v-if="editing" class="func-grid home-pinned-grid">
                    <view
                        v-for="(item, index) in pinnedItems"
                        :key="item.key"
                        :class="['func-item home-pinned-item', { 'is-drag-source': dragging && dragKey === item.key, 'is-drag-over': dragging && dragOverIndex === index && dragKey !== item.key }]"
                        @touchstart="onTouchStart"
                        @longpress="startDrag(item.key)"
                        @touchmove.stop.prevent="onTouchMove"
                        @touchend="endDrag"
                        @touchcancel="endDrag"
                        @contextmenu.prevent="() => {}"
                    >
                        <view class="func-icon-box">
                            <image class="func-icon" :src="staticResource(item.icon)" mode="aspectFit" :show-menu-by-longpress="false" @contextmenu.prevent="() => {}"></image>
                            <image
                                class="func-toggle"
                                :src="staticResource('panel/jian.png')"
                                mode="aspectFit"
                                :show-menu-by-longpress="false"
                                @click.stop="togglePinned(item.key)"
                                @contextmenu.prevent="() => {}"
                            ></image>
                        </view>
                        <text class="func-name">{{ item.name }}</text>
                    </view>
                    <text v-if="!pinnedItems.length" class="grid-empty">点击下方功能右上角的「+」添加到首页</text>
                </view>
                <view v-else class="hs-strip">
                    <template v-if="pinnedItems.length">
                        <view v-for="item in pinnedItems" :key="item.key" class="hs-icon-box">
                            <image class="hs-icon" :src="staticResource(item.icon)" mode="aspectFit"></image>
                        </view>
                    </template>
                    <text v-else class="hs-empty">暂未添加</text>
                </view>
            </view>
            <view v-if="dragging && dragGhost" class="drag-ghost" :style="{ left: dragGhost.x + 'px', top: dragGhost.y + 'px' }">
                <view class="func-icon-box">
                    <image class="func-icon" :src="staticResource(dragGhost.icon)" mode="aspectFit" :show-menu-by-longpress="false" @contextmenu.prevent="() => {}"></image>
                </view>
                <text class="func-name">{{ dragGhost.name }}</text>
            </view>
            <view class="groups">
                <view v-for="group in visibleGroups" :id="`group-${groupAnchorMap[group.title] || group.title}`" :key="group.title" class="group">
                    <text class="group-title">{{ group.title }}</text>
                    <view class="func-grid">
                        <view v-for="item in group.items" :key="item.key" class="func-item" @click="onItemClick(item)">
                            <view class="func-icon-box">
                                <image class="func-icon" :src="staticResource(item.icon)" mode="aspectFit"></image>
                                <image
                                    v-if="editing"
                                    class="func-toggle"
                                    :src="staticResource(currentKeys.includes(item.key) ? 'panel/jian.png' : 'panel/jia.png')"
                                    mode="aspectFit"
                                ></image>
                                <image v-else-if="item.badge" class="func-badge" :src="staticResource(item.badge)" mode="aspectFit"></image>
                            </view>
                            <text class="func-name">{{ item.name }}</text>
                        </view>
                    </view>
                </view>
            </view>
            <view v-if="editing" class="edit-bar-placeholder"></view>
        </view>
        <view v-if="editing" class="edit-bar">
            <view class="edit-btn cancel" @click="cancelEdit">取消</view>
            <view class="edit-btn done" @click="saveEdit">完成</view>
        </view>
        <ProductTypePicker v-model:show="showTypePicker" @confirm="onTypeConfirm"></ProductTypePicker>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, ref } from "vue";
import { onLoad, onShow } from "@dcloudio/uni-app";
import ProductTypePicker from "@/components/product/ProductTypePicker.vue";
import { useWorkbenchStore } from "@/store/workbench";
import { useShopSettingStore } from "@/store/shopSetting";
import { useAuthorityStore } from "@/store/authority";
import { navigate, openAdminPath, staticResource } from "@/utils/index";
import { menuGroups, menuItemMap, releaseProductKeys, writeOffKeys, ORDER_INITIAL_TAB_KEY } from "@/utils/menu";

// 首页展示上限（原产物 WS=7，与工作台展示数一致）
const MAX_PINNED = 7;

const instance = getCurrentInstance();
const workbenchStore = useWorkbenchStore();
const shopSettingStore = useShopSettingStore();
const authorityStore = useAuthorityStore();

const isVisibleKey = (key: string) =>
    !(!shopSettingStore.canSelfBuild && releaseProductKeys.includes(key)) && !writeOffKeys.includes(key) && authorityStore.hasFuncAuth(menuItemMap[key]?.authSn);

const visibleGroups = computed(() =>
    menuGroups
        .map((group) => ({ ...group, items: group.items.filter((item) => isVisibleKey(item.key)) }))
        .filter((group) => group.items.length > 0)
);

const editing = ref(false);
const editKeys = ref<string[]>([]);
const currentKeys = computed(() => (editing.value ? editKeys.value : workbenchStore.pinnedKeys));
const pinnedItems = computed(() =>
    currentKeys.value
        .map((key) => menuItemMap[key])
        .filter(Boolean)
        .filter((item) => isVisibleKey(item.key))
);

const startEdit = () => {
    editKeys.value = [...workbenchStore.pinnedKeys];
    editing.value = true;
};
const cancelEdit = () => {
    resetDrag();
    editing.value = false;
};
const saveEdit = async () => {
    resetDrag();
    await workbenchStore.savePinned(editKeys.value);
    editing.value = false;
    uni.showToast({ title: "保存成功", icon: "none" });
};
const togglePinned = (key: string) => {
    if (dragging.value || Date.now() < dragEndGuardUntil) return;
    const index = editKeys.value.indexOf(key);
    if (index > -1) {
        editKeys.value.splice(index, 1);
    } else if (editKeys.value.length >= MAX_PINNED) {
        uni.showToast({ title: `最多添加 ${MAX_PINNED} 个`, icon: "none" });
    } else {
        editKeys.value.push(key);
    }
};

// 长按拖动排序（原产物实现照抄：幽灵跟随、格位命中、松手重排并保留不可见 key 尾随）
const dragging = ref(false);
const dragKey = ref("");
const dragFromIndex = ref(-1);
const dragOverIndex = ref(-1);
const dragGhost = ref<any>(null);
let dragGrid: any = null;
let touchPoint = { x: 0, y: 0 };
let ghostOffsetX = 38;
let ghostOffsetY = 48;
let touching = false;
let dragEndGuardUntil = 0;
let savedScrollY = 0;

const unlockBody = () => {
    const body = document.body;
    body.style.position = "";
    body.style.top = "";
    body.style.left = "";
    body.style.right = "";
    body.style.width = "";
    window.scrollTo(0, savedScrollY);
};
const resetDrag = () => {
    dragging.value = false;
    dragKey.value = "";
    dragFromIndex.value = -1;
    dragOverIndex.value = -1;
    dragGhost.value = null;
    dragGrid = null;
    unlockBody();
};
const getTouchPoint = (event: any) => {
    const touch = event.touches?.[0] || event.changedTouches?.[0];
    return touch ? { x: touch.clientX ?? touch.pageX ?? 0, y: touch.clientY ?? touch.pageY ?? 0 } : null;
};
const onTouchStart = (event: any) => {
    touching = true;
    const point = getTouchPoint(event);
    if (point) touchPoint = point;
};
const startDrag = async (key: string) => {
    if (!editing.value || dragging.value || !touching) return;
    const item = menuItemMap[key];
    if (!item) return;
    const index = pinnedItems.value.findIndex((entry) => entry.key === key);
    if (index < 0) return;
    const grid = await new Promise<any>((resolve) => {
        nextTick(() => {
            const query = uni.createSelectorQuery().in(instance?.proxy as any);
            query.select(".home-pinned-grid").boundingClientRect();
            query.select(".home-pinned-item").boundingClientRect();
            query.exec((rects: any) => {
                const gridRect = rects?.[0];
                const itemRect = rects?.[1];
                if (gridRect && itemRect && gridRect.width && itemRect.height) {
                    resolve({
                        left: gridRect.left || 0,
                        top: gridRect.top || 0,
                        cellW: (gridRect.width || 0) / 4,
                        cellH: itemRect.height || 0,
                        count: pinnedItems.value.length
                    });
                } else {
                    resolve(null);
                }
            });
        });
    });
    if (grid && touching) {
        dragGrid = grid;
        ghostOffsetX = grid.cellW / 2;
        ghostOffsetY = grid.cellH / 2;
        dragging.value = true;
        dragKey.value = key;
        dragFromIndex.value = index;
        dragOverIndex.value = index;
        dragGhost.value = { x: touchPoint.x - ghostOffsetX, y: touchPoint.y - ghostOffsetY, icon: item.icon, name: item.name };
        savedScrollY = window.scrollY || document.documentElement.scrollTop || 0;
        const body = document.body;
        body.style.position = "fixed";
        body.style.top = `-${savedScrollY}px`;
        body.style.left = "0";
        body.style.right = "0";
        body.style.width = "100%";
        try {
            uni.vibrateShort({});
        } catch {}
    }
};
const onTouchMove = (event: any) => {
    const point = getTouchPoint(event);
    if (!point) return;
    touchPoint = point;
    if (!dragging.value || !dragGrid || !dragGhost.value) return;
    dragGhost.value = { ...dragGhost.value, x: point.x - ghostOffsetX, y: point.y - ghostOffsetY };
    const col = Math.floor((point.x - dragGrid.left) / dragGrid.cellW);
    const row = Math.floor((point.y - dragGrid.top) / dragGrid.cellH);
    let target = -1;
    if (col >= 0 && col < 4 && row >= 0) {
        const index = 4 * row + col;
        target = index < 0 || index >= dragGrid.count ? -1 : index;
    }
    if (target >= 0) dragOverIndex.value = target;
};
const endDrag = () => {
    touching = false;
    if (!dragging.value) return;
    const from = dragFromIndex.value;
    const to = dragOverIndex.value;
    resetDrag();
    dragEndGuardUntil = Date.now() + 400;
    if (from < 0 || to < 0 || from === to) return;
    const visibleKeys = pinnedItems.value.map((item) => item.key);
    if (from >= visibleKeys.length || to >= visibleKeys.length) return;
    const reordered = [...visibleKeys];
    const [moved] = reordered.splice(from, 1);
    reordered.splice(to, 0, moved);
    const hiddenKeys = editKeys.value.filter((key) => !visibleKeys.includes(key));
    editKeys.value = [...reordered, ...hiddenKeys];
};

const showTypePicker = ref(false);
const onTypeConfirm = (productType: number) => {
    navigate({ url: "/pages/product/edit", param: { act: "add", productType } });
};
const onItemClick = (item: any) => {
    if (editing.value) {
        togglePinned(item.key);
        return;
    }
    if (item.key === "releaseProductNew") {
        showTypePicker.value = true;
        return;
    }
    if (item.key === "afterSaleOrder" || item.key === "orderManage") {
        uni.setStorageSync(ORDER_INITIAL_TAB_KEY, item.key === "afterSaleOrder" ? "aftersale" : "order");
        navigate({ url: "/pages/order/index" });
        return;
    }
    if (item.path) {
        navigate({ url: item.path });
    } else if (item.adminPath) {
        openAdminPath(item.adminPath, item.name);
    } else {
        uni.showToast({ title: "功能开发中", icon: "none" });
    }
};

onShow(() => {
    workbenchStore.fetchPinned();
    shopSettingStore.fetchStoreSetting();
});

const groupAnchorMap: Record<string, string> = { 商品: "product", 交易: "trade", 营销: "marketing", 发货: "shipping", 其它: "other" };
onLoad((options: any) => {
    const anchor = options?.anchor;
    if (anchor) {
        setTimeout(() => {
            nextTick(() => {
                uni.pageScrollTo({ selector: `#group-${anchor}`, duration: 280, offsetTop: -20 } as any);
            });
        }, 80);
    }
});
</script>

<style scoped>
uni-page-body {
    background-color:#fff;
}
body {
    background-color:#fff;
}
.all-func {
    min-height:100vh;
}
.all-func.is-dragging {
    overflow:hidden;
    touch-action:none;
}
.home-show {
    padding:24rpx;
    background-color:#fff;
}
.hs-head {
    display:flex;
    align-items:center;
    margin-bottom:20rpx;
}
.hs-label {
    flex-shrink:0;
    font-size:30rpx;
    font-weight:600;
    color:#1a1a1a;
}
.hs-sub {
    margin-left:16rpx;
    font-size:24rpx;
    color:#9a9a9a;
}
.hs-edit {
    margin-left:auto;
    flex-shrink:0;
    padding:8rpx 28rpx;
    font-size:26rpx;
    color:#3d7efb;
    background-color:#eef3ff;
    border-radius:28rpx;
}
.hs-strip {
    display:flex;
    align-items:center;
    overflow:hidden;
    margin-top:24rpx;
    padding-left:8rpx;
}
.hs-icon-box {
    position:relative;
    flex-shrink:0;
    width:50rpx;
    height:50rpx;
    margin-right:-20rpx;
    background-color:#fff;
    border-radius:50%;
    display:flex;
    align-items:center;
    justify-content:center;
}
.hs-icon {
    width:36rpx;
    height:36rpx;
}
.hs-empty {
    font-size:26rpx;
    color:#9a9a9a;
}
.group {
    padding:12rpx 0 8rpx;
}
.group-title {
    display:block;
    padding:16rpx 24rpx 4rpx;
    font-size:28rpx;
    font-weight:600;
    color:#333;
}
.func-grid {
    display:flex;
    flex-wrap:wrap;
    margin-top:8rpx;
    padding:0 12rpx;
}
.func-item {
    width:25%;
    display:flex;
    flex-direction:column;
    align-items:center;
    padding:20rpx 0;
}
.home-pinned-item {
    transition:transform .15s ease,opacity .15s ease;
    -webkit-touch-callout:none;
    -webkit-user-select:none;
    -moz-user-select:none;
    user-select:none;
}
.home-pinned-item .func-icon,.home-pinned-item .func-toggle,.drag-ghost .func-icon {
    pointer-events:none;
    -webkit-touch-callout:none;
    -webkit-user-select:none;
    -moz-user-select:none;
    user-select:none;
}
.home-pinned-item .func-toggle {
    pointer-events:auto;
}
.home-pinned-item.is-drag-source {
    opacity:.35;
}
.home-pinned-item.is-drag-over {
    transform:scale(1.06);
}
.home-pinned-item.is-drag-over .func-icon-box {
    background-color:#eef3ff;
    border-radius:16rpx;
}
.drag-ghost {
    position:fixed;
    z-index:100;
    width:25vw;
    max-width:180rpx;
    display:flex;
    flex-direction:column;
    align-items:center;
    pointer-events:none;
    opacity:.92;
    transform:scale(1.08);
    filter:drop-shadow(0 8rpx 16rpx rgba(0,0,0,.18));
}
.func-icon-box {
    position:relative;
    width:76rpx;
    height:76rpx;
}
.func-icon {
    width:76rpx;
    height:76rpx;
}
.func-toggle {
    position:absolute;
    top:-12rpx;
    right:-20rpx;
    width:30rpx;
    height:30rpx;
}
.func-badge {
    position:absolute;
    top:80rpx;
    right:-60rpx;
    width:50rpx;
    height:30rpx;
}
.func-name {
    margin-top:12rpx;
    font-size:26rpx;
    color:#333;
}
.edit-bar-placeholder {
    height:calc(140rpx + var(--safe-bottom, 0px));
}
.edit-bar {
    position:fixed;
    left:0;
    right:0;
    bottom:0;
    z-index:20;
    display:flex;
    align-items:center;
    gap:24rpx;
    padding:16rpx 24rpx;
    padding-bottom:calc(16rpx + var(--safe-bottom, 0px));
    background-color:rgba(255,255,255,.9);
    box-shadow:0 -2rpx 12rpx rgba(255,255,255,.08);
}
.edit-btn {
    flex:1;
    height:84rpx;
    line-height:84rpx;
    text-align:center;
    font-size:30rpx;
    border-radius:42rpx;
}
.edit-btn.cancel {
    color:#333;
    background-color:#f2f3f5;
}
.edit-btn.done {
    color:#fff;
    background-color:#3d7efb;
}
</style>
