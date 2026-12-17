import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Input, Popconfirm } from '@douyinfe/semi-ui';
import { IconDeleteStroked, IconHandle, IconLock, IconPlus } from '@douyinfe/semi-icons';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useI18n } from '../../../../i18n';
import { Section } from '../../../../components/decorate/Section';
import ProductPickerModal from '../../../../components/ProductPickerModal';
import ProductPickGrid, { mergePickedItems } from '../../../../components/ProductPickGrid';
import { ChoiceGroup } from '../../../decorateEditorH5/shared/ChoiceGroup';
import { SettingRow } from '../../../decorateEditorH5/shared/settingWidgets';
import { productGroupColumns, selectedIds } from '../../../../../../shared/pc-product-group/products';
import './groupListEditor.css';

type Data = Record<string, any>;
export type GroupSelection = { index: number; select: (index: number) => void };
const sources = [
  { value: 'products', label: '手动选品' },
  { value: 'productGroup', label: '商品分组' },
  { value: 'all', label: '全部商品' },
];

function GroupRow({ index, group, selected, select }: {
  index: number; group: Data; selected: boolean; select: () => void;
}) {
  const { t } = useI18n();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: index, disabled: !index });
  const title = group.title || t('分组 {n}', { n: index + 1 });
  const count = selectedIds(group).length;
  const summary = group.sourceType === 'productGroup'
    ? group.productGroupName || (group.productGroupId ? '#' + group.productGroupId : t('待选分组'))
    : group.sourceType === 'all' ? t('全部商品') : count ? t('{n} 件商品', { n: count }) : t('待选商品');
  return (
    <div ref={setNodeRef} className={`pg-row${selected ? ' is-selected' : ''}`}
      style={{ transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 2 : 0 }}>
      {index === 0
        ? <span title={t('首组固定')}><IconLock /></span>
        : <button type="button" {...attributes} {...listeners} className="pg-handle" aria-label={t('拖拽排序') + title}><IconHandle /></button>}
      <button type="button" className="pg-select" onClick={select} aria-pressed={selected}>
        <strong title={title}>{title}</strong><small title={summary}>{summary}</small>
      </button>
    </div>
  );
}

export default function GroupListEditor({ data, selection, onChange, picture, groupPicker }: {
  data: Data;
  selection: GroupSelection;
  onChange: (groups: Data[]) => void;
  picture: (group: Data, update: (patch: Data) => void) => ReactNode;
  groupPicker: (group: Data, excluded: number[], confirm: (patch: Data) => void, cancel: () => void) => ReactNode;
}) {
  const { t } = useI18n();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const [picker, setPicker] = useState<'products' | 'group' | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const groups: Data[] = Array.isArray(data.productGroups) ? data.productGroups : [];
  const { index, select } = selection;
  const group = groups[index];
  const ids = selectedIds(group);
  const source = group?.sourceType || 'products';
  const update = (patch: Data) => onChange(groups.map((item, i) => i === index ? { ...item, ...patch } : item));
  const excluded = groups.filter((item, i) => i !== index && item.sourceType === 'productGroup').map(item => Number(item.productGroupId));
  const changeSource = (sourceType: string | number) => {
    if (source === sourceType) return;
    // 暂存其他来源的配置，切回来可继续编辑。已被别组占用的绑定需要重新选择。
    if (sourceType === 'productGroup' && excluded.includes(Number(group.productGroupId))) {
      update({ sourceType, productGroupId: undefined, productGroupName: undefined });
    } else {
      update({ sourceType });
    }
  };
  const add = () => {
    onChange([...groups, {
      title: '', titlePic: { picUrl: '', picThumb: '' }, sourceType: 'products', productIds: [], productList: [],
    }]);
    select(groups.length);
  };
  useEffect(() => {
    const box = list.current;
    const row = box?.children[index] as HTMLElement | undefined;
    if (!box || !row) return;
    if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight;
    }
  }, [index, groups.length]);

  return <>
    <Section title="分组列表" action={<Button size="small" theme="borderless" icon={<IconPlus />} onClick={add}>{t('添加一组')}</Button>}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => {
        const from = Number(active.id);
        const to = Number(over?.id);
        if (!from || !to || from === to) return;
        const next = arrayMove(groups, from, to);
        onChange(next);
        select(next.indexOf(group));
      }}>
        <SortableContext items={groups.map((_, i) => i)} strategy={verticalListSortingStrategy}>
          <div className="pg-rows" ref={list}>
            {groups.map((item, i) => <GroupRow key={i} index={i} group={item} selected={i === index} select={() => select(i)} />)}
          </div>
        </SortableContext>
      </DndContext>
      {groups.length > 1 && <p className="ad-hint">{Number(data.groupTitle?.showTitle) === 0
        ? t('分组标题已隐藏，前台仅展示首组。') : t('首组固定，拖动手柄可调整其余分组顺序。')}</p>}
    </Section>
    {group && <Section title="当前分组" action={index > 0 && (
      <Popconfirm title={t('删除当前分组？')} okText={t('删除')} cancelText={t('取消')} onConfirm={() => {
        onChange(groups.filter((_, i) => i !== index));
        select(Math.min(index, groups.length - 2));
      }}>
        <Button type="danger" theme="borderless" size="small" icon={<IconDeleteStroked />}>{t('删除该组')}</Button>
      </Popconfirm>
    )}>
      <SettingRow label="分组标题">
        <Input value={group.title ?? ''} aria-label={t('分组标题')} placeholder={t('分组 {n}', { n: index + 1 })} onChange={title => update({ title })} />
      </SettingRow>
      <SettingRow label="标题图片">{picture(group, update)}</SettingRow>
      <SettingRow label="商品来源">
        <ChoiceGroup label="商品来源" options={sources} value={source} onChange={changeSource} />
      </SettingRow>
      {source === 'products' ? (
        <ProductPickGrid key={index} className="pg-products" compact ids={ids} items={group.productList} addText={t('选择商品')}
          onChange={(productIds, productList) => update({ productIds, productList })}
          onRequestPick={() => setPicker('products')} />
      ) : <>
        {source === 'productGroup' && <>
          {group.productGroupId && <div className="pg-binding">
            <span>{group.productGroupName || '#' + group.productGroupId}</span>
            <Button size="small" theme="borderless" type="tertiary" onClick={() => update({ productGroupId: undefined, productGroupName: undefined })}>{t('移除')}</Button>
          </div>}
          <Button block onClick={() => setPicker('group')}>{group.productGroupId ? t('更换商品分组') : t('添加商品分组')}</Button>
        </>}
        <p className="ad-hint">{t('按当前列数自动展示 3 行，最多 {n} 件商品。', { n: productGroupColumns(data) * 3 })}</p>
      </>}
      {picker === 'products' && <ProductPickerModal visible selectedIds={ids} onCancel={() => setPicker(null)}
        onOk={(productIds, rows) => {
          update({ productIds, productList: mergePickedItems(productIds, rows, group.productList || []) });
          setPicker(null);
        }} />}
      {picker === 'group' && groupPicker(group, excluded,
        patch => { update(patch); setPicker(null); }, () => setPicker(null))}
    </Section>}
  </>;
}
