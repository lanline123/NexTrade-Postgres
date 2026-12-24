/**
 * 搜索页 模块【我方新增】（小米式搜索入口整页：搜索框 + AI 搜索开关 +
 * 搜索历史 + 猜你想搜 + 横幅轮播 + 榜单 + 底部 AI 钮）
 *
 * 注册口径：type "searchPage"、label「搜索页」、url "mobileSearch"（与
 * mobileSearchResult 同 url，靠 toolbarGroup/type 分流，见 contract/constants）、
 * platform "mobile-search"、toolbarGroup "search"（新组，页签「搜索」，排在
 * 「搜索结果」前）、order 70、exclusive: true（与 mobileSearchResult 互补
 * 共存、各自单例，见 store.canAddModule 的 SEARCH_PAIR_TYPES 特例）。
 * 配置模型与默认值引 shared/search-page/model（admin 与前台共引单一源）。
 */
import { registerModule } from "../../../contract/moduleRegistry";
import { normalizeSearchPageConfig } from "../../../../../../../shared/search-page/model";

registerModule({
    type: "searchPage",
    label: "搜索页",
    desc: "搜索入口整页：占位热词、AI 搜索、历史与猜你想搜、横幅和榜单。",
    icon: '<i class="h5-mod-ico">🔎</i>',
    url: "mobileSearch",
    platform: "mobile-search",
    toolbarGroup: "search",
    order: 70,
    exclusive: true,
    preview: () => import("./Preview"),
    settings: () => import("./Settings"),
    // defaultSearchPageConfig 是只读常量，normalize(undefined) 给可编辑深拷贝
    getDefaultValue: () => normalizeSearchPageConfig(undefined)
});
