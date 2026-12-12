<template>
    <view class="aftersale-view">
        <view class="sticky-header" :style="{ top: `${navbarHeight}px` }">
            <view class="filter-bar">
                <view :class="['filter-item', { active: typeFilterShow }]" @click="toggleTypeFilter">
                    <text>{{ typeFilterLabel }}</text>
                    <image class="filter-arrow" :src="typeFilterShow ? ascIcon : descIcon" mode="aspectFit"></image>
                </view>
                <view :class="['filter-item', { active: statusFilterShow }]" @click="toggleStatusFilter">
                    <text>{{ statusFilterLabel }}</text>
                    <image class="filter-arrow" :src="statusFilterShow ? ascIcon : descIcon" mode="aspectFit"></image>
                </view>
                <view v-if="keyword" class="search-chip" @click.stop="clearKeyword">
                    <text class="search-chip-text">{{ keyword }}</text>
                    <text class="iconfont icon-guanbi search-chip-close"></text>
                </view>
            </view>
            <AftersaleSingleFilter v-model="typeFilterShow" title="申请类型" :options="typeOptions" :value="aftersaleType" @confirm="onTypeConfirm" @reset="onTypeReset"></AftersaleSingleFilter>
            <AftersaleSingleFilter v-model="statusFilterShow" title="退换状态" :options="statusOptions" :value="status" @confirm="onStatusConfirm" @reset="onStatusReset"></AftersaleSingleFilter>
        </view>
        <view class="aftersale-list">
            <view v-if="isLoading && cards.length === 0" class="first-loading">
                <image class="first-loading-icon" :src="loadingIcon" mode="aspectFit"></image>
            </view>
            <AftersaleCard v-for="card in cards" :key="card.aftersaleId" :info="card" @action="onCardAction"></AftersaleCard>
            <empty-box v-if="!isLoading && cards.length === 0" text="暂无售后" :icon="staticResource('common/empty.png')" background="transparent"></empty-box>
            <loading-box :model-value="isLoadMore" :page="cards.length ? 2 : 1" :length="cards.length"></loading-box>
        </view>
    </view>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import AftersaleCard from "./AftersaleCard.vue";
import AftersaleSingleFilter from "./AftersaleSingleFilter.vue";
import { getAftersalesApplyType, getAftersalesList, getAftersalesReturnGoodsStatus } from "@/api/aftersales";
import { useList } from "@/hooks/useList";
import { navigate, staticResource } from "@/utils/index";

const props = defineProps<{ keyword?: string; navbarHeight?: number }>();
const emit = defineEmits(["clearKeyword"]);

const ascIcon = staticResource("order/asc.svg");
const descIcon = staticResource("order/desc.svg");
const loadingIcon = staticResource("common/loading.gif");
const aftersaleType = ref<any>("");
const status = ref<any>("");
const typeFilterShow = ref(false);
const statusFilterShow = ref(false);
const typeOptions = ref<any[]>([]);
const statusOptions = ref<any[]>([]);
const typeFilterLabel = computed(() => {
    const option = typeOptions.value.find((item) => String(item.value) === String(aftersaleType.value));
    return option ? option.label : "申请类型";
});
const statusFilterLabel = computed(() => {
    const option = statusOptions.value.find((item) => String(item.value) === String(status.value));
    return option ? option.label : "退换状态";
});
const toggleTypeFilter = () => {
    statusFilterShow.value = false;
    typeFilterShow.value = !typeFilterShow.value;
};
const toggleStatusFilter = () => {
    typeFilterShow.value = false;
    statusFilterShow.value = !statusFilterShow.value;
};
const onTypeConfirm = (payload: any) => {
    aftersaleType.value = payload.value;
    refresh();
};
const onTypeReset = () => {
    aftersaleType.value = "";
    refresh();
};
const onStatusConfirm = (payload: any) => {
    status.value = payload.value;
    refresh();
};
const onStatusReset = () => {
    status.value = "";
    refresh();
};
const clearKeyword = () => {
    emit("clearKeyword");
};
const buildParams = () => {
    const params: Record<string, any> = { sortField: "", sortOrder: "" };
    if (aftersaleType.value !== "") params.aftersaleType = aftersaleType.value;
    if (status.value !== "") params.status = status.value;
    return params;
};
const { data, getList, isLoading, isLoadMore, resetState, total } = useList(getAftersalesList, {
    immediate: true,
    needReachBottom: true,
    params: buildParams(),
    path: { dataKey: "records", totalKey: "total" }
});
const refresh = async () => {
    resetState();
    const keyword = (props.keyword || "").trim();
    const params = buildParams();
    if (keyword) {
        isLoading.value = true;
        try {
            const [byKeyword, bySn] = await Promise.all([
                getAftersalesList({ page: 1, size: 50, ...params, keyword }),
                getAftersalesList({ page: 1, size: 50, ...params, aftersalesSn: keyword })
            ]);
            const merged = (() => {
                const map = new Map();
                for (const records of [byKeyword?.records || [], bySn?.records || []]) {
                    for (const record of records) {
                        const key = record.aftersaleId ?? record.aftersalesSn;
                        if (key != null && key !== "" && !map.has(key)) map.set(key, record);
                    }
                }
                return Array.from(map.values());
            })();
            data.value = merged;
            total.value = merged.length > 0 ? 1 : 0;
        } catch {
            data.value = [];
            total.value = 0;
        } finally {
            isLoading.value = false;
        }
    } else {
        getList({ page: 1, size: 10, ...params });
    }
};
defineExpose({
    refresh,
    applyStatus: (value: any) => {
        status.value = value;
        refresh();
    }
});
const statusTypeOf = (value: number) => {
    switch (value) {
        case 0:
        default:
            return "warning";
        case 1:
        case 2:
        case 4:
        case 3:
            return "default";
        case 5:
            return "success";
    }
};
const actionsOf = (record: any) => {
    const statusValue = Number(record.status);
    return [3, 4, 6, 7].includes(statusValue)
        ? [{ label: "售后详情", value: "detail", type: "default" }]
        : [{ label: "处理退款", value: "handleRefund", type: "primary" }];
};
const cards = computed(() =>
    (data.value || []).map((record: any) => {
        const items = (record.aftersalesItems || []).map((item: any) => ({
            image: item.picThumb || "",
            title: item.productName || "",
            spec: item.skuValue || "",
            price: item.price ?? 0,
            count: item.number ?? item.quantity ?? 1
        }));
        const totalCount = items.reduce((sum: number, item: any) => sum + (Number(item.count) || 0), 0);
        const totalAmount = items.reduce((sum: number, item: any) => sum + Number(item.price || 0) * (Number(item.count) || 0), 0);
        return {
            aftersaleId: record.aftersaleId ?? record.aftersalesSn ?? "",
            aftersalesSn: record.aftersalesSn || "",
            customer: record.userName || "",
            customerAvatar: record.userAvatar,
            time: record.addTime || "",
            statusLabel: record.statusName || "",
            statusType: statusTypeOf(record.status),
            items,
            totalCount,
            totalAmount,
            actions: actionsOf(record)
        };
    })
);
const onCardAction = (payload: any) => {
    const id = payload.info.aftersaleId;
    if (id) {
        navigate({ url: "/pages/order/aftersale/index", param: { id } });
    } else {
        uni.showToast({ title: "售后单数据异常", icon: "none" });
    }
};
onMounted(() => {
    (async () => {
        try {
            const [applyType, returnGoodsStatus] = await Promise.all([getAftersalesApplyType(), getAftersalesReturnGoodsStatus()]);
            const typeMap = applyType || {};
            const statusMap = returnGoodsStatus || {};
            typeOptions.value = Object.keys(typeMap).map((key) => ({ value: key, label: typeMap[key] }));
            statusOptions.value = Object.keys(statusMap).map((key) => ({ value: key, label: statusMap[key] }));
        } catch {}
    })();
});
const anyFilterShow = computed(() => typeFilterShow.value || statusFilterShow.value);
const setBodyOverflow = (hidden: boolean) => {
    if (typeof document !== "undefined") document.body.style.overflow = hidden ? "hidden" : "";
};
watch(anyFilterShow, (value) => setBodyOverflow(value));
onUnmounted(() => setBodyOverflow(false));
</script>

<style scoped>
.aftersale-view {
    padding-top:80rpx;
}
.sticky-header {
    position:fixed;
    left:0;
    right:0;
    z-index:1000;
    background:#fff;
}
.filter-bar {
    position:relative;
    z-index:1001;
    background:#fff;
    display:flex;
    align-items:center;
    gap:40rpx;
    height:80rpx;
    padding:0 24rpx;
    box-sizing:border-box;
    font-size:26rpx;
    color:#333;
}
.filter-bar .filter-item {
    display:flex;
    align-items:center;
    gap:6rpx;
    flex-shrink:0;
}
.filter-bar .filter-item .filter-arrow {
    width:24rpx;
    height:24rpx;
    flex-shrink:0;
}
.filter-bar .filter-item.active {
    color:var(--general);
}
.filter-bar .filter-item.active uni-text {
    color:var(--general);
}
.filter-bar .search-chip {
    display:inline-flex;
    align-items:center;
    gap:8rpx;
    flex-shrink:1;
    min-width:0;
    max-width:320rpx;
    height:44rpx;
    padding:0 12rpx 0 16rpx;
    background:rgba(98,95,245,.08);
    border-radius:22rpx;
    font-size:22rpx;
    color:var(--general);
}
.filter-bar .search-chip .search-chip-text {
    max-width:220rpx;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.filter-bar .search-chip .search-chip-close {
    font-size:20rpx;
    color:var(--general);
    padding:4rpx;
}
.first-loading {
    display:flex;
    justify-content:center;
    align-items:center;
    padding:80rpx 0;
}
.first-loading .first-loading-icon {
    width:60rpx;
    height:60rpx;
}
</style>
