/**
 * 标准左侧模块库（2026-11-17 抽取，Step 2）
 *
 * 形态对齐 PC 编辑器 .pc-decorate-lib：295px 白底、分组段头可折叠、
 * 图标卡片三列网格（hover 主题色底白字），样式见 editor-shell.css 的
 * .dec-lib* 段。调用方只给分组与条目数据（图标为 ReactNode），
 * 添加动作走 onAdd 回调（各端自己的 store/校验）。
 */
import { useMemo, useState, type ReactNode } from "react";
import { IconChevronDown } from "@douyinfe/semi-icons";
import "./editor-shell.css";

export interface LibraryItem {
    key: string;
    label: ReactNode;
    icon?: ReactNode;
    /** 悬停提示（标签截断时看全名），可选 */
    title?: string;
}

export interface LibraryGroup {
    key: string;
    title: ReactNode;
    items: LibraryItem[];
}

export interface LibraryPanelProps {
    groups: LibraryGroup[];
    /** 条目点击添加；第三参为原生点击事件（H5 编辑器据 detail 区分双击连点用，PC 编辑器可忽略） */
    onAdd: (groupKey: string, item: LibraryItem, e?: React.MouseEvent) => void;
    /** 段头上方内容（如页签），可选 */
    header?: ReactNode;
    /** 紧凑模式：去掉分组区 35px 顶距（上方已有页签等头部时用） */
    flush?: boolean;
    /** 提供时条目可拖拽（PC 编辑器拖拽入画布用）：由调用方写 dataTransfer */
    onDragStartItem?: (groupKey: string, item: LibraryItem, e: React.DragEvent) => void;
    /** 提供时条目按下回调（H5 编辑器 pointer 长按拖拽入画布用，2026-11-18）：
        只挂 pointerdown，后续 move/up 由调用方的拖拽控制器接管，不影响 click 添加 */
    onItemPointerDown?: (groupKey: string, item: LibraryItem, e: React.PointerEvent) => void;
}

export default function LibraryPanel({ groups, onAdd, header, flush, onDragStartItem, onItemPointerDown }: LibraryPanelProps) {
    const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
    const [query, setQuery] = useState("");
    const keyword = query.trim().toLowerCase();
    const visibleGroups = useMemo(() => {
        if (!keyword) return groups;
        return groups
            .map((group) => ({
                ...group,
                items: group.items.filter((item) => {
                    const label = typeof item.label === "string" ? item.label : "";
                    return `${label} ${item.title || ""} ${item.key}`.toLowerCase().includes(keyword);
                })
            }))
            .filter((group) => group.items.length > 0);
    }, [groups, keyword]);
    const totalMatches = visibleGroups.reduce((sum, group) => sum + group.items.length, 0);
    return (
        <div className="dec-lib">
            {header}
            <div className="dec-lib__search" role="search">
                <svg className="dec-lib__search-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" />
                </svg>
                <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }}
                    placeholder="搜索模块…"
                    aria-label="搜索装修模块"
                />
                {query ? (
                    <button type="button" className="dec-lib__search-clear" aria-label="清除模块搜索" onClick={() => setQuery("")}>×</button>
                ) : null}
            </div>
            <div className="dec-lib__inside" style={flush ? { marginTop: 0 } : undefined}>
                {visibleGroups.map((group) => {
                    const isCollapsed = !keyword && !!collapsed[group.key];
                    return (
                        <div key={group.key}>
                            <button
                                type="button"
                                className="dec-lib__head"
                                aria-expanded={!isCollapsed}
                                onClick={() => setCollapsed((prev) => ({ ...prev, [group.key]: !prev[group.key] }))}
                            >
                                <span>{group.title}</span>
                                <span className={`dec-lib__arrow${isCollapsed ? "" : " dec-lib__arrow--open"}`}>
                                    <IconChevronDown />
                                </span>
                            </button>
                            {!isCollapsed ? (
                                <div className="dec-lib__list">
                                    {group.items.map((item) => (
                                        <button
                                            type="button"
                                            key={item.key}
                                            className="dec-lib__item"
                                            title={item.title || (typeof item.label === "string" ? item.label : item.key)}
                                            onClick={(e) => onAdd(group.key, item, e)}
                                            draggable={!!onDragStartItem}
                                            onDragStart={onDragStartItem ? (e) => onDragStartItem(group.key, item, e) : undefined}
                                            onPointerDown={onItemPointerDown ? (e) => onItemPointerDown(group.key, item, e) : undefined}
                                        >
                                            <span className="dec-lib__pic">{item.icon}</span>
                                            <span className="dec-lib__content">{item.label}</span>
                                        </button>
                                    ))}
                                </div>
                            ) : null}
                        </div>
                    );
                })}
                {keyword && totalMatches === 0 ? (
                    <div className="dec-lib__empty" role="status">没有找到匹配的模块</div>
                ) : null}
            </div>
        </div>
    );
}
