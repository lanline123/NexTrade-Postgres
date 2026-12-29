import { useEffect, useState } from "react";
import { TabPane, Tabs, Toast } from "@douyinfe/semi-ui";
import {
    BadgePercent, Banknote, GalleryHorizontal, Check, FileImage, FileText, Headphones, Image, ListChecks, ListFilter,
    MessageCircle, MessagesSquare, ShieldCheck, ShoppingBag, Store, Ticket, Truck, Type, Users
} from "lucide-react";
import LibraryPanel from "../../../../../components/decorate/LibraryPanel";
import { useI18n } from "../../../../../i18n";
import { editorStore, useEditorSelector } from "../../../store/editorStore";
import { beginLibraryDrag, consumeAddClickSuppression } from "../../../components/canvasBridge";
import { createModuleInstance } from "../../../contract/moduleRegistry";
import { detailLabels, detailPresets, insertBlock, makeBlocks, readBlocks, type DetailKey } from "../../../../../../../shared/product-detail/layout";
import { normalizePdSortList } from "./sortList";
import "./detailLibrary.css";

const icons = {
    image: Image, price: Banknote, title: Type, brief: FileText, detail: FileImage, coupon: Ticket,
    activity: Users, sku: ListChecks, spec: ListFilter, delivery: Truck, service: ShieldCheck,
    shop: Store, review: MessageCircle, questions: MessagesSquare, afterSale: Headphones,
    related: GalleryHorizontal, recommend: BadgePercent, buy: ShoppingBag
};
const groups: [string, DetailKey[]][] = [
    ["商品信息", ["image", "price", "title", "brief", "detail", "spec"]],
    ["交易与服务", ["sku", "delivery", "service", "shop", "afterSale", "buy"]],
    ["营销与互动", ["coupon", "activity", "review", "questions", "related", "recommend"]]
];

// Only migrate an older page on an explicit edit. Keep its configured order and hidden entries.
function fromLegacy(data: Record<string, any>) {
    const head: DetailKey[] = data.decorateStyle === "A3" ? ["title", "image", "price"] :
        data.decorateStyle === "A2" ? ["image", "price", "title"] : ["image", "title", "price"];
    const middle = normalizePdSortList(data.moduleSortList).map(item => ({ key: item.key as DetailKey, visible: item.visible }));
    return [...makeBlocks([...head, "brief", "sku", "delivery", "service"]), { key: "shop" as const, visible: data.showShop !== false },
        ...middle, ...makeBlocks(["detail", "buy"])];
}

export default function DetailLibrary() {
    const { t } = useI18n();
    const current = useEditorSelector(s => s.moduleList[0]);
    const [tab, setTab] = useState(current?.module.detailBlocks ? "blocks" : "layouts");
    const blocks = readBlocks(current?.module.detailBlocks);
    const isCustom = !!blocks;
    useEffect(() => {
        if (isCustom && editorStore.getState().activeModuleIndex === null) editorStore.selectModule(0);
    }, [isCustom]);
    const active = blocks ?? (current ? fromLegacy(current.module) : []);
    const style = current?.type || "productDetailA1";
    function customize() {
        const instance = createModuleInstance(style, "mobileProductDetail");
        if (instance) editorStore.setDetailLayout(instance, active);
        setTab("blocks");
    }
    function apply(keys: DetailKey[], cards = false) {
        const instance = createModuleInstance(style, "mobileProductDetail");
        if (instance) editorStore.setDetailLayout(instance, makeBlocks(keys), cards);
        setTab("blocks");
    }
    function add(key: DetailKey, index?: number) {
        if (blocks?.some(b => b.key === key && b.visible)) {
            editorStore.selectModule(0);
            Toast.info(t("该模块已添加，可在右侧调整顺序和显隐"));
            return;
        }
        const instance = createModuleInstance(style, "mobileProductDetail");
        if (instance) editorStore.setDetailLayout(instance, insertBlock(active, key, blocks ? index : index === 0 ? 0 : active.length));
    }
    return (
        <div className="theme-toolbar">
            <div className="theme-menu-con show">
                <div className="theme-con-box">
                    <Tabs type="line" size="small" className="h5-editor-toolbar-tabs" activeKey={tab} onChange={setTab}>
                        <TabPane tab={t("预设版式")} itemKey="layouts">
                            <div className="pd-library">
                                <p>{t("应用版式会替换当前模块，可撤销。")}</p>
                                {current && !blocks && <button type="button" className="pd-blank pd-convert" onClick={customize}>
                                    {t("将当前页面转为独立模块")}
                                </button>}
                                {detailPresets.map(({ name, description, keys, cards }) => {
                                    const selected = !!current?.module.cardLayout === !!cards && blocks?.length === keys.length && blocks.every((b, i) => b.visible && b.key === keys[i]);
                                    return (
                                        <button type="button" className="pd-preset" key={name} aria-pressed={selected} onClick={() => apply(keys, cards)}>
                                            <span className="pd-preset__phone" aria-hidden="true">
                                                {keys.slice(0, 7).map(key => <i key={key} data-part={key} />)}
                                            </span>
                                            <span><strong>{t(name)}</strong><small>{t(description)}</small><small>{keys.length} {t("个模块")}</small></span>
                                            {selected && <Check size={16} />}
                                        </button>
                                    );
                                })}
                                <button type="button" className="pd-blank" onClick={() => apply([])}>{t("从空白页开始")}</button>
                                <h4>{t("商品风格")}</h4>
                                <div className="pd-styles">
                                    {["标准风", "门店风", "跨境风"].map((name, i) => {
                                        const type = "productDetailA" + (i + 1);
                                        return <button key={type} type="button" aria-pressed={type === current?.type} onClick={() => {
                                            const instance = createModuleInstance(type, "mobileProductDetail");
                                            if (instance) editorStore.setDetailLayout(instance);
                                        }}>{t(name)}</button>;
                                    })}
                                </div>
                                <p>{t("每种风格单独保留上次编辑的版式和设置。")}</p>
                            </div>
                        </TabPane>
                        <TabPane tab={t("模块库")} itemKey="blocks">
                            <LibraryPanel flush header={current && !blocks ? <div className="pd-library pd-legacy">
                                <p>{t("当前为旧版整页。转为独立模块后可逐项调整，添加模块也会自动转换。")}</p>
                                <button type="button" className="pd-blank" onClick={customize}>{t("将当前页面转为独立模块")}</button>
                            </div> : null} groups={groups.map(([name, keys]) => ({
                                key: name, title: t(name), items: keys.map(key => {
                                    const Icon = icons[key];
                                    const added = blocks?.some(b => b.key === key && b.visible);
                                    return { key, label: t(detailLabels[key]), title: added ? t("已添加") : t(detailLabels[key]),
                                        icon: <span className="pd-library-icon"><Icon size={25} strokeWidth={1.7} />{added && <Check size={12} />}</span> };
                                })
                            }))} onAdd={(_, item) => {
                                if (!consumeAddClickSuppression()) add(item.key as DetailKey);
                            }} onItemPointerDown={(_, item, e) => {
                                if (e.button === 0) beginLibraryDrag({ label: String(item.label), startX: e.clientX, startY: e.clientY,
                                    onDrop: index => add(item.key as DetailKey, index) });
                            }} />
                        </TabPane>
                    </Tabs>
                </div>
            </div>
        </div>
    );
}
