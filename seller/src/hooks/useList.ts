import { ref } from "vue";
import { onReachBottom, onUnload, getCurrentInstance } from "@dcloudio/uni-app";
import { getProductPromotion } from "@/api/product";

export interface UseListOptions {
    immediate?: boolean;
    needReachBottom?: boolean;
    needPromotionList?: boolean;
    params?: Record<string, any>;
    path?: { dataKey?: string; totalKey?: string; pageKey?: string; sizeKey?: string };
    manageData?: (data: any[]) => void;
}

// 列表分页 hook（照抄原产物 useList chunk）
export function useList(apiFn: (params: any) => Promise<any>, options: UseListOptions) {
    const data = ref<any[]>([]);
    const promotionList = ref<Record<string, any>>({});
    const total = ref(0);
    const isLoading = ref(true);
    const isLoadMore = ref(false);
    const error = ref<Error | null>(null);
    let requestSeq = 0;
    let loadedPage = 0;
    let unloaded = false;
    if (getCurrentInstance()) {
        onUnload(() => {
            unloaded = true;
            requestSeq++;
            isLoading.value = false;
            isLoadMore.value = false;
        });
    }
    const extraParams = ref<Record<string, any>>({});
    const { immediate = false, needReachBottom = true, needPromotionList = false, params = {}, path = {} } = options;
    const { dataKey = "list", totalKey = "total", pageKey = "page", sizeKey = "size" } = path;
    if (!params[pageKey]) params[pageKey] = 1;
    if (!params[sizeKey]) params[sizeKey] = 10;

    const getList = async (input?: any) => {
        if (unloaded) return;
        const seq = ++requestSeq;
        error.value = null;
        try {
            let overrides: Record<string, any> = {};
            if (input !== undefined) {
                overrides = (typeof input === "function" ? input() : input) || {};
                if (overrides[pageKey] !== undefined) params[pageKey] = overrides[pageKey];
                if (overrides[sizeKey] !== undefined) params[sizeKey] = overrides[sizeKey];
                const rest = { ...overrides };
                delete rest[pageKey];
                delete rest[sizeKey];
                extraParams.value = rest;
            }
            const query = { ...params, ...extraParams.value, ...overrides };
            const page = Number(query[pageKey]);
            isLoadMore.value = page > 1;
            isLoading.value = !isLoadMore.value;
            if (page === 1) {
                loadedPage = 0;
                total.value = 0;
                promotionList.value = {};
                data.value = [];
            }
            const result = await apiFn(query);
            if (seq !== requestSeq) return;
            const list = dataKey === "" ? result : result[dataKey] ?? [];
            data.value = page === 1 ? list : [...data.value, ...list];
            total.value = result[totalKey] ?? 0;
            loadedPage = page;
            if (needPromotionList && list.length) {
                try {
                    const products = list.map((item: any) => ({ productId: item.productId }));
                    const promotion = await getProductPromotion({ products, from: "list" });
                    if (seq !== requestSeq) return;
                    promotionList.value = { ...promotionList.value, ...promotion };
                } catch (err) {
                    if (seq !== requestSeq) return;
                }
            }
            if (options.manageData) options.manageData(data.value);
            return result;
        } catch (err) {
            if (seq !== requestSeq) return;
            error.value = err instanceof Error ? err : new Error(String(err));
        } finally {
            if (seq === requestSeq) {
                isLoading.value = false;
                isLoadMore.value = false;
            }
        }
    };

    const reachBottom = () => {
        if (!isLoading.value && !isLoadMore.value && loadedPage > 0 && loadedPage < Math.ceil(total.value / params[sizeKey])) {
            params[pageKey] = loadedPage + 1;
            return getList();
        }
    };

    if (needReachBottom) onReachBottom(reachBottom);
    if (immediate) getList();

    return {
        data,
        promotionList,
        total,
        isLoading,
        isLoadMore,
        error,
        getList,
        reachBottom,
        resetState: () => {
            requestSeq++;
            loadedPage = 0;
            data.value = [];
            promotionList.value = {};
            total.value = 0;
            error.value = null;
            isLoading.value = false;
            isLoadMore.value = false;
            params[pageKey] = 1;
            extraParams.value = {};
        }
    };
}
export default useList;
