import request from "@/utils/request";
import { formatArguments } from "@/utils/requestArguments";
import type { ApiEnvelope } from "@/types/api";
import type { SearchFilterResult, ProductFilterResult, ProductFilterParams, ProductListResponse } from "@/types/search/search";
import type { StoreSearchParams, StoreSearchResponse } from "@/types/search/storeSearch";

/**
 * @description 获取分类面包屑树
 * @param id 分类ID
 * @returns 从根到当前分类的路径
 */
export const getCategoryTree = (id?: number) => {
    return request<SearchFilterResult>({
        url: "category/category/parentTree",
        method: "get",
        params: { id }
    });
};

/**
 * @description 获取商品筛选项
 * @param data 搜索条件
 * @returns 品牌、属性等筛选项
 */
export const getCategoryProductFilter = (data: ProductFilterParams) => {
    return request<ProductFilterResult>({
        url: "search/search/getFilter",
        method: "post",
        // 后端 DTO 不接受空串/空数组（如 max:"" 期望 Decimal）：发送前剔除空值，
        // 与 GET 的 formatArguments 口径一致（原版 Java 后端容忍空串，Rust 不容忍）。
        data: formatArguments(data as unknown as Record<string, any>) as unknown as ProductFilterParams
    });
};

/**
 * @description 搜索商品列表
 * @param data 搜索条件
 * @returns 商品列表
 */
export const getCategoryProduct = (data: ProductFilterParams) => {
    return request<ProductListResponse>({
        url: "search/search/getProduct",
        method: "post",
        // 同 getCategoryProductFilter：剔除空值后再发，否则 max:""/brand:[] 等
        // 会被后端反序列化拒绝（400），搜索结果页恒空态。
        data: formatArguments(data as unknown as Record<string, any>) as unknown as ProductFilterParams
    });
};

/**
 * @description 获取店铺分类面包屑树
 * @param id 店铺分类ID
 * @returns 分类路径
 */
export const getShopCategoryTree = (id?: number) => {
    return request<any>({
        url: `shop/category/parentTree?id=${id}`,
        method: "get"
    });
};

/**
 * @description 获取ES搜索属性建议
 * @param params 搜索关键词等
 * @returns 属性筛选建议
 */
export const getSearchEsFilter = (params: object) => {
    return request<any>({
        url: "search/search/getAttributeSuggestions",
        method: "get",
        params
    });
};

/**
 * @description 门店聚合搜索
 * @param params 关键词、经纬度、门店筛选、分页
 * @returns 以门店为单位聚合的商品列表，每店最多 10 个商品
 */
export const getStoreProduct = (params: StoreSearchParams) => {
    return request<StoreSearchResponse>({
        url: "o2o/storeSearch/getStoreProduct",
        method: "get",
        params
    });
};

/**
 * @description 搜索输入联想（与 PC PcSearchBox 同端点 search/searchGuess/index）
 * @param keyword 当前输入词
 * @returns 联想词列表 [{ keyword }]
 */
export const getSearchGuess = (keyword: string) => {
    return request<any>({
        url: "search/searchGuess/index",
        method: "get",
        params: { keyword }
    });
};

/** 猜你想搜推荐词条（与 shared/search-page/model 的 SearchGuessWord 同形） */
export interface SearchRecommendWord {
    text: string;
    badge?: string;
    source?: "personal" | "hot" | "new";
}

export interface SearchRecommendParams {
    /** 本地搜索历史（后端据此算个人相关词，并从结果中排除这些词） */
    history: string[];
    limit: number;
    usePersonal: boolean;
    useHot: boolean;
    useNew: boolean;
}

/**
 * @description 记录一次真实搜索词（供全站热词统计；fire-and-forget，失败静默）
 * @param keyword 已提交的搜索词
 */
export const recordSearchKeyword = (keyword: string) => {
    return request<any>({
        url: "search/searchGuess/record",
        method: "post",
        data: { keyword }
    });
};

/**
 * @description 猜你想搜千人千面推荐：个人历史相关→全站热词→新品词，
 * 后端已排除 history 并去重；手配词不在此接口内，前台合并时手配优先。
 * @param data 历史 + 条数上限 + 三来源开关（装修配置）
 * @returns [{ text, badge, source }]（personal→hot→new 顺序）
 */
export const getSearchRecommend = (data: SearchRecommendParams) => {
    // request<T> 的 T 是完整响应信封（T extends ResponseData，返回 T["data"]），
    // 不能直接传数组类型 SearchRecommendWord[]，否则 typecheck 报 TS2344 约束不满足。
    return request<ApiEnvelope<SearchRecommendWord[]>>({
        url: "search/searchGuess/recommend",
        method: "post",
        data
    });
};
