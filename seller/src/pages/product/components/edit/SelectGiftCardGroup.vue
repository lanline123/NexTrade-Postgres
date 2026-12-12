<template>
    <view class="select-gift-card">
        <view :class="['sg-trigger', { disabled }]" @click.stop="open">
            <text v-if="selectedLabel" class="sg-value">{{ selectedLabel }}</text>
            <text v-else class="sg-placeholder">请选择礼品卡</text>
            <text v-if="!disabled" class="sg-arrow iconfont icon-xiangyou"></text>
        </view>
        <tig-popup v-model:show="visible" position="bottom" round="24rpx" :show-close="false" @close="onPopupClose">
            <view class="sg-popup">
                <view class="sg-head">
                    <text class="sg-cancel" @click="visible = false">取消</text>
                    <text class="sg-title">选择礼品卡</text>
                    <text class="sg-refresh" @click="loadList">刷新</text>
                </view>
                <scroll-view class="sg-list" scroll-y>
                    <view v-if="loading" class="sg-empty">加载中...</view>
                    <template v-else>
                        <view
                            v-for="item in list"
                            :key="item.cardGroupsId"
                            :class="['sg-option', { active: Number(item.cardGroupsId) === Number(modelValue) }]"
                            @click="selectItem(item)"
                        >
                            <text class="sg-option-name">{{ item.cardGroupName }}</text>
                            <text v-if="Number(item.cardGroupsId) === Number(modelValue)" class="sg-check iconfont icon-dagou"></text>
                        </view>
                        <view v-if="!list.length" class="sg-empty">暂无礼品卡，请先到后台创建</view>
                    </template>
                    <view class="sg-safe"></view>
                </scroll-view>
            </view>
        </tig-popup>
    </view>
</template>

<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch } from "vue";
import { getGiftCardGroupDetail, getGiftCardGroups } from "@/utils/specBridge";

const props = withDefaults(defineProps<{ modelValue?: number | string; cardType?: number; disabled?: boolean }>(), {
    modelValue: "",
    cardType: 1,
    disabled: false
});
const emit = defineEmits(["update:modelValue", "change"]);

const list = ref<any[]>([]);
const loading = ref(false);
const visible = ref(false);
const selectedId = computed(() => {
    const id = Number(props.modelValue);
    return Number.isFinite(id) && id > 0 ? id : 0;
});
const selectedLabel = computed(() => {
    if (!selectedId.value) return "";
    return list.value.find((item) => Number(item.cardGroupsId) === selectedId.value)?.cardGroupName || "";
});

const ensureSelected = async () => {
    const id = selectedId.value;
    if (!id || list.value.some((item) => Number(item.cardGroupsId) === id)) return;
    try {
        const detail: any = await getGiftCardGroupDetail({ cardGroupsId: id });
        const item = { cardGroupsId: id, cardGroupName: detail?.cardGroupName || "" };
        if (!item.cardGroupName) return;
        if (!list.value.some((entry) => Number(entry.cardGroupsId) === id)) list.value.unshift(item);
    } catch {}
};
const loadList = async () => {
    loading.value = true;
    try {
        const params: Record<string, any> = { cardType: props.cardType };
        if (selectedId.value) params.giftCardGroupsId = selectedId.value;
        list.value = (await getGiftCardGroups(params)) || [];
        await ensureSelected();
    } catch (error: any) {
        uni.showToast({ title: error?.message || "礼品卡加载失败", icon: "none" });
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
    if (!list.value.length) await loadList();
};
const selectItem = (item: any) => {
    emit("update:modelValue", item.cardGroupsId);
    emit("change", item);
    visible.value = false;
};

watch(
    () => props.cardType,
    () => {
        list.value = [];
        loadList();
    }
);
watch(selectedId, (id) => {
    if (id) ensureSelected();
});
loadList();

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
.sg-trigger {
    display:flex;
    align-items:center;
    justify-content:flex-end;
    flex:1;
    min-width:0;
}
.sg-trigger.disabled .sg-value {
    color:#c0c4cc;
}
.sg-value {
    font-size:28rpx;
    color:#1d2129;
}
.sg-placeholder {
    font-size:28rpx;
    color:#b5b8bd;
}
.sg-arrow {
    flex-shrink:0;
    margin-left:8rpx;
    font-size:26rpx;
    color:#c9cdd4;
}
.sg-popup {
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
}
.sg-head {
    display:flex;
    align-items:center;
    justify-content:space-between;
    height:96rpx;
    padding:0 32rpx;
}
.sg-cancel {
    font-size:28rpx;
    color:#86909c;
}
.sg-title {
    font-size:32rpx;
    font-weight:600;
    color:#1d2129;
}
.sg-refresh {
    font-size:28rpx;
    color:var(--general);
}
.sg-list {
    max-height:56vh;
}
.sg-option {
    display:flex;
    align-items:center;
    justify-content:space-between;
    padding:28rpx 32rpx;
    border-bottom:1rpx solid #f7f8fa;
}
.sg-option.active .sg-option-name {
    color:var(--general);
}
.sg-option-name {
    font-size:28rpx;
    color:#1d2129;
}
.sg-check {
    font-size:28rpx;
    color:var(--general);
}
.sg-empty {
    padding:60rpx 32rpx;
    text-align:center;
    font-size:26rpx;
    color:#9a9a9a;
}
.sg-safe {
    height:calc(20rpx + var(--safe-bottom, 0px));
}
</style>
