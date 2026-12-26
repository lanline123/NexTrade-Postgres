import type { ReactNode } from "react";
import CollectionEditor from "./CollectionEditor";
import { cloneDeep } from "../contract/sharedDefaults";

export interface GroupListEditorProps {
    data: Record<string, any>;
    onChange: (patch: Record<string, any>) => void;
    /** 列表字段名（groupList / categoryList / comboGroups / productGroups 等） */
    field?: string;
    /** 添加按钮文案（原版 GroupListEdit 的 title 透传，如「添加一组」） */
    addText?: string;
    /** 新组模板对象（入列前深克隆）；与 createItem 二选一 */
    emptyItem?: Record<string, any>;
    /** 新组工厂（优先于 emptyItem） */
    createItem?: () => Record<string, any>;
    /** 是否允许删组：布尔，或按当前列表判定（如 tagNav 至少保留 1 组） */
    canRemove?: boolean | ((list: Array<Record<string, any>>) => boolean);
    /** 是否允许添加组（默认 true）；成员固定的列表（如详情区块排序）传 false */
    canAdd?: boolean;
    /** 卡头标题工厂（默认「第 N 组」）；成员自带名称时传，如 (item) => item.label */
    itemTitle?: (item: Record<string, any>, index: number) => string;
    title?: string;
    renderItem: (
        item: Record<string, any>,
        index: number,
        itemProps: { data: Record<string, any>; onChange: (patch: Record<string, any>) => void }
    ) => ReactNode;
}

export default function GroupListEditor({
    data,
    onChange,
    field = "groupList",
    addText = "添加一组",
    emptyItem,
    createItem,
    canRemove = true,
    canAdd = true,
    itemTitle,
    title,
    renderItem
}: GroupListEditorProps) {
    const list: Array<Record<string, any>> = Array.isArray(data?.[field]) ? data[field] : [];
    const setList = (next: Array<Record<string, any>>) => onChange({ [field]: next });
    const patchItem = (index: number, patch: Record<string, any>) =>
        setList(list.map((it, i) => (i === index ? { ...it, ...patch } : it)));
    return (
        <CollectionEditor
            title={title}
            groups={list}
            onChange={setList}
            addText={addText}
            itemTitle={itemTitle}
            canRemove={typeof canRemove === "function" ? canRemove(list) : canRemove}
            onAdd={canAdd ? () => setList([...list, createItem ? createItem() : cloneDeep(emptyItem ?? {})]) : undefined}
        >
            {(item, index) => renderItem(item, index, {
                data: item, onChange: patch => patchItem(index, patch)
            })}
        </CollectionEditor>
    );
}
