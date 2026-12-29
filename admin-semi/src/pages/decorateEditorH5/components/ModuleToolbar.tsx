/**
 * 模块工具栏（移植自 view/admin editor/components/ModuleToolbar.vue）
 *
 * 结构：外壳 .theme-toolbar / .theme-menu-con（295px，见 decorate.css）内为
 * 上下文页签（Semi Tabs；2026-12-24 用户裁定取消基础/高级、只按功能分类：
 * 首页/活动页为单页签「模块库」，内含商品/营销活动/图文广告/导航搜索/
 * 公告标题/店铺/辅助 7 个功能折叠组；会员/分类中心/商品详情/登录/搜索
 * 保留上下文专属页签与组名）；每个页签内是标准模块库 LibraryPanel
 * （components/decorate；折叠分组 + 图标卡片三列网格，与 PC 编辑器同组件同
 * 样式，2026-11-17 标准编辑器 Step 2 接入）。本文件只负责数据映射与添加动作。
 * 添加两路：点击添加（末尾/约束位）与拖拽添加（2026-11-18：pointer 长按拖入
 * 画布，按落点插入，控制器在 canvasBridge）；约束校验收敛到 store。
 * 点击口径（2026-11-21 统一为「单击恰好一个」）：拖拽控制器的长按/位移激活
 * 不再吞掉松手落在库内的 click（见 canvasBridge onUp）；同一次双击的第二下
 * （detail>1）在 handleAdd 处不重复添加；拖入画布的落点添加仍走 onDrop 并
 * 抑制紧随的 click。
 */
import DetailLibrary from "../modules/productDetail/shared/DetailLibrary";
import { memo, useMemo, type MouseEvent as ReactMouseEvent } from "react";
import { Tabs, TabPane, Toast } from "@douyinfe/semi-ui";
import LibraryPanel, { type LibraryGroup } from "../../../components/decorate/LibraryPanel";
import { fillDemoProducts } from "../../../components/demoProductFill";
import { MODULE_ICONPARK } from "./moduleIcons";
import { getModulesByContext, isExclusiveModule, createModuleInstance } from "../contract/moduleRegistry";
import { getAvailableToolbarGroups, getFunctionGroupOrder, getModuleToolbarGroup, type ToolbarGroup } from "../contract/constants";
import { editorStore } from "../store/editorStore";
import { beginLibraryDrag, consumeAddClickSuppression } from "./canvasBridge";
import type { ModuleDefinition } from "../contract/types";

import { useI18n } from '../../../i18n';
/**
 * 页签归属：7 个功能组同属单页签「模块库」（组间以 LibraryPanel 折叠段
 * 区分，与现有 UI 最贴合，不新增页签层级）；上下文专属组各成一页签。
 */
const TAB_OF_GROUP: Record<ToolbarGroup, string> = {
    product: "moduleList",
    marketing: "moduleList",
    graphic: "moduleList",
    navigation: "moduleList",
    noticeTitle: "moduleList",
    shop: "moduleList",
    auxiliary: "moduleList",
    member: "memberList",
    cateCenter: "cateCenterList",
    productDetail: "productDetailList",
    search: "searchPageList",
    searchResult: "searchList",
    loginConfig: "loginList"
};

const TAB_LABELS: Record<string, string> = {
    moduleList: "模块库",
    memberList: "会员模块",
    cateCenterList: "分类中心模块",
    productDetailList: "商品详情",
    searchPageList: "搜索",
    searchList: "搜索结果模块",
    loginList: "登录页模块"
};

const TAB_ORDER = ["moduleList", "memberList", "cateCenterList", "productDetailList", "searchPageList", "searchList", "loginList"];

/** 折叠分组段头及段顺序（功能组序与 contract/constants FUNCTION_GROUPS 一致） */
const GROUP_LABELS: Record<ToolbarGroup, string> = {
    product: "商品",
    marketing: "营销活动",
    graphic: "图文广告",
    navigation: "导航搜索",
    noticeTitle: "公告标题",
    shop: "店铺",
    auxiliary: "辅助",
    member: "会员模块",
    cateCenter: "分类中心模块",
    productDetail: "商品详情模块",
    search: "搜索",
    searchResult: "搜索结果模块",
    loginConfig: "登录页模块"
};

const GROUP_ORDER: ToolbarGroup[] = [
    "product",
    "marketing",
    "graphic",
    "navigation",
    "noticeTitle",
    "shop",
    "auxiliary",
    "member",
    "cateCenter",
    "productDetail",
    "search",
    "searchResult",
    "loginConfig"
];

function ModuleToolbar({ pageType, isShop }: { pageType: number; isShop?: boolean }) {
    const { t } = useI18n();
    const groups = useMemo(() => getAvailableToolbarGroups(1, pageType), [pageType]);
    const modules = useMemo(() => getModulesByContext(1, pageType, { isShop }), [pageType, isShop]);
    const defByKey = useMemo(() => {
        const map = new Map<string, ModuleDefinition>();
        for (const m of modules) map.set(`${m.type}@${m.url}`, m);
        return map;
    }, [modules]);

    /** tabKey -> group -> modules */
    const tabs = useMemo(() => {
        const byGroup = new Map<ToolbarGroup, ModuleDefinition[]>();
        for (const m of modules) {
            const group = getModuleToolbarGroup(m.type, m.url, m.toolbarGroup);
            if (!byGroup.has(group)) byGroup.set(group, []);
            byGroup.get(group)!.push(m);
        }
        // 组内序按中央映射登记序（FUNCTION_GROUP_TYPES），未登记者保持注册 order 序排组尾
        for (const list of byGroup.values()) {
            list.sort((a, b) => getFunctionGroupOrder(a.type) - getFunctionGroupOrder(b.type));
        }
        const byTab = new Map<string, Array<{ group: ToolbarGroup; list: ModuleDefinition[] }>>();
        for (const group of GROUP_ORDER) {
            if (!groups.includes(group)) continue;
            const list = byGroup.get(group);
            if (!list || list.length === 0) continue;
            const tabKey = TAB_OF_GROUP[group];
            if (!byTab.has(tabKey)) byTab.set(tabKey, []);
            byTab.get(tabKey)!.push({ group, list });
        }
        return TAB_ORDER.filter((k) => byTab.has(k)).map((k) => ({ key: k, sections: byTab.get(k)! }));
    }, [modules, groups]);

    /** 添加模块：index 缺省走点击添加口径（约束位/末尾），给定则按拖拽落点插入（store 内再钳制）。
     * 入库前先过演示商品真实化（用户口径 2026-11-21）：defaults 里的演示商品
     * 换成商城在售商品随机抽样，取数失败/无在售则移除演示位，绝不编造入页。 */
    const doAdd = async (def: ModuleDefinition, index?: number) => {
        // 独占语义与 store.canAddModule 对齐：searchPage 与 mobileSearchResult
        // 互补共存、各自单例（同页可各一份）；其余独占模块仍须清空页面。
        const current = editorStore.getState().moduleList;
        const searchPair = ["searchPage", "mobileSearchResult"];
        if (searchPair.includes(def.type)) {
            if (current.some((m) => m.type === def.type)) {
                Toast.warning(t("该模块只能添加一份"));
                return;
            }
            if (current.some((m) => !searchPair.includes(m.type))) {
                Toast.warning(t("该模块为独占模块，需要清空页面后才能添加"));
                return;
            }
        } else if (isExclusiveModule(def.type) && current.length > 0) {
            Toast.warning(t("该模块为独占模块，需要清空页面后才能添加"));
            return;
        }
        const instance = createModuleInstance(def.type, def.url);
        if (!instance) return;
        await fillDemoProducts(instance.module as Record<string, any>, def.type);
        const result: any = editorStore.addModule(instance, index);
        if (result !== true && result && typeof result === "object" && "ok" in result && result.ok === false) {
            Toast.warning(t(String(result.reason || '')));
        }
    };

    const handleAdd = (def: ModuleDefinition, e?: ReactMouseEvent) => {
        // 拖入画布刚结束时紧随的 click 不是用户点击添加，吞掉
        if (consumeAddClickSuppression()) return;
        // 同一次双击的第二下（detail>1）不重复添加：单击恰好一个；
        // 有意连点（间隔超过系统双击间隔，detail 复位为 1）仍可连续添加
        if (e && e.detail > 1) return;
        doAdd(def);
    };

    /** 页签内分组 → 标准模块库数据（图标在此处实例化，添加时按 key 回查 def） */
    const toLibraryGroups = (sections: Array<{ group: ToolbarGroup; list: ModuleDefinition[] }>): LibraryGroup[] =>
        sections.map(({ group, list }) => ({
            key: group,
            title: t(pageType === 10 && group === "search" ? "搜索框页" : GROUP_LABELS[group]),
            items: list.map((m) => {
                const ParkIcon = MODULE_ICONPARK[m.type];
                return {
                    key: `${m.type}@${m.url}`,
                    label: t(m.label),
                    // 有模块说明（desc）时悬停展示说明、便于区分定位（如贴附标题条 vs 文本标题）；无说明仍为名称
                    title: t(m.desc || m.label),
                    icon: ParkIcon ? (
                        <ParkIcon size={28} strokeWidth={3.6} theme="outline" />
                    ) : (
                        <span className="h5-editor-module-icon-fallback" dangerouslySetInnerHTML={{ __html: m.icon || "" }} />
                    )
                };
            })
        }));

    if (pageType === 8) return <DetailLibrary />;

    return (
        <div className="theme-toolbar">
            <div className="theme-menu-con show">
                <div className="theme-con-box">
                    <Tabs type="line" size="small" className="h5-editor-toolbar-tabs">
                        {tabs.map((tab) => (
                            <TabPane tab={t(TAB_LABELS[tab.key])} itemKey={tab.key} key={tab.key}>
                                <LibraryPanel
                                    flush
                                    groups={toLibraryGroups(tab.sections)}
                                    onAdd={(_groupKey, item, e) => {
                                        const def = defByKey.get(item.key);
                                        if (def) handleAdd(def, e);
                                    }}
                                    onItemPointerDown={(_groupKey, item, e) => {
                                        const def = defByKey.get(item.key);
                                        if (!def || e.button !== 0) return;
                                        beginLibraryDrag({
                                            label: t(def.label),
                                            startX: e.clientX,
                                            startY: e.clientY,
                                            onDrop: (insertIndex) => doAdd(def, insertIndex)
                                        });
                                    }}
                                />
                            </TabPane>
                        ))}
                    </Tabs>
                </div>
            </div>
        </div>
    );
}

export default memo(ModuleToolbar);
