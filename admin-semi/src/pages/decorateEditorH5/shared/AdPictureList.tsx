import { useRef, useState } from "react";
import {
    closestCenter, DndContext, DragOverlay, KeyboardSensor, PointerSensor, useSensor, useSensors,
    type CollisionDetection, type UniqueIdentifier
} from "@dnd-kit/core";
import {
    arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { IconChainStroked, IconClose, IconEditStroked, IconHandle, IconImageStroked, IconPlus } from "@douyinfe/semi-icons";
import DeleteIcon from "../../../components/DeleteIcon";
import { useI18n } from "../../../i18n";
import { imageFormat } from "./format";
import type { PicItem } from "./settingWidgets";
import LinkPicker from "../../../components/LinkPicker";
import { AdPictureDialog, pictureLinkText, pictureLinkValue, type PictureOptions } from "./AdPictureDialog";
import "./AdPictures.css";

export const MAX_PICTURES = 20;

// 允许同一素材多次出现。排序身份只在编辑器内存中存在，不把临时字段写入页面。
const keys = new WeakMap<PicItem, number>();
let nextKey = 0;
function pictureKey(item: PicItem) {
    if (!keys.has(item)) keys.set(item, ++nextKey);
    return keys.get(item)!;
}

// 保留行间空隙的吸附，移出列表松手则放弃本次排序。
const nearestRow: CollisionDetection = args => {
    const point = args.pointerCoordinates;
    if (point && !Array.from(args.droppableRects.values()).some(rect =>
        point.x >= rect.left - 10 && point.x <= rect.right + 10 &&
        point.y >= rect.top - 12 && point.y <= rect.bottom + 12
    )) return [];
    return closestCenter(args);
};

function PictureThumb({ item, index }: { item: PicItem; index: number }) {
    const url = imageFormat(item.picThumb || item.picUrl);
    const [failed, setFailed] = useState<string>();
    return (
        <span className="ad-pic-thumb">
            {url && url !== failed ? <img src={url} alt="" draggable={false} onError={() => setFailed(url)} /> : <IconImageStroked />}
            <span>{index + 1}</span>
        </span>
    );
}

function PictureRow({ grid, options, item, index, sortable, onEdit, onRemove, onPatch, onLink }: {
    grid?: boolean;
    options: PictureOptions;
    item: PicItem;
    index: number;
    sortable: boolean;
    onEdit: () => void;
    onRemove: () => void;
    onPatch: (patch: Partial<PicItem>) => void;
    onLink: () => void;
}) {
    const { t } = useI18n();
    const {showImage = true, showText = true, showLink = true} = options;
    const position = { index: index + 1 };
    const link = pictureLinkText(item.picLink);
    const originalTitle = useRef(item.picTitle);
    const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } =
        useSortable({ id: pictureKey(item), disabled: !sortable });
    if (grid) return (
        <div ref={setNodeRef} className={isDragging ? "ad-pic-tile is-placeholder" : "ad-pic-tile"}
            style={{ transform: CSS.Transform.toString(transform), transition }}>
            <button type="button" className="ad-tile-edit" onClick={onEdit}
                aria-label={t("编辑第 {index} 张图片", position)}
                onPointerDown={e => { if (e.pointerType === "mouse") listeners?.onPointerDown(e); }}>
                <PictureThumb item={item} index={index} />
                <span title={item.picTitle}>{showText && item.picTitle ? item.picTitle : t("图片") + " " + (index + 1)}</span>
            </button>
            {sortable && <button type="button" ref={setActivatorNodeRef} className="ad-tile-grip" {...attributes} {...listeners}
                aria-label={t("移动第 {index} 张图片", position)} title={t("拖动排序，或按空格后用方向键移动")}>
                <IconHandle />
            </button>}
            <button type="button" className="ad-tile-link" data-linked={!!link} onClick={onLink}
                aria-label={t("设置第 {index} 张图片链接", position)} title={link || t("设置链接")}>
                <IconChainStroked size="small" />
            </button>
        </div>
    );
    return (
        <div ref={setNodeRef} className={isDragging ? "ad-pic-row is-placeholder" : "ad-pic-row"}
            style={{ transform: CSS.Transform.toString(transform), transition }}>
            {sortable && (
                <button type="button" ref={setActivatorNodeRef} className="ad-pic-grip" {...attributes} {...listeners}
                    aria-label={t("移动第 {index} 张图片", { index: index + 1 })}
                    title={t("拖动排序，或按空格后用方向键移动")}>
                    <IconHandle />
                </button>
            )}
            {showImage && <button type="button" className="ad-pic-edit" title={t("编辑图片")}
                aria-label={t("编辑第 {index} 张图片", position)} onClick={onEdit}
                onPointerDown={e => {
                    if (e.pointerType === "mouse") listeners?.onPointerDown(e);
                }}>
                <PictureThumb item={item} index={index} />
            </button>}
            <div className="ad-pic-fields">
                {showText ? <label className="ad-pic-title">
                    <input aria-label={t("第 {index} 张图片标题", position)} value={item.picTitle ?? ""}
                        placeholder={t("输入图片标题")} title={item.picTitle || t("输入图片标题")}
                        onFocus={() => { originalTitle.current = item.picTitle; }}
                        onChange={e => onPatch({ picTitle: e.target.value })}
                        onKeyDown={e => {
                            if (e.nativeEvent.isComposing) return;
                            if (e.key === "Escape") onPatch({ picTitle: originalTitle.current });
                            if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
                        }} />
                    <IconEditStroked size="small" />
                </label> : <button type="button" onClick={onEdit}>{t("编辑图片")}</button>}
                <button type="button" className="ad-pic-delete" onClick={onRemove}
                    aria-label={t("删除第 {index} 张图片", position)} title={t("删除图片")}>
                    <DeleteIcon />
                </button>
                {showLink ? <button type="button" className="ad-pic-destination" title={link || t("设置链接")}
                    aria-label={t("设置第 {index} 张图片链接", position)} onClick={onLink}>
                    <IconChainStroked size="small" />
                    <span>{link || t("设置链接")}</span>
                </button> : <button type="button" className="ad-pic-destination" onClick={onEdit}><span>{item.picDesc || t("编辑")}</span></button>}
                {showLink && link && (
                    <button type="button" className="ad-pic-unlink" title={t("清除链接")}
                        aria-label={t("清除第 {index} 张图片链接", position)} onClick={() => onPatch({ picLink: {} })}>
                        <IconClose size="small" />
                    </button>
                )}
            </div>
        </div>
    );
}

export function AdPictureList({ items, grid, hint, onChange, max = MAX_PICTURES, addText = "添加图片", fixed, options = {}, onPickManyProducts }: {
    grid?: boolean;
    max?: number; addText?: string; fixed?: boolean; options?: PictureOptions;
    onPickManyProducts?: React.ComponentProps<typeof AdPictureDialog>["onPickManyProducts"];
    items: PicItem[]; hint?: string; onChange: (items: PicItem[]) => void;
}) {
    const { t } = useI18n();
    const listRef = useRef<HTMLDivElement>(null);
    const [editing, setEditing] = useState<number | "add" | null>(null);
    const [linkKey, setLinkKey] = useState<number | null>(null);
    const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
    );
    const ids = items.map(pictureKey);
    const indexOf = (id?: UniqueIdentifier) => ids.indexOf(Number(id));
    const linkIndex = linkKey === null ? -1 : ids.indexOf(linkKey);
    const patchItem = (index: number, patch: Partial<PicItem>) => {
        const next = [...items];
        next[index] = { ...items[index], ...patch };
        // 新对象沿用卡片的排序标识，连续输入时保留焦点、光标和输入法状态。
        keys.set(next[index], ids[index]);
        onChange(next);
    };
    const addButton = !fixed && items.length < max && (
        <button type="button" className="ad-pic-add" onClick={() => setEditing("add")} aria-label={t(addText)}>
            <IconPlus />{t(addText)}
        </button>
    );
    const adding = editing === "add";
    const current = typeof editing === "number" ? items[editing] : undefined;
    const remove = (index: number) => {
        onChange(items.filter((_, i) => i !== index));
        setEditing(null);
    };
    return (
        <div className={grid ? "ad-pictures ad-picture-grid" : "ad-pictures"} ref={listRef}
            style={options.accent ? {"--ad-accent": options.accent} as React.CSSProperties : undefined}>
            {grid !== undefined && addButton}
            <DndContext sensors={sensors} collisionDetection={nearestRow}
                autoScroll={{
                    interval: 10, acceleration: 8, threshold: { x: 0.05, y: 0.13 },
                    canScroll: rail => {
                        // 首尾卡抵达可见区域后停止自动滚动，避免鼠标未动却滚出列表。
                        if (rail !== listRef.current?.closest(".dec-shell__props") || drag?.to === -1) return false;
                        const bounds = rail.getBoundingClientRect();
                        const middle = bounds.top + bounds.height / 2;
                        const list = listRef.current.getBoundingClientRect();
                        if (drag?.to === 0) return list.top > middle;
                        if (drag?.to === items.length - 1) return list.bottom < middle;
                        return true;
                    }
                }}
                accessibility={{
                    screenReaderInstructions: { draggable: t("按空格开始排序，上下键移动，空格确认，Esc 取消。") },
                    announcements: {
                        onDragStart: ({ active }) => t("正在移动第 {index} 张图片", { index: indexOf(active.id) + 1 }),
                        onDragOver: ({ over }) => over ? t("移至第 {index} 位", { index: indexOf(over.id) + 1 }) : t("移出列表"),
                        onDragEnd: ({ over }) => over ? t("排序完成") : t("已取消排序"),
                        onDragCancel: () => t("已取消排序")
                    }
                }}
                onDragStart={({ active }) => setDrag({ from: indexOf(active.id), to: indexOf(active.id) })}
                onDragOver={({ active, over }) => setDrag({ from: indexOf(active.id), to: indexOf(over?.id) })}
                onDragCancel={() => setDrag(null)}
                onDragEnd={({ active, over }) => {
                    setDrag(null);
                    const from = indexOf(active.id);
                    const to = indexOf(over?.id);
                    if (from >= 0 && to >= 0 && from !== to) onChange(arrayMove(items, from, to));
                }}>
                <SortableContext items={ids} strategy={grid ? rectSortingStrategy : verticalListSortingStrategy}>
                    {items.map((item, index) => (
                        <PictureRow grid={grid} options={options} key={ids[index]} item={item} index={index} sortable={items.length > 1}
                            onPatch={patch => patchItem(index, patch)} onLink={() => setLinkKey(ids[index])}
                            onEdit={() => setEditing(index)} onRemove={() => remove(index)} />
                    ))}
                </SortableContext>
                <DragOverlay dropAnimation={null} zIndex={20}>
                    {drag && items[drag.from] && (
                        grid ? <div className="ad-pic-tile is-floating">
                            <PictureThumb item={items[drag.from]} index={drag.from} />
                            <span>{drag.to < 0 ? t("松开取消") : t("第 {index} 位", { index: drag.to + 1 })}</span>
                        </div> : <div className="ad-pic-row is-floating">
                            <IconHandle />
                            <PictureThumb item={items[drag.from]} index={drag.from} />
                            <strong>{items[drag.from].picTitle || t("广告图 {index}", { index: drag.from + 1 })}</strong>
                            <span>{drag.to < 0 ? t("松开取消") : t("第 {index} 位", { index: drag.to + 1 })}</span>
                        </div>
                    )}
                </DragOverlay>
            </DndContext>
            {grid === undefined && addButton}
            {!grid && items.length > 1 && <p className="ad-hint">{t("拖动手柄排序，点击标题或链接直接修改")}</p>}
            <LinkPicker visible={linkIndex >= 0} value={pictureLinkValue(items[linkIndex]?.picLink)}
                onCancel={() => setLinkKey(null)}
                onOk={picLink => {
                    if (linkIndex >= 0) patchItem(linkIndex, { picLink });
                    setLinkKey(null);
                }} />
            {(adding || current) && (
                <AdPictureDialog options={options} onPickManyProducts={onPickManyProducts} item={current} hint={hint} remaining={Math.max(0, fixed ? 0 : max - items.length)}
                    onCancel={() => setEditing(null)}
                    onDelete={typeof editing === "number" ? () => remove(editing) : undefined}
                    onSave={drafts => {
                        const next = [...items];
                        if (typeof editing === "number") next[editing] = drafts[0];
                        next.push(...drafts.slice(adding ? 0 : 1));
                        if (options.showColor && options.colorPalette?.length) {
                            const palette = options.colorPalette;
                            for (let i = items.length; i < next.length; i++) {
                                const [gradientColorA, gradientColorB] = palette[i % palette.length];
                                next[i] = {gradientColorA, gradientColorB, ...next[i]};
                            }
                        }
                        onChange(next);
                        setEditing(null);
                    }} />
            )}
        </div>
    );
}
