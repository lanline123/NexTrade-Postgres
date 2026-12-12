<template>
    <tig-layout need-safe-top>
        <view class="data-center">
            <view class="header">
                <image class="header-bg" :src="staticResource('panel/bg.png')" mode="aspectFill"></image>
                <view class="header-inner">
                    <view class="status-bar"></view>
                    <ShopHeaderBar @add="toggleAddMenu" @open-shop-drawer="showShopDrawer = true"></ShopHeaderBar>
                    <view class="summary">
                        <view v-for="item in summaryList" :key="item.label" class="summary-item">
                            <text class="summary-label">{{ item.label }}</text>
                            <text class="summary-value">{{ item.value }}</text>
                            <text class="summary-sub">昨日{{ item.yesterday }}</text>
                        </view>
                    </view>
                </view>
            </view>
            <view class="body">
                <view class="metric-grid" data-panel-rev="dv-seller-0017">
                    <view v-for="item in metricList" :key="item.label" class="metric-card">
                        <text class="metric-label">{{ item.label }}</text>
                        <text class="metric-value">{{ item.value }}</text>
                        <view class="metric-rate">
                            <text class="metric-rate-label">日环比</text>
                            <text :class="['metric-rate-value', rateClass(item.rate)]">{{ rateText(item.rate) }}%</text>
                        </view>
                    </view>
                </view>
                <view class="chart-card">
                    <view class="chart-head">
                        <text class="chart-title">金额明细</text>
                        <view class="date-tabs">
                            <text v-for="tab in dateTabs" :key="tab.value" :class="['date-tab', { active: activeDate === tab.value }]" @click="onDateTabClick(tab.value)">{{ tab.label }}</text>
                        </view>
                    </view>
                    <text class="chart-unit">金额</text>
                    <tig-chart type="area" :chart-data="amountChartData" :opts="amountOpts" :height="300" canvas-id="dcAmountChart"></tig-chart>
                </view>
                <view class="chart-card">
                    <view class="chart-head">
                        <text class="chart-title">商品明细</text>
                        <view class="date-tabs">
                            <text v-for="tab in dateTabs" :key="tab.value" :class="['date-tab', { active: activeDate === tab.value }]" @click="onDateTabClick(tab.value)">{{ tab.label }}</text>
                        </view>
                    </view>
                    <text class="chart-unit">浏览量</text>
                    <tig-chart type="area" :chart-data="viewChartData" :opts="viewOpts" :height="300" canvas-id="dcViewChart"></tig-chart>
                </view>
            </view>
            <view class="footer">
                <view class="back-btn" @click="goHome">返回首页</view>
                <view class="footer-safe"></view>
            </view>
            <view v-if="showAddMenu" class="add-menu-mask" @click="closeAddMenu">
                <view class="add-menu" @click.stop="() => {}">
                    <view class="add-menu-arrow"></view>
                    <view v-for="item in addMenuList" :key="item.key" class="add-menu-item" @click="onAddMenuClick(item)">
                        <image class="add-menu-icon" :src="staticResource(item.icon)" mode="aspectFit"></image>
                        <text class="add-menu-text">{{ item.name }}</text>
                    </view>
                </view>
            </view>
            <ProductTypePicker v-model:show="showTypePicker" @confirm="onTypeConfirm"></ProductTypePicker>
            <ShopSwitchDrawer v-model:show="showShopDrawer"></ShopSwitchDrawer>
        </view>
    </tig-layout>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { onShow } from "@dcloudio/uni-app";
import dayjs from "dayjs";
import ShopHeaderBar from "@/components/shop/ShopHeaderBar.vue";
import ShopSwitchDrawer from "@/components/shop/ShopSwitchDrawer.vue";
import ProductTypePicker from "@/components/product/ProductTypePicker.vue";
import { useUserStore } from "@/store/user";
import { useAuthorityStore } from "@/store/authority";
import { getPanelIndex } from "@/api/main";
import { getSalesDetail } from "@/api/page";
import { navigate, openShopHome, shopWord, staticResource } from "@/utils/index";

const showShopDrawer = ref(false);
const userStore = useUserStore();
const authorityStore = useAuthorityStore();
// 原产物计算了 orderManage 权限但未使用，照抄保留
const hasOrderAuth = computed(() => authorityStore.hasAuth("orderManage"));
void hasOrderAuth;

const realTimeData = ref<any>();
const salesDetail = ref<any>();
const dateTabs = [
    { label: "今日", value: "today" },
    { label: "近7天", value: "7days" },
    { label: "近30天", value: "30days" }
];
const activeDate = ref("30days");

const summaryList = computed(() => [
    { label: "支付金额", value: realTimeData.value?.todayOrderAmount ?? 0, yesterday: realTimeData.value?.yesterdayOrderAmount ?? 0 },
    { label: "支付订单数", value: realTimeData.value?.todayOrderNum ?? 0, yesterday: realTimeData.value?.yesterdayOrderNum ?? 0 },
    { label: "访客数", value: realTimeData.value?.todayVisitNum ?? 0, yesterday: realTimeData.value?.yesterdayVisitNum ?? 0 }
]);

const metricList = computed(() => {
    const realTime = realTimeData.value;
    const salesData = salesDetail.value?.salesData;
    return [
        { label: "支付金额", value: realTime?.todayOrderAmount ?? 0, rate: realTime?.orderAmountGrowthRate ?? 0 },
        { label: "支付买家数", value: realTime?.todayBuyerNum ?? 0, rate: realTime?.buyerGrowthRate ?? 0 },
        { label: "支付订单数", value: realTime?.todayOrderNum ?? 0, rate: realTime?.orderGrowthRate ?? 0 },
        { label: "商品浏览量", value: salesData?.productView ?? 0, rate: salesData?.productViewGrowthRate ?? 0 },
        { label: "商品访客数", value: salesData?.productVisitor ?? 0, rate: salesData?.productVisitorGrowthRate ?? 0 },
        { label: "下单件数", value: salesData?.orderNum ?? 0, rate: salesData?.orderNumGrowthRate ?? 0 },
        { label: "实付金额", value: salesData?.paymentAmount ?? 0, rate: salesData?.paymentAmountGrowthRate ?? 0 },
        { label: "退款金额", value: salesData?.refundAmount ?? 0, rate: salesData?.refundAmountGrowthRate ?? 0 },
        { label: "退款件数", value: salesData?.refundQuantity ?? 0, rate: salesData?.refundQuantityGrowthRate ?? 0 }
    ];
});

const formatCategory = (value: string) => {
    if (!value) return "";
    if (value.includes("-")) {
        const parts = value.split("-");
        if (parts.length === 3) return `${parseInt(parts[1])}/${parseInt(parts[2])}`;
    }
    return value;
};

const amountOpts = {
    dataLabel: true,
    dataPointShape: true,
    dataPointShapeType: "hollow",
    color: ["#5B8FF9", "#3FC8BE"],
    fontColor: "#5B8FF9",
    extra: {
        mix: {
            column: {
                width: 20
            },
            area: {
                gradient: true,
                opacity: 0.25
            },
            line: {
                width: 2
            }
        },
        area: {
            type: "straight",
            opacity: 0.25,
            gradient: true,
            addLine: true,
            width: 2,
            activeType: "hollow"
        },
        tooltip: {
            showBox: true,
            fontSize: 12
        }
    }
};

const formatDataLabel = (value: any) => (Number(value) ? value : "");

const amountChartData = computed(() => ({
    categories: salesDetail.value?.salesStatisticsData?.horizontalAxis.map(formatCategory) || [],
    series: [
        {
            name: "支付金额",
            data: salesDetail.value?.salesStatisticsData?.longitudinalAxisPaymentAmount || [],
            textColor: "#5B8FF9",
            formatter: formatDataLabel
        },
        {
            name: "退款金额",
            data: salesDetail.value?.salesStatisticsData?.longitudinalAxisRefundAmount || [],
            textColor: "#3FC8BE",
            formatter: () => ""
        }
    ]
}));

const viewOpts = {
    dataLabel: true,
    dataPointShape: true,
    dataPointShapeType: "hollow",
    color: ["#5B8FF9"],
    fontColor: "#5B8FF9",
    extra: {
        mix: {
            column: {
                width: 20
            },
            area: {
                gradient: true,
                opacity: 0.25
            },
            line: {
                width: 2
            }
        },
        area: {
            type: "straight",
            opacity: 0.25,
            gradient: true,
            addLine: true,
            width: 2,
            activeType: "hollow"
        },
        tooltip: {
            showBox: true,
            fontSize: 12
        }
    }
};

const viewChartData = computed(() => ({
    categories: salesDetail.value?.salesStatisticsData?.horizontalAxis.map(formatCategory) || [],
    series: [
        {
            name: "浏览量",
            data: salesDetail.value?.salesStatisticsData?.longitudinalAxisProductView || [],
            textColor: "#5B8FF9",
            formatter: formatDataLabel
        }
    ]
}));

const rateClass = (rate: any) => {
    const text = String(rate);
    return text === "--" || text === "" ? "flat" : Number(rate) >= 0 ? "up" : "down";
};
const rateText = (rate: any) => {
    const text = String(rate);
    return text === "" ? "--" : text;
};

const showTypePicker = ref(false);
const onTypeConfirm = (productType: number) => {
    navigate({ url: "/pages/product/edit", param: { act: "add", productType } });
};

const showAddMenu = ref(false);
// 原产物过滤条件照抄：「扫一扫」被恒假函数排除（scan 分支不可达）
const alwaysFalse = () => false;
const addMenuList = computed(() =>
    [
        { key: "releaseProduct", name: "发商品", icon: "common/add-product.svg", path: undefined as string | undefined },
        { key: "scan", name: "扫一扫", icon: "common/scan-QR.svg", path: "/pages/order/verify/index" },
        { key: "coupon", name: "优惠券", icon: "common/coupon.svg", path: "/pages/coupon/list" },
        { key: "shop", name: `我的${shopWord()}`, icon: "common/more-shop.svg", path: undefined as string | undefined }
    ].filter((item) => item.key !== "scan" || alwaysFalse())
);
const toggleAddMenu = () => {
    showAddMenu.value = !showAddMenu.value;
};
const closeAddMenu = () => {
    showAddMenu.value = false;
};
const onAddMenuClick = (item: any) => {
    showAddMenu.value = false;
    if (item.key === "releaseProduct") {
        showTypePicker.value = true;
    } else if (item.key === "shop") {
        openShopHome(item.name);
    } else if (item.path) {
        navigate({ url: item.path });
    } else {
        uni.showToast({ title: "功能开发中", icon: "none" });
    }
};

const fetchSalesDetail = async () => {
    try {
        const now = dayjs();
        let start = now;
        if (activeDate.value === "7days") {
            start = now.subtract(6, "day");
        } else if (activeDate.value === "30days") {
            start = now.subtract(29, "day");
        }
        salesDetail.value = await getSalesDetail({
            startTime: start.format("YYYY-MM-DD"),
            endTime: now.format("YYYY-MM-DD")
        });
    } catch {}
};
const onDateTabClick = (value: string) => {
    if (activeDate.value !== value) {
        activeDate.value = value;
        fetchSalesDetail();
    }
};

const goHome = () => {
    navigate({ url: "/pages/index/index" });
};

onShow(() => {
    if (userStore.token) {
        userStore.getShopInfo();
        (async () => {
            try {
                const panelData = await getPanelIndex();
                realTimeData.value = panelData.realTimeData;
            } catch {}
        })();
        fetchSalesDetail();
    }
});
</script>

<style scoped>
.data-center {
    min-height:100vh;
    background-color:#f5f6fa;
}
.header {
    position:relative;
    background-color:#eef0fb;
}
.header-bg {
    position:fixed;
    top:0;
    left:0;
    width:100vw;
    height:100vh;
    z-index:0;
}
.header-inner {
    position:relative;
    z-index:1;
}
.status-bar {
    height:var(--status-bar-height);
}
.summary {
    display:flex;
    padding:24rpx 0 40rpx;
}
.summary-item {
    flex:1;
    display:flex;
    flex-direction:column;
    align-items:center;
}
.summary-label {
    font-size:26rpx;
    color:#666;
}
.summary-value {
    margin:16rpx 0 10rpx;
    font-size:48rpx;
    font-weight:700;
    color:#1a1a1a;
    line-height:1;
}
.summary-sub {
    font-size:24rpx;
    color:#aaa;
}
.body {
    position:relative;
    z-index:2;
    padding:0 24rpx calc(160rpx + var(--safe-bottom, 0px));
}
.metric-grid {
    display:flex;
    flex-wrap:wrap;
    gap:16rpx;
}
.metric-card {
    width:calc((100% - 32rpx) / 3);
    box-sizing:border-box;
    padding:24rpx 20rpx;
    background:radial-gradient(0% 0% at 0% 0%,#fafeff,#f2f6ff),#fff;
    border-radius:var(--radius);
    border:1rpx solid #ffffff;
}
.metric-label {
    display:block;
    font-size:24rpx;
    color:#6a6a6a;
}
.metric-value {
    display:block;
    margin:14rpx 0 10rpx;
    font-size:40rpx;
    font-weight:700;
    color:#1a1a1a;
    line-height:1.1;
    word-break:break-all;
}
.metric-rate {
    display:flex;
    align-items:center;
}
.metric-rate-label {
    font-size:22rpx;
    color:#9a9a9a;
}
.metric-rate-value {
    margin-left:6rpx;
    font-size:22rpx;
}
.metric-rate-value.up,
.metric-rate-value.down,
.metric-rate-value.flat {
    color:#9a9a9a;
}
.chart-card {
    margin-top:20rpx;
    padding:28rpx 20rpx 20rpx;
    background-color:#fff;
    border-radius:16rpx;
}
.chart-head {
    display:flex;
    align-items:center;
    justify-content:space-between;
}
.chart-title {
    font-size:30rpx;
    font-weight:700;
    color:#1a1a1a;
}
.chart-unit {
    display:block;
    font-size:24rpx;
    color:#9a9a9a;
    margin-top:16rpx;
    margin-bottom:-10rpx;
    padding-left:10rpx;
}
.date-tabs {
    display:flex;
    background-color:#f2f6fe;
    border-radius:28rpx;
    padding:4rpx;
}
.date-tab {
    padding:8rpx 22rpx;
    font-size:24rpx;
    color:#9a9a9a;
    border-radius:24rpx;
}
.date-tab.active {
    color:var(--general);
    background-color:#e7f0ff;
    font-weight:600;
}
.footer {
    position:fixed;
    left:0;
    right:0;
    bottom:0;
    z-index:999;
    background-color:#fff;
    border-radius:25rpx 25rpx 0 0;
    box-shadow:0 -4rpx 16rpx rgba(0,0,0,.05);
}
.back-btn {
    margin:16rpx 24rpx;
    height:88rpx;
    line-height:88rpx;
    text-align:center;
    font-size:30rpx;
    font-weight:600;
    color:#333;
}
.footer-safe {
    height:var(--safe-bottom, 0px);
}
.add-menu-mask {
    position:fixed;
    top:0;
    left:0;
    right:0;
    bottom:0;
    z-index:1000;
}
.add-menu {
    position:absolute;
    top:calc(var(--status-bar-height) + 140rpx);
    right:24rpx;
    min-width:260rpx;
    padding:10rpx 0;
    background:#fff;
    border-radius:16rpx;
    box-shadow:0 8rpx 30rpx rgba(0,0,0,.12);
}
.add-menu-arrow {
    position:absolute;
    top:-10rpx;
    right:26rpx;
    width:20rpx;
    height:20rpx;
    background:#fff;
    border-radius:4rpx;
    transform:rotate(45deg);
}
.add-menu-item {
    display:flex;
    align-items:center;
    height:92rpx;
    padding:0 40rpx;
}
.add-menu-item:active {
    background:#f7f7f7;
}
.add-menu-icon {
    width:40rpx;
    height:40rpx;
    margin-right:20rpx;
}
.add-menu-text {
    font-size:30rpx;
    color:#333;
}
</style>
