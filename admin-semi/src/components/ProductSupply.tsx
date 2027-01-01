import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { ReactNode } from 'react';
import { IconSearch, IconArrowDown, IconArrowUp, IconCloud, IconCreditCard, IconHandle, IconLink, IconRefresh, IconLayers } from '@douyinfe/semi-icons';
import DeleteIcon from './DeleteIcon';
import { readMatrix, specAttributes } from './skuMatrix';
import { useEffect, useState } from 'react';
import { Button, Input, Modal, Pagination, Popconfirm, Select, Space, Switch, Table, Tag, Toast } from '@douyinfe/semi-ui';
import { templateSettings, timings, useTemplates } from './fulfillmentTemplateModel';
import { apiGet } from '../api';
import { useI18n } from '../i18n';
import { bindingFromApi, newSku, summary, type Fields, type UpstreamBindingRow, type UpstreamPickerProduct } from './productEditorModel';


interface Props {
  values: Fields;
  patch: (changes: Fields) => void;
}

export function SourcePicker({ values, patch, close, create = false }: Props & { create?: boolean; close: () => void }) {
  const { t } = useI18n();
  const scope = create ? 'auto' : values.supplyTarget ? 'sku' : 'product';
  const skuKey = values.supplyTarget || '';
  const [keyword, setKeyword] = useState('');
  const [source, setSource] = useState(0);
  const [vendors, setVendors] = useState<{id:number;name:string}[]>([]);
  useEffect(() => {
    let live = true;
    apiGet<{id:number;name:string}[]>('/product/upstream/sources').then(data => {
      if (live && Array.isArray(data)) setVendors(data);
    }).catch(() => { /* 商品列表仍可按编号展示 */ });
    return () => { live = false; };
  }, []);
  const pageSize = 10;
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [list, setList] = useState<UpstreamPickerProduct[]>([]);
  const [selected, setSelected] = useState<UpstreamPickerProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const options: Fields[] = values.skuType === 2 ? values.skuRows : [];
  const multi = scope === 'auto';
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    const timer = setTimeout(() => {
      apiGet<any>('/product/upstream/products', { page, pageSize, sourceId: source || undefined, keyword: keyword.trim() || undefined })
        .then(data => {
          if (!live) return;
          const rows = data.records || data.list || (Array.isArray(data) ? data : []);
          setList(rows);
          setTotal(Number(data.total ?? rows.length));
        })
        .catch(e => { if (live) { setList([]); setError(e.message || t('加载货源表失败')); } })
        .finally(() => { if (live) setLoading(false); });
    }, 240);
    return () => { live = false; clearTimeout(timer); };
  }, [page, keyword, source, reload, t]);

  const add = () => {
    const target = options.find(r => r.key === skuKey);
    if (values.productType === 3 && (values.cardGroupId || (scope === 'sku' && target?.cardGroupId))) {
      Toast.warning(t('请先将旧卡券组加入货源列表'));
      return;
    }
    if (!selected.length || (scope === 'sku' && !target)) return;
    const bindings: UpstreamBindingRow[] = [...values.bindings];
    const skuRows = values.skuRows.map((r: Fields) => ({ ...r }));
    const changes: Fields = { bindings };
    const first = skuRows[0];
    const blank = multi && skuRows.length === 1 && !first.skuId && !first.skuValue && !first.cardGroupId &&
      !bindings.some(b => b.skuKey === first.key && !b.removed) && !values.matrix?.[0]?.choices[0]?.meta?.attrPic;
    if (values.productType === 3 && !values.cardGroupId) changes.cardGroupId = 0;
    for (const item of selected) {
      const name = item.nameZh || item.name || '#' + item.upstreamProductId;
      const price = scope === 'sku' ? target?.skuPrice : summary(values).price;
      let sku = scope === 'sku' ? target : undefined;
      if (multi) {
        if (blank && item === selected[0]) {
          sku = { ...first, skuValue: name, skuData: undefined };
          skuRows[0] = sku;
        } else {
          sku = newSku({ skuValue: name, skuPrice: price, skuStock: item.stock || 0, fromPicker: true });
          skuRows.push(sku);
        }
        Object.assign(changes, { skuType: 2, skuRows });
      }
      if (bindings.some(b => !b.removed && b.enabled && b.skuKey === sku?.key && b.upstreamProductRef === item.id)) {
        Toast.warning(t('该规格已添加此货源'));
        return;
      }
      const head = bindings.find(b => b.enabled && !b.removed && b.skuKey === sku?.key);
      const sort = Math.max(0, ...bindings.map(b => b.sort)) + 1;
      bindings.push({
        ...bindingFromApi({ upstreamProductRef: item.id, upstreamName: name,
          displayName: name, salePrice: sku?.skuPrice ?? price, costPriceUsdt: item.priceUsdt, upstreamStock: item.stock,
          scope: sku ? 'sku' : 'product', skuId: sku?.skuId, sort }, sort),
        ...(head ? settings(head) : {}), skuKey: sku?.key, changed: true,
        _key: 'new-' + ++serial,
        displayName: sku?.skuValue || name,
      });
      changes.supplyTarget = sku?.key || '';
      if (scope === 'product' && !values.productStock && !options.length) changes.productStock = item.stock || 0;
    }
    if (multi) {
      const specs = values.matrix ? specAttributes(values.matrix) : values.attrList?.spe;
      changes.matrix = readMatrix(skuRows, specs);
      if (!changes.matrix || skuRows.length > 500) {
        Toast.warning(t('规格名称重复或不兼容，请绑定已有规格'));
        return;
      }
    }
    patch(withStock(values, changes));
    close();
  };

  const linked = (item: UpstreamPickerProduct) => !multi && values.bindings.some((b: UpstreamBindingRow) =>
    !b.removed && b.upstreamProductRef === item.id && b.skuKey === (scope === 'sku' ? skuKey : undefined));
  return <Modal title={<div className="pe-dialog-title">{t(create ? '按货源新建规格' : '链接上游货源')}{scope === 'sku' && <span>{options.find(r=>r.key===skuKey)?.skuValue || t('当前规格')}</span>}</div>} visible width="min(1060px, 96vw)" onCancel={close} maskClosable={false}
    bodyStyle={{ height:'min(706px, calc(100dvh - 158px))', overflow:'hidden' }}
    onOk={add} okText={t(create ? '新建规格' : '添加所选') + ' (' + selected.length + ')'}
    okButtonProps={{ disabled: !selected.length || (scope === 'sku' && !skuKey) }}>
    <div className="pe-picker">
      <div className="pe-pick-tools">
        <Select value={source} onChange={v => {setSource(Number(v));setPage(1);}}
          optionList={[{label:t('全部货源'),value:0}, ...vendors.map(r => ({value:r.id,label:r.name}))]} />
        <Input prefix={<IconSearch/>} showClear placeholder={t('搜索商品名称或上游 ID')} value={keyword} onChange={v => { setKeyword(v); setPage(1); }} />
      </div>
      <div className="pe-pick-frame">
        <div className="pe-pick-list">
        {error && <div role="alert">{error} <Button onClick={() => setReload(n => n + 1)}>{t('重试')}</Button></div>}
        <Table size="small" rowKey="id" dataSource={list} loading={loading}
          pagination={false} empty={t('没有匹配的商品，请调整搜索条件')}
          columns={[
            { title: t('货源商品'), render: (_, r: UpstreamPickerProduct) => {
              const original = r.name?.trim();
              const title = r.nameZh?.trim() || original || '#' + r.upstreamProductId;
              return <div className="pe-pick-titles">
                <b title={title}>{title}</b>
                {original && original !== title && <span className="pe-muted" title={original}>{original}</span>}
              </div>;
            } },
            { title: t('所属货源'), width: 200, render: (_, r: UpstreamPickerProduct) => {
              const vendor = vendors.find(s => s.id === r.sourceId)?.name?.trim() || t('货源') + ' ' + (r.sourceId ?? '—');
              return <div className="pe-pick-vendor">
                <i aria-hidden="true" data-tone={Number(r.sourceId ?? 0) % 3}>{Array.from(vendor)[0]}</i>
                <div><b title={vendor}>{vendor}</b><small>#{r.upstreamProductId}</small></div>
              </div>;
            } },
            { title: t('进货价') + ' (USDT)', width: 140, render: (_, r: UpstreamPickerProduct) =>
              <span className="pe-pick-cost">{r.priceUsdt == null ? '—' : Number(r.priceUsdt).toLocaleString('en-US', {
                minimumFractionDigits: 2, maximumFractionDigits: 6,
              })}</span> },
            { title: t('库存'), dataIndex: 'stock', width: 98, render: n => <span className="pe-pick-stock" data-empty={!Number(n)}>{Number(n) || t('缺货')}</span> },
            { title: t('操作'), width: 100, render: (_, r: UpstreamPickerProduct) => {
              const checked = selected.some(s => s.id === r.id);
              const blocked = linked(r) || r.enabled === false || Number(r.status) === 3;
              return <Button size="small" disabled={blocked || loading} theme={checked ? 'solid' : 'light'}
                onClick={() => setSelected(checked ? selected.filter(s => s.id !== r.id) : [...selected, r])}>
                {t(linked(r) ? '已关联' : blocked ? '不可用' : checked ? '已选择' : '选择')}</Button>;
            } },
          ]} />
        </div>
        <div className="pe-pick-pages">
          <span>{t('共')} {total} {t('件商品')}</span>
          <Pagination pageSize={pageSize} currentPage={page} total={total} onPageChange={setPage} />
        </div>
      </div>
      <div className="pe-pick-selected"><b>{t('已选')} {selected.length}</b>
      {!selected.length && <span className="pe-muted">{t(create ? '每个所选商品将生成一个新规格，请核对名称和售价。' : '可跨页选择多个上游商品')}</span>}
      {!!selected.length && <Space>{selected.map(item =>
        <Tag key={item.id} closable onClose={() => setSelected(selected.filter(s => s.id !== item.id))}>
          {item.nameZh || item.name}</Tag>)}</Space>}
      {!!selected.length && <Button size="small" theme="borderless" onClick={()=>setSelected([])}>{t('清空')}</Button>}</div>
    </div>
  </Modal>;
}


let serial = 0;
type Binding = UpstreamBindingRow;

export function SupplyRow({ row, sortable, children }: { row: Binding; sortable: boolean; children: ReactNode }) {
  const { t } = useI18n();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: row._key, disabled: !sortable, transition: { duration: 230, easing: 'cubic-bezier(.2,.8,.2,1)' },
  });
  return <div ref={setNodeRef} className="pe-route" data-off={!row.enabled} data-placeholder={isDragging}
    style={{ transform: CSS.Translate.toString(transform), transition }}>
    {sortable && <button type="button" ref={setActivatorNodeRef} className="pe-grip" {...attributes} {...listeners}
      title={t('拖动调整优先级')} aria-label={t('拖动调整优先级') + ' ' + (row.upstreamName || row.displayName)}><IconHandle size="small" /></button>}
    {children}
  </div>;
}


function settings(row: Binding) {
  const { fulfillmentType, fulfillmentMode, formSchemaText, submitTemplateText, resultMappingText,
    quotaField, quotaPerUnit, linkValidDays } = row;
  return { fulfillmentType, fulfillmentMode, formSchemaText, submitTemplateText, resultMappingText,
    quotaField, quotaPerUnit, linkValidDays };
}

export function withStock(values: Fields, changes: Fields): Fields {
  const available = (key?: string) => (changes.bindings as Binding[]).filter(b => b.enabled && !b.removed && b.skuKey === key);
  const stock = (rows: Binding[]) => Math.max(0, ...rows.map(b => Number(b.upstreamStock || 0)));
  const defaults = available();
  const skuRows = (changes.skuRows || values.skuRows).map((sku: Fields) => {
    const rows = available(sku.key);
    const sources = rows.length ? rows : defaults;
    if (sources.length) return { ...sku, skuStock: stock(sources) };
    const wasBound = values.bindings.some((b: Binding) => b.enabled && !b.removed && (!b.skuKey || b.skuKey === sku.key));
    return values.productType === 3 && wasBound && !sku.cardGroupId && !(changes.cardGroupId ?? values.cardGroupId)
      ? { ...sku, skuStock: 0 } : sku;
  });
  return { ...changes, skuRows, ...(defaults.length ? { productStock: stock(defaults) } : {}) };
}

// 弹窗内只编辑临时数据。取消时放弃更改，确认后再写回商品表单。
export function SupplyDialog({ values, patch, initialTarget, close }: Props & { initialTarget: string; close: () => void }) {
  const { t } = useI18n();
  const [changes, setChanges] = useState<Fields>({});
  const draft: Fields = { ...values, supplyTarget: initialTarget, ...changes };
  const sku = draft.skuRows.find((r: Fields) => r.key === draft.supplyTarget);
  return <Modal visible className="pe-supply-dialog" width="min(880px, 95vw)" maskClosable={false}
    title={<div className="pe-dialog-title">{t('货源与交付')}
      <span>{sku ? sku.skuValue || t('当前规格') : t('商品默认')}</span></div>}
    onCancel={close} cancelText={t('取消')} okText={t('确认配置')}
    onOk={() => { if (Object.keys(changes).length) patch(changes); close(); }}
    bodyStyle={{ height: 'min(510px, calc(94dvh - 164px))', overflowY: 'auto', scrollbarGutter: 'stable', overscrollBehavior: 'contain' }}>
    <ProductSupply values={draft} patch={edits => setChanges(old => ({ ...old, ...edits }))} />
  </Modal>;
}

export default function ProductSupply({ values, patch, inline }: Props & { inline?: boolean }) {
  const { t } = useI18n();
  const templates = useTemplates();
  const [picker, setPicker] = useState(false);
  const [groups, setGroups] = useState<Fields[]>([]);
  const [loading, setLoading] = useState(false);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');
  const card = values.productType === 3;
  const multi = values.skuType === 2;
  const targets: Fields[] = multi ? values.skuRows : [];
  const target = targets.find(r => r.key === values.supplyTarget) || (values.supplyTarget === '' ? undefined : targets[0]);
  const key = target?.key;
  const all: Binding[] = values.bindings;
  const rows = all.filter(b => b.skuKey === key && !b.removed).sort((a, b) => a.sort - b.sort);
  const head = rows.find(b => b.enabled) || rows[0];
  const legacy = Number(target?.cardGroupId || values.cardGroupId || 0);
  const buff = head?.fulfillmentType === 'buff';
  let schema: Fields = {};
  try { schema = JSON.parse(head?.formSchemaText || '{}') || {}; } catch { /* 历史自定义模板 */ }

  const currentTemplate = templates.rows.find(r => r.id === schema.templateId && r.name === schema.templateName &&
    JSON.stringify(r.modes || [r.timing]) === JSON.stringify(schema.modes || [schema.timing]) &&
    JSON.stringify(r.parts) === JSON.stringify(schema.parts) && Number(r.quota) === head?.quotaPerUnit && Number(r.days) === head.linkValidDays &&
    JSON.stringify(r.labels) === JSON.stringify(schema.fields?.map((f: Fields) => f.label)) &&
    (!(r.modes || [r.timing]).includes('link') || JSON.stringify(r.channels) === JSON.stringify(schema.channels)));

  useEffect(() => {
    if (!card) return;
    let live = true;
    setLoading(true);
    setError('');
    const load = async () => {
      const result: Fields[] = [];
      for (let page = 1; live; page++) {
        const data = await apiGet<Fields>('/product/eCardGroup/list', { page, size: 100 });
        const items = data.records || data.list || [];
        result.push(...items);
        if (!items.length || result.length >= Number(data.total || 0)) break;
      }
      if (live) setGroups(result);
    };
    load().catch(e => { if (live) setError(e.message); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [card, version]);

  const groupLabel = (group: Fields) => group.deliveryType === 'link'
    ? group.groupName + ' · ' + t('固定内容') : group.groupName;
  const supplyInfo = (row: Binding) => {
    if (row.localGroupId && groups.some(g => g.groupId === row.localGroupId && g.deliveryType === 'link')) {
      return t('固定内容 · 可重复发放');
    }
    return <>{t(row.localGroupId ? '本地卡密' : '上游货源')} · {t('库存')} {row.upstreamStock ?? t('保存后同步')}</>;
  };
  const apply = (bindings: Binding[], other: Fields = {}) => patch(withStock(values, { bindings, ...other }));
  const configure = (edits: Partial<Binding>) => apply(all.map(b =>
    b.skuKey === key && !b.removed ? { ...b, ...edits, changed: true, replaceSettings: true } : b));
  const addLocal = (id: number, migrate = false) => {
    const group = groups.find(g => Number(g.groupId) === id);
    if (!group || Number(group.isUse) !== 1 || rows.some(b => b.localGroupId === id)) return;
    const name = group.groupName;
    const row: Binding = {
      ...bindingFromApi({ localGroupId: id, upstreamName: name, displayName: target?.skuValue || name,
        salePrice: target?.skuPrice ?? summary(values).price, skuId: target?.skuId, scope: key ? 'sku' : 'product',
        sort: (rows[rows.length - 1]?.sort || 0) + 1,
        upstreamStock: group.deliveryType === 'link' ? 999_999 : group.unusedCount ?? group.stock }, 0),
      skuKey: key, changed: true, _key: 'new-' + ++serial,
    };
    const changes: Fields = {};
    if (migrate && target?.cardGroupId) changes.skuRows = values.skuRows.map((r: Fields) => r === target ? { ...r, cardGroupId: 0 } : r);
    else if (migrate) changes.cardGroupId = 0;
    apply([...all, row], changes);
  };
  const move = (index: number, delta: number) => {
    const sorted = rows.slice();
    sorted.splice(index + delta, 0, ...sorted.splice(index, 1));
    apply(all.map(b => sorted.includes(b) ? { ...b, sort: sorted.indexOf(b) + 1, changed: true } : b));
  };

  const enabled = rows.filter(r => r.enabled);
  const inherited = key && !enabled.length && all.some(b => !b.skuKey && b.enabled && !b.removed);
  const [dragging, setDragging] = useState<string>();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const lifted = rows.find(row => row._key === dragging);
  return <div className={inline ? 'pe-supply pe-supply-inline' : 'pe-supply'}>
    {inline && <strong>{t('货源与交付')}</strong>}
    <div className="pe-source-heading">
      <strong>{t('供货顺序')}</strong>
      <span>{t('优先使用首选货源，库存不足时依次切换。')}</span>
    </div>
    {legacy > 0 && <div className="pe-between">
      <span>{t('原卡券组')} · {groups.find(g => g.groupId === legacy)?.groupName || '#' + legacy}</span>
      {key && !target?.cardGroupId
        ? <Button onClick={() => patch({ supplyTarget: '' })}>{t('前往商品默认设置转换')}</Button>
        : <Button disabled={!groups.some(g => g.groupId === legacy && Number(g.isUse) === 1)} onClick={() => addLocal(legacy, true)}>{t('加入货源列表并配置备用')}</Button>}
    </div>}
    <div className="pe-routing">
      <div className="pe-add-source">
        {card && <Select filter loading={loading} placeholder={t('添加本地卡券组')} prefix={<IconCreditCard />}
          key={rows.length + '-' + key} disabled={buff || !!legacy}
          onDropdownVisibleChange={open => { if (open && !loading) setVersion(n => n + 1); }}
          optionList={groups.map(g => ({
            label: Number(g.isUse) === 1 ? groupLabel(g) : groupLabel(g) + ' · ' + t('未启用'),
            value: g.groupId,
            disabled: Number(g.isUse) !== 1 || rows.some(b => b.localGroupId === g.groupId),
          }))}
          onSelect={v => addLocal(Number(v))} />}
        <Button theme="light" icon={<IconLink />} disabled={!!legacy} onClick={() => setPicker(true)}>{t('链接上游货源')}</Button>
        {card && <Button theme="borderless" type="tertiary" icon={<IconRefresh />} title={t('刷新卡券组')}
          aria-label={t('刷新卡券组')} loading={loading} onClick={() => setVersion(n => n + 1)} />}
      </div>
      {card && groups.some(g => Number(g.isUse) !== 1) && <div className="pe-muted">
        {t('未启用的卡券组需先在「商城 → 商品管理 → 电子卡券」开启分组，再返回选择。')}
      </div>}
      {!rows.length && <div className="pe-routing-empty">
        <IconLayers size="large" />
        <span>{t(inherited ? '当前使用商品默认货源，添加后将优先使用本规格设置。' :
          legacy ? '当前使用原卡券组' : '选择上方货源，添加第一个供货渠道')}</span>
      </div>}
      <DndContext sensors={sensors} collisionDetection={closestCenter}
        onDragStart={({ active }) => setDragging(String(active.id))}
        onDragCancel={() => setDragging(undefined)}
        onDragEnd={({ active, over }) => {
          setDragging(undefined);
          const from = rows.findIndex(row => row._key === active.id);
          const to = rows.findIndex(row => row._key === over?.id);
          if (from >= 0 && to >= 0 && from !== to) move(from, to - from);
        }}>
      <SortableContext items={rows.map(row => row._key)} strategy={verticalListSortingStrategy}>
      {rows.map((row, i) => <SupplyRow key={row._key} row={row} sortable={rows.length > 1}>
        <span className="pe-source-icon" data-local={!!row.localGroupId}>
          {row.localGroupId ? <IconCreditCard size="large" /> : <IconCloud size="large" />}
        </span>
        <div className="pe-source-info">
          <div><strong title={row.upstreamName || row.displayName}>{row.upstreamName || row.displayName}</strong>
            <span data-main={enabled[0] === row}>{t(!row.enabled ? '已停用' : enabled[0] === row ? '首选' : '备用')}</span>
          </div>
          <div className="pe-muted">{supplyInfo(row)}
            {!row.localGroupId && row.costPriceUsdt != null && ' · ' + row.costPriceUsdt + ' USDT'}</div>
        </div>
        <div className="pe-source-controls">
          {rows.length > 1 && <>
            <Button icon={<IconArrowUp />} theme="borderless" type="tertiary" size="small" aria-label={t('上移')} title={t('上移')} disabled={!i} onClick={() => move(i, -1)} />
            <Button icon={<IconArrowDown />} theme="borderless" type="tertiary" size="small" aria-label={t('下移')} title={t('下移')} disabled={i === rows.length - 1} onClick={() => move(i, 1)} />
          </>}
          <Switch size="small" aria-label={t('启用货源')} checked={row.enabled} onChange={enabled => apply(all.map(b => b === row ? { ...b, enabled, changed: true } : b))} />
          <Popconfirm title={t('解除该来源？规格将保留。')} onConfirm={() => apply(row.id ?
            all.map(b => b === row ? { ...b, changed: true, removed: true } : b) : all.filter(b => b !== row))}>
            <Button size="small" type="tertiary" theme="borderless" title={t('移除货源')} aria-label={t('移除货源')} icon={<DeleteIcon />} />
          </Popconfirm>
        </div>
      </SupplyRow>)}
      </SortableContext>
      <DragOverlay adjustScale={false} dropAnimation={{duration: 190, easing: 'cubic-bezier(.2,.8,.2,1)'}}>
        {lifted && <div className="pe-route pe-lifted" aria-hidden="true">
          <IconHandle size="small" />
          <span className="pe-source-icon" data-local={!!lifted.localGroupId}>
            {lifted.localGroupId ? <IconCreditCard size="large" /> : <IconCloud size="large" />}
          </span>
          <div className="pe-source-info"><strong>{lifted.upstreamName || lifted.displayName}</strong>
            <div className="pe-muted">{supplyInfo(lifted)}</div>
          </div>
        </div>}
      </DragOverlay>
      </DndContext>
    </div>
    {error && <span className="pe-error">{error}</span>}
    <div className="pe-delivery-title"><strong>{t('交付方式')}</strong></div>
    {!head ? <span className="pe-muted">{t(inherited ? '交付方式随商品默认货源生效' : '添加货源后可设置交付方式')}</span> : <>
      <div className="pe-delivery-mode">
        <Select className="pe-method-picker" filter loading={templates.loading}
          value={buff ? currentTemplate?.id ?? -1 : 0} disabled={rows.some(b => b.localGroupId)}
          optionList={[
            { label: t('自动发卡'), value: 0 },
            ...(buff && !currentTemplate ? [{ label: (schema.templateName || t('原自定义填单')) + ' · ' + t('当前配置'), value: -1, disabled: true }] : []),
            ...templates.rows.map(r => ({ value: r.id!, label: r.name + ' · ' + (r.modes||[r.timing]).map(k=>t(timings[k])).join(' / ') })),
          ]}
          onChange={id => {
            const template = templates.rows.find(row => row.id === id);
            if (template) configure(templateSettings(template));
            else if (id === 0) configure({ fulfillmentType: 'stock', fulfillmentMode: 'immediate', formSchemaText: '' });
          }} />
      </div>
      {buff ? <div className="pe-muted">
        {schema.modes?.map((k:keyof typeof timings)=>t(timings[k])).join(' / ') || t(timings[schema.timing as keyof typeof timings] || (head.fulfillmentMode === 'link' ? '付款后填写' : '付款前填写'))}
        {' · '}{schema.fields?.map((field: Fields) => field.label).join(' / ')}
        {' · '}{t('每件额度')} {head.quotaPerUnit}
      </div> : <span className="pe-muted">{t(rows.some(r => r.localGroupId) ? '本地卡券组仅支持自动发卡。' :
        templates.rows.length || templates.loading ? '需要买家提供信息时，请选择填单模板。' : '请先在「商城 → 商品对接 → 填单模板」中新建模板。')}</span>}
      {templates.error && <div className="pe-error">{templates.error} <Button onClick={templates.reload}>{t('重试')}</Button></div>}
    </>}
    {picker && <SourcePicker values={{ ...values, supplyTarget: key }} patch={patch} close={() => setPicker(false)} />}
  </div>;
}
