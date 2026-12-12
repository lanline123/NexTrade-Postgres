<template>
    <tig-popup v-model:show="showValue" position="bottom" round="24rpx" :show-close="false" @close="expandedIds = []">
        <view class="sar">
            <view class="sar-head">
                <text class="sar-cancel" @click="showValue = false">取消</text>
                <text class="sar-title">选择地区</text>
                <text class="sar-confirm" @click="onConfirm">确定</text>
            </view>
            <view v-if="selectedList.length" class="sar-selected">
                <text class="sar-selected-label">已选：</text>
                <text class="sar-selected-text">{{ selectedList.map((item) => item.name).join("、") }}</text>
            </view>
            <scroll-view class="sar-body" scroll-y>
                <view v-if="loading" class="sar-tip">加载中...</view>
                <template v-else>
                    <view
                        v-for="row in visibleRows"
                        :key="row.id"
                        :class="['sar-row', { deep: row.depth > 0 }]"
                        :style="{ paddingLeft: 32 + 32 * row.depth + 'rpx' }"
                    >
                        <view :class="['sar-check', { on: isChecked(row), disabled: isDisabled(row) }]" @click="toggleCheck(row)"></view>
                        <text :class="['sar-name', { disabled: isDisabled(row) }]" @click="toggleCheck(row)">{{ row.name }}</text>
                        <text v-if="row.hasChildren" :class="['sar-expand', { open: isExpanded(row.id) }]" @click="toggleExpand(row.id)">
                            {{ isExpanded(row.id) ? "收起" : "展开" }}
                        </text>
                    </view>
                </template>
                <view class="sar-safe"></view>
            </scroll-view>
        </view>
    </tig-popup>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { getAllRegionTree } from "@/api/page";

const REGION_TREE_CACHE_KEY = "region_tree_cache";
const fetchRegionTree = async () => {
    try {
        const cached = uni.getStorageSync(REGION_TREE_CACHE_KEY);
        if (cached && cached.time && Array.isArray(cached.data) && cached.data.length && Date.now() - cached.time < 86400000) return cached.data;
    } catch {}
    try {
        uni.removeStorageSync(REGION_TREE_CACHE_KEY);
    } catch {}
    const tree = (await getAllRegionTree({})) || [];
    try {
        uni.setStorageSync(REGION_TREE_CACHE_KEY, { time: Date.now(), data: tree });
    } catch {}
    return tree;
};

const props = withDefaults(
    defineProps<{ show?: boolean; modelPaths?: any[]; modelNames?: any[]; disabledLastIds?: any[] }>(),
    { show: false, modelPaths: () => [], modelNames: () => [], disabledLastIds: () => [] }
);
const emit = defineEmits(["update:show", "confirm"]);
const showValue = computed({
    get: () => props.show,
    set: (value: boolean) => emit("update:show", value)
});
const regionTree = ref<any[]>([]);
const loading = ref(false);
const expandedIds = ref<any[]>([]);
const selectedMap = ref<Record<string, { path: any[]; name: string }>>({});
const regionIndex = new Map<any, { path: any[]; name: string }>();
const disabledSet = computed(() => new Set(props.disabledLastIds.map(Number)));
const buildIndex = (nodes: any[], parentPath: any[]) => {
    nodes.forEach((node) => {
        const path = [...parentPath, node.regionId];
        regionIndex.set(node.regionId, { path, name: node.regionName });
        if (node.children && node.children.length) buildIndex(node.children, path);
    });
};
const visibleRows = computed(() => {
    const rows: any[] = [];
    const walk = (nodes: any[], parentPath: any[], depth: number) => {
        nodes.forEach((node) => {
            const path = [...parentPath, node.regionId];
            const hasChildren = !(!node.children || !node.children.length);
            rows.push({ id: node.regionId, name: node.regionName, depth, path, hasChildren });
            if (hasChildren && expandedIds.value.includes(node.regionId)) walk(node.children, path, depth + 1);
        });
    };
    walk(regionTree.value, [], 0);
    return rows;
});
const isExpanded = (id: any) => expandedIds.value.includes(id);
const selectedList = computed(() => Object.values(selectedMap.value));
const hasSelectedAncestor = (path: any[]) => selectedList.value.some((item) => item.path.length < path.length && item.path.every((id, index) => path[index] === id));
const isChecked = (row: any) => !!selectedMap.value[row.id];
const isDisabled = (row: any) => disabledSet.value.has(Number(row.id)) || hasSelectedAncestor(row.path);
const toggleCheck = (row: any) => {
    if (disabledSet.value.has(Number(row.id)) || hasSelectedAncestor(row.path)) return;
    if (selectedMap.value[row.id]) {
        delete selectedMap.value[row.id];
    } else {
        Object.keys(selectedMap.value).forEach((key) => {
            const item = selectedMap.value[Number(key)];
            if (item.path.length > row.path.length && row.path.every((id: any, index: number) => item.path[index] === id)) {
                delete selectedMap.value[Number(key)];
            }
        });
        selectedMap.value[row.id] = { path: [...row.path], name: row.name };
    }
};
const toggleExpand = (id: any) => {
    const index = expandedIds.value.indexOf(id);
    if (index > -1) expandedIds.value.splice(index, 1);
    else expandedIds.value.push(id);
};
const onConfirm = () => {
    emit("confirm", {
        areaRegions: selectedList.value.map((item) => item.path),
        areaRegionNames: selectedList.value.map((item) => item.name)
    });
    showValue.value = false;
};

watch(
    () => props.show,
    async (value) => {
        if (!value) return;
        if (!regionTree.value.length) {
            loading.value = true;
            try {
                const tree = await fetchRegionTree();
                regionTree.value = tree || [];
                regionIndex.clear();
                buildIndex(regionTree.value, []);
            } catch (err: any) {
                uni.showToast({ title: err?.message || "地区加载失败", icon: "none" });
            } finally {
                loading.value = false;
            }
        }
        const next: Record<string, { path: any[]; name: string }> = {};
        (props.modelPaths || []).forEach((path, index) => {
            if (!path || !path.length) return;
            const lastId = path[path.length - 1];
            const found = regionIndex.get(lastId);
            next[lastId] = found ? { path: [...found.path], name: found.name } : { path: [...path], name: props.modelNames?.[index] || "" };
        });
        selectedMap.value = next;
    }
);
</script>

<style scoped>
.sar {
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
}
.sar-head {
    display:flex;
    align-items:center;
    justify-content:space-between;
    height:96rpx;
    padding:0 32rpx;
    border-bottom:1rpx solid #f2f3f5;
}
.sar-cancel {
    font-size:28rpx;
    color:#86909c;
}
.sar-title {
    font-size:32rpx;
    font-weight:600;
    color:#1d2129;
}
.sar-confirm {
    font-size:28rpx;
    color:var(--general);
}
.sar-selected {
    display:flex;
    padding:16rpx 32rpx;
    background-color:#f7f8fa;
    font-size:24rpx;
}
.sar-selected-label {
    flex-shrink:0;
    color:#86909c;
}
.sar-selected-text {
    flex:1;
    color:var(--general);
    word-break:break-all;
}
.sar-body {
    height:60vh;
}
.sar-row {
    display:flex;
    align-items:center;
    padding:26rpx 32rpx;
    border-bottom:1rpx solid #f7f8fa;
}
.sar-row.deep {
    background-color:#fafbfc;
}
.sar-check {
    flex-shrink:0;
    width:36rpx;
    height:36rpx;
    margin-right:20rpx;
    border:2rpx solid #c9cdd4;
    border-radius:50%;
    box-sizing:border-box;
}
.sar-check.on {
    border-color:var(--general);
    background-color:var(--general);
    position:relative;
}
.sar-check.on:after {
    content:"";
    position:absolute;
    left:11rpx;
    top:5rpx;
    width:8rpx;
    height:16rpx;
    border:solid #fff;
    border-width:0 3rpx 3rpx 0;
    transform:rotate(45deg);
}
.sar-check.disabled {
    border-color:#e5e6eb;
    background-color:#f2f3f5;
}
.sar-name {
    flex:1;
    font-size:28rpx;
    color:#1d2129;
}
.sar-name.disabled {
    color:#c9cdd4;
}
.sar-expand {
    flex-shrink:0;
    padding-left:16rpx;
    font-size:24rpx;
    color:#86909c;
}
.sar-expand.open {
    color:var(--general);
}
.sar-tip {
    padding:40rpx;
    text-align:center;
    font-size:26rpx;
    color:#9a9a9a;
}
.sar-tip.sm {
    padding:24rpx;
    font-size:24rpx;
}
.sar-safe {
    height:calc(20rpx + var(--safe-bottom, 0px));
}
</style>
