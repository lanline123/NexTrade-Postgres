<template>
    <view class="select-ecard">
        <view :class="['se-trigger', { disabled }]" @click.stop="open">
            <text v-if="selectedLabel" class="se-value">{{ selectedLabel }}</text>
            <text v-else class="se-placeholder">请选择电子卡券组</text>
            <text v-if="!disabled" class="se-arrow iconfont icon-xiangyou"></text>
        </view>
        <tig-popup v-model:show="visible" position="bottom" round="24rpx" :show-close="false" @close="onPopupClose">
            <view class="se-popup">
                <view class="se-head">
                    <text class="se-cancel" @click="visible = false">取消</text>
                    <text class="se-title">选择电子卡券组</text>
                    <text class="se-placeholder2"></text>
                </view>
                <scroll-view class="se-list" scroll-y>
                    <view
                        v-for="item in options"
                        :key="item.groupId"
                        :class="['se-option', { active: Number(item.groupId) === Number(modelValue) }]"
                        @click="selectItem(item)"
                    >
                        <text class="se-option-name">{{ item.groupName }}</text>
                        <text v-if="Number(item.groupId) === Number(modelValue)" class="se-check iconfont icon-dagou"></text>
                    </view>
                    <view v-if="!options.length" class="se-empty">暂无电子卡券组，请先到后台创建</view>
                    <view class="se-safe"></view>
                </scroll-view>
            </view>
        </tig-popup>
    </view>
</template>

<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch } from "vue";

const props = withDefaults(defineProps<{ modelValue?: number | string; options?: any[]; disabled?: boolean }>(), {
    modelValue: "",
    options: () => [],
    disabled: false
});
const emit = defineEmits(["update:modelValue", "change"]);

const visible = ref(false);
const selectedLabel = computed(() => {
    if (!props.modelValue) return "";
    return props.options.find((item) => Number(item.groupId) === Number(props.modelValue))?.groupName || "";
});
let closedAt = 0;
const onPopupClose = () => {
    closedAt = Date.now();
};
const open = () => {
    if (!props.disabled && Date.now() - closedAt >= 400) visible.value = true;
};
const selectItem = (item: any) => {
    emit("update:modelValue", item.groupId);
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
.se-trigger {
    display:flex;
    align-items:center;
    justify-content:flex-end;
    flex:1;
    min-width:0;
}
.se-trigger.disabled .se-value {
    color:#c0c4cc;
}
.se-value {
    font-size:28rpx;
    color:#1d2129;
}
.se-placeholder {
    font-size:28rpx;
    color:#b5b8bd;
}
.se-arrow {
    flex-shrink:0;
    margin-left:8rpx;
    font-size:26rpx;
    color:#c9cdd4;
}
.se-popup {
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
}
.se-head {
    display:flex;
    align-items:center;
    justify-content:space-between;
    height:96rpx;
    padding:0 32rpx;
}
.se-cancel {
    font-size:28rpx;
    color:#86909c;
}
.se-title {
    font-size:32rpx;
    font-weight:600;
    color:#1d2129;
}
.se-placeholder2 {
    width:64rpx;
}
.se-list {
    max-height:56vh;
}
.se-option {
    display:flex;
    align-items:center;
    justify-content:space-between;
    padding:28rpx 32rpx;
    border-bottom:1rpx solid #f7f8fa;
}
.se-option.active .se-option-name {
    color:var(--general);
}
.se-option-name {
    font-size:28rpx;
    color:#1d2129;
}
.se-check {
    font-size:28rpx;
    color:var(--general);
}
.se-empty {
    padding:60rpx 32rpx;
    text-align:center;
    font-size:26rpx;
    color:#9a9a9a;
}
.se-safe {
    height:calc(20rpx + var(--safe-bottom, 0px));
}
</style>
