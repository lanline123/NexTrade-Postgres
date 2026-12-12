<template>
    <view class="picker_body">
        <view class="list">
            <view v-for="emoji in emojiList" :key="emoji.id" class="item" @click="emit('insertEmoji', emoji.name)">
                <image class="emoji-img" :src="`https://oss.tigshop.com/official/emoji/${emoji.id}.png`" mode="aspectFit"></image>
            </view>
        </view>
    </view>
</template>

<script setup lang="ts">
import { emojiList } from "@/utils/emoji";

const emit = defineEmits(["insertEmoji"]);
</script>

<style scoped>
.picker_body {
    width:100%;
    box-sizing:border-box;
}
.list {
    display:flex;
    flex-wrap:wrap;
    padding:0 12rpx 24rpx;
    box-sizing:border-box;
}
.item {
    width:12.5%;
    height:72rpx;
    display:flex;
    align-items:center;
    justify-content:center;
    box-sizing:border-box;
}
.emoji-img {
    width:56rpx;
    height:56rpx;
}
</style>
