<template>
    <view class="aftersale-card-wrap">
        <view class="aftersale-card">
            <view class="card-header">
                <view class="apply-time">{{ info.time }} 申请</view>
                <view :class="['status-tag', `status-${info.statusType || 'warning'}`]">{{ info.statusLabel }}</view>
            </view>
            <view class="order-no-row">
                <text class="label">售后编号：</text>
                <text class="value">{{ info.aftersalesSn }}</text>
                <image class="copy-icon" :src="copyIcon" mode="aspectFit" @click="copySn"></image>
            </view>
            <view class="goods-list">
                <view v-for="(item, index) in visibleItems" :key="index" class="goods-item">
                    <image class="goods-image" :src="imageUrl(item.image)" mode="aspectFill"></image>
                    <view class="goods-info">
                        <view class="goods-title">{{ item.title }}</view>
                        <view v-if="item.spec" class="goods-spec">{{ item.spec }}</view>
                    </view>
                    <view class="goods-price">
                        <format-price :price-data="item.price" :font-style="goodsPriceStyle" :currency-style="goodsCurrencyStyle"></format-price>
                        <text class="count">×{{ item.count }}</text>
                    </view>
                </view>
                <view v-if="hasMoreItems" :class="['goods-expand', { expanded: expanded }]" @click="expanded = !expanded">
                    <text>{{ expanded ? "收起" : `展开剩余${info.items.length - collapseLimit}个商品` }}</text>
                    <image :class="['goods-expand-arrow', { rotate: expanded }]" :src="descIcon" mode="aspectFit"></image>
                </view>
            </view>
            <view class="footer-row">
                <view class="summary">
                    共
                    <text class="num">{{ info.totalCount }}</text>
                    件 实收：
                    <format-price :price-data="info.totalAmount" :font-style="totalPriceStyle" :currency-style="totalCurrencyStyle"></format-price>
                </view>
                <view class="actions">
                    <tig-button2
                        v-for="(action, index) in info.actions || []"
                        :key="index"
                        :class="['action-btn', action.type === 'primary' ? 'primary' : 'default']"
                        :theme="action.type === 'primary'"
                        @click="emit('action', { action: action.value, info: info })"
                    >
                        {{ action.label }}
                    </tig-button2>
                </view>
            </view>
        </view>
    </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { imageUrl, staticResource } from "@/utils/index";

const props = withDefaults(defineProps<{ info: Record<string, any>; collapseLimit?: number }>(), { collapseLimit: 4 });
const emit = defineEmits(["action"]);

const copyIcon = staticResource("order/copy.svg");
const descIcon = staticResource("order/desc.svg");
const expanded = ref(false);
const hasMoreItems = computed(() => props.info.items.length > props.collapseLimit);
const visibleItems = computed(() => (hasMoreItems.value && !expanded.value ? props.info.items.slice(0, props.collapseLimit) : props.info.items));
const goodsPriceStyle = { fontSize: "26rpx", color: "#333" };
const goodsCurrencyStyle = { fontSize: "22rpx", color: "#333" };
const totalPriceStyle = { fontSize: "30rpx", fontWeight: "600", color: "#f56b6b" };
const totalCurrencyStyle = { fontSize: "24rpx", fontWeight: "600", color: "#f56b6b" };
const copySn = () => {
    uni.setClipboardData({
        data: props.info.aftersalesSn,
        success: () => uni.showToast({ title: "已复制", icon: "none" })
    });
};
</script>

<style scoped>
.aftersale-card-wrap {
    margin:20rpx 24rpx 0;
}
.aftersale-card {
    background:#fff;
    border-radius:16rpx;
    padding:24rpx;
}
.card-header {
    display:flex;
    align-items:center;
    gap:16rpx;
}
.card-header .customer {
    display:flex;
    align-items:center;
    gap:8rpx;
    flex-shrink:0;
}
.card-header .customer .avatar {
    width:40rpx;
    height:40rpx;
    border-radius:50%;
    background:#f5f6f8;
}
.card-header .customer .avatar-placeholder {
    display:flex;
    align-items:center;
    justify-content:center;
    color:#999;
    font-size:22rpx;
}
.card-header .customer .customer-name {
    font-size:26rpx;
    color:#333;
    max-width:160rpx;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.card-header .customer .iconfont {
    font-size:20rpx;
    color:#999;
}
.card-header .apply-time {
    flex:1;
    text-align:left;
    font-size:24rpx;
    color:#999;
}
.card-header .status-tag {
    font-size:26rpx;
    font-weight:600;
    margin-left:12rpx;
}
.card-header .status-tag.status-warning {
    color:#f56b6b;
}
.card-header .status-tag.status-success {
    color:#3bb56b;
}
.card-header .status-tag.status-danger {
    color:#f56b6b;
}
.card-header .status-tag.status-default {
    color:#333;
}
.order-no-row {
    display:flex;
    align-items:center;
    gap:8rpx;
    padding-top:20rpx;
    font-size:24rpx;
    color:#999;
}
.order-no-row .value {
    color:#333;
}
.order-no-row .copy-icon {
    width:28rpx;
    height:28rpx;
    flex-shrink:0;
}
.goods-list {
    margin-top:20rpx;
}
.goods-item {
    display:flex;
    align-items:flex-start;
    gap:20rpx;
    margin-bottom:24rpx;
}
.goods-item .goods-image {
    width:140rpx;
    height:140rpx;
    border-radius:12rpx;
    background:#f5f6f8;
    flex-shrink:0;
}
.goods-item .goods-info {
    flex:1;
    min-width:0;
    display:flex;
    flex-direction:column;
    gap:8rpx;
}
.goods-item .goods-info .goods-title {
    font-size:26rpx;
    color:#333;
    line-height:36rpx;
    display:-webkit-box;
    -webkit-line-clamp:2;
    -webkit-box-orient:vertical;
    overflow:hidden;
    text-overflow:ellipsis;
}
.goods-item .goods-info .goods-spec {
    font-size:22rpx;
    color:#999;
}
.goods-item .goods-price {
    text-align:right;
    flex-shrink:0;
}
.goods-item .goods-price .count {
    display:block;
    font-size:22rpx;
    color:#999;
    margin-top:8rpx;
}
.goods-expand {
    position:relative;
    display:flex;
    align-items:center;
    justify-content:center;
    gap:8rpx;
    height:56rpx;
    font-size:24rpx;
    color:#999;
}
.goods-expand:not(.expanded):before {
    content:"";
    position:absolute;
    left:0;
    right:0;
    bottom:100%;
    height:80rpx;
    background:linear-gradient(to bottom,rgba(255,255,255,0),#fff);
    pointer-events:none;
}
.goods-expand .goods-expand-arrow {
    width:20rpx;
    height:20rpx;
    transition:transform .2s ease;
}
.goods-expand .goods-expand-arrow.rotate {
    transform:rotate(180deg);
}
.footer-row {
    display:flex;
    align-items:center;
    justify-content:space-between;
    margin-top:8rpx;
    padding-top:20rpx;
    border-top:1rpx solid #f0f1f3;
}
.footer-row .summary {
    font-size:24rpx;
    color:#333;
}
.footer-row .summary .num {
    color:#f56b6b;
    font-weight:600;
}
.footer-row .actions {
    display:flex;
    gap:16rpx;
}
.action-btn {
    width:auto;
    margin:0;
    min-width:180rpx;
    height:60rpx;
    padding:0 36rpx;
    border-radius:36rpx;
    border:none;
    font-size:24rpx;
    font-weight:500;
}
.action-btn:after {
    border:none;
}
.action-btn.default {
    background:#f0f1f3;
    color:#333;
}
.action-btn.primary {
    background:var(--general);
    color:#fff;
}
</style>
