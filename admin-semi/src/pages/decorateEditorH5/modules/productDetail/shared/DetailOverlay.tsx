import { useState } from "react";
import { EyeOff, Trash2 } from "lucide-react";
import { useI18n } from "../../../../../i18n";
import { detailLabels, type DetailBlock } from "../../../../../../../shared/product-detail/layout";
import { editorStore } from "../../../store/editorStore";
import type { EmbedLayout } from "../../../components/canvasBridge";

export default function DetailOverlay({ blocks, items, index }: { blocks: DetailBlock[]; items: NonNullable<EmbedLayout["detailItems"]>; index: number }) {
    const { t } = useI18n();
    const [active, setActive] = useState("");
    const update = (detailBlocks: DetailBlock[]) => {
        editorStore.selectModule(index);
        editorStore.updateModule(index, { detailBlocks });
        setActive("");
    };
    if (!items.length) return <div className="h5-editor-overlay" onClick={() => editorStore.selectModule(index)} />;
    return <>{items.map(({ key, top, height }) => {
        const block = blocks.find(b => b.key === key && b.visible);
        if (!block) return null;
        const name = t(detailLabels[block.key]);
        return <div key={key} className={`modules-item h5-editor-overlay-slot${active === key ? " module-item-active" : ""}`}
            style={{ top, height }} onClick={() => { editorStore.selectModule(index); setActive(key); }}
            draggable={key !== "buy"} onDragStart={e => e.dataTransfer.setData("application/x-detail-key", key)}
            onDragOver={e => e.preventDefault()} onDrop={e => {
                e.preventDefault();
                const from = e.dataTransfer.getData("application/x-detail-key");
                const moving = blocks.find(b => b.key === from);
                if (!moving || moving.key === "buy" || from === key) return;
                const next = blocks.filter(b => b.key !== from);
                const rect = e.currentTarget.getBoundingClientRect();
                const below = key !== "buy" && e.clientY > rect.top + rect.height / 2;
                next.splice(next.indexOf(block) + Number(below), 0, moving);
                update(next);
            }}>
            <div className="module-ad-con" />
            <div className="module-label module-label--handle"><div className="label-name">{name}</div></div>
            {active === key && <div className="module-operate" onClick={e => e.stopPropagation()}>
                <button type="button" className="module-operate-item" title={t("隐藏") + name}
                    onClick={() => update(blocks.map(b => b.key === key ? { ...b, visible: false } : b))}><EyeOff size={16} /></button>
                <button type="button" className="module-operate-item" title={t("移除") + name}
                    onClick={() => update(blocks.filter(b => b.key !== key))}><Trash2 size={16} /></button>
            </div>}
        </div>;
    })}</>;
}
