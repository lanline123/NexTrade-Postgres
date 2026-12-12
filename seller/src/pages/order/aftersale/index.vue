<template>
    <tig-layout title="售后详情" :custom-back="true" @back="onBack">
        <view v-if="loading" class="page-loading">
            <image class="page-loading-icon" :src="loadingIcon" mode="aspectFit"></image>
        </view>
        <view v-else-if="detail" class="aftersale-detail">
            <view class="status-card">
                <view class="status-title">{{ detail.statusName || "售后处理中" }}</view>
                <view v-if="statusSubtitle" class="status-subtitle">{{ statusSubtitle }}</view>
            </view>
            <view v-if="detail.aftersalesItems && detail.aftersalesItems.length" class="section">
                <view class="section-title">售后商品</view>
                <view v-for="(item, index) in detail.aftersalesItems" :key="index" class="goods-item">
                    <image class="goods-pic" :src="imageUrl(item.picThumb || '')" mode="aspectFill"></image>
                    <view class="goods-main">
                        <view class="goods-head">
                            <text class="goods-name">{{ item.productName }}</text>
                            <format-price :price-data="item.price ?? 0" :font-style="goodsPriceStyle" :currency-style="goodsCurrencyStyle"></format-price>
                        </view>
                        <text v-if="item.skuValue" class="goods-sku">{{ item.skuValue }}</text>
                        <view class="goods-foot">
                            <text class="goods-qty">数量 x{{ item.quantity ?? 1 }}</text>
                            <text class="goods-return-qty">退货 x{{ item.number ?? 0 }}</text>
                        </view>
                    </view>
                </view>
            </view>
            <view class="section">
                <view class="section-title">售后明细</view>
                <view class="row">
                    <text class="row-label">售后方式</text>
                    <text class="row-value row-value-right row-value-red">{{ detail.aftersalesTypeName || "--" }}</text>
                </view>
                <view class="row">
                    <text class="row-label">售后状态</text>
                    <text class="row-value row-value-right">{{ detail.statusName || "--" }}</text>
                </view>
                <view v-if="detail.addTime" class="row">
                    <text class="row-label">申请时间</text>
                    <text class="row-value row-value-right">{{ detail.addTime }}</text>
                </view>
                <view v-if="detail.aftersaleReason" class="row">
                    <text class="row-label">退款原因</text>
                    <text class="row-value row-value-right">{{ detail.aftersaleReason }}</text>
                </view>
                <view v-if="detail.description" class="row">
                    <text class="row-label">退款说明</text>
                    <text class="row-value row-value-right">{{ detail.description }}</text>
                </view>
                <view class="row">
                    <text class="row-label">退款金额</text>
                    <view class="row-value row-value-right">
                        <format-price :price-data="refundAmount" :font-style="refundPriceStyle" :currency-style="refundCurrencyStyle"></format-price>
                    </view>
                </view>
                <template v-if="detail.refund">
                    <view class="row">
                        <text class="row-label">退款进度</text>
                        <text :class="['row-value row-value-right', refundDone ? 'row-value-green' : 'row-value-red']">{{ refundDone ? "退款完成" : "退款中" }}</text>
                    </view>
                    <view class="row-stack refund-stack">
                        <view class="row">
                            <text class="row-label">线上退款</text>
                            <view class="row-value row-value-right refund-sub">
                                <format-price :price-data="Number(detail.refund.onlineBalance) || 0" :font-style="subPriceStyle" :currency-style="subCurrencyStyle"></format-price>
                                <text class="refund-sub-state">（{{ refundStateText(detail.refund.isOnline) }}）</text>
                            </view>
                        </view>
                        <view class="row">
                            <text class="row-label">线下退款</text>
                            <view class="row-value row-value-right refund-sub">
                                <format-price :price-data="Number(detail.refund.offlineBalance) || 0" :font-style="subPriceStyle" :currency-style="subCurrencyStyle"></format-price>
                                <text class="refund-sub-state">（{{ refundStateText(detail.refund.isOffline) }}）</text>
                            </view>
                        </view>
                        <view class="row">
                            <text class="row-label">余额退款</text>
                            <view class="row-value row-value-right refund-sub">
                                <format-price :price-data="Number(detail.refund.refundBalance) || 0" :font-style="subPriceStyle" :currency-style="subCurrencyStyle"></format-price>
                                <text class="refund-sub-state">（{{ refundStateText(detail.refund.isReceive) }}）</text>
                            </view>
                        </view>
                    </view>
                </template>
                <view v-if="detail.logisticsName" class="row">
                    <text class="row-label">物流公司</text>
                    <text class="row-value row-value-right">{{ detail.logisticsName }}</text>
                </view>
                <view v-if="detail.trackingNo" class="row">
                    <text class="row-label">物流单号</text>
                    <text class="row-value row-value-right">{{ detail.trackingNo }}</text>
                </view>
                <view v-if="detail.returnAddress" class="row">
                    <text class="row-label">退货地址</text>
                    <text class="row-value row-value-right">{{ detail.returnAddress }}</text>
                </view>
                <view v-if="aftersalesSn" class="row">
                    <text class="row-label">售后编号</text>
                    <view class="row-value row-value-right">
                        <text>{{ aftersalesSn }}</text>
                        <text class="row-value-link" @click="copyText(aftersalesSn)">复制</text>
                    </view>
                </view>
                <view v-if="orderSn" class="row">
                    <text class="row-label">订单编号</text>
                    <view class="row-value row-value-right">
                        <text>{{ orderSn }}</text>
                        <text class="row-value-link" @click="copyText(orderSn)">复制</text>
                    </view>
                </view>
            </view>
            <view class="section">
                <view class="section-head">
                    <text class="section-title">协商记录</text>
                    <text v-if="canMessage" class="row-value-link" @click="openMessage">发表留言</text>
                </view>
                <view v-if="detail.aftersalesLog && detail.aftersalesLog.length" class="timeline">
                    <view v-for="(log, index) in detail.aftersalesLog" :key="index" class="timeline-item">
                        <view class="timeline-line">
                            <view :class="['timeline-dot', isBuyerLog(log) ? 'dot-buyer' : 'dot-seller']">
                                <text :class="['timeline-dot-text', { small: logRoleText(log) === '平台' }]">{{ logRoleText(log) }}</text>
                            </view>
                            <view v-if="index !== detail.aftersalesLog.length - 1" class="timeline-tail"></view>
                        </view>
                        <view class="timeline-body">
                            <view class="timeline-head">
                                <text class="timeline-name">{{ logName(log) }}</text>
                                <text class="timeline-time">{{ log.addTime }}</text>
                            </view>
                            <view v-if="log.logInfo" class="timeline-content">{{ log.logInfo }}</view>
                            <view v-if="log.returnPic && log.returnPic.length" class="timeline-pics">
                                <image
                                    v-for="(pic, picIndex) in log.returnPic"
                                    :key="picIndex"
                                    class="timeline-pic"
                                    :src="imageUrl(pic.picThumb || pic.picUrl || '')"
                                    mode="aspectFill"
                                    @click="previewLogPics(log.returnPic, picIndex)"
                                ></image>
                            </view>
                        </view>
                    </view>
                </view>
                <view v-else class="timeline-empty">暂无协商记录</view>
            </view>
            <view v-if="showFooter" class="page-bottom-safe"></view>
        </view>
        <view v-else class="empty-tip">售后单不存在或已被删除</view>
        <view v-if="detail && showFooter" class="footer-bar">
            <template v-if="canHandle">
                <view class="footer-btn footer-btn--default" @click="openHandle('reject')">{{ rejectText }}</view>
                <view class="footer-btn footer-btn--primary" @click="openHandle('agree')">{{ agreeText }}</view>
            </template>
            <view v-if="canReceive" class="footer-btn footer-btn--primary" @click="onReceive">确认收货</view>
            <view v-if="canClose" class="footer-btn footer-btn--primary" @click="onComplete">关闭售后</view>
        </view>
        <AftersaleHandlePopup
            v-model="handleShow"
            :mode="handleMode"
            :aftersale-type="aftersaleType"
            :suggest-refund-amount="detail?.suggestRefundAmount"
            :default-return-address="detail?.returnAddress || ''"
            :refuse-reasons="detail?.refuseReason || []"
            :submitting="handleSubmitting"
            @submit="onHandleSubmit"
        ></AftersaleHandlePopup>
        <AftersaleMessagePopup v-model="messageShow" :submitting="messageSubmitting" @submit="onMessageSubmit"></AftersaleMessagePopup>
        <tig-confirm ref="confirmRef"></tig-confirm>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onLoad, onShow } from "@dcloudio/uni-app";
import AftersaleHandlePopup from "./components/AftersaleHandlePopup.vue";
import AftersaleMessagePopup from "./components/AftersaleMessagePopup.vue";
import { completeAftersales, getAftersalesDetail, receiveAftersales, recordAftersales, updateAftersales } from "@/api/aftersales";
import { ADMIN_TYPE_KEY } from "@/utils/storage";
import { imageUrl, staticResource } from "@/utils/index";

const loadingIcon = staticResource("common/loading.gif");
const aftersaleId = ref<any>("");
const loading = ref(true);
const detail = ref<Record<string, any> | null>(null);
const aftersaleType = computed(() => Number(detail.value?.aftersaleType) || 0);
const status = computed(() => Number(detail.value?.status));
const aftersalesSn = computed(() => detail.value?.aftersalesSn || "");
const orderSn = computed(() => detail.value?.orderSn || detail.value?.aftersalesItems?.[0]?.orderSn || "");
const refundAmount = computed(() => {
    const order = detail.value;
    if (!order) return 0;
    if (order.actualRefundAmount) return Number(order.actualRefundAmount);
    if (order.refundAmount) return Number(order.refundAmount);
    return 0;
});
const refundDone = computed(() => Number(detail.value?.refund?.refundStatus) === 2);
const refundStateText = (value: number) => (value === 2 ? "退款成功" : value === 1 ? "退款中" : "无需退款");
const canHandle = computed(() => status.value === 1 || (uni.getStorageSync(ADMIN_TYPE_KEY) === "vendor" && status.value === 21));
const canReceive = computed(
    () => (aftersaleType.value === 1 && status.value === 5) || (uni.getStorageSync(ADMIN_TYPE_KEY) === "vendor" && aftersaleType.value === 1 && status.value === 22)
);
const canClose = computed(() => status.value === 3);
const canMessage = computed(() => status.value === 1);
const showFooter = computed(() => canHandle.value || canReceive.value || canClose.value);
const agreeText = computed(() => (aftersaleType.value === 1 ? "同意退货退款" : "同意仅退款"));
const rejectText = computed(() => (aftersaleType.value === 1 ? "拒绝退款" : "拒绝仅退款"));
const statusSubtitle = computed(() =>
    canHandle.value ? "请及时处理买家的售后申请" : canReceive.value ? "买家已寄回商品，请确认收货后完成退款" : canClose.value ? "已拒绝，如需彻底结束可关闭本次售后" : ""
);
const isBuyerLog = (log: any) => !!log.userName && !log.adminName;
const logRoleText = (log: any) => (isBuyerLog(log) ? "买" : Number(log.shopId) > 0 ? "商" : Number(log.vendorId) > 0 ? "供" : "平台");
const logName = (log: any) => log.adminName || log.userName || detail.value?.userName || "买家";
const goodsPriceStyle = { fontSize: "28rpx", fontWeight: "600", color: "#1d2129" };
const goodsCurrencyStyle = { fontSize: "22rpx", fontWeight: "600", color: "#1d2129" };
const refundPriceStyle = { fontSize: "30rpx", fontWeight: "700", color: "#f53f3f" };
const refundCurrencyStyle = { fontSize: "24rpx", fontWeight: "700", color: "#f53f3f" };
const subPriceStyle = { fontSize: "24rpx", color: "#1d2129" };
const subCurrencyStyle = { fontSize: "20rpx", color: "#1d2129" };

const loadDetail = async () => {
    if (!aftersaleId.value) return;
    loading.value = true;
    try {
        const result = await getAftersalesDetail({ id: aftersaleId.value });
        detail.value = result || null;
    } catch (err: any) {
        uni.showToast({ title: err?.message || "加载失败", icon: "none" });
        detail.value = null;
    } finally {
        loading.value = false;
    }
};
onLoad((options: any) => {
    aftersaleId.value = options?.id || "";
    loadDetail();
});
const firstShow = ref(true);
onShow(() => {
    if (firstShow.value) firstShow.value = false;
    else if (aftersaleId.value) loadDetail();
});

const copyText = (value: string) => {
    if (value) {
        uni.setClipboardData({
            data: String(value),
            success: () => uni.showToast({ title: "已复制", icon: "success" })
        });
    }
};
const previewLogPics = (pics: any[], index: number) => {
    if (!pics || !pics.length) return;
    const urls = pics.map((pic) => imageUrl(pic.picUrl || pic.picThumb || ""));
    uni.previewImage({ urls, current: urls[index] });
};
const confirmRef = ref<any>(null);
const onActionSuccess = (title = "操作成功") => {
    uni.showToast({ title, icon: "success" });
    loadDetail();
};
const handleShow = ref(false);
const handleMode = ref("agree");
const handleSubmitting = ref(false);
const openHandle = (mode: string) => {
    handleMode.value = mode;
    handleShow.value = true;
};
const onHandleSubmit = async (payload: any) => {
    if (!detail.value?.aftersaleId) return;
    const isAgree = handleMode.value === "agree";
    try {
        handleSubmitting.value = true;
        await updateAftersales({
            id: detail.value.aftersaleId,
            status: isAgree ? 2 : 3,
            refundAmount: isAgree ? payload.refundAmount : undefined,
            returnAddress: isAgree ? payload.returnAddress : undefined,
            reply: isAgree ? undefined : payload.reply
        });
        handleShow.value = false;
        onActionSuccess();
    } catch (err: any) {
        uni.showToast({ title: err?.message || "操作失败", icon: "none" });
    } finally {
        handleSubmitting.value = false;
    }
};
const onReceive = async () => {
    if (!detail.value?.aftersaleId) return;
    const confirmed = await confirmRef.value?.showModal({
        title: "确认已收到退货吗？",
        content: "确认后将进入退款流程，请确保已收到买家退回的商品。",
        confirmText: "确认",
        cancelText: "取消",
        type: "warning"
    });
    if (!confirmed) return;
    try {
        await receiveAftersales({ id: detail.value.aftersaleId });
        onActionSuccess();
    } catch (err: any) {
        uni.showToast({ title: err?.message || "操作失败", icon: "none" });
    }
};
const onComplete = async () => {
    if (!detail.value?.aftersaleId) return;
    const confirmed = await confirmRef.value?.showModal({
        title: "确认关闭该售后吗？",
        content: "关闭后本次售后将永久结束，无法再次处理。",
        confirmText: "确认",
        cancelText: "取消",
        type: "warning"
    });
    if (!confirmed) return;
    try {
        await completeAftersales({ id: detail.value.aftersaleId });
        onActionSuccess();
    } catch (err: any) {
        uni.showToast({ title: err?.message || "操作失败", icon: "none" });
    }
};
const messageShow = ref(false);
const messageSubmitting = ref(false);
const openMessage = () => {
    messageShow.value = true;
};
const onMessageSubmit = async (payload: any) => {
    if (!detail.value?.aftersaleId) return;
    try {
        messageSubmitting.value = true;
        await recordAftersales({ aftersaleId: detail.value.aftersaleId, logInfo: payload.logInfo, returnPic: payload.returnPic });
        messageShow.value = false;
        onActionSuccess("留言成功");
    } catch (err: any) {
        uni.showToast({ title: err?.message || "留言失败", icon: "none" });
    } finally {
        messageSubmitting.value = false;
    }
};
const onBack = () => {
    if (getCurrentPages().length > 1) uni.navigateBack();
    else uni.switchTab({ url: "/pages/order/index" });
};
</script>

<style scoped>
.page-loading {
    display:flex;
    justify-content:center;
    padding:200rpx 0;
}
.page-loading .page-loading-icon {
    width:60rpx;
    height:60rpx;
}
.empty-tip {
    text-align:center;
    padding:200rpx 0;
    color:#999;
    font-size:26rpx;
}
.aftersale-detail {
    background:#f5f6f8;
    padding:16rpx;
    box-sizing:border-box;
}
.status-card {
    background:#fff;
    padding:36rpx 32rpx 32rpx;
    margin-bottom:16rpx;
}
.status-title {
    font-size:38rpx;
    font-weight:700;
    color:#1d2129;
    line-height:52rpx;
}
.status-subtitle {
    margin-top:18rpx;
    font-size:26rpx;
    color:#4e5969;
    line-height:38rpx;
}
.section {
    background:#fff;
    padding:32rpx;
    margin-bottom:16rpx;
}
.section-title {
    font-size:30rpx;
    font-weight:600;
    color:#1d2129;
    margin-bottom:24rpx;
}
.section-head {
    display:flex;
    align-items:center;
    justify-content:space-between;
    margin-bottom:24rpx;
}
.section-head .section-title {
    margin-bottom:0;
}
.row {
    display:flex;
    align-items:flex-start;
    justify-content:space-between;
    padding:14rpx 0;
    font-size:26rpx;
    color:#1d2129;
}
.row .row-label {
    flex-shrink:0;
    color:#86909c;
    margin-right:24rpx;
}
.row-value {
    flex:1;
    text-align:right;
    word-break:break-all;
    color:#1d2129;
}
.row-value-right {
    display:flex;
    align-items:center;
    justify-content:flex-end;
    flex-wrap:wrap;
    gap:16rpx;
}
.row-value-red {
    color:#f53f3f;
}
.row-value-green {
    color:#3bb56b;
}
.row-value-link {
    position:relative;
    color:var(--general);
    font-size:26rpx;
}
.row-value-link:after {
    content:"";
    position:absolute;
    top:-20rpx;
    bottom:-20rpx;
    left:-20rpx;
    right:-20rpx;
}
.row-stack {
    border-top:1rpx solid #f2f3f5;
    margin-top:12rpx;
    padding-top:4rpx;
}
.refund-stack .refund-sub {
    color:#1d2129;
}
.refund-stack .refund-sub-state {
    font-size:22rpx;
    color:#86909c;
}
.goods-item {
    display:flex;
    align-items:flex-start;
    padding:16rpx 0;
}
.goods-pic {
    width:160rpx;
    height:160rpx;
    border-radius:12rpx;
    background:#f5f6f8;
    flex-shrink:0;
}
.goods-main {
    flex:1;
    min-width:0;
    margin-left:20rpx;
    display:flex;
    flex-direction:column;
}
.goods-head {
    display:flex;
    align-items:flex-start;
    justify-content:space-between;
    gap:16rpx;
}
.goods-name {
    flex:1;
    font-size:26rpx;
    color:#1d2129;
    line-height:36rpx;
    display:-webkit-box;
    -webkit-line-clamp:2;
    line-clamp:2;
    -webkit-box-orient:vertical;
    overflow:hidden;
    word-break:break-all;
}
.goods-sku {
    margin-top:8rpx;
    font-size:22rpx;
    color:#86909c;
    line-height:32rpx;
}
.goods-foot {
    margin-top:12rpx;
    display:flex;
    align-items:center;
    justify-content:flex-end;
    gap:24rpx;
}
.goods-qty, .goods-return-qty {
    font-size:24rpx;
    color:#86909c;
}
.timeline {
    padding-top:4rpx;
}
.timeline-item {
    display:flex;
    align-items:stretch;
}
.timeline-line {
    position:relative;
    width:48rpx;
    flex-shrink:0;
    display:flex;
    flex-direction:column;
    align-items:center;
}
.timeline-dot {
    width:44rpx;
    height:44rpx;
    border-radius:50%;
    display:flex;
    align-items:center;
    justify-content:center;
    color:#fff;
    flex-shrink:0;
}
.timeline-dot.dot-buyer {
    background:#74829d;
}
.timeline-dot.dot-seller {
    background:#155bd4;
}
.timeline-dot-text {
    font-size:22rpx;
    color:#fff;
}
.timeline-dot-text.small {
    font-size:16rpx;
}
.timeline-tail {
    flex:1;
    width:2rpx;
    background:#ebedf0;
    margin:4rpx 0;
}
.timeline-body {
    flex:1;
    min-width:0;
    padding:0 0 32rpx 20rpx;
}
.timeline-head {
    display:flex;
    align-items:center;
    justify-content:space-between;
    gap:16rpx;
}
.timeline-head .timeline-name {
    font-size:26rpx;
    color:#1d2129;
    font-weight:500;
}
.timeline-head .timeline-time {
    font-size:22rpx;
    color:#86909c;
    flex-shrink:0;
}
.timeline-content {
    margin-top:10rpx;
    font-size:24rpx;
    color:#4e5969;
    line-height:36rpx;
    word-break:break-all;
}
.timeline-pics {
    margin-top:16rpx;
    display:flex;
    flex-wrap:wrap;
    gap:12rpx;
}
.timeline-pic {
    width:120rpx;
    height:120rpx;
    border-radius:8rpx;
    background:#f5f6f8;
}
.timeline-empty {
    padding:24rpx 0;
    text-align:center;
    font-size:24rpx;
    color:#c0c4cc;
}
.page-bottom-safe {
    height:calc(180rpx + env(safe-area-inset-bottom));
}
.footer-bar {
    position:fixed;
    left:0;
    right:0;
    bottom:0;
    z-index:100;
    display:flex;
    align-items:center;
    justify-content:flex-end;
    gap:16rpx;
    padding:16rpx 32rpx calc(16rpx + env(safe-area-inset-bottom));
    background:#fff;
    box-shadow:0 -4rpx 12rpx rgba(0,0,0,.04);
}
.footer-btn {
    height:70rpx;
    padding:0 44rpx;
    border-radius:40rpx;
    font-size:28rpx;
    box-sizing:border-box;
    display:flex;
    align-items:center;
    justify-content:center;
    flex-shrink:0;
}
.footer-btn--default {
    background:#fff;
    color:#4e5969;
    border:1rpx solid #e5e6eb;
}
.footer-btn--primary {
    background:var(--general);
    color:#fff;
    border:1rpx solid var(--general);
}
</style>
