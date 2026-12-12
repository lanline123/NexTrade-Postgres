<template>
    <view class="tig-select-category">
        <view :class="['tsc-trigger', { disabled }]" @click.stop="open">
            <text v-if="selectedLabel" class="tsc-value">{{ selectedLabel }}</text>
            <text v-else class="tsc-placeholder">{{ placeholder }}</text>
            <text v-if="!disabled" class="tsc-arrow iconfont icon-xiangyou"></text>
        </view>
        <tig-popup v-model:show="visible" position="bottom" round="24rpx" :show-close="false" @close="onPopupClose">
            <view class="tsc-popup">
                <view class="tsc-head">
                    <text class="tsc-title">选择类目</text>
                    <text class="tsc-close iconfont icon-guanbi" @click="visible = false"></text>
                </view>
                <view class="tsc-search">
                    <text class="tsc-search-icon iconfont icon-sousuo"></text>
                    <input
                        v-model="searchKeyword"
                        class="tsc-search-input"
                        placeholder="输入类目名称"
                        placeholder-class="tsc-search-ph"
                        confirm-type="search"
                    />
                    <text v-if="searchKeyword" class="tsc-search-clear" @click="searchKeyword = ''">✕</text>
                </view>
                <view v-if="!searchKeyword && selectedPath.length" class="tsc-selected">
                    <view class="tsc-selected-head">
                        <text class="tsc-selected-title">已选类目</text>
                        <text class="tsc-selected-clear" @click="clearSelected">清空已选</text>
                    </view>
                    <view class="tsc-path">
                        <view
                            v-for="(item, index) in selectedPath"
                            :key="item.categoryId"
                            :class="['tsc-path-row', { 'is-first': index === 0, 'is-last': index === selectedPath.length - 1 }]"
                            @click="backToLevel(index)"
                        >
                            <view class="tsc-path-rail">
                                <view class="tsc-path-dot"></view>
                            </view>
                            <text class="tsc-path-name">{{ item.categoryName }}</text>
                            <text class="tsc-path-arrow iconfont icon-xiangyou"></text>
                        </view>
                    </view>
                </view>
                <scroll-view class="tsc-list" scroll-y :scroll-top="scrollTop">
                    <view v-if="loading" class="tsc-empty">加载中...</view>
                    <template v-else-if="searchKeyword">
                        <view
                            v-for="item in searchResults"
                            :key="item.categoryId"
                            :class="['tsc-option', { active: isSelected(item) }]"
                            @click="selectSearchResult(item)"
                        >
                            <text class="tsc-option-name">{{ pathLabel(item) }}</text>
                            <text v-if="isSelected(item)" class="tsc-option-check">✓</text>
                            <text v-else-if="hasChildren(item)" class="tsc-option-arrow iconfont icon-xiangyou"></text>
                        </view>
                        <view v-if="!searchResults.length" class="tsc-empty">未找到相关类目</view>
                    </template>
                    <template v-else>
                        <view
                            v-for="item in currentList"
                            :key="item.categoryId"
                            :class="['tsc-option', { active: isSelected(item) }]"
                            @click="selectItem(item)"
                        >
                            <text class="tsc-option-name">{{ item.categoryName }}</text>
                            <text v-if="isSelected(item)" class="tsc-option-check">✓</text>
                            <text v-else-if="hasChildren(item)" class="tsc-option-arrow iconfont icon-xiangyou"></text>
                        </view>
                        <view v-if="!currentList.length" class="tsc-empty">暂无下级类目</view>
                    </template>
                    <view class="tsc-safe"></view>
                </scroll-view>
                <view class="tsc-footer">
                    <view :class="['tsc-confirm', { disabled: !pendingId }]" @click="confirm">确定</view>
                    <view class="tsc-footer-safe"></view>
                </view>
            </view>
        </tig-popup>
    </view>
</template>

<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch } from "vue";
import { getAllCategory } from "@/utils/specBridge";

const props = withDefaults(
    defineProps<{ modelValue?: number | string; shopId?: number; placeholder?: string; disabled?: boolean }>(),
    { modelValue: "", shopId: 0, placeholder: "请选择类目", disabled: false }
);
const emit = defineEmits(["update:modelValue", "change"]);

const tree = ref<any[]>([]);
const loading = ref(false);
const visible = ref(false);
const pathStack = ref<any[]>([]);
const pendingId = ref<any>(props.modelValue ?? "");
const searchKeyword = ref("");
const scrollTop = ref(0);
const resetScroll = () => {
    scrollTop.value = scrollTop.value === 0 ? 0.01 : 0;
};

const hasChildren = (item: any) => Array.isArray(item.children) && item.children.length > 0;
const isSelected = (item: any) => !!pendingId.value && Number(pendingId.value) === Number(item.categoryId);
const currentList = computed(() => (pathStack.value.length ? pathStack.value[pathStack.value.length - 1].children || [] : tree.value));

const findPath = (list: any[], id: any, trail: any[] = []): any[] | null => {
    for (const item of list) {
        const next = [...trail, item];
        if (Number(item.categoryId) === Number(id)) return next;
        if (item.children?.length) {
            const found = findPath(item.children, id, next);
            if (found) return found;
        }
    }
    return null;
};
const selectedPath = computed(() => {
    if (pendingId.value) {
        const path = findPath(tree.value, Number(pendingId.value));
        if (path) return path;
    }
    return pathStack.value;
});
const selectedLabel = computed(() => {
    if (!props.modelValue || !tree.value.length) return "";
    const path = findPath(tree.value, Number(props.modelValue));
    return path ? path.map((item) => item.categoryName).join(" / ") : "";
});
const flatten = (list: any[], out: any[] = []): any[] => {
    for (const item of list) {
        out.push(item);
        if (item.children?.length) flatten(item.children, out);
    }
    return out;
};
const flatList = computed(() => flatten(tree.value));
const searchResults = computed(() => {
    const word = searchKeyword.value.trim();
    return word ? flatList.value.filter((item) => (item.categoryName || "").includes(word)) : [];
});
const pathLabel = (item: any) => {
    const path = findPath(tree.value, Number(item.categoryId));
    return path ? path.map((node) => node.categoryName).join(" / ") : item.categoryName;
};

const loadTree = async () => {
    if (tree.value.length) return;
    loading.value = true;
    try {
        tree.value = (await getAllCategory(props.shopId || undefined)) || [];
    } catch (error: any) {
        uni.showToast({ title: error?.message || "类目加载失败", icon: "none" });
    } finally {
        loading.value = false;
    }
};

let closedAt = 0;
const onPopupClose = () => {
    closedAt = Date.now();
};
const open = async () => {
    if (props.disabled || Date.now() - closedAt < 400) return;
    visible.value = true;
    searchKeyword.value = "";
    await loadTree();
    pendingId.value = props.modelValue ?? "";
    if (pendingId.value) {
        const path = findPath(tree.value, Number(pendingId.value));
        pathStack.value = path ? path.slice(0, -1) : [];
    } else {
        pathStack.value = [];
    }
    resetScroll();
};
const clearSelected = () => {
    pendingId.value = "";
    pathStack.value = [];
    searchKeyword.value = "";
    resetScroll();
};
const backToLevel = (index: number) => {
    pathStack.value = selectedPath.value.slice(0, index);
    pendingId.value = "";
    searchKeyword.value = "";
    resetScroll();
};
const selectSearchResult = (item: any) => {
    const path = findPath(tree.value, Number(item.categoryId));
    pendingId.value = item.categoryId;
    pathStack.value = hasChildren(item) ? path || [] : path ? path.slice(0, -1) : [];
    searchKeyword.value = "";
    resetScroll();
};
const selectItem = (item: any) => {
    pendingId.value = item.categoryId;
    if (hasChildren(item)) {
        pathStack.value.push(item);
        resetScroll();
    }
};
const confirm = () => {
    if (!pendingId.value) {
        uni.showToast({ title: "请选择类目", icon: "none" });
        return;
    }
    const path = findPath(tree.value, Number(pendingId.value));
    const leaf = path ? path[path.length - 1] : null;
    emit("update:modelValue", pendingId.value);
    if (leaf) emit("change", leaf);
    visible.value = false;
};

onMounted(loadTree);
const formRowActivate = inject<any>("formRowActivate", null);
let unregister: any = null;
onMounted(() => {
    if (formRowActivate) unregister = formRowActivate.register(open);
});
onUnmounted(() => {
    if (unregister) unregister();
    if (visible.value) formRowActivate?.setOpen(false);
});
watch(visible, (value) => formRowActivate?.setOpen(value));

defineExpose({ open });
</script>

<style scoped>
.tsc-trigger {
    display:flex;
    align-items:center;
    justify-content:flex-end;
    flex:1;
    min-width:0;
}
.tsc-trigger.disabled .tsc-value {
    color:#c0c4cc;
}
.tsc-value {
    font-size:28rpx;
    color:#1d2129;
    text-align:right;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.tsc-placeholder {
    font-size:28rpx;
    color:#b5b8bd;
}
.tsc-arrow {
    flex-shrink:0;
    margin-left:8rpx;
    font-size:26rpx;
    color:#c9cdd4;
}
.tsc-popup {
    display:flex;
    flex-direction:column;
    height:80vh;
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
}
.tsc-head {
    position:relative;
    display:flex;
    align-items:center;
    justify-content:center;
    height:100rpx;
    flex-shrink:0;
}
.tsc-title {
    font-size:34rpx;
    font-weight:600;
    color:#1d2129;
}
.tsc-close {
    position:absolute;
    right:32rpx;
    top:50%;
    transform:translateY(-50%);
    padding:8rpx;
    font-size:34rpx;
    color:#86909c;
}
.tsc-search {
    display:flex;
    align-items:center;
    margin:0 32rpx 20rpx;
    padding:0 24rpx;
    height:72rpx;
    background-color:#f2f3f5;
    border-radius:36rpx;
    flex-shrink:0;
}
.tsc-search-icon {
    flex-shrink:0;
    margin-right:12rpx;
    font-size:30rpx;
    color:#86909c;
}
.tsc-search-input {
    flex:1;
    min-width:0;
    height:72rpx;
    font-size:28rpx;
    color:#1d2129;
}
.tsc-search-ph {
    color:#b5b8bd;
    font-size:28rpx;
}
.tsc-search-clear {
    flex-shrink:0;
    margin-left:12rpx;
    padding:4rpx 8rpx;
    font-size:24rpx;
    color:#86909c;
}
.tsc-selected {
    padding:8rpx 32rpx 16rpx;
    flex-shrink:0;
}
.tsc-selected-head {
    display:flex;
    align-items:center;
    justify-content:space-between;
    margin-bottom:8rpx;
}
.tsc-selected-title {
    font-size:30rpx;
    font-weight:600;
    color:#1d2129;
}
.tsc-selected-clear {
    font-size:26rpx;
    color:#86909c;
}
.tsc-path {
    display:flex;
    flex-direction:column;
}
.tsc-path-row {
    display:flex;
    align-items:center;
    min-height:72rpx;
}
.tsc-path-rail {
    position:relative;
    flex-shrink:0;
    align-self:stretch;
    width:36rpx;
}
.tsc-path-rail:before {
    content:"";
    position:absolute;
    left:17rpx;
    top:0;
    bottom:0;
    width:2rpx;
    background-color:var(--general);
    opacity:.4;
}
.tsc-path-row.is-first .tsc-path-rail:before {
    top:50%;
}
.tsc-path-row.is-last .tsc-path-rail:before {
    bottom:50%;
}
.tsc-path-dot {
    position:absolute;
    left:11rpx;
    top:50%;
    transform:translateY(-50%);
    width:14rpx;
    height:14rpx;
    border-radius:50%;
    background-color:var(--general);
}
.tsc-path-name {
    flex:1;
    min-width:0;
    margin-left:8rpx;
    font-size:28rpx;
    color:#1d2129;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.tsc-path-arrow {
    flex-shrink:0;
    margin-left:12rpx;
    font-size:24rpx;
    color:#c9cdd4;
    transform:rotate(90deg);
}
.tsc-list {
    flex:1;
    min-height:200rpx;
    border-top:1rpx solid #f2f3f5;
}
.tsc-option {
    display:flex;
    align-items:center;
    justify-content:space-between;
    padding:28rpx 32rpx;
    border-bottom:1rpx solid #f7f8fa;
}
.tsc-option.active {
    background-color:var(--tag-bg);
}
.tsc-option-name {
    flex:1;
    min-width:0;
    font-size:28rpx;
    color:#1d2129;
}
.tsc-option.active .tsc-option-name {
    color:var(--general);
}
.tsc-option-arrow {
    flex-shrink:0;
    margin-left:12rpx;
    font-size:26rpx;
    color:#c9cdd4;
}
.tsc-option-check {
    flex-shrink:0;
    margin-left:12rpx;
    font-size:30rpx;
    font-weight:700;
    color:var(--general);
}
.tsc-empty {
    padding:60rpx 0;
    text-align:center;
    font-size:26rpx;
    color:#9a9a9a;
}
.tsc-safe {
    height:16rpx;
}
.tsc-footer {
    flex-shrink:0;
    padding:16rpx 32rpx 0;
    border-top:1rpx solid #f2f3f5;
}
.tsc-confirm {
    height:88rpx;
    line-height:88rpx;
    text-align:center;
    font-size:30rpx;
    font-weight:600;
    color:#fff;
    background-color:var(--general);
    border-radius:44rpx;
}
.tsc-confirm.disabled {
    opacity:.5;
}
.tsc-footer-safe {
    height:calc(24rpx + var(--safe-bottom, 0px));
}
</style>
