<template>
    <view class="tig-select-shipping-tpl">
        <view :class="['tst-trigger', { disabled }]" @click.stop="open">
            <text v-if="selectedLabel" class="tst-value">{{ selectedLabel }}</text>
            <text v-else class="tst-placeholder">{{ placeholder }}</text>
            <text v-if="!disabled" class="tst-arrow iconfont icon-xiangyou"></text>
        </view>
        <tig-popup v-model:show="visible" position="bottom" round="24rpx" :show-close="false" @close="onPopupClose">
            <view class="tst-popup">
                <view class="tst-head">
                    <text class="tst-cancel" @click="visible = false">取消</text>
                    <text class="tst-title">选择运费模板</text>
                    <text class="tst-refresh" @click="loadList">刷新</text>
                </view>
                <scroll-view class="tst-list" scroll-y>
                    <view v-if="loading" class="tst-empty">加载中...</view>
                    <template v-else>
                        <view
                            v-for="item in list"
                            :key="item.shippingTplId"
                            :class="['tst-option', { active: Number(item.shippingTplId) === Number(modelValue) }]"
                            @click="selectItem(item)"
                        >
                            <text class="tst-option-name">{{ item.shippingTplName }}</text>
                            <text v-if="item.isDefault === 1" class="tst-default">默认</text>
                            <text v-if="Number(item.shippingTplId) === Number(modelValue)" class="tst-check iconfont icon-dagou"></text>
                        </view>
                        <view v-if="!list.length" class="tst-empty">暂无运费模板，请先到后台创建</view>
                    </template>
                    <view class="tst-safe"></view>
                </scroll-view>
            </view>
        </tig-popup>
    </view>
</template>

<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch } from "vue";
import { getProductShippingTplList } from "@/utils/specBridge";

const props = withDefaults(
    defineProps<{ modelValue?: number | string; options?: any[]; placeholder?: string; disabled?: boolean }>(),
    { modelValue: "", options: () => [], placeholder: "请选择运费模板", disabled: false }
);
const emit = defineEmits(["update:modelValue", "change"]);

const list = ref<any[]>([...(props.options || [])]);
const loading = ref(false);
const visible = ref(false);
watch(
    () => props.options,
    (options) => {
        if (options?.length) list.value = [...options];
    }
);
const selectedLabel = computed(() => {
    if (!props.modelValue) return "";
    return list.value.find((item) => Number(item.shippingTplId) === Number(props.modelValue))?.shippingTplName || "";
});
const loadList = async () => {
    loading.value = true;
    try {
        list.value = (await getProductShippingTplList()) || [];
    } catch (error: any) {
        uni.showToast({ title: error?.message || "运费模板加载失败", icon: "none" });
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
    emit("update:modelValue", item.shippingTplId);
    emit("change", item);
    visible.value = false;
};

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
.tst-trigger {
    display:flex;
    align-items:center;
    justify-content:flex-end;
    flex:1;
    min-width:0;
}
.tst-trigger.disabled .tst-value, .tst-trigger.disabled .tst-placeholder {
    color:#c0c4cc;
}
.tst-value {
    font-size:28rpx;
    color:#1d2129;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.tst-placeholder {
    font-size:28rpx;
    color:#b5b8bd;
}
.tst-arrow {
    flex-shrink:0;
    margin-left:8rpx;
    font-size:26rpx;
    color:#c9cdd4;
}
.tst-popup {
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
}
.tst-head {
    display:flex;
    align-items:center;
    justify-content:space-between;
    height:96rpx;
    padding:0 32rpx;
}
.tst-cancel {
    font-size:28rpx;
    color:#86909c;
}
.tst-title {
    font-size:32rpx;
    font-weight:600;
    color:#1d2129;
}
.tst-refresh {
    font-size:28rpx;
    color:var(--general);
}
.tst-list {
    max-height:56vh;
}
.tst-option {
    display:flex;
    align-items:center;
    padding:28rpx 32rpx;
    border-bottom:1rpx solid #f7f8fa;
}
.tst-option.active .tst-option-name {
    color:var(--general);
}
.tst-option-name {
    flex:1;
    font-size:28rpx;
    color:#1d2129;
}
.tst-default {
    margin:0 16rpx;
    padding:2rpx 12rpx;
    font-size:22rpx;
    color:var(--general);
    background-color:var(--tag-bg);
    border-radius:6rpx;
}
.tst-check {
    font-size:28rpx;
    color:var(--general);
}
.tst-empty {
    padding:60rpx 32rpx;
    text-align:center;
    font-size:26rpx;
    color:#9a9a9a;
}
.tst-safe {
    height:calc(20rpx + var(--safe-bottom, 0px));
}
</style>
