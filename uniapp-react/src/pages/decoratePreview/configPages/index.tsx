import { lazy, Suspense } from "react";
import { View } from "@tarojs/components";

import type { ConfigPageBranch, ConfigPageSlot } from "./resolve";

/**
 * 整页配置型页型（分类 4 / 登录 5 / 搜索 6 / 商品详情 8）的预览分发。
 *
 * 由 decoratePreview 在 resolveConfigPageBranch 命中时渲染（替代通用分发器
 * DecorateModules）：整页只渲染对应真实页面分支，根节点是预览根的唯一子
 * 元素——预览页的布局测量据此把整页映射为配置模块的槽位（见
 * decoratePreview/index.tsx 的 reportLayout 分支口径）。
 *
 * 搜索页（6）双模块：searchPage（入口页）与 mobileSearchResult（结果页）
 * 各占一个槽位、按 moduleList 顺序上下排布，根节点子元素与槽位一一对应，
 * 编辑器覆盖层可分别点选；只配其一时单槽位，与此前一致。
 *
 * 各分支均懒加载：分支组件会拉起分类/登录/搜索/商品页的子组件树，pt1/2/3 等
 * 常规页型走通用分发时不付这份体积（与 MODULE_REGISTRY 的 lazy 口径一致）。
 */
const CategoryConfigPreview = lazy(() => import(/* webpackChunkName: "preview-category" */ "./CategoryConfigPreview"));
const LoginConfigPreview = lazy(() => import(/* webpackChunkName: "preview-login" */ "./LoginConfigPreview"));
const SearchConfigPreview = lazy(() => import(/* webpackChunkName: "preview-search" */ "./SearchConfigPreview"));
const SearchPageConfigPreview = lazy(
    () => import(/* webpackChunkName: "preview-search-page" */ "./SearchPageConfigPreview")
);
const ProductConfigPreview = lazy(() => import(/* webpackChunkName: "preview-product" */ "./ProductConfigPreview"));

function renderSlot(branch: ConfigPageBranch, slot: ConfigPageSlot, previewProductId?: number) {
    if (branch.pageType === 4) return <CategoryConfigPreview module={slot.module} type={slot.type} />;
    if (branch.pageType === 5) return <LoginConfigPreview module={slot.module} />;
    if (branch.pageType === 6 || branch.pageType === 10) {
        return slot.type === "searchPage" ? (
            <SearchPageConfigPreview module={slot.module} />
        ) : (
            <SearchConfigPreview module={slot.module} />
        );
    }
    if (branch.pageType === 8) {
        return <ProductConfigPreview module={slot.module} type={slot.type} previewProductId={previewProductId} />;
    }
    return null;
}

export default function ConfigPagePreview({ branch, previewProductId }: { branch: ConfigPageBranch; previewProductId?: number }) {
    // 旧调用方/测试可能只给单槽位字段：slots 缺失时按首模块兜底成单槽位
    const slots: ConfigPageSlot[] =
        branch.slots && branch.slots.length > 0
            ? branch.slots
            : [{ index: branch.index, type: branch.type, module: branch.module }];
    return (
        <View className="decorate-preview__config-page">
            {slots.map((slot) => (
                <View key={`${slot.index}-${slot.type}`} className="decorate-preview__config-section">
                    <Suspense fallback={null}>{renderSlot(branch, slot, previewProductId)}</Suspense>
                </View>
            ))}
        </View>
    );
}
