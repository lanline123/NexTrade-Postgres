<template>
    <tig-popup :show="visible" position="left" :round="0" :show-close="false" :custom-style="{ width: '90vw' }" @update:show="visible = $event">
        <view class="shop-drawer shop-switch-kseller0012">
            <scroll-view scroll-y class="drawer-side">
                <view class="side-inner" :style="{ paddingTop: statusBarPadding }">
                    <view v-if="loading" class="side-loading">加载中…</view>
                    <template v-else>
                        <view v-if="canSwitchAdmin" :class="['side-item', { 'is-active': isAdmin }]" @click="switchToAdmin">
                            <view class="side-avatar-wrap">
                                <image class="side-avatar" :src="adminLogo" mode="aspectFill"></image>
                                <view v-if="isAdmin" class="side-dot"></view>
                            </view>
                            <text class="side-name">管理后台</text>
                        </view>
                        <view
                            v-for="shop in shopList"
                            :key="shop.shopId"
                            :class="['side-item', { 'is-active': isCurrentShop(shop) }]"
                            @click="switchToShop(shop)"
                        >
                            <view class="side-avatar-wrap">
                                <image class="side-avatar" :src="shop.shopLogo || shopLogo" mode="aspectFill"></image>
                                <view v-if="isCurrentShop(shop)" class="side-dot"></view>
                            </view>
                            <text class="side-name">{{ shop.shopTitle }}</text>
                        </view>
                    </template>
                </view>
            </scroll-view>
            <view class="drawer-main">
                <view class="main-top" :style="{ paddingTop: statusBarPadding }">
                    <text class="main-title">{{ mainTitle }}</text>
                    <view v-if="!isAdmin" class="score-card">
                        <view class="score-overall">
                            <text class="score-overall-label">综合体验分</text>
                            <text class="score-overall-value">{{ overallScore }}</text>
                        </view>
                        <view class="score-grid">
                            <view v-for="cell in scoreCells" :key="cell.label" class="score-cell">
                                <text class="score-cell-label">{{ cell.label }}</text>
                                <text class="score-cell-value">{{ cell.value }}</text>
                            </view>
                        </view>
                    </view>
                </view>
                <view class="main-bottom">
                    <view class="logout-btn" hover-class="logout-btn--hover" :hover-stay-time="80" @click="onLogout">
                        <image class="logout-icon" :src="staticResource('common/log-out.svg')" mode="aspectFit"></image>
                        <text class="logout-text">退出</text>
                    </view>
                </view>
            </view>
        </view>
    </tig-popup>
    <tig-confirm ref="confirmRef" :z-index="2000"></tig-confirm>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useUserStore } from "@/store/user";
import { useAuthorityStore } from "@/store/authority";
import { useConfigStore } from "@/store/config";
import { getMyShop, getShopDetail } from "@/api/main";
import { staticResource, shopWord } from "@/utils/index";
import { adminLogo, shopLogo } from "@/utils/logo";

const props = withDefaults(defineProps<{ show?: boolean }>(), { show: false });
const emit = defineEmits(["update:show"]);

const userStore = useUserStore();
const authorityStore = useAuthorityStore();
const configStore = useConfigStore();

const visible = computed({
    get: () => props.show,
    set: (value: boolean) => emit("update:show", value)
});
const statusBarHeight = ref(uni.getSystemInfoSync().statusBarHeight || 20);
const statusBarPadding = computed(() => statusBarHeight.value + "px");

const scoreData = ref<Record<string, any>>({});
const formatScore = (value: any): string => {
    const num = Number(value);
    return Number.isFinite(num) && num > 0 ? num.toFixed(1) : "4.8";
};
const overallScore = computed(() => formatScore(scoreData.value.productScore));
const scoreCells = computed(() => [
    { label: "宝贝质量", value: formatScore(scoreData.value.productScore) },
    { label: "物流速度", value: formatScore(scoreData.value.shopStar) },
    { label: "服务保障", value: formatScore(scoreData.value.shopStar) }
]);

const isAdmin = computed(() => userStore.adminType === "admin");
const accountAdminType = ref("");
const canSwitchAdmin = computed(() => accountAdminType.value === "admin" || isAdmin.value);
const mainTitle = computed(() => (isAdmin.value ? "管理后台" : userStore.shopInfo?.shopTitle || "商家工作台"));

const loading = ref(false);
const shopList = ref<any[]>([]);
const confirmRef = ref<any>(null);
const isCurrentShop = (shop: any) => String(shop.shopId) === String(userStore.shopId);

const switchToShop = async (shop: any) => {
    if (isCurrentShop(shop)) return;
    const confirmed = await confirmRef.value?.showModal({ title: `切换${shopWord()}`, content: `确认切换到「${shop.shopTitle}」吗？` });
    if (!confirmed) return;
    uni.showLoading({ title: "切换中", mask: true });
    userStore.setAdminType("shop");
    userStore.setShopId(shop.shopId);
    userStore.setShopType(shop.shopType);
    try {
        await userStore.getUserInfo();
        await authorityStore.fetchAuthority();
        await configStore.getAdminBaseData();
    } catch {
    } finally {
        uni.hideLoading();
    }
    uni.reLaunch({ url: "/pages/index/index" });
};

const switchToAdmin = async () => {
    if (isAdmin.value) return;
    const confirmed = await confirmRef.value?.showModal({ title: "切换到管理后台", content: "确认切换到平台管理后台吗？" });
    if (!confirmed) return;
    uni.showLoading({ title: "切换中", mask: true });
    userStore.setAdminType("admin");
    userStore.setShopId("");
    userStore.setShopType(0);
    try {
        await userStore.getUserInfo();
        await authorityStore.fetchAuthority();
        await configStore.getAdminBaseData();
    } catch {
    } finally {
        uni.hideLoading();
    }
    uni.reLaunch({ url: "/pages/index/index" });
};

const onLogout = async () => {
    const confirmed = await confirmRef.value?.showModal({ title: "退出登录", content: "确认退出当前登录账号吗？" });
    if (confirmed) await userStore.logout();
};

watch(
    () => props.show,
    (value) => {
        if (!value) return;
        (async () => {
            loading.value = true;
            try {
                const data = await getMyShop({ sortField: "lastLoginTime" });
                const records = data?.shop?.records || [];
                shopList.value = records.filter((shop: any) => Number(shop.shopType) === 1 || Number(shop.shopType) === 2);
                accountAdminType.value = data?.userinfo?.adminType || "";
            } catch {
            } finally {
                loading.value = false;
            }
        })();
        (async () => {
            if (userStore.shopId) {
                try {
                    const data = await getShopDetail(userStore.shopId);
                    scoreData.value = { shopStar: data?.shopStar, productScore: data?.productScore };
                } catch {
                    scoreData.value = {};
                }
            } else {
                scoreData.value = {};
            }
        })();
    }
);
</script>

<style scoped>
.shop-drawer {
    display:flex;
    width:90vw;
    height:100vh;
    background-color:#fff;
    overflow:hidden;
}
.drawer-side {
    flex-shrink:0;
    width:180rpx;
    height:100%;
    background-color:#f5f6f8;
}
.side-inner {
    padding-bottom:calc(40rpx + env(safe-area-inset-bottom));
}
.side-loading {
    padding:40rpx 0;
    text-align:center;
    font-size:24rpx;
    color:#999;
}
.side-item {
    display:flex;
    flex-direction:column;
    align-items:center;
    padding:24rpx 12rpx;
}
.side-avatar-wrap {
    position:relative;
    width:92rpx;
    height:92rpx;
}
.side-avatar {
    width:92rpx;
    height:92rpx;
    border-radius:50%;
    background-color:#fff;
    box-sizing:border-box;
}
.side-item.is-active .side-avatar {
    border:4rpx solid var(--main-bg, #3d5efe);
}
.side-dot {
    position:absolute;
    right:2rpx;
    bottom:2rpx;
    width:22rpx;
    height:22rpx;
    border-radius:50%;
    background-color:#07c160;
    border:3rpx solid #f5f6f8;
}
.side-name {
    margin-top:12rpx;
    max-width:100%;
    font-size:22rpx;
    color:#666;
    text-align:center;
    overflow:hidden;
    text-overflow:ellipsis;
    white-space:nowrap;
}
.side-item.is-active .side-name {
    color:#1a1a1a;
    font-weight:600;
}
.drawer-main {
    flex:1;
    display:flex;
    flex-direction:column;
    height:100%;
    overflow:hidden;
}
.main-top {
    flex:1;
    padding:0 40rpx;
    overflow-y:auto;
}
.main-title {
    display:block;
    margin-top:32rpx;
    font-size:40rpx;
    font-weight:700;
    color:#1a1a1a;
    line-height:1.3;
}
.score-card {
    margin-top:32rpx;
    padding:28rpx;
    background-color:#f7f8fa;
    border-radius:16rpx;
}
.score-overall {
    display:flex;
    align-items:baseline;
}
.score-overall-label {
    font-size:28rpx;
    color:#333;
}
.score-overall-value {
    margin-left:20rpx;
    font-size:30rpx;
    font-weight:700;
    color:#1a1a1a;
}
.score-grid {
    display:flex;
    margin-top:28rpx;
}
.score-cell {
    flex:1;
    display:flex;
    flex-direction:column;
    align-items:flex-start;
}
.score-cell-label {
    font-size:26rpx;
    color:#666;
}
.score-cell-value {
    margin-top:12rpx;
    font-size:28rpx;
    color:#1a1a1a;
}
.main-bottom {
    display:flex;
    justify-content:flex-end;
    padding:24rpx 40rpx;
    padding-bottom:calc(40rpx + env(safe-area-inset-bottom));
}
.logout-btn {
    display:flex;
    flex-direction:column;
    align-items:center;
    padding:8rpx 16rpx;
}
.logout-btn--hover {
    opacity:.6;
}
.logout-icon {
    width:44rpx;
    height:44rpx;
}
.logout-text {
    margin-top:8rpx;
    font-size:24rpx;
    color:#333;
}
</style>
