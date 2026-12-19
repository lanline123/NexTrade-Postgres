/**
 * 商品轮播 模块（契约自 view/admin editor/modules/mobilePro/productCarousel/index.ts 逐字段移植）
 *
 * defaults 直接采用共享 defaultProductCarousel（含演示项 defaultProductCarouselDemoItems，
 * 与原版 src/modules/index 单一来源一致）；原版 enabled: isPro 省略（我方即 pro 版）。
 */
import { registerModule } from "../../../contract/moduleRegistry";
import { cloneDeep, defaultProductCarousel } from "../../../contract/sharedDefaults";

/**
 * 与旧 mobilePro/productCarousel/index.ts productCarouselDefaults 逐字段一致（契约），
 * 另加我方新增的顶层商品来源四字段（原版无）：productSelectType 1 手动选品
 * （productList 快照，旧数据无此字段即按 1）/ 2 按分类 / 3 按标签；
 * productCategoryId 为标量分类 id（0=未选）、productTag 为 best/new/hot、
 * productNumber 为分类/标签来源的取数数量。口径与 useDecorateProductList 一致。
 * 来源字段只加在本模块 defaults 上，不动共享 defaultProductCarousel。
 */
export const productCarouselDefaults = {
    ...defaultProductCarousel,
    productSelectType: 1,
    productCategoryId: 0,
    productTag: "best",
    productNumber: 10
};

registerModule({
    type: "productCarousel",
    label: "商品轮播",
    icon: '<i class="h5-mod-ico">🎠</i>',
    url: "mobilePro",
    platform: "mobile",
    order: 29,
    preview: () => import("./Preview"),
    settings: () => import("./Settings"),
    getDefaultValue: () => cloneDeep(productCarouselDefaults)
});
