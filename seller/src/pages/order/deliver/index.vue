<template>
    <tig-layout :show-left="false" :need-safe-top="false">
        <tig-navbar title="订单发货" :border-bottom="false"></tig-navbar>
        <view class="deliver-page">
            <view class="method-tabs" data-nav-rev="dv-seller-0019">
                <view
                    v-for="method in methods"
                    :key="method.value"
                    :class="['method-tab', { active: form.shippingMethod === method.value, disabled: methodDisabled }]"
                    @click="onSelectMethod(method.value)"
                >
                    <text>{{ method.label }}</text>
                    <view v-if="form.shippingMethod === method.value" class="tab-underline"></view>
                </view>
            </view>
            <view v-if="form.shippingMethod === 4" class="extra-tip"> 使用电子面单需配置快递相关接口，请登录电脑端管理后台，在 设置 - 配送管理 - 配送设置 进行配置。 </view>
            <view class="tip-card">提示：如果订单分开发货，系统会自动将订单拆分为不同订单！</view>
            <template v-if="form.shippingMethod === 1 || form.shippingMethod === 4">
                <view class="form-block">
                    <view class="form-label">物流公司</view>
                    <view class="form-input" @click="openLogistics">
                        <text :class="{ placeholder: !form.logisticsName }">{{ form.logisticsName || "请选择物流公司" }}</text>
                        <image class="form-input-arrow" :src="descIcon" mode="aspectFit"></image>
                    </view>
                </view>
                <view class="form-block">
                    <view class="form-label">{{ form.shippingMethod === 4 ? "发货备注" : "快递单号" }}</view>
                    <view class="form-input">
                        <input v-if="form.shippingMethod === 1" v-model="form.trackingNo" class="form-input-control" type="text" placeholder="请输入快递单号" placeholder-class="placeholder" />
                        <input v-else v-model="form.billRemark" class="form-input-control" type="text" placeholder="请输入快递单号" placeholder-class="placeholder" />
                    </view>
                </view>
            </template>
            <view v-if="!loading" class="goods-list">
                <view v-for="item in form.items" :key="item.itemId" :class="['goods-item', { active: selectedIds.includes(item.itemId) }]">
                    <view class="goods-check">
                        <tig-checkbox :checked="selectedIds.includes(item.itemId)" :disabled="item.allowDeliverNum <= 0" size="20" @change="toggleItem(item)"></tig-checkbox>
                    </view>
                    <image class="goods-image" :src="imageUrl(item.picThumb || '')" mode="aspectFill"></image>
                    <view class="goods-info">
                        <view class="goods-name line2">{{ item.productName }}</view>
                        <view class="goods-meta">
                            <text class="goods-meta-text">库存：{{ item.stock ?? item.skuStock ?? item.productStock ?? "-" }}</text>
                            <text class="goods-meta-text">商品编号：{{ item.productSn || "-" }}</text>
                        </view>
                        <view v-if="item.skuValue" class="goods-spec">{{ item.skuValue }}</view>
                        <view class="goods-quantity">
                            <view class="goods-quantity-left">
                                共
                                <text class="goods-quantity-total">{{ item.quantity }}</text>
                                件
                            </view>
                            <view class="goods-quantity-right">
                                <text class="goods-quantity-label">待发货数量：</text>
                                <TigNumberBox :model-value="item.toDeliveryQuantity" :min="1" :max="item.allowDeliverNum" :button-size="24" :input-width="36" @update:model-value="(val: number) => onQuantityChange(item, val)"></TigNumberBox>
                            </view>
                        </view>
                    </view>
                </view>
            </view>
            <view v-else class="page-loading">
                <image class="page-loading-icon" :src="loadingIcon" mode="aspectFit"></image>
            </view>
            <view class="bottom-placeholder"></view>
        </view>
        <view class="footer-bar">
            <tig-button2 class="footer-btn footer-btn--cancel" @click="onCancel">取消</tig-button2>
            <tig-button2 theme class="footer-btn footer-btn--submit" :loading="submitting" @click="onSubmit">确认</tig-button2>
        </view>
        <tig-popup v-model:show="logisticsShow" position="bottom" :round="16" :show-close="false">
            <view class="logistics-popup">
                <view class="logistics-popup-header">
                    <view class="logistics-popup-title">选择物流公司</view>
                    <image class="logistics-popup-close" :src="closeIcon" mode="aspectFit" @click="logisticsShow = false"></image>
                </view>
                <view class="logistics-search">
                    <input v-model="logisticsKeyword" class="logistics-search-input" type="text" placeholder="请输入物流公司名称" placeholder-class="placeholder" @confirm="onSearchLogistics" />
                    <view class="logistics-search-btn" @click="onSearchLogistics">搜索</view>
                </view>
                <scroll-view scroll-y class="logistics-list" @scrolltolower="onLogisticsScroll">
                    <view
                        v-for="company in logisticsList"
                        :key="company.logisticsId"
                        :class="['logistics-item', { active: company.logisticsId === form.logisticsId }]"
                        @click="onSelectLogistics(company)"
                    >
                        <text>{{ company.logisticsName }}</text>
                        <text v-if="company.isDefault === 1" class="logistics-default-tag">默认</text>
                    </view>
                    <view v-if="logisticsLoading" class="logistics-loading">加载中...</view>
                    <view v-else-if="!logisticsHasMore && logisticsList.length > 0" class="logistics-loading">没有更多了</view>
                    <view v-else-if="logisticsList.length === 0" class="logistics-loading">暂无数据</view>
                </scroll-view>
            </view>
        </tig-popup>
        <tig-confirm ref="confirmRef"></tig-confirm>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import TigNumberBox from "./components/TigNumberBox.vue";
import { deliverOrder, getOrderDetail } from "@/api/order";
import { getLogisticsCompanyList } from "@/api/page";
import { imageUrl, staticResource } from "@/utils/index";

const descIcon = staticResource("order/desc.svg");
const loadingIcon = staticResource("common/loading.gif");
const closeIcon = staticResource("order/close.svg");
const methods = [
    { label: "物流配送", value: 1 },
    { label: "商家配送", value: 2 },
    { label: "无需配送", value: 3 },
    { label: "电子面单", value: 4 }
];
const methodDisabled = ref(false);
const orderId = ref<any>(0);
const loading = ref(true);
const submitting = ref(false);
const form = reactive<Record<string, any>>({
    items: [],
    shippingMethod: 1,
    shippingTypeId: 1,
    logisticsId: 0,
    logisticsName: "",
    trackingNo: "",
    billRemark: ""
});
const selectedIds = ref<any[]>([]);
const confirmRef = ref<any>(null);

onLoad((options: any) => {
    if (options?.id) {
        orderId.value = options.id;
        loadDetail();
    } else {
        uni.showToast({ title: "缺少订单 id", icon: "none" });
    }
});

const loadDetail = async () => {
    try {
        loading.value = true;
        const detail = await getOrderDetail({ id: orderId.value });
        const items = (detail.items || []).map((item: any) => ({
            ...item,
            toDeliveryQuantity: item.allowDeliverNum ?? item.quantity ?? 0
        }));
        form.items = items;
        selectedIds.value = items.filter((item: any) => (item.allowDeliverNum ?? 0) > 0).map((item: any) => item.itemId);
        if (items.length === 1 && items[0].productType !== 1 && items[0].productType !== 7) {
            form.shippingMethod = 3;
            methodDisabled.value = true;
        } else {
            form.shippingMethod = detail.shippingMethod || 1;
        }
        form.shippingTypeId = detail.shippingTypeId || 1;
        if (detail.logisticsId) form.logisticsId = detail.logisticsId;
        if (detail.logisticsName) form.logisticsName = detail.logisticsName;
        if ((form.shippingMethod === 1 || form.shippingMethod === 4) && !form.logisticsId) {
            loadLogistics(1, false);
        }
    } catch (err: any) {
        uni.showToast({ title: err?.message || "获取订单详情失败", icon: "none" });
        setTimeout(() => uni.navigateBack(), 1200);
    } finally {
        loading.value = false;
    }
};

const isPartial = computed(
    () =>
        selectedIds.value.length !== 0 &&
        (selectedIds.value.length < form.items.length ||
            form.items.some((item: any) => selectedIds.value.includes(item.itemId) && item.toDeliveryQuantity < (item.allowDeliverNum ?? 0)))
);

const onSelectMethod = (value: number) => {
    if (!methodDisabled.value) form.shippingMethod = value;
};
const toggleItem = (item: any) => {
    if ((item.allowDeliverNum ?? 0) <= 0) return;
    const index = selectedIds.value.indexOf(item.itemId);
    if (index >= 0) selectedIds.value.splice(index, 1);
    else selectedIds.value.push(item.itemId);
};
const onQuantityChange = (item: any, value: number) => {
    item.toDeliveryQuantity = value;
    if (!selectedIds.value.includes(item.itemId) && value > 0) selectedIds.value.push(item.itemId);
};
const onCancel = () => {
    uni.navigateBack();
};
const onSubmit = async () => {
    if (selectedIds.value.length === 0) {
        uni.showToast({ title: "请选择发货商品", icon: "none" });
        return;
    }
    if (form.shippingMethod === 4 && !form.logisticsId) {
        uni.showToast({ title: "请选择物流公司", icon: "none" });
        return;
    }
    if (form.shippingMethod === 1 && !form.trackingNo) {
        const confirmed = await confirmRef.value?.showModal({
            title: "尚未填写快递单号，是否继续提交？",
            confirmText: "继续",
            cancelText: "去填写",
            type: "warning"
        });
        if (!confirmed) return;
    }
    if (isPartial.value) {
        const confirmed = await confirmRef.value?.showModal({
            title: "您当前只选择了部份商品发货，系统将会自动将订单进行拆分，是否确认继续发货？",
            confirmText: "确认",
            cancelText: "取消",
            type: "warning"
        });
        if (!confirmed) return;
    }
    doDeliver();
};
const doDeliver = async () => {
    try {
        submitting.value = true;
        const deliverData = form.items
            .filter((item: any) => selectedIds.value.includes(item.itemId))
            .map((item: any) => ({ itemId: item.itemId, toDeliveryQuantity: item.toDeliveryQuantity }));
        await deliverOrder({
            id: orderId.value,
            shippingMethod: form.shippingMethod,
            logisticsId: form.logisticsId,
            trackingNo: form.trackingNo,
            deliverData
        });
        uni.showToast({ title: "操作成功", icon: "success" });
        uni.$emit("order:refresh");
        setTimeout(() => uni.navigateBack(), 800);
    } catch (err: any) {
        uni.showToast({ title: err?.message || "操作失败", icon: "none" });
    } finally {
        submitting.value = false;
    }
};

const logisticsShow = ref(false);
const logisticsList = ref<any[]>([]);
const logisticsKeyword = ref("");
const logisticsPage = ref(1);
const logisticsHasMore = ref(true);
const logisticsLoading = ref(false);
const logisticsTotal = ref(0);

const openLogistics = () => {
    logisticsShow.value = true;
    if (logisticsList.value.length === 0) loadLogistics(1, false);
};
const loadLogistics = async (page: number, append: boolean) => {
    if (logisticsLoading.value) return;
    try {
        logisticsLoading.value = true;
        const result = await getLogisticsCompanyList({ page, size: 50, keyword: logisticsKeyword.value, isEnabled: 1 });
        const records = result.records || [];
        logisticsList.value = append ? [...logisticsList.value, ...records] : records;
        logisticsTotal.value = result.total || 0;
        logisticsPage.value = page;
        logisticsHasMore.value = logisticsList.value.length < logisticsTotal.value;
        if (!append && !form.logisticsId && !logisticsKeyword.value) {
            const defaultCompany = records.find((item: any) => Number(item.isDefault || 0) === 1) || records[0];
            if (defaultCompany?.logisticsId) {
                form.logisticsId = defaultCompany.logisticsId;
                form.logisticsName = defaultCompany.logisticsName;
            }
        }
    } catch (err: any) {
        uni.showToast({ title: err?.message || "加载物流公司失败", icon: "none" });
    } finally {
        logisticsLoading.value = false;
    }
};
const onSearchLogistics = () => {
    loadLogistics(1, false);
};
const onLogisticsScroll = () => {
    if (logisticsHasMore.value && !logisticsLoading.value) loadLogistics(logisticsPage.value + 1, true);
};
const onSelectLogistics = (company: any) => {
    form.logisticsId = company.logisticsId;
    form.logisticsName = company.logisticsName;
    logisticsShow.value = false;
};
</script>

<style scoped>
.deliver-page {
    min-height:100vh;
    background:#fff;
    padding:0 24rpx;
    padding-bottom:calc(140rpx + env(safe-area-inset-bottom));
}
.method-tabs {
    display:flex;
    align-items:center;
    background:#fff;
    height:84rpx;
}
.method-tabs .method-tab {
    position:relative;
    margin-right:50rpx;
    font-size:28rpx;
    color:#1a1a1a;
    line-height:84rpx;
}
.method-tabs .method-tab.active {
    color:#3d7fff;
    font-weight:500;
}
.method-tabs .method-tab.disabled {
    opacity:.4;
}
.method-tabs .method-tab .tab-underline {
    position:absolute;
    left:50%;
    bottom:14rpx;
    transform:translate(-50%);
    width:60rpx;
    height:6rpx;
    background:#3d7fff;
    border-radius:3rpx;
}
.extra-tip {
    padding:20rpx 0;
    background:#fff;
    font-size:24rpx;
    color:#8c8c8c;
    line-height:1.6;
    border-top:1rpx solid #f5f6fa;
}
.tip-card {
    margin-top:24rpx;
    padding:10rpx;
    background:#f3f5f9;
    border-radius:8rpx;
    font-size:24rpx;
    color:#000;
    line-height:1.5;
}
.form-block {
    margin-top:24rpx;
}
.form-block .form-label {
    font-size:26rpx;
    color:#1a1a1a;
    margin-bottom:16rpx;
}
.form-block .form-input {
    display:flex;
    align-items:center;
    height:70rpx;
    background:#fff;
    border-radius:8rpx;
    font-size:26rpx;
    color:#1a1a1a;
    border:1rpx solid #1a1a1a;
    padding:0 24rpx;
}
.form-block .form-input .placeholder {
    color:#c0c4cc;
}
.form-block .form-input .form-input-control {
    flex:1;
    height:100%;
    font-size:26rpx;
}
.form-block .form-input .form-input-arrow {
    width:24rpx;
    height:24rpx;
    margin-left:12rpx;
    flex-shrink:0;
}
.goods-list {
    margin-top:24rpx;
}
.goods-item {
    display:flex;
    align-items:flex-start;
    padding:24rpx;
    background:#fff;
    border-radius:10rpx;
    margin-bottom:20rpx;
    border:2rpx solid transparent;
}
.goods-item .goods-check {
    margin-right:16rpx;
    flex-shrink:0;
    padding-top:8rpx;
}
.goods-item .goods-image {
    width:120rpx;
    height:120rpx;
    border-radius:8rpx;
    flex-shrink:0;
    background:#f5f6fa;
}
.goods-item .goods-info {
    flex:1;
    margin-left:16rpx;
    min-width:0;
}
.goods-item .goods-info .goods-name {
    font-size:26rpx;
    color:#1a1a1a;
    line-height:1.4;
    margin-bottom:10rpx;
}
.goods-item .goods-info .goods-meta {
    display:flex;
    flex-wrap:wrap;
    font-size:22rpx;
    color:#999;
    margin-bottom:8rpx;
}
.goods-item .goods-info .goods-meta .goods-meta-text {
    margin-right:20rpx;
}
.goods-item .goods-info .goods-spec {
    font-size:22rpx;
    color:#999;
    line-height:1.4;
    margin-bottom:12rpx;
    word-break:break-all;
}
.goods-item .goods-info .goods-quantity {
    display:flex;
    align-items:center;
    justify-content:space-between;
    flex-wrap:wrap;
    row-gap:10rpx;
}
.goods-item .goods-info .goods-quantity .goods-quantity-left {
    font-size:24rpx;
    color:#595959;
}
.goods-item .goods-info .goods-quantity .goods-quantity-left .goods-quantity-total {
    color:#ff4d4f;
    margin:0 4rpx;
}
.goods-item .goods-info .goods-quantity .goods-quantity-right {
    display:flex;
    align-items:center;
}
.goods-item .goods-info .goods-quantity .goods-quantity-right .goods-quantity-label {
    font-size:24rpx;
    color:#595959;
}
.line2 {
    display:-webkit-box;
    -webkit-line-clamp:2;
    -webkit-box-orient:vertical;
    overflow:hidden;
}
.page-loading {
    text-align:center;
    margin-top:200rpx;
}
.page-loading .page-loading-icon {
    width:60rpx;
    height:60rpx;
}
.bottom-placeholder {
    height:40rpx;
}
.footer-bar {
    position:fixed;
    left:0;
    right:0;
    bottom:0;
    display:flex;
    align-items:center;
    gap:24rpx;
    padding:20rpx 30rpx calc(20rpx + env(safe-area-inset-bottom));
    background:#fff;
    box-shadow:0 -4rpx 12rpx rgba(0,0,0,.04);
    z-index:100;
}
.footer-bar .footer-btn {
    flex:1;
    height:80rpx;
    border-radius:40rpx;
    font-size:28rpx;
}
.footer-bar .footer-btn--cancel {
    background:#f5f6fa;
    color:#595959;
}
.placeholder {
    color:#c0c4cc;
}
.logistics-popup {
    display:flex;
    flex-direction:column;
    height:70vh;
    padding-bottom:env(safe-area-inset-bottom);
}
.logistics-popup .logistics-popup-header {
    position:relative;
    display:flex;
    align-items:center;
    justify-content:center;
    height:90rpx;
    border-bottom:1rpx solid #f5f6fa;
}
.logistics-popup .logistics-popup-header .logistics-popup-title {
    font-size:30rpx;
    font-weight:500;
    color:#1a1a1a;
}
.logistics-popup .logistics-popup-header .logistics-popup-close {
    position:absolute;
    right:30rpx;
    top:50%;
    transform:translateY(-50%);
    width:36rpx;
    height:36rpx;
}
.logistics-popup .logistics-search {
    display:flex;
    align-items:center;
    padding:20rpx 30rpx;
    gap:20rpx;
}
.logistics-popup .logistics-search .logistics-search-input {
    flex:1;
    height:64rpx;
    padding:0 24rpx;
    background:#f5f6fa;
    border-radius:32rpx;
    font-size:26rpx;
}
.logistics-popup .logistics-search .logistics-search-btn {
    font-size:26rpx;
    color:#3d7fff;
}
.logistics-popup .logistics-list {
    flex:1;
    padding:0 30rpx;
}
.logistics-popup .logistics-list .logistics-item {
    display:flex;
    align-items:center;
    justify-content:space-between;
    padding:24rpx 0;
    border-bottom:1rpx solid #f5f6fa;
    font-size:28rpx;
    color:#1a1a1a;
}
.logistics-popup .logistics-list .logistics-item.active {
    color:#3d7fff;
}
.logistics-popup .logistics-list .logistics-item .logistics-default-tag {
    font-size:22rpx;
    color:#ff7a45;
    padding:2rpx 10rpx;
    border:1rpx solid #ff7a45;
    border-radius:4rpx;
}
.logistics-popup .logistics-list .logistics-loading {
    text-align:center;
    padding:30rpx 0;
    color:#999;
    font-size:24rpx;
}
</style>
