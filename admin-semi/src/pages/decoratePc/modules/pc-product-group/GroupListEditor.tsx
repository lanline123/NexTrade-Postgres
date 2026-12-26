import { useEffect, useRef, useState } from 'react';
import { Button, Input, Popconfirm } from '@douyinfe/semi-ui';
import { IconHandle, IconImageStroked, IconPlus } from '@douyinfe/semi-icons';
import DeleteIcon from '../../../../components/DeleteIcon';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useI18n } from '../../../../i18n';
import { Section } from '../../../../components/decorate/Section';
import GalleryPickerModal from '../../../../components/GalleryPickerModal';
import type { PicItem } from '../../contract/pcModuleContract';
import GroupProductSection from './GroupProductSection';
import { SettingRow } from '../../../decorateEditorH5/shared/settingWidgets';
import { selectedIds } from '../../../../../../shared/pc-product-group/products';
import './groupListEditor.css';

type Data = Record<string, any>;
export type GroupSelection = { index: number; select: (index: number) => void };

function GroupRow({ index, group, selected, select }: {
  index: number; group: Data; selected: boolean; select: () => void;
}) {
  const { t } = useI18n();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: String(index) });
  const title = group.title || t('分组 {n}', { n: index + 1 });
  const count = selectedIds(group).length;
  const summary = group.sourceType === 'productGroup'
    ? group.productGroupName || (group.productGroupId ? '#' + group.productGroupId : t('待选分组'))
    : group.sourceType === 'category' ? (group.productCategoryName || t('按分类'))
    : group.sourceType === 'tag' ? t('按标签')
    : group.sourceType === 'all' ? t('全部商品') : count ? t('{n} 件商品', { n: count }) : t('待选商品');
  return (
    <div ref={setNodeRef} className={`pg-row${selected ? ' is-selected' : ''}`}
      style={{ transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 2 : 0 }}>
      <button type="button" {...attributes} {...listeners} className="pg-handle" aria-label={t('拖拽排序') + title}><IconHandle /></button>
      <button type="button" className="pg-select" onClick={select} aria-pressed={selected}>
        <strong title={title}>{title}</strong><small title={summary}>{summary}</small>
      </button>
    </div>
  );
}

export default function GroupListEditor({ data, selection, onChange }: {
  data: Data;
  selection: GroupSelection;
  onChange: (groups: Data[]) => void;
}) {
  const { t } = useI18n();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const list = useRef<HTMLDivElement>(null);
  const groups: Data[] = Array.isArray(data.productGroups) ? data.productGroups : [];
  const { index, select } = selection;
  const group = groups[index];
  const update = (patch: Data) => onChange(groups.map((item, i) => i === index ? { ...item, ...patch } : item));
  const excluded = groups.filter((item, i) => i !== index && item.sourceType === 'productGroup').map(item => Number(item.productGroupId));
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
        if (!over || active.id === over.id) return;
        const next = arrayMove(groups, Number(active.id), Number(over.id));
        onChange(next);
        select(next.indexOf(group));
      }}>
        <SortableContext items={groups.map((_, i) => String(i))} strategy={verticalListSortingStrategy}>
          <div className="pg-rows" ref={list}>
            {groups.map((item, i) => <GroupRow key={i} index={i} group={item} selected={i === index} select={() => select(i)} />)}
          </div>
        </SortableContext>
      </DndContext>
      {groups.length > 1 && <p className="ad-hint">{Number(data.groupTitle?.showTitle) === 0
        ? t('分组标题已隐藏，前台仅展示首组。') : t('拖动手柄可调整分组顺序，首组为前台默认展示组。')}</p>}
    </Section>
    {group && <Section title="当前分组" action={groups.length > 1 && (
      <Popconfirm title={t('删除当前分组？')} okText={t('删除')} cancelText={t('取消')} onConfirm={() => {
        onChange(groups.filter((_, i) => i !== index));
        select(Math.min(index, groups.length - 2));
      }}>
        <Button type="danger" theme="borderless" size="small" icon={<DeleteIcon />}>{t('删除该组')}</Button>
      </Popconfirm>
    )}>
      <SettingRow label="分组标题">
        <Input value={group.title ?? ''} aria-label={t('分组标题')} placeholder={t('分组 {n}', { n: index + 1 })} onChange={title => update({ title })} />
      </SettingRow>
      <SettingRow label="标题图片">
        <TitlePicture key={index} value={group.titlePic} onChange={titlePic => update({ titlePic })} />
      </SettingRow>
    </Section>}
    {group && <GroupProductSection key={index} group={group} data={data}
      excluded={excluded} update={update} />}
  </>;
}

function TitlePicture({ value, onChange }: {
  value?: PicItem & { picLarge?: string };
  onChange: (picture: PicItem) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [failedUrl, setFailedUrl] = useState<string>();
  const url = value?.picUrl || value?.picThumb || value?.picLarge;
  const failed = !!url && url === failedUrl;
  const action = url ? t('更换图片') : t('选择图片');
  return (
    <div className="pg-picture">
      <button type="button" className="pg-picture-pick" onClick={() => setOpen(true)}
        title={t('从素材中心选择')} aria-label={action}>
        <span className={url && !failed ? 'pg-thumb has-image' : 'pg-thumb'}>
          {url && !failed ? <img src={url} alt="" onError={() => setFailedUrl(url)} /> : <IconImageStroked size="large" />}
        </span>
        <span>{action}<small>{failed ? t('图片加载失败') : t('建议使用正方形透明图标')}</small></span>
      </button>
      {url && <Button theme="borderless" type="tertiary" size="small" icon={<DeleteIcon />}
        title={t('移除标题图片')} aria-label={t('移除标题图片')}
        onClick={() => onChange({ picUrl: '', picThumb: '' })} />}
      {open && <GalleryPickerModal visible multiple={false} limit={1} onCancel={() => setOpen(false)}
        onConfirm={([picUrl]) => {
          setFailedUrl(undefined);
          if (picUrl) onChange({ ...value, picUrl, picThumb: picUrl });
          setOpen(false);
        }} />}
    </div>
  );
}
