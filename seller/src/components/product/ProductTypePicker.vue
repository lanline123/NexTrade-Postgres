<template>
    <tig-popup :show="visible" position="bottom" round="24rpx" :show-close="false" :z-index="zIndex" @update:show="visible = $event">
        <view class="type-picker">
            <view class="tp-header">
                <text class="tp-title">选择商品类型</text>
                <text class="tp-close iconfont icon-guanbi" @click="visible = false"></text>
            </view>
            <scroll-view class="tp-list" scroll-y>
                <view v-for="item in types" :key="item.type" class="tp-item" @click="onSelect(item.type)">
                    <image class="tp-icon" :src="item.image" mode="aspectFit"></image>
                    <view class="tp-info">
                        <text class="tp-name">{{ item.title }}</text>
                        <text class="tp-desc">{{ item.desc }}</text>
                    </view>
                    <text class="tp-arrow iconfont icon-xiangyou"></text>
                </view>
                <view class="tp-safe"></view>
            </scroll-view>
        </view>
    </tig-popup>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { staticResource } from "@/utils/index";

const props = withDefaults(defineProps<{ show?: boolean; zIndex?: number }>(), { show: false, zIndex: 1005 });
const emit = defineEmits(["update:show", "confirm"]);

const visible = computed({
    get: () => props.show,
    set: (value: boolean) => emit("update:show", value)
});

const types = computed(() => {
    const list = [
        { type: 1, title: "普通商品", desc: "物流配送", image: staticResource("product/default.png") },
        { type: 3, title: "卡密商品", desc: "无需物流", image: staticResource("product/card-code.png") },
        { type: 2, title: "虚拟商品", desc: "无需物流", image: staticResource("product/virtual.png") },
        { type: 4, title: "付费内容", desc: "无需物流", image: staticResource("product/paid-content.png") }
    ];
    list.push(
        { type: 7, title: "实体礼品卡", desc: "快递发货实物卡片", image: staticResource("product/physical-card.png") },
        { type: 8, title: "电子礼品卡", desc: "虚拟卡号，无实体卡片", image: staticResource("product/electronic-card.png") }
    );
    return list;
});

const onSelect = (type: number) => {
    visible.value = false;
    emit("confirm", type);
};
</script>

<style scoped>
.type-picker {
    background-color:#fff;
    border-radius:24rpx 24rpx 0 0;
}
.tp-header {
    position:relative;
    display:flex;
    align-items:center;
    justify-content:center;
    height:110rpx;
}
.tp-title {
    font-size:34rpx;
    font-weight:600;
    color:#1d2129;
}
.tp-close {
    position:absolute;
    right:30rpx;
    top:50%;
    transform:translateY(-50%);
    padding:8rpx;
    font-size:34rpx;
    color:#86909c;
}
.tp-list {
    max-height:70vh;
}
.tp-item {
    display:flex;
    align-items:center;
    padding:22rpx 32rpx;
}
.tp-item:active {
    background-color:#f7f8fa;
}
.tp-icon {
    flex-shrink:0;
    width:88rpx;
    height:88rpx;
    border-radius:20rpx;
}
.tp-info {
    flex:1;
    min-width:0;
    margin-left:24rpx;
    display:flex;
    flex-direction:column;
}
.tp-name {
    font-size:30rpx;
    font-weight:600;
    color:#1d2129;
}
.tp-desc {
    margin-top:8rpx;
    font-size:24rpx;
    color:#9a9a9a;
}
.tp-arrow {
    flex-shrink:0;
    margin-left:16rpx;
    font-size:28rpx;
    color:#c9cdd4;
}
.tp-safe {
    height:calc(20rpx + var(--safe-bottom, 0px));
}
</style>
