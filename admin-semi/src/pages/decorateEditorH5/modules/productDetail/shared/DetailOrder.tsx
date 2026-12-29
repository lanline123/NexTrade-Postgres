import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, Pin, Trash2 } from "lucide-react";
import { useI18n } from "../../../../../i18n";
import { detailLabels, type DetailBlock } from "../../../../../../../shared/product-detail/layout";

export default function DetailOrder({ blocks, change }: { blocks: DetailBlock[]; change: (blocks: DetailBlock[]) => void }) {
    const { t } = useI18n();
    const move = (from: number, to: number) => {
        if (!blocks[from] || !blocks[to] || from === to || blocks[from].key === "buy" || blocks[to].key === "buy") return;
        const next = blocks.slice();
        next.splice(to, 0, ...next.splice(from, 1));
        change(next);
    };
    return <div className="pd-order">
        <header><strong>{t("页面模块")} · {blocks.length}</strong>
            <button type="button" disabled={!blocks.length} onClick={() => change([])}>{t("清空模块")}</button>
        </header>
        <p>{blocks.length ? t("拖动排序，购买栏固定在底部。无数据时自动隐藏。") : t("页面已清空，请从左侧模块库添加模块或选择预设版式。")}</p>
        {blocks.map(({ key, visible }, i) => {
            const fixed = key === "buy";
            const name = t(detailLabels[key]);
            const Visibility = visible ? Eye : EyeOff;
            return <div key={key} className="pd-order-row" data-hidden={!visible} draggable={!fixed}
                onDragStart={e => e.dataTransfer.setData("application/x-detail-key", key)}
                onDragOver={e => { if (!fixed) e.preventDefault(); }}
                onDrop={e => {
                    e.preventDefault();
                    const target = e.dataTransfer.getData("application/x-detail-key");
                    move(blocks.findIndex(b => b.key === target), i);
                }}>
                {fixed ? <Pin size={15} /> : <GripVertical size={15} />}
                <span>{name}</span>
                {!fixed && <>
                    <button type="button" title={t("上移") + name} disabled={!i} onClick={() => move(i, i - 1)}><ArrowUp size={14} /></button>
                    <button type="button" title={t("下移") + name} disabled={!blocks[i + 1] || blocks[i + 1].key === "buy"} onClick={() => move(i, i + 1)}><ArrowDown size={14} /></button>
                </>}
                <button type="button" title={t(visible ? "隐藏" : "显示") + name} onClick={() => change(blocks.map(b => b.key === key ? { key, visible: !visible } : b))}><Visibility size={15} /></button>
                <button type="button" title={t("移除") + name} onClick={() => change(blocks.filter(b => b.key !== key))}><Trash2 size={14} /></button>
            </div>;
        })}
    </div>;
}
