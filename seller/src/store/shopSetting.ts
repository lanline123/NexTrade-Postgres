import { defineStore } from "pinia";
import { computed, ref } from "vue";
import request from "@/utils/request";
import { useUserStore } from "@/store/user";

const INDEPENDENT_KEY = "storeIndependentGoods";
const ASSIGN_KEY = "storeAssignProductSettings";

function readAssignCache(): Record<string, any> {
    try {
        const cached = uni.getStorageSync(ASSIGN_KEY);
        if (cached && typeof cached === "object") return cached;
        if (typeof cached === "string" && cached) return JSON.parse(cached);
    } catch {}
    return {};
}

export const useShopSettingStore = defineStore("shopSetting", () => {
    const cachedIndependent = uni.getStorageSync(INDEPENDENT_KEY);
    const storeIndependentGoods = ref<number | undefined>(cachedIndependent !== "" && cachedIndependent != null ? Number(cachedIndependent) : undefined);
    const assignCache = readAssignCache();
    const storeAssignProductName = ref<number | undefined>(assignCache.storeAssignProductName);
    const storeAssignProductImage = ref<number | undefined>(assignCache.storeAssignProductImage);
    const storeAssignProductPrice = ref<number | undefined>(assignCache.storeAssignProductPrice);
    const storeUseSoloProductStock = ref<number | undefined>(assignCache.storeUseSoloProductStock);
    let pending: Promise<void> | null = null;

    const canSelfBuild = computed(() => Number(useUserStore().shopType) !== 2 || storeIndependentGoods.value !== 0);
    const isPlatformAssignedProduct = (vendorId: any, enabled = true): boolean => {
        if (Number(useUserStore().shopType) !== 2 || !enabled) return false;
        return vendorId == null || vendorId === "" || Number(vendorId) === 0;
    };

    async function fetchStoreSetting(force = false): Promise<void> {
        if (pending && !force) return pending;
        pending = (async () => {
            try {
                const data = await request({ url: "setting/config/storeSettings", method: "get" });
                if (!data) return;
                if (data.storeIndependentGoods !== undefined) {
                    storeIndependentGoods.value = Number(data.storeIndependentGoods);
                    uni.setStorageSync(INDEPENDENT_KEY, storeIndependentGoods.value);
                }
                if (data.storeAssignProductName !== undefined) storeAssignProductName.value = Number(data.storeAssignProductName);
                if (data.storeAssignProductImage !== undefined) storeAssignProductImage.value = Number(data.storeAssignProductImage);
                if (data.storeAssignProductPrice !== undefined) storeAssignProductPrice.value = Number(data.storeAssignProductPrice);
                if (data.storeUseSoloProductStock !== undefined) storeUseSoloProductStock.value = Number(data.storeUseSoloProductStock);
                uni.setStorageSync(ASSIGN_KEY, {
                    storeAssignProductName: storeAssignProductName.value,
                    storeAssignProductImage: storeAssignProductImage.value,
                    storeAssignProductPrice: storeAssignProductPrice.value,
                    storeUseSoloProductStock: storeUseSoloProductStock.value
                });
            } catch {
            } finally {
                pending = null;
            }
        })();
        return pending;
    }

    function reset() {
        storeIndependentGoods.value = undefined;
        storeAssignProductName.value = undefined;
        storeAssignProductImage.value = undefined;
        storeAssignProductPrice.value = undefined;
        storeUseSoloProductStock.value = undefined;
        pending = null;
        uni.removeStorageSync(INDEPENDENT_KEY);
        uni.removeStorageSync(ASSIGN_KEY);
    }

    return {
        storeIndependentGoods,
        storeAssignProductName,
        storeAssignProductImage,
        storeAssignProductPrice,
        storeUseSoloProductStock,
        fetchStoreSetting,
        canSelfBuild,
        isPlatformAssignedProduct,
        isAssignExamineLocked: (vendorId: any, enabled = true) => isPlatformAssignedProduct(vendorId, enabled),
        isAssignNameLocked: (vendorId: any, enabled = true) => isPlatformAssignedProduct(vendorId, enabled) && storeAssignProductName.value === 0,
        isAssignImageLocked: (vendorId: any, enabled = true) => isPlatformAssignedProduct(vendorId, enabled) && storeAssignProductImage.value === 0,
        isAssignPriceLocked: (vendorId: any, enabled = true) => isPlatformAssignedProduct(vendorId, enabled) && storeAssignProductPrice.value === 0,
        isAssignStockLocked: (vendorId: any, enabled = true) => isPlatformAssignedProduct(vendorId, enabled) && storeUseSoloProductStock.value === 0,
        reset
    };
});
