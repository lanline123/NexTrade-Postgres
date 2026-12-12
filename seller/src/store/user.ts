import { defineStore } from "pinia";
import { reactive, ref } from "vue";
import request from "@/utils/request";
import { getCurrentShopDetail } from "@/api/main";
import { useWorkbenchStore } from "@/store/workbench";
import { useShopSettingStore } from "@/store/shopSetting";
import { useAuthorityStore } from "@/store/authority";
import { TOKEN_KEY, USER_INFO_KEY, IDENTITY_READY_KEY, ADMIN_TYPE_KEY, SHOP_ID_KEY, SHOP_TYPE_KEY, SHOP_INFO_KEY } from "@/utils/storage";

export const useUserStore = defineStore("user", () => {
    const token = ref(uni.getStorageSync(TOKEN_KEY) || "");
    const adminType = ref(uni.getStorageSync(ADMIN_TYPE_KEY) || "");
    const shopId = ref(uni.getStorageSync(SHOP_ID_KEY) || "");
    const shopType = ref(Number(uni.getStorageSync(SHOP_TYPE_KEY)) || 0);
    const userInfo = ref<Record<string, any>>(uni.getStorageSync(USER_INFO_KEY) || {});
    const shopInfo = ref<Record<string, any>>(uni.getStorageSync(SHOP_INFO_KEY) || {});
    const authType = ref("");
    const serviceConfig = reactive({ url: "", openType: 0, show: 0, serviceType: 0, corpId: "" });
    const orderNum = ref<Record<string, any>>({});
    const memberCenterInfo = ref<Record<string, any>>({});
    let orderNumPromise: Promise<any> | null = null;
    let memberCenterPromise: Promise<any> | null = null;

    function clear() {
        token.value = "";
        adminType.value = "";
        shopId.value = "";
        shopType.value = 0;
        uni.removeStorageSync(TOKEN_KEY);
        uni.removeStorageSync(ADMIN_TYPE_KEY);
        uni.removeStorageSync(SHOP_ID_KEY);
        uni.removeStorageSync(SHOP_TYPE_KEY);
        uni.removeStorageSync(USER_INFO_KEY);
        uni.removeStorageSync(SHOP_INFO_KEY);
        uni.removeStorageSync(IDENTITY_READY_KEY);
        userInfo.value = {};
        shopInfo.value = {};
        orderNum.value = {};
        orderNumPromise = null;
        memberCenterInfo.value = {};
        memberCenterPromise = null;
        useWorkbenchStore().reset();
        useShopSettingStore().reset();
        useAuthorityStore().reset();
    }

    async function logout() {
        try {
            await request({ url: "user/user/logout", method: "post" });
        } catch {
        } finally {
            clear();
            authType.value = "";
            uni.reLaunch({ url: "/pages/login/index" });
        }
    }

    function setUserInfo(info: Record<string, any>) {
        userInfo.value = info;
        uni.setStorageSync(USER_INFO_KEY, info);
    }
    function setToken(value: string) {
        token.value = value;
        uni.setStorageSync(TOKEN_KEY, value);
    }
    function setAdminType(value: string) {
        const changed = adminType.value !== value;
        adminType.value = value;
        uni.setStorageSync(ADMIN_TYPE_KEY, value);
        if (changed) useAuthorityStore().reset();
    }
    function setShopId(value: any) {
        const changed = String(shopId.value) !== String(value);
        shopId.value = value;
        uni.setStorageSync(SHOP_ID_KEY, value);
        if (changed) {
            useWorkbenchStore().reset();
            useShopSettingStore().reset();
            useAuthorityStore().reset();
        }
    }
    function setShopType(value: any) {
        shopType.value = Number(value) || 0;
        uni.setStorageSync(SHOP_TYPE_KEY, shopType.value);
    }
    function setAuthType(value: string) {
        authType.value = value;
    }
    function setShopInfo(info: Record<string, any>) {
        shopInfo.value = info || {};
        uni.setStorageSync(SHOP_INFO_KEY, shopInfo.value);
    }

    async function getUserInfo() {
        try {
            setUserInfo(await request({ url: "authority/adminUser/mineDetail", method: "get" }));
        } catch {}
    }
    async function getShopInfo() {
        try {
            const data = await getCurrentShopDetail();
            setShopInfo(data);
            if (data?.shopType !== undefined) setShopType(data.shopType);
            return data;
        } catch {}
    }
    async function getServiceConfigData() {
        try {
            const data = await request({ url: "home/home/getCustomerServiceConfig", method: "get" });
            Object.assign(serviceConfig, data);
        } catch {}
    }
    async function getOrderNum(force = false): Promise<Record<string, any>> {
        if (!token.value) {
            orderNum.value = {};
            return orderNum.value;
        }
        if (!orderNumPromise || force) {
            orderNumPromise = (async () => {
                try {
                    const data = await request({ url: "user/order/orderNum", method: "get" });
                    orderNum.value = data || {};
                    return orderNum.value;
                } catch {
                    return orderNum.value;
                } finally {
                    orderNumPromise = null;
                }
            })();
        }
        return orderNumPromise;
    }
    async function getMemberCenterInfo(force = false): Promise<Record<string, any>> {
        if (!token.value) {
            memberCenterInfo.value = {};
            return memberCenterInfo.value;
        }
        if (!memberCenterPromise || force) {
            memberCenterPromise = (async () => {
                try {
                    const data = await request({ url: "user/user/memberCenter", method: "get" });
                    memberCenterInfo.value = data || {};
                    return memberCenterInfo.value;
                } catch {
                    return memberCenterInfo.value;
                } finally {
                    memberCenterPromise = null;
                }
            })();
        }
        return memberCenterPromise;
    }

    return {
        token,
        adminType,
        shopId,
        shopType,
        userInfo,
        shopInfo,
        authType,
        serviceConfig,
        orderNum,
        memberCenterInfo,
        logout,
        clear,
        setUserInfo,
        setToken,
        setAdminType,
        setShopId,
        setShopType,
        setAuthType,
        getUserInfo,
        setShopInfo,
        getShopInfo,
        getServiceConfigData,
        getOrderNum,
        getMemberCenterInfo
    };
});
