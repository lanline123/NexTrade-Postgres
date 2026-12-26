import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2 } from "lucide-react";
import { Popconfirm } from "@douyinfe/semi-ui";
import { useI18n } from "../../../i18n";

import "./CollectionEditor.css";

type Group = Record<string, any>;

export default function CollectionEditor({ groups, onChange, onAdd, busy, selection, children,
    title = "分组管理", addText = "添加分组", canRemove = true, itemTitle, summary
}: {
    title?: string;
    addText?: string;
    canRemove?: boolean;
    itemTitle?: (group: Group, index: number) => string;
    summary?: (group: Group, index: number) => ReactNode;
    groups: Group[];
    onChange: (groups: Group[]) => void;
    onAdd?: () => void;
    busy?: boolean;
    selection?: { current: number };
    children: (group: Group, index: number) => ReactNode;
}) {
    const { t } = useI18n();
    const [selected, select] = useState(selection?.current ?? 0);
    const [drag, setDrag] = useState<number | null>(null);
    const [over, setOver] = useState<number | null>(null);
    const previousLength = useRef(groups.length);
    const list = useRef<HTMLDivElement>(null);
    const current = Math.min(selected, groups.length - 1);
    const name = (g: Group, i: number) => String(itemTitle?.(g, i) || g.title || g.groupTitle || g.productGroupName || "").trim() || t("第 {index} 组", { index: i + 1 });

    useLayoutEffect(() => {
        if (groups.length > previousLength.current) select(previousLength.current);
        else if (selected >= groups.length) select(Math.max(0, groups.length - 1));
        previousLength.current = groups.length;
    }, [groups.length, selected]);
    useLayoutEffect(() => {
        if (selection) selection.current = Math.max(0, current);
        const box = list.current;
        const row = box?.children[current] as HTMLElement | undefined;
        if (!box || !row) return;
        if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop;
        else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight)
            box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight;
    }, [current, selection]);

    function move(from: number, to: number) {
        if (busy || from === to || to < 0 || to >= groups.length) return;
        const next = [...groups];
        next.splice(to, 0, ...next.splice(from, 1));
        select(to);
        onChange(next);
    }

    return <section className="ad-section pg-editor" aria-busy={busy}>
        <header>
            <h4>{t(title)} <small>{groups.length}</small></h4>
            {onAdd && <button type="button" className="pg-add" disabled={busy} onClick={onAdd}>
                <Plus size={15} />{t(busy ? "加载中…" : addText)}
            </button>}
        </header>
        {groups.length === 0 ? <p>{t("暂无内容")}</p> : <>
            <div ref={list} className="pg-groups">
                {groups.map((g, i) => <button type="button" key={i} disabled={busy}
                    title={name(g, i)} aria-pressed={current === i} onClick={() => select(i)}
                    draggable={!busy} data-over={over === i && drag !== i}
                    onDragStart={e => { e.dataTransfer.setData("text/plain", String(i)); setDrag(i); }}
                    onDragOver={e => { if (drag !== null) { e.preventDefault(); setOver(i); } }}
                    onDrop={e => { if (drag !== null) { e.preventDefault(); move(drag, i); } setDrag(null); setOver(null); }}
                    onDragEnd={() => { setDrag(null); setOver(null); }}>
                    <GripVertical size={14} /><span>{name(g, i)}</span>
                    {summary && <small>{summary(g, i)}</small>}
                </button>)}
            </div>
            <div className="pg-actions">
                <strong>{current + 1} / {groups.length}</strong>
                <button type="button" disabled={busy || current === 0} onClick={() => move(current, current - 1)}><ArrowUp size={14} />{t("上移")}</button>
                <button type="button" disabled={busy || current === groups.length - 1} onClick={() => move(current, current + 1)}><ArrowDown size={14} />{t("下移")}</button>
                {canRemove && <Popconfirm title={t("确认删除此项？")} content={name(groups[current], current)}
                    onConfirm={() => onChange(groups.filter((_, i) => i !== current))}>
                    <button type="button" className="pg-delete" disabled={busy} aria-label={t("删除")} title={t("删除")}><Trash2 size={15} /></button>
                </Popconfirm>}
            </div>
            <fieldset disabled={busy} key={current}>{children(groups[current], current)}</fieldset>
        </>}
    </section>;
}
