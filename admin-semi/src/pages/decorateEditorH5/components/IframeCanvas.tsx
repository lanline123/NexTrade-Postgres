/**
 * 真实渲染画布（2026-11-18 Phase 2，方案见 ~/workspace/editor-unify/iframe-canvas-design.md）
 *
 * 画布中列改 iframe 嵌入前台 decoratePreview 页：渲染与线上首页/自定义页完全同一份
 * 代码（uniapp-react DecorateModules 分发器），编辑器只发数据（postMessage
 * decorate-data）、收布局（decorate-layout），点选/拖拽/操作条全部在父侧透明
 * 覆盖层完成，iframe 纯展示。
 *
 * 口径：
 * - 标题栏：父侧在 iframe 之上渲染 PageHeaderPreview（Canvas 以 bare 模式挂载 IframeCanvas）
 *   ——嵌入页不渲染编辑器口径的标题栏（2026-11-18
 *   线上验收实证：真实模式曾直接从首模块开始、无状态栏图与居中标题，「前台自带
 *   navbar、父侧不重复画」的旧假设不成立，已废止）。覆盖层坐标全部相对 iframe
 *   内容（本组件的 wrap 内部），标题栏在 wrap 之外、之上，不影响槽位对齐；覆盖层
 *   顶部点击区（首模块 top 之上的区域）仍映射到页面设置，与标题栏点击口径一致。
 * - 隐藏模块（isShow=false）前台不渲染、无布局槽位：覆盖层按其顺序位置锚定一个
 *   模块名标签供点选/操作（显隐/删除/上下移），拖拽排序由覆盖层与操作条承担。
 * - 页面背景：窗口底色沿用编辑器 pageBackgroundStyle（windowStyle 传入）；前台根
 *   节点按 pageModule.backgroundColor 自行着色（与真前台一致）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Toast } from "@douyinfe/semi-ui";
import { IconEyeClosed } from "@douyinfe/semi-icons";
import { editorStore, useEditorSelector } from "../store/editorStore";
import type { DecorateModuleBase } from "../contract/types";
import ModuleOperateBar from "./ModuleOperateBar";
import DetailOverlay from "../modules/productDetail/shared/DetailOverlay";
import { readBlocks } from "../../../../../shared/product-detail/layout";
import {
    EMBED_ORIGIN,
    EMBED_URL,
    registerDropResolver,
    useLibraryDragState,
    type EmbedLayout,
    type EmbedLayoutItem
} from "./canvasBridge";
import {
    markEmbedDataSent,
    markEmbedIframeLoaded,
    markEmbedLayout,
    markEmbedReady,
    resetEmbedReadiness
} from "./embedReadiness";
import { useI18n } from "../../../i18n";
import {
    collectFeedSources,
    collectProductSources,
    fetchPreviewFeedData,
    fetchPreviewProductData
} from "./previewProductData";

const DRAG_THRESHOLD = 6;

/**
 * 画布高地板 = 一屏（390×844 逻辑屏）：手机窗恒不低于一屏，内容超一屏才
 * 随内容长高。与嵌入页自身 .decorate-preview{min-height:100vh} 的口径一致
 * （嵌入页回传的 totalHeight 只量分发器内容高、不含这层地板，故地板在父侧
 * 兜）。2026-11-21 前地板是 120：空页靠 totalHeight=0 走假值分支停在 667，
 * 加第一个模块后 totalHeight 转正即塌到 max(内容高,120)（页面 10106 实测）。
 * 2026-11-21 晚续：画布尺寸按现代主流机型改版 375×667 → 390×844（用户拍板，
 * 原版有·我方改口径），画布宽同步见 editor.less / decorate.css 的画布窗、
 * iframe 包裹层与覆盖层宽度。
 */
const CANVAS_MIN_HEIGHT = 844;

export default function IframeCanvas({
    preview = false,
    windowStyle,
    minHeight = CANVAS_MIN_HEIGHT,
    bare = false
}: {
    preview?: boolean;
    windowStyle?: React.CSSProperties;
    /** bare=true 时不渲染 .decorate-page-window 外框（由 Canvas 统一渲染外框 + PageHeaderPreview） */
    bare?: boolean;
    minHeight?: number;
}) {
    const { t } = useI18n();
    const s = {
        activeModuleIndex: useEditorSelector(state => state.activeModuleIndex),
        editMode: useEditorSelector(state => state.editMode),
        moduleList: useEditorSelector(state => state.moduleList),
        pageModule: useEditorSelector(state => state.pageModule),
        previewProductId: useEditorSelector(state => state.previewProductId),
        shopId: useEditorSelector(state => state.shopId),
        pageType: useEditorSelector(state => state.pageType)
    };
    const libDrag = useLibraryDragState();
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const wrapRef = useRef<HTMLDivElement>(null);
    const [ready, setReady] = useState(false);
    const [loaded, setLoaded] = useState(false);
    const [layout, setLayout] = useState<EmbedLayout | null>(null);
    const layoutRef = useRef<EmbedLayout | null>(null);
    layoutRef.current = layout;
    const [reorder, setReorder] = useState<{ from: number; dy: number; insertPos: number } | null>(null);
    const lastDragEndRef = useRef(0);

    // 编辑器真实价格下发【我方新增】（2026-11-20）：嵌入页以匿名身份调公开
    // 商品接口，isIdentity 门控开启后价格被遮罩成 null、画布显示 0。父侧以
    // 管理员口径预取各商品来源的真实价格（见 ./previewProductData），随
    // decorate-data 下发给嵌入页按 id 回填；店面门控不受影响。
    const [productData, setProductData] = useState<{
        recordsById: Record<string, Record<string, any>>;
    } | null>(null);
    const productDataRef = useRef(productData);
    productDataRef.current = productData;

    const modules = s.moduleList;
    // 画布高 = max(内容高, 一屏)：未回传/空页/内容不足一屏都保持一屏高，
    // 内容超一屏随内容增长（滚动由中间列 .decorate-page-wrap 承担）。
    const frameHeight = Math.max(layout?.totalHeight || 0, minHeight);

    // ---------------- 与嵌入页通信 ----------------

    const latestSeq = useRef(0);
    const supportsPatch = useRef(false);
    const supportsProductData = useRef(false);
    const sent = useRef<{ state: ReturnType<typeof editorStore.getState>; products: typeof productData } | null>(null);
    const sendData = useCallback(() => {
        const win = iframeRef.current?.contentWindow;
        if (!win) return;
        const st = editorStore.getState();
        const products = productDataRef.current;
        const last = sent.current;
        const prev = last?.state;
        const sameContext = prev && prev.pageModule === st.pageModule && prev.shopId === st.shopId &&
            prev.pageType === st.pageType && prev.activeChannel === st.activeChannel &&
            prev.previewProductId === st.previewProductId && last.products === products;
        if (sameContext && prev.moduleList === st.moduleList) return;
        if (prev && prev.moduleList === st.moduleList && prev.pageModule === st.pageModule &&
            prev.shopId === st.shopId && prev.pageType === st.pageType &&
            prev.activeChannel === st.activeChannel && prev.previewProductId === st.previewProductId &&
            last.products !== products && supportsProductData.current) {
            // Only the real-price table changed (async prefetch landed):
            // send it alone instead of a full snapshot that re-renders the
            // whole canvas; the embed remounts price-bearing slots only.
            try {
                win.postMessage({ type: "decorate-product-data", productData: products }, EMBED_ORIGIN);
                sent.current = { state: st, products };
            } catch {
                sent.current = null;
            }
            return;
        }

        // Only replace existing slots. Structural edits and channel switches establish a fresh base.
        const changes: { index: number; item: DecorateModuleBase }[] = [];
        const patch = supportsPatch.current && sameContext && prev.moduleList.length === st.moduleList.length &&
            st.moduleList.every((item, index) => {
                const old = prev.moduleList[index];
                if (item === old) return true;
                if (old.moduleIndex !== item.moduleIndex || old.type !== item.type) return false;
                changes.push({ index, item });
                return true;
            }) && changes.length > 0;
        const seq = markEmbedDataSent();
        try {
            win.postMessage(patch ? {
                type: "decorate-patch", seq, baseSeq: latestSeq.current, changes
            } : {
                type: "decorate-data", seq, moduleList: st.moduleList, pageModule: st.pageModule,
                shopId: st.shopId || 0, pageType: st.pageType || 0,
                previewProductId: st.previewProductId || 0, productData: products
            }, EMBED_ORIGIN);
            latestSeq.current = seq;
            sent.current = { state: st, products };
        } catch {
            sent.current = null;
        }
    }, []);

    useEffect(() => {
        const onMessage = (e: MessageEvent) => {
            if (e.origin !== EMBED_ORIGIN || e.source !== iframeRef.current?.contentWindow) return;
            const d = e.data as any;
            if (!d || typeof d !== "object") return;
            if (d.type === "decorate-ready") {
                markEmbedReady();
                setReady(true);
                supportsPatch.current = d.patchVersion >= 1;
                supportsProductData.current = d.patchVersion >= 2;
                sent.current = null;
                sendData();
            } else if (d.type === "decorate-resync") {
                sent.current = null;
                sendData();
            } else if (d.type === "decorate-layout" && Array.isArray(d.items)) {
                // layout 是嵌入页渲染完成后的测量回传：加载门据此判定首帧已渲染
                // （ready 信号的唯一依赖点，见 embedReadiness.ts）。
                if (typeof d.seq === "number" && d.seq < latestSeq.current) return;
                markEmbedLayout(typeof d.seq === "number" ? d.seq : undefined);
                const next: EmbedLayout = {
                    detailItems: Array.isArray(d.detailItems) ? d.detailItems.filter((it: any) =>
                        typeof it?.key === "string" && Number.isFinite(it.top) && Number.isFinite(it.height) && it.height > 0) : undefined,
                    items: d.items
                        .filter((it: any) => typeof it?.index === "number")
                        .map((it: any) => ({ index: it.index, top: Number(it.top) || 0, height: Number(it.height) || 0 })),
                    totalHeight: Number(d.totalHeight) || 0
                };
                setLayout(prev => {
                    if (!prev || prev.totalHeight !== next.totalHeight || prev.items.length !== next.items.length) return next;
                    if (JSON.stringify(prev.detailItems) !== JSON.stringify(next.detailItems)) return next;
                    return next.items.every((item, i) => {
                        const old = prev.items[i];
                        return old.index === item.index && old.top === item.top && old.height === item.height;
                    }) ? prev : next;
                });
            }
        };
        window.addEventListener("message", onMessage);
        return () => window.removeEventListener("message", onMessage);
    }, [sendData]);

    // load can precede the H5 message listener. Prefer its ready handshake and
    // give older embeds that miss the handshake one delayed full snapshot.
    useEffect(() => {
        if (!loaded || ready) return;
        const timer = window.setTimeout(() => {
            setReady(true);
            sendData();
        }, 2000);
        return () => window.clearTimeout(timer);
    }, [loaded, ready, sendData]);

    useEffect(() => {
        if (!ready) return;
        // Coalesce to the next frame only. The previous 200ms debounce held
        // every edit back and then applied it in one jump, which read as a
        // full-canvas refresh; the original editor applies edits immediately
        // via in-process reactivity.
        const raf = window.requestAnimationFrame(sendData);
        return () => window.cancelAnimationFrame(raf);
    }, [ready, s.moduleList, s.pageModule, s.previewProductId, s.pageType, s.shopId, productData, sendData]);

    // 商品/活动来源集合变化时（防抖 250ms）以管理员口径预取真实价格：
    // 来源键不变（只改样式/文案等）不重复请求；结果按内容比对、无变化不
    // 重发，避免嵌入页无谓整树重挂。
    const productSourcesKey = useMemo(
        () =>
            JSON.stringify(collectProductSources(s.moduleList)) +
            "|" +
            JSON.stringify(collectFeedSources(s.moduleList)) +
            "|" +
            (s.shopId || 0),
        [s.moduleList, s.shopId]
    );
    useEffect(() => {
        let alive = true;
        const timer = window.setTimeout(() => {
            const st = editorStore.getState();
            // 商品来源表与活动 feed 表（秒杀/拼团）并行预取、按商品 id 合并
            // 后一并下发：feed 表只补活动价键（seckillPrice/minGrouponPrice
            // 等），同 id 时逐键合并，不整条替换商品表记录。
            void Promise.all([
                fetchPreviewProductData(collectProductSources(st.moduleList), st.shopId || 0),
                fetchPreviewFeedData(collectFeedSources(st.moduleList))
            ]).then(([productPart, feedPart]) => {
                if (!alive) return;
                const recordsById: Record<string, Record<string, any>> = {};
                for (const part of [productPart, feedPart]) {
                    for (const [id, entry] of Object.entries(part.recordsById)) {
                        recordsById[id] = { ...(recordsById[id] || {}), ...entry };
                    }
                }
                const data = Object.keys(recordsById).length ? { recordsById } : null;
                setProductData((prev) => (JSON.stringify(prev) === JSON.stringify(data) ? prev : data));
            });
        }, 250);
        return () => {
            alive = false;
            window.clearTimeout(timer);
        };
    }, [productSourcesKey]);

    // ---------------- 模块库拖入：落点解析（真实模式） ----------------

    useEffect(() => {
        if (preview) return;
        return registerDropResolver((clientX, clientY) => {
            const wrap = wrapRef.current;
            if (!wrap) return null;
            const r = wrap.getBoundingClientRect();
            if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null;
            const relY = (clientY - r.top) * wrap.offsetHeight / r.height;
            const state = editorStore.getState();
            const blocks = state.pageType === 8 && readBlocks(state.moduleList[0]?.module.detailBlocks);
            if (blocks) {
                const measured = layoutRef.current?.detailItems ?? [];
                for (const it of measured) {
                    const index = blocks.findIndex(b => b.key === it.key);
                    if (index >= 0 && (it.key === "buy" || relY < it.top + it.height / 2)) return { insertIndex: index, lineY: it.top };
                }
                const last = measured[measured.length - 1];
                return { insertIndex: blocks.length, lineY: last ? last.top + last.height : 0 };
            }
            const items = layoutRef.current?.items ?? [];
            for (const it of items) {
                if (relY < it.top + it.height / 2) return { insertIndex: it.index, lineY: it.top };
            }
            const last = items[items.length - 1];
            return {
                insertIndex: editorStore.getState().moduleList.length,
                lineY: last ? last.top + last.height : layoutRef.current?.totalHeight ?? wrap.offsetHeight
            };
        });
    }, [preview]);

    // 画布真正卸载（详情加载失败切错误卡、离开编辑器）时复位就绪状态机：
    // 下次挂载的是一张全新 iframe，旧会话的 ready/layout 不能沿用。
    useEffect(() => {
        return () => resetEmbedReadiness();
    }, []);

    // ---------------- 覆盖层槽位 ----------------

    const itemByIndex = useMemo(() => {
        const map = new Map<number, EmbedLayoutItem>();
        for (const it of layout?.items ?? []) {
            if (it.index < modules.length) map.set(it.index, it);
        }
        return map;
    }, [layout, modules.length]);

    /** 无槽位模块（隐藏/未注册）的锚点纵坐标：下一个有槽位模块的 top，否则上一个的底边 */
    const anchorTopFor = useCallback(
        (index: number): number => {
            for (let j = index + 1; j < modules.length; j++) {
                const it = itemByIndex.get(j);
                if (it) return it.top;
            }
            for (let j = index - 1; j >= 0; j--) {
                const it = itemByIndex.get(j);
                if (it) return it.top + it.height;
            }
            return layout?.totalHeight ?? 0;
        },
        [itemByIndex, modules.length, layout]
    );

    /** 指针纵坐标（覆盖层内）→ 可见槽位序列中的插入位（0..items.length） */
    const insertionPosForY = useCallback((relY: number): number => {
        const items = layoutRef.current?.items ?? [];
        for (let i = 0; i < items.length; i++) {
            if (relY < items[i].top + items[i].height / 2) return i;
        }
        return items.length;
    }, []);

    const commitReorder = useCallback(
        (from: number, insertPos: number) => {
            const items = layoutRef.current?.items ?? [];
            const fromPos = items.findIndex((it) => it.index === from);
            if (fromPos === -1) return;
            if (insertPos === fromPos || insertPos === fromPos + 1) return;
            let to: number;
            if (insertPos >= items.length) {
                to = editorStore.getState().moduleList.length - 1;
            } else {
                to = items[insertPos].index;
                if (from < to) to -= 1;
            }
            if (to === from) return;
            const result: any = editorStore.moveModule(from, to);
            if (result !== true) Toast.warning(t(String(result?.reason || "")));
        },
        [t]
    );

    const onSlotPointerDown = (e: React.PointerEvent, index: number) => {
        if (preview || e.button !== 0) return;
        const wrap = wrapRef.current;
        if (!wrap) return;
        const logicalY = (y: number) => {
            const rect = wrap.getBoundingClientRect();
            return (y - rect.top) * wrap.offsetHeight / rect.height;
        };
        const origin = logicalY(e.clientY);
        const startY = e.clientY;
        let dragging = false;

        const onMove = (ev: PointerEvent) => {
            const dy = logicalY(ev.clientY) - origin;
            if (!dragging && Math.abs(ev.clientY - startY) > DRAG_THRESHOLD) dragging = true;
            if (dragging) {
                setReorder({ from: index, dy, insertPos: insertionPosForY(logicalY(ev.clientY)) });
            }
        };
        const onUp = (ev: PointerEvent) => {
            window.removeEventListener("pointermove", onMove, true);
            window.removeEventListener("pointerup", onUp, true);
            window.removeEventListener("pointercancel", onUp, true);
            if (dragging && ev.type !== "pointercancel") {
                lastDragEndRef.current = Date.now();
                commitReorder(index, insertionPosForY(logicalY(ev.clientY)));
            }
            setReorder(null);
        };
        window.addEventListener("pointermove", onMove, true);
        window.addEventListener("pointerup", onUp, true);
        window.addEventListener("pointercancel", onUp, true);
    };

    const onSlotClick = (index: number) => {
        if (Date.now() - lastDragEndRef.current < 300) return; // 拖拽刚结束的 click 不改选中
        editorStore.selectModule(index);
    };

    const insertLineTop = (pos: number): number => {
        const items = layout?.items ?? [];
        if (pos < items.length) return items[pos].top;
        const last = items[items.length - 1];
        return last ? last.top + last.height : layout?.totalHeight ?? frameHeight;
    };

    const firstItemTop = layout?.items.length ? layout.items[0].top : 0;
    const isPageActive = s.editMode === "page" && !preview;

    const renderSlot = (m: DecorateModuleBase, index: number) => {
        const it = itemByIndex.get(index);
        const isActive = s.activeModuleIndex === index && s.editMode === "module" && !preview;
        const label = t(m.label || m.type);
        const blocks = s.pageType === 8 && readBlocks(m.module.detailBlocks);
        if (blocks) {
            return <DetailOverlay key={m.moduleIndex} blocks={blocks} items={layout?.detailItems ?? []} index={index} />;
        }
        if (!it) {
            // 无槽位（隐藏模块前台不渲染）：锚定标签供点选与操作，不支持拖拽排序
            return (
                <div
                    key={m.moduleIndex}
                    className={`modules-item h5-editor-overlay-slotless${isActive ? " module-item-active" : ""}`}
                    style={{ top: anchorTopFor(index) }}
                    onClick={() => onSlotClick(index)}
                >
                    <div className="module-label module-label--handle" title={m.isShow === false ? t("已隐藏") : label}>
                        <div className="label-name">
                            {m.isShow === false ? (
                                <IconEyeClosed style={{ fontSize: 12, marginRight: 4, verticalAlign: -1 }} />
                            ) : null}
                            {label}
                        </div>
                    </div>
                    {isActive ? <ModuleOperateBar moduleData={m} index={index} /> : null}
                </div>
            );
        }
        const isDraggingThis = reorder?.from === index;
        return (
            <div
                key={m.moduleIndex}
                className={`modules-item h5-editor-overlay-slot${isActive ? " module-item-active" : ""}${isDraggingThis ? " is-dragging" : ""}`}
                style={{
                    top: it.top,
                    height: it.height,
                    transform: isDraggingThis ? `translateY(${reorder.dy}px)` : undefined,
                    zIndex: isDraggingThis ? 40 : undefined
                }}
                onPointerDown={(e) => onSlotPointerDown(e, index)}
                onClick={() => onSlotClick(index)}
            >
                <div className="module-ad-con" />
                <div className="module-label module-label--handle" title={t("拖拽排序")}>
                    <div className="label-name">
                        <span className="label-grip" aria-hidden="true">⋮⋮</span>
                        {label}
                    </div>
                </div>
                {isActive ? <ModuleOperateBar moduleData={m} index={index} /> : null}
            </div>
        );
    };

    const wrapContent = (
            <div className="h5-editor-iframe-wrap" ref={wrapRef} style={{ height: frameHeight }}>
                <iframe
                    ref={iframeRef}
                    src={EMBED_URL}
                    title={t("H5 真实渲染")}
                    style={{ height: frameHeight }}
                    onLoad={() => {
                        markEmbedIframeLoaded();
                        setLoaded(true);
                    }}
                />
                {!ready && !preview ? <div className="h5-editor-iframe-loading">{t("正在加载真实前台…")}</div> : null}
                {!preview ? (
                    <div className="h5-editor-overlay">
                        {firstItemTop > 4 ? (
                            <div
                                className={`h5-editor-overlay-navbar${isPageActive ? " is-active" : ""}`}
                                style={{ height: firstItemTop }}
                                title={t("页面设置")}
                                onClick={() => editorStore.selectPage()}
                            />
                        ) : null}
                        {modules.map((m, index) => renderSlot(m, index))}
                        {modules.length === 0 ? (
                            <div className="h5-editor-canvas-empty">{t("请在左侧模块库点击添加模块")}</div>
                        ) : null}
                        {reorder ? <div className="h5-editor-insert-line" style={{ top: insertLineTop(reorder.insertPos) }} /> : null}
                        {libDrag.active && libDrag.lineY !== null ? (
                            <div className="h5-editor-insert-line" style={{ top: libDrag.lineY }} />
                        ) : null}
                    </div>
                ) : null}
            </div>
    );
    if (bare) return wrapContent;
    return (
        <div className="decorate-page-window" style={windowStyle}>
            {wrapContent}
        </div>
    );
}
