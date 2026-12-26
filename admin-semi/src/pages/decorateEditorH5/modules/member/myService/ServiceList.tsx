import { useState } from "react";
import { Input, Modal, Switch } from "@douyinfe/semi-ui";
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, ChevronUp, GripVertical, Pencil } from "lucide-react";
import { useI18n } from "../../../../../i18n";
import { servicePath, serviceVisible, type MemberService } from "../../../../../../../shared/memberServices";
import ServiceIcon from "./ServiceIcon";
import { PicSelectBox, PicLinkField } from "../../../shared/settingWidgets";
import "./ServiceList.css";

function ServiceRow({ id, item, first, last, move, toggle, edit }: {
    id: string; item: MemberService; first: boolean; last: boolean;
    move: (delta: number) => void; toggle: () => void; edit: () => void;
}) {
    const { t } = useI18n();
    const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
    const name = item.picTitle || t("服务");
    const visible = serviceVisible(item);
    return <div ref={setNodeRef} className="ms-row" data-visible={visible} data-dragging={isDragging}
        style={{ transform: CSS.Translate.toString(transform), transition }}>
        <button type="button" className="ms-grip" ref={setActivatorNodeRef} {...attributes} {...listeners}
            title={t("拖动排序")} aria-label={t("拖动排序") + name}><GripVertical size={16} /></button>
        <button type="button" className="ms-main" onClick={edit} aria-label={t("编辑") + name} title={name}>
            <span className="ms-icon"><ServiceIcon item={item} /></span>
            <span className="ms-name">{name}</span><Pencil size={12} />
        </button>
        <div className="ms-moves">
            <button type="button" disabled={first} aria-label={t("上移") + name} title={t("上移")} onClick={() => move(-1)}><ChevronUp size={15} /></button>
            <button type="button" disabled={last} aria-label={t("下移") + name} title={t("下移")} onClick={() => move(1)}><ChevronDown size={15} /></button>
        </div>
        <Switch size="small" checked={visible} aria-label={t("显示") + name} onChange={toggle} />
    </div>;
}

export default function ServiceList({ items, onChange }: { items: MemberService[]; onChange: (items: MemberService[]) => void }) {
    const { t } = useI18n();
    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
    const [edit, setEdit] = useState<{ index: number; draft: MemberService }>();
    const ids = items.map(item => item.serviceKey || servicePath(item) || item.picTitle || "service");
    const keys = ids.map((id, i) => id + ":" + ids.slice(0, i).filter(v => v === id).length);
    const patch = (index: number, changes: Partial<MemberService>) =>
        onChange(items.map((item, i) => i === index ? { ...item, ...changes } : item));
    const draft = edit?.draft;
    const update = (changes: Partial<MemberService>) => edit && setEdit({ ...edit, draft: { ...edit.draft, ...changes } });
    return <div className="ms-list">
        <div className="ms-heading"><strong>{t("服务列表")}</strong>
            <span>{t("已显示")} {items.filter(serviceVisible).length} / {items.length}</span>
        </div>
        <p>{t("拖动左侧手柄排序，点击名称编辑。隐藏后保留原位置。")}</p>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => {
            if (!over || active.id === over.id) return;
            const from = keys.indexOf(String(active.id)), to = keys.indexOf(String(over.id));
            if (from >= 0 && to >= 0) onChange(arrayMove(items, from, to));
        }}>
            <SortableContext items={keys} strategy={verticalListSortingStrategy}>
                {items.map((item, i) => <ServiceRow key={keys[i]} id={keys[i]} item={item} first={!i} last={i === items.length - 1}
                    toggle={() => patch(i, { isShow: serviceVisible(item) ? 0 : 1 })}
                    move={delta => onChange(arrayMove(items, i, i + delta))}
                    edit={() => setEdit({ index: i, draft: { ...item, serviceKey: item.serviceKey || servicePath(item) } })} />)}
            </SortableContext>
        </DndContext>
        <p>{t("部分服务仅在功能开启且会员有权限时展示。")}</p>
        {edit && draft && <Modal visible centered width="min(420px, 94vw)" title={t("编辑服务")} onCancel={() => setEdit(undefined)}
            okButtonProps={{ disabled: !draft.picTitle?.trim() }}
            onOk={() => { patch(edit.index, { ...draft, picTitle: draft.picTitle?.trim() }); setEdit(undefined); }}>
            <div className="ms-form">
                <span>{t("图标")}</span><PicSelectBox pic={draft} onSelect={update} />
                <span>{t("名称")}</span><Input aria-label={t("名称")} value={draft.picTitle} onChange={picTitle => update({ picTitle })} />
                <span>{t("链接")}</span><PicLinkField value={typeof draft.picLink === "string" ? { link: draft.picLink } : draft.picLink}
                    onChange={picLink => update({ picLink })} />
            </div>
        </Modal>}
    </div>;
}
