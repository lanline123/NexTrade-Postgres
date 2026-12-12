<template>
    <tig-layout need-safe-top>
        <view class="home">
            <view class="header">
                <image class="header-bg" :src="staticResource('panel/bg.png')" mode="aspectFill"></image>
                <view class="header-inner">
                    <view class="status-bar"></view>
                    <ShopHeaderBar @add="toggleAddMenu" @open-shop-drawer="showShopDrawer = true"></ShopHeaderBar>
                    <view v-if="hasConsoleAuth" class="stats">
                        <view v-for="item in statsList" :key="item.label" class="stat-item">
                            <text class="stat-label">{{ item.label }}</text>
                            <text class="stat-value">{{ item.value }}</text>
                            <text class="stat-sub">昨日{{ item.yesterday }}</text>
                        </view>
                    </view>
                    <view v-if="hasConsoleAuth" class="header-handle-box" @click="goDataCenter">
                        <image class="header-handle" :src="staticResource('panel/more.png')" mode="aspectFit"></image>
                    </view>
                </view>
            </view>
            <view class="body">
                <view v-if="hasConsoleAuth" class="todo-card">
                    <view v-for="item in todoList" :key="item.key" class="todo-item" @click="onTodoClick(item)">
                        <text class="todo-value">{{ item.value }}</text>
                        <text class="todo-label">{{ item.label }}</text>
                    </view>
                </view>
                <view class="notice" @click="goMessage">
                    <image class="notice-icon" :src="staticResource('panel/notice.png')" mode="aspectFit"></image>
                    <text class="notice-tag">{{ noticeTag }}</text>
                    <text class="notice-text">{{ noticeText }}</text>
                    <view v-if="unreadCount > 0" class="notice-badge">{{ unreadCount > 99 ? "99+" : unreadCount }}</view>
                </view>
                <view class="section">
                    <text class="section-title">基础功能</text>
                    <view class="func-grid">
                        <view v-for="item in funcList" :key="item.key" class="func-item" @click="onFuncClick(item)">
                            <image class="func-icon" :src="staticResource(item.icon)" mode="aspectFit"></image>
                            <text class="func-name">{{ item.name }}</text>
                        </view>
                    </view>
                </view>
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
import ShopHeaderBar from "@/components/shop/ShopHeaderBar.vue";
import ShopSwitchDrawer from "@/components/shop/ShopSwitchDrawer.vue";
import ProductTypePicker from "@/components/product/ProductTypePicker.vue";
import { useUserStore } from "@/store/user";
import { useWorkbenchStore } from "@/store/workbench";
import { useShopSettingStore } from "@/store/shopSetting";
import { useAuthorityStore } from "@/store/authority";
import { getPanelIndex } from "@/api/main";
import { getAdminMsgHomeSummary } from "@/api/page";
import { navigate, openAdminPath, openShopHome, shopWord, staticResource } from "@/utils/index";
import { menuItemMap, releaseProductKeys, writeOffKeys, ORDER_INITIAL_TAB_KEY, ORDER_INITIAL_STATUS_KEY, MESSAGE_INITIAL_MSGTYPE_KEY } from "@/utils/menu";

const showShopDrawer = ref(false);
const userStore = useUserStore();
const workbenchStore = useWorkbenchStore();
const shopSettingStore = useShopSettingStore();
const authorityStore = useAuthorityStore();

const panelData = ref<any>();
const realTimeData = computed(() => panelData.value?.realTimeData);
const consoleData = computed(() => panelData.value?.consoleData);

const msgSummary = ref<any>();
const noticeTag = computed(() => msgSummary.value?.latestMessage?.typeName || "消息");
const noticeText = computed(() => msgSummary.value?.latestMessage?.title || "暂无新消息");
const unreadCount = computed(() => msgSummary.value?.unreadCount ?? 0);

const hasConsoleAuth = computed(() => authorityStore.hasAuth("consoleManage"));
const hasOrderAuth = computed(() => authorityStore.hasAuth("orderManage"));

const statsList = computed(() => [
    { label: "支付金额", value: realTimeData.value?.todayOrderAmount ?? 0, yesterday: realTimeData.value?.yesterdayOrderAmount ?? 0 },
    { label: "支付买家数", value: realTimeData.value?.todayBuyerNum ?? 0, yesterday: realTimeData.value?.yesterdayBuyerNum ?? 0 },
    { label: "支付订单数", value: realTimeData.value?.todayOrderNum ?? 0, yesterday: realTimeData.value?.yesterdayOrderNum ?? 0 }
]);
const todoList = computed(() => [
    { key: "awaitPay", label: "待付款", value: consoleData.value?.awaitPay ?? 0 },
    { key: "awaitShip", label: "待发货", value: consoleData.value?.awaitShip ?? 0 },
    { key: "awaitAfterSale", label: "待售后", value: consoleData.value?.awaitAfterSale ?? 0 },
    { key: "awaitComment", label: "待回复", value: consoleData.value?.awaitComment ?? 0 }
]);

// 首页快捷功能：pinned 最多展示 7 个（原产物 WS=7）+「全部」
const funcList = computed(() => {
    const canSelfBuild = shopSettingStore.canSelfBuild;
    return [
        ...workbenchStore.pinnedKeys
            .map((key) => menuItemMap[key])
            .filter(Boolean)
            .filter((item) => canSelfBuild || !releaseProductKeys.includes(item.key))
            .filter((item) => !writeOffKeys.includes(item.key))
            .filter((item) => authorityStore.hasFuncAuth(item.authSn))
            .slice(0, 7)
            .map((item) => ({ key: item.key, name: item.name, icon: item.icon, path: item.path, adminPath: item.adminPath })),
        { key: "__all__", name: "全部", icon: "panel/quanbu.png", path: "/pages/allFunctions/index", adminPath: undefined as string | undefined }
    ];
});

const showDeveloping = () => {
    uni.showToast({ title: "功能开发中", icon: "none" });
};

const showTypePicker = ref(false);
const onTypeConfirm = (productType: number) => {
    navigate({ url: "/pages/product/edit", param: { act: "add", productType } });
};

const showAddMenu = ref(false);
// 原产物过滤条件照抄：「扫一扫」被恒排除（scan 分支不可达），其余按自建/权限过滤
const addMenuList = computed(() =>
    [
        { key: "releaseProduct", name: "发商品", icon: "common/add-product.svg", path: undefined as string | undefined },
        { key: "scan", name: "扫一扫", icon: "common/scan-QR.svg", path: "/pages/order/verify/index" },
        { key: "coupon", name: "优惠券", icon: "common/coupon.svg", path: "/pages/coupon/list" },
        { key: "shop", name: `我的${shopWord()}`, icon: "common/more-shop.svg", path: undefined as string | undefined }
    ].filter(
        (item) =>
            !(!shopSettingStore.canSelfBuild && item.key === "releaseProduct") &&
            item.key !== "scan" &&
            !(item.key === "releaseProduct" && !authorityStore.hasAuth("productManage")) &&
            !(item.key === "coupon" && !authorityStore.hasAuth("couponManage")) &&
            !(item.key === "scan" && !hasOrderAuth.value)
    )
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
        showDeveloping();
    }
};

const goDataCenter = () => {
    navigate({ url: "/pages/dataCenter/index" });
};
const goMessage = () => {
    const msgType = msgSummary.value?.latestMessage?.msgType;
    if (msgType) uni.setStorageSync(MESSAGE_INITIAL_MSGTYPE_KEY, msgType);
    navigate({ url: "/pages/message/index" });
};
const fetchMsgSummary = async () => {
    try {
        msgSummary.value = await getAdminMsgHomeSummary({});
    } catch {}
};

const onTodoClick = (item: any) => {
    if (item.key === "awaitPay" || item.key === "awaitShip") {
        if (!authorityStore.hasAuth("orderManage")) {
            uni.showToast({ title: "无权限", icon: "none" });
            return;
        }
        uni.setStorageSync(ORDER_INITIAL_TAB_KEY, "order");
        uni.setStorageSync(ORDER_INITIAL_STATUS_KEY, item.key === "awaitPay" ? "pending_pay" : "pending_ship");
        navigate({ url: "/pages/order/index" });
        return;
    }
    if (item.key === "awaitAfterSale") {
        if (!authorityStore.hasAuth("aftersalesManage")) {
            uni.showToast({ title: "无权限", icon: "none" });
            return;
        }
        uni.setStorageSync(ORDER_INITIAL_TAB_KEY, "aftersale");
        uni.setStorageSync(ORDER_INITIAL_STATUS_KEY, "1");
        navigate({ url: "/pages/order/index" });
        return;
    }
    if (item.key === "awaitComment") {
        if (userStore.adminType === "admin") {
            openAdminPath("/user/feedback/list?type=5,6&status=0", "会员留言");
        } else {
            if (!authorityStore.hasAuth("commentManage")) {
                uni.showToast({ title: "无权限", icon: "none" });
                return;
            }
            openAdminPath("/comment/list?status=0", "评价管理");
        }
    }
};

const onFuncClick = (item: any) => {
    if (item.key === "releaseProductNew") {
        showTypePicker.value = true;
        return;
    }
    if (item.key === "afterSaleOrder" || item.key === "orderManage") {
        uni.setStorageSync(ORDER_INITIAL_TAB_KEY, item.key === "afterSaleOrder" ? "aftersale" : "order");
        navigate({ url: "/pages/order/index" });
        return;
    }
    if (item.path) {
        navigate({ url: item.path });
    } else if (item.adminPath) {
        openAdminPath(item.adminPath, item.name);
    } else {
        showDeveloping();
    }
};

onShow(() => {
    workbenchStore.fetchPinned();
    if (userStore.token) {
        userStore.getShopInfo();
        shopSettingStore.fetchStoreSetting();
        (async () => {
            if (hasConsoleAuth.value) {
                try {
                    panelData.value = await getPanelIndex();
                } catch {}
            } else {
                panelData.value = undefined;
            }
        })();
        fetchMsgSummary();
    }
});
</script>

<style scoped>
.home {
    min-height:calc(100vh - var(--tabbar-height));
    background-color:#fff;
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
.stats {
    display:flex;
    padding:24rpx 0 8rpx;
}
.stat-item {
    flex:1;
    display:flex;
    flex-direction:column;
    align-items:center;
}
.stat-label {
    font-size:26rpx;
    color:#666;
}
.stat-value {
    margin:16rpx 0 10rpx;
    font-size:48rpx;
    font-weight:700;
    color:#1a1a1a;
    line-height:1;
}
.stat-sub {
    font-size:24rpx;
    color:#aaa;
}
.header-handle-box {
    display:flex;
    justify-content:center;
    align-items:center;
    padding:24rpx 0;
}
.header-handle {
    display:block;
    width:70rpx;
    height:28rpx;
}
.body {
    position:relative;
    z-index:2;
}
.todo-card {
    display:flex;
    margin:8rpx 24rpx 0;
    padding:36rpx 0;
    background:var(--general);
    border-radius:var(--radius) var(--radius) 0 0;
}
.todo-item {
    flex:1;
    display:flex;
    flex-direction:column;
    align-items:center;
}
.todo-value {
    font-size:40rpx;
    font-weight:700;
    color:#fff;
    line-height:1;
}
.todo-label {
    margin-top:14rpx;
    font-size:26rpx;
    color:rgba(255,255,255,.9);
}
.notice {
    display:flex;
    align-items:center;
    margin:8rpx 24rpx 0;
    padding:28rpx 0;
    border-bottom:1rpx solid #ebebeb;
}
.notice-icon {
    width:44rpx;
    height:44rpx;
}
.notice-tag {
    flex-shrink:0;
    margin-left:14rpx;
    font-size:28rpx;
    font-weight:600;
    color:#333;
}
.notice-text {
    flex:1;
    margin:0 16rpx;
    font-size:26rpx;
    color:#999;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.notice-badge {
    flex-shrink:0;
    min-width:32rpx;
    height:32rpx;
    padding:0 8rpx;
    box-sizing:border-box;
    background-color:#ff4d4f;
    border-radius:16rpx;
    font-size:22rpx;
    line-height:32rpx;
    text-align:center;
    color:#fff;
}
.section {
    padding:8rpx 0 24rpx;
}
.section-title {
    display:block;
    padding:28rpx 24rpx 12rpx;
    font-size:30rpx;
    font-weight:600;
    color:#1a1a1a;
}
.func-grid {
    display:flex;
    flex-wrap:wrap;
    padding:0 12rpx;
}
.func-item {
    width:25%;
    display:flex;
    flex-direction:column;
    align-items:center;
    padding:30rpx 0;
}
.func-icon {
    width:65rpx;
    height:65rpx;
}
.func-name {
    margin-top:12rpx;
    font-size:26rpx;
    color:#333;
}
.add-menu-mask {
    position:fixed;
    top:0;
    left:0;
    right:0;
    bottom:0;
    z-index:99;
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
