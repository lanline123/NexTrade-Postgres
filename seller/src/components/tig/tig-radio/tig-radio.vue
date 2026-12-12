<template>
    <view :class="['tig-radio', type]">
        <view
            v-for="(option, index) in options"
            :key="index"
            :class="['tig-radio__item', { active: option.value === modelValue, disabled: disabled || option.disabled }]"
            @click="onSelect(option)"
        >
            <view v-if="type === 'dot'" class="tig-radio__dot"></view>
            <text class="tig-radio__label">{{ option.label }}</text>
        </view>
    </view>
</template>

<script setup lang="ts">
const props = withDefaults(
    defineProps<{
        modelValue?: string | number | boolean;
        options?: { label: string; value: any; disabled?: boolean }[];
        type?: string;
        disabled?: boolean;
    }>(),
    { modelValue: "", options: () => [], type: "dot", disabled: false }
);
const emit = defineEmits(["update:modelValue", "change"]);
const onSelect = (option: any) => {
    if (props.disabled || option.disabled || option.value === props.modelValue) return;
    emit("update:modelValue", option.value);
    emit("change", option.value);
};
</script>

<style scoped>
.tig-radio {
    display:flex;
    align-items:center;
}
.tig-radio.dot {
    gap:48rpx;
}
.tig-radio.dot .tig-radio__item {
    display:flex;
    align-items:center;
    font-size:28rpx;
    color:#333;
}
.tig-radio.dot .tig-radio__dot {
    position:relative;
    flex-shrink:0;
    width:32rpx;
    height:32rpx;
    margin-right:10rpx;
    border:2rpx solid #ccd0d6;
    border-radius:50%;
    box-sizing:border-box;
}
.tig-radio.dot .tig-radio__item.active .tig-radio__dot {
    border-color:var(--general);
}
.tig-radio.dot .tig-radio__item.active .tig-radio__dot:after {
    content:"";
    position:absolute;
    left:50%;
    top:50%;
    transform:translate(-50%,-50%);
    width:16rpx;
    height:16rpx;
    border-radius:50%;
    background-color:var(--general);
}
.tig-radio.button {
    gap:16rpx;
}
.tig-radio.button .tig-radio__item {
    padding:10rpx 28rpx;
    font-size:26rpx;
    color:#333;
    background-color:#f2f3f5;
    border:1rpx solid transparent;
    border-radius:8rpx;
}
.tig-radio.button .tig-radio__item.active {
    color:var(--general);
    background-color:var(--tag-bg);
}
.tig-radio .tig-radio__item.disabled {
    opacity:.5;
}
</style>
