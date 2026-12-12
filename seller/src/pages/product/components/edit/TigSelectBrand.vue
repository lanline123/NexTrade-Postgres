<template>
    <view class="tig-select-brand">
        <view :class="['tsb-trigger', { disabled }]" @click.stop="open">
            <text v-if="selectedLabel" class="tsb-value">{{ selectedLabel }}</text>
            <text v-else class="tsb-placeholder">{{ placeholder }}</text>
            <text v-if="!disabled" class="tsb-arrow iconfont icon-xiangyou"></text>
        </view>
        <tig-popup v-model:show="visible" position="bottom" round="24rpx" :show-close="false" @close="onPopupClose">
            <view class="tsb-popup">
                <view class="tsb-head">
                    <text class="tsb-cancel" @click="visible = false">取消</text>
                    <text class="tsb-title">选择品牌</text>
                    <text class="tsb-head-spacer"></text>
                </view>
                <view class="tsb-search">
                    <text class="tsb-search-icon iconfont icon-sousuo"></text>
                    <input
                        v-model="searchKeyword"
                        class="tsb-search-input"
                        type="text"
                        placeholder="搜索品牌名称"
                        confirm-type="search"
                    />
                </view>
                <scroll-view class="tsb-list" scroll-y>
                    <view v-if="loading" class="tsb-empty">加载中...</view>
                    <template v-else>
                        <view
                            v-for="item in filteredList"
                            :key="item.brandId"
                            :class="['tsb-option', { active: Number(item.brandId) === Number(modelValue) }]"
                            @click="selectBrand(item)"
                        >
                            <text class="tsb-option-name">{{ item.brandName }}</text>
                            <text v-if="Number(item.brandId) === Number(modelValue)" class="tsb-check iconfont icon-dagou"></text>
                        </view>
                        <view v-if="!filteredList.length" class="tsb-empty">无匹配品牌</view>
                    </template>
                    <view class="tsb-safe"></view>
                </scroll-view>
            </view>
        </tig-popup>
    </view>
</template>

<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch } from "vue";
import { searchBrand } from "@/utils/specBridge";

const props = withDefaults(defineProps<{ modelValue?: number | string; placeholder?: string; disabled?: boolean }>(), {
    modelValue: "",
    placeholder: "请选择品牌",
    disabled: false
});
const emit = defineEmits(["update:modelValue", "change"]);

const list = ref<any[]>([]);
const loading = ref(false);
const visible = ref(false);
const searchKeyword = ref("");
const filteredList = computed(() => {
    const word = searchKeyword.value.trim().toLowerCase();
    return word ? list.value.filter((item) => (item.brandName || "").toLowerCase().includes(word)) : list.value;
});
const selectedLabel = computed(() => {
    if (!props.modelValue) return "";
    return list.value.find((item) => Number(item.brandId) === Number(props.modelValue))?.brandName || "";
});

const loadList = async () => {
    if (list.value.length) return;
    loading.value = true;
    try {
        const result: any = await searchBrand();
        list.value = result?.brandList || [];
    } catch (error: any) {
        uni.showToast({ title: error?.message || "品牌加载失败", icon: "none" });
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
    await loadList();
};
const selectBrand = (item: any) => {
    emit("update:modelValue", item.brandId);
    emit("change", item);
    visible.value = false;
};

onMounted(loadList);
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
.tsb-trigger {
    display:flex;
    align-items:center;
    justify-content:flex-end;
    flex:1;
    min-width:0;
}
.tsb-trigger.disabled .tsb-value {
    color:#c0c4cc;
}
.tsb-value {
    font-size:28rpx;
    color:#1d2129;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.tsb-placeholder {
    font-size:28rpx;
    color:#b5b8bd;
}
.tsb-arrow {
    flex-shrink:0;
    margin-left:8rpx;
    font-size:26rpx;
    color:#c9cdd4;
}
.tsb-popup {
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
}
.tsb-head {
    display:flex;
    align-items:center;
    justify-content:space-between;
    height:96rpx;
    padding:0 32rpx;
}
.tsb-cancel {
    min-width:56rpx;
    font-size:28rpx;
    color:#86909c;
}
.tsb-head-spacer {
    min-width:56rpx;
}
.tsb-title {
    font-size:32rpx;
    font-weight:600;
    color:#1d2129;
}
.tsb-search {
    display:flex;
    align-items:center;
    margin:8rpx 32rpx 16rpx;
    padding:14rpx 24rpx;
    background-color:#f2f3f5;
    border-radius:32rpx;
}
.tsb-search-icon {
    font-size:30rpx;
    color:#9a9a9a;
}
.tsb-search-input {
    flex:1;
    margin-left:12rpx;
    font-size:28rpx;
    color:#1d2129;
}
.tsb-list {
    max-height:56vh;
}
.tsb-option {
    display:flex;
    align-items:center;
    justify-content:space-between;
    padding:28rpx 32rpx;
    border-bottom:1rpx solid #f7f8fa;
}
.tsb-option.active .tsb-option-name {
    color:var(--general);
}
.tsb-option-name {
    font-size:28rpx;
    color:#1d2129;
}
.tsb-check {
    font-size:28rpx;
    color:var(--general);
}
.tsb-empty {
    padding:60rpx 0;
    text-align:center;
    font-size:26rpx;
    color:#9a9a9a;
}
.tsb-safe {
    height:calc(20rpx + var(--safe-bottom, 0px));
}
</style>
