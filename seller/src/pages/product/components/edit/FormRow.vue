<template>
    <view :class="['form-row', { column, 'no-border': noBorder }]" @click="onClick">
        <view :class="['fr-label-box', { 'fr-label-top': column }]">
            <text v-if="required" class="fr-required">*</text>
            <text class="fr-label">{{ label }}</text>
            <slot name="labelExtra"></slot>
        </view>
        <view :class="['fr-content', { 'fr-content-column': column }]">
            <slot></slot>
            <text v-if="arrow" class="fr-arrow iconfont icon-xiangyou"></text>
        </view>
    </view>
</template>

<script setup lang="ts">
import { provide, ref } from "vue";

const props = withDefaults(
    defineProps<{ label?: string; required?: boolean; arrow?: boolean; column?: boolean; noBorder?: boolean; noActivate?: boolean }>(),
    { label: "", required: false, arrow: false, column: false, noBorder: false, noActivate: false }
);
const emit = defineEmits(["click"]);

const activators = ref<Function[]>([]);
const openCount = ref(0);
provide("formRowActivate", {
    register: (fn: Function) => {
        activators.value.push(fn);
        return () => {
            const index = activators.value.indexOf(fn);
            if (index >= 0) activators.value.splice(index, 1);
        };
    },
    setOpen: (open: boolean) => {
        openCount.value += open ? 1 : -1;
        if (openCount.value < 0) openCount.value = 0;
    }
});

const onClick = () => {
    if (!props.column && !props.noActivate && !openCount.value && activators.value.length) activators.value[0]();
    emit("click");
};
</script>

<style scoped>
.form-row {
    display:flex;
    align-items:center;
    min-height:96rpx;
    padding:20rpx 0;
    border-bottom:1rpx solid #f2f3f5;
}
.form-row.no-border {
    border-bottom:none;
}
.form-row.column {
    flex-direction:column;
    align-items:stretch;
}
.fr-label-box {
    flex-shrink:0;
    display:flex;
    align-items:center;
    width:180rpx;
    font-size:28rpx;
    color:#1d2129;
}
.fr-label-box.fr-label-top {
    width:auto;
    margin-bottom:16rpx;
}
.fr-required {
    margin-right:4rpx;
    color:#f5222d;
    font-size:28rpx;
    line-height:1;
}
.fr-label {
    font-size:28rpx;
    color:#1d2129;
}
.fr-content {
    flex:1;
    min-width:0;
    display:flex;
    align-items:center;
    justify-content:flex-end;
    font-size:28rpx;
    color:#1d2129;
}
.fr-content.fr-content-column {
    flex-direction:column;
    align-items:stretch;
    justify-content:flex-start;
    width:100%;
}
.fr-arrow {
    flex-shrink:0;
    margin-left:8rpx;
    font-size:26rpx;
    color:#c9cdd4;
}
</style>
