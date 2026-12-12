import { defineStore } from "pinia";
import { ref } from "vue";
import { getCurrency } from "@/api/main";

// 货币 store（原产物定义在 format-price chunk 内）
export const useCurrencyStore = defineStore("currency", () => {
    const currencyList = ref<any[]>([]);
    const currentCurrencyData = ref<Record<string, any>>({});
    const cachedData = ref<any>(uni.getStorageSync("currencyData") || null);

    function setDefaultData(data: any) {
        currentCurrencyData.value = data;
        cachedData.value = data;
        uni.setStorageSync("currencyData", data);
    }

    async function fetchCurrencyList() {
        try {
            const list = await getCurrency();
            currencyList.value = list;
            if (cachedData.value) {
                setDefaultData(cachedData.value);
                return;
            }
            const defaultItem = list.find((item: any) => item.isDefault === 1);
            setDefaultData(defaultItem);
        } catch {}
    }

    return { currencyList, currentCurrencyData, fetchCurrencyList, setDefaultData };
});
