import { useEffect, useState } from "react";
import { getProductsList } from "@/api/common";

interface Source {
    productSelectType?: string | number;
    productIds?: (string | number)[] | string;
    productCategoryId?: (string | number)[] | number | string;
    productTag?: string;
    productNumber?: number | string;
}

const validId = (id: number) => Number.isSafeInteger(id) && id > 0;

export function useModuleProducts(source: Source | null | undefined, shopId: number, includeCardPromotions = false) {
    const [list, setList] = useState<any[]>([]);
    const type = Number(source?.productSelectType ?? 1);
    const raw = source?.productIds;
    const selected = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [];
    const ids = type === 1 ? selected.map(Number).filter(validId).join(",") : "";
    const path = source?.productCategoryId;
    const categoryId = type === 2 ? Number(Array.isArray(path) ? path[path.length - 1] : path) : 0;
    const introType = type === 3 ? String(source?.productTag ?? "").trim() : undefined;
    const size = type === 1 ? (ids ? ids.split(",").length : 0) : Number(source?.productNumber);

    useEffect(() => {
        setList([]);
        const params: Record<string, string | number> = { page: 1 };
        if (type === 1 && ids) params.ids = ids;
        else if (type === 2 && validId(categoryId)) params.categoryId = categoryId;
        else if (type === 3 && introType) params.introType = introType;
        else if (type !== 4) return;
        if (validId(size)) params.size = size;
        if (shopId > 0) params.shopId = shopId;
        if (includeCardPromotions) params.includeCardPromotions = "true";

        // An earlier source may finish after the editor has already switched to a different one.
        let cancelled = false;
        getProductsList(params).then(result => {
            if (!cancelled) setList(Array.isArray(result?.records) ? result.records : []);
        }).catch(() => {
            if (!cancelled) setList([]);
        });
        return () => { cancelled = true; };
    }, [type, ids, categoryId, introType, size, shopId, includeCardPromotions]);

    return list;
}
