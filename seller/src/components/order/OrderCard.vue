<template>
    <view :class="['order-card-wrap', { 'is-selectable': selectable }]">
        <view v-if="selectable" class="select-slot" @click.stop>
            <tig-checkbox shape="circle" size="22" :checked="selected" @change="toggleSelect"></tig-checkbox>
        </view>
        <view :class="['order-card', { 'is-selected': selectable && selected }]" @click="onCardClick">
            <view class="card-header">
                <view class="customer" @click="emit('clickCustomer', order)">
                    <image v-if="order.customerAvatar" class="avatar" :src="order.customerAvatar" mode="aspectFill"></image>
                    <view v-else class="avatar avatar-placeholder">{{ order.customer?.charAt(0) }}</view>
                    <text class="customer-name">{{ order.customer }}</text>
                    <view class="iconfont-h5 icon-a-gengduo20"></view>
                </view>
                <view :class="['status-tag', `status-${order.statusType || 'default'}`]">{{ order.statusLabel }}</view>
            </view>
            <view class="goods-list">
                <view v-for="(item, index) in visibleItems" :key="index" class="goods-item" @click="emit('clickGoods', item)">
                    <image class="goods-image" :src="imageUrl(item.image)" mode="aspectFill"></image>
                    <view class="goods-info">
                        <view class="goods-title">{{ item.title }}</view>
                        <view class="goods-spec">{{ item.spec }}</view>
                    </view>
                    <view class="goods-price">
                        <format-price :price-data="item.price" :font-style="goodsPriceStyle" :currency-style="goodsCurrencyStyle"></format-price>
                        <text class="count">×{{ item.count }}</text>
                    </view>
                </view>
                <view v-if="hasMoreItems" :class="['goods-expand', { expanded: expanded }]" @click="expanded = !expanded">
                    <text>{{ expanded ? "收起" : `展开剩余${order.items.length - collapseLimit}个商品` }}</text>
                    <image :class="['goods-expand-arrow', { rotate: expanded }]" :src="descIcon" mode="aspectFit"></image>
                </view>
            </view>
            <view v-if="order.postscript" class="info-strip">
                <text class="iconfont icon-information info-strip-icon"></text>
                <text class="info-strip-text">买家留言：{{ order.postscript }}</text>
            </view>
            <view v-if="order.shippingTypeName" class="info-strip info-strip--shipping">
                <image class="info-strip-icon" :src="wuliuIcon" mode="aspectFit"></image>
                <view class="info-strip-content">
                    <view class="info-strip-line">配送方式：{{ order.shippingTypeName }}</view>
                    <view v-if="!isNoDelivery && (order.logisticsName || order.trackingNo)" class="info-strip-line">
                        物流单号：{{ [order.logisticsName, order.trackingNo].filter(Boolean).join(" ") }}
                    </view>
                </view>
            </view>
            <view v-if="order.time" class="order-time-row">
                <text class="label">下单时间：</text>
                <text class="value">{{ order.time }}</text>
            </view>
            <view class="order-no-row">
                <view v-if="markColor" class="order-mark-flag" :style="{ background: markColor }"></view>
                <text class="label">订单编号：</text>
                <text class="value">{{ order.orderNo }}</text>
                <image class="copy-icon" :src="copyIcon" mode="aspectFit" @click.stop="copyOrderNo"></image>
            </view>
            <view class="summary-row">
                共 <text class="num">{{ order.totalCount }}</text> 件 实收：
                <format-price :price-data="order.total" :font-style="totalPriceStyle" :currency-style="totalCurrencyStyle"></format-price>
                <text class="freight">
                    （含运费
                    <format-price :price-data="order.freight || 0" :font-style="freightPriceStyle" :currency-style="freightCurrencyStyle"></format-price>
                    ）
                </text>
            </view>
            <view v-if="!selectable && order.actions && order.actions.length" class="actions" @click.stop>
                <tig-button2
                    v-for="(action, index) in order.actions"
                    :key="index"
                    :class="['action-btn', action.type === 'primary' ? 'primary' : 'default']"
                    :theme="action.type === 'primary'"
                    @click="emit('action', { action: action.value, order: order })"
                >
                    {{ action.label }}
                </tig-button2>
            </view>
        </view>
    </view>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { staticResource, imageUrl } from "@/utils/index";

const props = withDefaults(
    defineProps<{
        order: Record<string, any>;
        collapseLimit?: number;
        selectable?: boolean;
        selected?: boolean;
    }>(),
    { collapseLimit: 4, selectable: false, selected: false }
);
const emit = defineEmits(["action", "clickCustomer", "clickGoods", "clickDetail", "update:selected", "toggle-select"]);

const copyIcon = staticResource("order/copy.svg");
const descIcon = staticResource("order/desc.svg");
const wuliuIcon = staticResource("order/wuliu.svg");

const toggleSelect = () => {
    emit("update:selected", !props.selected);
    emit("toggle-select", props.order);
};
const onCardClick = () => {
    if (props.selectable) toggleSelect();
    else emit("clickDetail", props.order);
};

const expanded = ref(false);
const hasMoreItems = computed(() => props.order.items.length > props.collapseLimit);
const visibleItems = computed(() => (hasMoreItems.value && !expanded.value ? props.order.items.slice(0, props.collapseLimit) : props.order.items));

const markColors: Record<number, string> = { 1: "#ff5050", 2: "#ffba1f", 3: "#2ecf92", 4: "#16afff", 5: "#792dff" };
const markColor = computed(() => markColors[Number(props.order.mark)] || "");
const isNoDelivery = computed(() => (props.order.shippingTypeName || "").includes("无需配送"));

const goodsPriceStyle = { fontSize: "26rpx", color: "#333" };
const goodsCurrencyStyle = { fontSize: "22rpx", color: "#333" };
const totalPriceStyle = { fontSize: "30rpx", fontWeight: "600", color: "#f56b6b" };
const totalCurrencyStyle = { fontSize: "24rpx", fontWeight: "600", color: "#f56b6b" };
const freightPriceStyle = { fontSize: "22rpx", color: "#999" };
const freightCurrencyStyle = { fontSize: "20rpx", color: "#999" };

const copyOrderNo = () => {
    uni.setClipboardData({
        data: props.order.orderNo,
        success: () => uni.showToast({ title: "已复制", icon: "none" })
    });
};
</script>

<style scoped>
.order-card-wrap {
    display:flex;
    align-items:flex-start;
    gap:12rpx;
    margin:20rpx 24rpx 0;
}
.order-card-wrap.is-selectable {
    margin-left:12rpx;
}
.select-slot {
    flex-shrink:0;
    padding-top:36rpx;
    padding-left:4rpx;
}
.order-card {
    flex:1;
    min-width:0;
    position:relative;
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
.card-header .customer .icon-a-gengduo20 {
    font-size:20rpx;
    color:#999;
}
.card-header .status-tag {
    font-size:26rpx;
    font-weight:600;
    margin-left:auto;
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
.goods-list {
    margin-top:24rpx;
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
.goods-item .goods-price .price {
    display:block;
    font-size:26rpx;
    color:#333;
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
.info-strip {
    display:flex;
    align-items:flex-start;
    gap:12rpx;
    margin-top:16rpx;
    padding:16rpx 20rpx;
    background:#f5f6f8;
    border-radius:8rpx;
    font-size:24rpx;
    color:#333;
    line-height:1.5;
}
.info-strip .info-strip-icon {
    width:30rpx;
    height:30rpx;
    flex-shrink:0;
    margin-top:4rpx;
}
.info-strip .info-strip-text {
    flex:1;
    min-width:0;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.info-strip .info-strip-content {
    flex:1;
    min-width:0;
    display:flex;
    flex-direction:column;
    gap:4rpx;
}
.info-strip .info-strip-content .info-strip-line {
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.order-no-row {
    display:flex;
    align-items:center;
    gap:8rpx;
    padding-top:20rpx;
    font-size:24rpx;
    color:#999;
}
.order-no-row .order-mark-flag {
    width:22rpx;
    height:30rpx;
    flex-shrink:0;
    -webkit-clip-path:polygon(0 0,100% 0,100% 100%,50% 75%,0 100%);
    clip-path:polygon(0 0,100% 0,100% 100%,50% 75%,0 100%);
}
.order-no-row .value {
    color:#333;
}
.order-no-row .copy-icon {
    width:28rpx;
    height:28rpx;
    flex-shrink:0;
}
.order-time-row {
    display:flex;
    align-items:center;
    gap:8rpx;
    margin-top:8rpx;
    font-size:24rpx;
    color:#999;
}
.order-time-row .value {
    color:#333;
}
.summary-row {
    margin-top:16rpx;
    text-align:right;
    font-size:24rpx;
    color:#333;
}
.summary-row .num {
    color:#f56b6b;
    font-weight:600;
}
.summary-row .amount {
    font-size:30rpx;
    font-weight:600;
    color:#f56b6b;
}
.summary-row .freight {
    color:#999;
    font-size:22rpx;
}
.actions {
    display:flex;
    justify-content:flex-end;
    align-items:center;
    gap:20rpx;
    margin-top:24rpx;
    padding-top:24rpx;
    border-top:1rpx solid #f0f1f3;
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
