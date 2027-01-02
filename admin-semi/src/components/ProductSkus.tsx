import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, useSensors, useSensor } from '@dnd-kit/core';
import { SortableContext, useSortable, sortableKeyboardCoordinates, rectSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { SourcePicker, SupplyDialog } from './ProductSupply';
import GalleryPickerModal from './GalleryPickerModal';
import { axis, choice, readMatrix, rebuild, type Choice, type Axis } from './skuMatrix';
import { IconHandle, IconPlus, IconSearch, IconMore, IconClose, IconChevronDown } from '@douyinfe/semi-icons';
import { useState } from 'react';
import {Boxes,ClipboardList,ImagePlus} from 'lucide-react';
import { Button, Input, InputNumber, Popconfirm, Popover, Radio, RadioGroup, Select, Space, Switch, Toast } from '@douyinfe/semi-ui';

import { useI18n } from '../i18n';
import { enabledSkus, newSku, summary, type Fields, type UpstreamBindingRow } from './productEditorModel';

export default function ProductSkus({ values, patch, giftGroups = [], onSupply, onTrial, trial }: { onTrial?:(key:string)=>void; trial?:string; onSupply?: (key: string) => void; giftGroups?: {value:number; label:string}[]; values: Fields; patch: (changes: Fields) => void }) {
  const { t } = useI18n();
  const skuType = Number(values.skuType || 1);
  /** 卡密商品（类型 3）SKU 级卡券组（2026-12-09 下沉）：选项来自卡券组列表端点。 */
  const isCard = Number(values.productType || 0) === 3;
  const isGift = [7, 8].includes(Number(values.productType));
  const defaultGift = giftGroups.find(g => g.value === Number(values.giftCardGroupsId));
  const giftOptions = [{ value: 0, label: defaultGift ? t('默认') + ' · ' + defaultGift.label : t('沿用默认礼品卡组') }, ...giftGroups];
  const booking = [5, 6].includes(Number(values.productType));
  const rows: Fields[] = values.skuRows;
  const [batch, setBatch] = useState<Fields>({});
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [batchOpen, setBatchOpen] = useState(false);
  const [picture, setPicture] = useState('');
  const [creating, setCreating] = useState(false);
  const [openSupply, setOpenSupply] = useState<string | null>(null);
  const hasRoutes = [2, 3].includes(values.productType);
  const [expanded, setExpanded] = useState('');
  const groups: Axis[] = values.matrix || [];
  const active = enabledSkus(values);
  const preferred = active.find(r => r.isDefault) || active[0];
  const setRows = (skuRows: Fields[], matrix = values.matrix) => {
    const bindings = values.bindings.map((b: UpstreamBindingRow) => {
      if (b.removed || !b.skuKey) return b;
      const before = rows.find(r => r.key === b.skuKey);
      const after = skuRows.find(r => r.key === b.skuKey);
      if (!before || !after) return b;
      const edits: Fields = {};
      if (before.skuPrice !== after.skuPrice) edits.salePrice = Number(after.skuPrice);
      if (before.skuValue !== after.skuValue && before.skuValue === b.displayName) edits.displayName = after.skuValue;
      return Object.keys(edits).length ? { ...b, ...edits, changed: true } : b;
    });
    patch({ skuRows, bindings, matrix });
  };
  const update = (row: Fields, edits: Fields) => setRows(rows.map(r => r === row ? { ...r, ...edits } : r));
  const sources = (key?: string) => (values.bindings as UpstreamBindingRow[])
    .filter(b => b.skuKey === key && b.enabled && !b.removed).sort((a, b) => a.sort - b.sort);
  const defaults = sources();
  const routes = (row: Fields) => {
    const own = sources(row.key);
    return own.length ? own : defaults;
  };
  const delivery = (b: UpstreamBindingRow) => {
    if (b.fulfillmentType !== 'buff') return t('自动发卡');
    if (b.fulfillmentMode !== 'link') return t('付款前填写');
    try { const schema = JSON.parse(b.formSchemaText); if (schema?.modes?.length > 1) return t('填单履约'); if (schema?.timing === 'after') return t('付款后填写'); } catch { /* 历史模板 */ }
    return t('履约链接');
  };
  const add = () => newSku({ skuStock: Math.max(0, ...defaults.map(b => b.upstreamStock || 0)), skuPrice: values.productPrice, marketPrice: values.marketPrice, costPrice: values.costPrice });
  const switchTo = (type: number) => {
    if (type === 1) {
      const { price, stock } = summary(values);
      patch({ skuType: 1, productPrice: price, productStock: stock });
    } else if (rows.length) patch({ skuType: 2 });
    else {
      const skuRows = [{ ...add(), skuStock: values.productStock }];
      patch({ skuType: 2, skuRows, matrix: readMatrix(skuRows) });
    }
  };
  const batchFields = ['skuPrice', 'marketPrice', 'costPrice', ...(!booking && !isCard ? ['skuStock'] : [])];
  const labels: Fields = { skuPrice: '售价', marketPrice: '市场价', costPrice: '成本价', skuStock: '库存' };
  const changeGroups = (next: Axis[]) => {
    try {
      const result = rebuild(rows, groups, next, add);
      const kept = new Set(result.map(r => r.key));
      const removed = rows.filter(r => !kept.has(r.key));
      if (removed.some(r => r.cardGroupId || values.bindings.some((b: UpstreamBindingRow) => !b.removed && b.skuKey === r.key))) {
        Toast.warning(t('请先移除受影响规格的货源关联'));
        return;
      }
      if (removed.some(r => r.skuId && !r.isEnabled)) {
        Toast.warning(t('请先启用受影响的历史规格，再移除规格值'));
        return;
      }
      setRows(result, next);
      return true;
    } catch (e) { Toast.warning(t((e as Error).message)); }
  };
  const editGroup = (group: Axis, edits: Partial<Axis>) =>
    changeGroups(groups.map(g => g === group ? { ...g, ...edits } : g));

  const setChoicePicture = (id: string, url: string) => {
    patch({ matrix: groups.map(group => group.choices.some(c => c.id === id)
      ? { ...group, choices: group.choices.map(c => c.id === id
        ? { ...c, meta: { ...c.meta, attrPic: url, attrPicThumb: url } } : c) }
      : group) });
    setPicture('');
  };
  const pictureButton = (item: Choice) => {
    const src = item.meta.attrPicThumb || item.meta.attrPic;
    const label = t(src ? '更换规格图片' : '添加规格图片') + ' · ' + (item.value || t('规格值'));
    return <button type="button" className="pe-spec-photo" aria-label={label}
      title={label + (groups.length > 1 ? ' · ' + t('使用该规格值的组合共用此图') : '')}
      onClick={() => setPicture(item.id)}>
      {src ? <img src={src} alt="" /> : <ImagePlus size={16} />}
    </button>;
  };
  const move = <T,>(items: T[], index: number, offset: number) => {
    if (index < 0 || index >= items.length) return items;
    const next = [...items];
    next.splice(index + offset, 0, ...next.splice(index, 1));
    return next;
  };
  const drag = (scope: string, index: number, reorder: (from: number, offset: number) => void) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.stopPropagation();
      e.dataTransfer.setData('application/x-sku-position', scope + ':' + index);
    },
    onDragOver: (e: React.DragEvent) => {
      if (e.dataTransfer.types.includes('application/x-sku-position')) e.preventDefault();
    },
    onDrop: (e: React.DragEvent) => {
      const [source, position] = e.dataTransfer.getData('application/x-sku-position').split(':');
      const from = Number(position);
      if (source !== scope || !Number.isInteger(from) || from === index) return;
      e.preventDefault();
      e.stopPropagation();
      reorder(from, index - from);
    },
  });
  const visible = rows.filter(r => (filter === 'all' || !!r.isEnabled === (filter === 'enabled')) &&
    [r.skuValue, r.skuSn, r.skuTsn].some(v => String(v || '').toLowerCase().includes(query.trim().toLowerCase())));
  const targets = visible.filter(r => r.isEnabled);
  const edits = Object.fromEntries(Object.entries(batch).filter(([, v]) => v !== '' && v != null));
  const grid = {
    gridTemplateColumns: (groups.length ? '40px ' : '') + 'minmax(138px,1.3fr) minmax(88px,1fr) minmax(75px,.85fr) minmax('+(isGift||hasRoutes?'160px':'100px')+',1.2fr) 42px 38px '+(groups.length?'36px':'90px'),
    minWidth: (isGift||hasRoutes?706:636)+(groups.length?50:54)
  };
  const focus = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());
  const append = (g: Axis) => {
    const blank = g.choices.find(c => !c.value.trim());
    if (blank) return focus(blank.id);
    const item = choice();
    if (editGroup(g, { choices: [...g.choices, item] })) focus(item.id);
  };
  const resetFilter = () => { setQuery(''); setFilter('all'); };
  const totals=summary(values);
  const maxPrice=active.reduce((max,row)=>Math.max(max,Number(row.skuPrice)||0),0);
  return <div className="pe-skus" data-multi={skuType===2}>
    {picture && <GalleryPickerModal visible selectionOnly multiple={false}
      onCancel={() => setPicture('')}
      onConfirm={urls => urls[0] && setChoicePicture(picture, urls[0])} />}
    <div className="pw-spec-card">
    <div className="pe-between pe-spec-mode">
      <Space><strong><Boxes size={18}/>{t('价格与库存')}</strong>
        <RadioGroup type="button" value={skuType} onChange={event => { resetFilter(); setOpenSupply(null); switchTo(Number(event.target.value)); }}
          options={[{ label: t('单规格'), value: 1 }, { label: t('多规格'), value: 2 }]} />
      </Space>

    </div>
    {skuType === 1 && rows.some(r => r.skuId && r.isEnabled) &&
      <div className="pe-error">{t('保存单规格后将移除原有启用规格，切回多规格可继续编辑。')}</div>}
    {skuType === 2 && <>
      {!!groups.length && <>
        <div className="pe-matrix">
          <div className="pe-matrix-head"><span>{t('规格名')}</span><span>{t('规格值')}</span></div>
          {groups.map((g, i) => <div className="pe-axis" key={g.id}>
            <div className="pe-axis-name">
              <span className="pe-grip" title={t('拖动调整规格组顺序')} {...drag('groups', i, (from, offset) => changeGroups(move(groups, from, offset)))}><IconHandle /></span>
              <Input id={g.id} value={g.name} placeholder={t('如 颜色')} aria-label={t('规格名')}
                onEnterPress={() => focus(g.choices[0].id)} onChange={name => editGroup(g, { name })} />
            </div>
            <div className="pe-choices">
              <ChoiceList group={g} reorder={(from,to)=>editGroup(g,{choices:move(g.choices,from,to-from)})}>
              {g.choices.map((item, j) => <SortableChoice key={item.id} id={item.id}>
                {pictureButton(item)}
                <input id={item.id} aria-label={(g.name || t('规格值')) + ' ' + (j + 1)}
                  style={{ width: Math.min(196, Math.max(50, Array.from(item.value).reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 14 : 9), 8))) }}
                  value={item.value} placeholder={t('规格值')}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      if (g.choices[j + 1]) focus(g.choices[j + 1].id);
                      else if (item.value.trim()) append(g);
                    }
                  }}
                  onPaste={e => {
                    const parts = e.clipboardData.getData('text').split(/[,，、\r\n\t]+/).map(s => s.trim()).filter(Boolean);
                    if (parts.length < 2) return;
                    e.preventDefault();
                    const used = new Set(g.choices.filter(c => c !== item).map(c => c.value.trim()));
                    const added = [...new Set(parts)].filter(v => !used.has(v));
                    if (!added.length) { Toast.warning(t('规格值已存在')); return; }
                    const choices = [...g.choices];
                    choices.splice(j, 1, { ...item, value: added[0] }, ...added.slice(1).map(v => choice(v)));
                    editGroup(g, { choices });
                  }}
                  onChange={e => editGroup(g, { choices: g.choices.map(c => c === item ? { ...c, value: e.target.value } : c) })} />
                <Popover trigger="click" position="bottom" content={<div className="pe-choice-menu">
                  {(item.meta.attrPic || item.meta.attrPicThumb) && <Button theme="borderless" type="danger"
                    onClick={() => setChoicePicture(item.id, '')}>{t('移除规格图片')}</Button>}
                  <Button theme="borderless" disabled={!j} onClick={() => editGroup(g, { choices: move(g.choices, j, -1) })}>{t('向前移动')}</Button>
                  <Button theme="borderless" disabled={j === g.choices.length - 1} onClick={() => editGroup(g, { choices: move(g.choices, j, 1) })}>{t('向后移动')}</Button>
                </div>}>
                  <button type="button" className="pe-mini" aria-label={t('规格值设置')}><IconChevronDown size="extra-small" /></button>
                </Popover>
                {g.choices.length > 1 && <Popconfirm title={t('移除该规格值和对应的全部明细？')}
                  onConfirm={() => { editGroup(g, { choices: g.choices.filter(c => c !== item) }); }}>
                  <button type="button" className="pe-mini" aria-label={t('移除规格值')}><IconClose size="extra-small" /></button>
                </Popconfirm>}
              </SortableChoice>)}
              </ChoiceList>
              <button type="button" className="pe-add-value" onClick={() => append(g)}><IconPlus size="small" />{t('添加值')}</button>
            </div>
            {groups.length > 1 && <Popover trigger="click" position="bottomRight" content={<div className="pe-choice-menu">
              <Button theme="borderless" disabled={!i} onClick={() => changeGroups(move(groups, i, -1))}>{t('上移规格组')}</Button>
              <Button theme="borderless" disabled={i === groups.length - 1} onClick={() => changeGroups(move(groups, i, 1))}>{t('下移规格组')}</Button>
              <Popconfirm title={t('移除该规格组并保留其余明细？')} onConfirm={() => { changeGroups(groups.filter(group => group !== g)); }}>
                <Button theme="borderless" type="danger" disabled={g.choices.length > 1}>{t('移除组')}</Button>
              </Popconfirm>
              {g.choices.length > 1 && <small>{t('移除组前只保留一个值')}</small>}
            </div>}><Button aria-label={t('规格组设置')} theme="borderless" type="tertiary" icon={<IconMore />} /></Popover>}
          </div>)}
          <div className="pe-matrix-foot">
            <Button icon={<IconPlus />} theme="borderless" onClick={() => {
              const next = axis();
              if (changeGroups([...groups, next])) focus(next.id);
            }}>{t('添加规格组')}</Button>
            <span className="pe-muted">{t('按回车添加下一个值，也可粘贴用逗号或换行分隔的多个值。')}</span>
          </div>
        </div>
      </>}
      <div className="pe-totals">{t('启用')} <b>{active.length} / {rows.length}</b>{t('库存合计')} <b>{booking?t('按预约'):totals.stock}</b>{t('售价')} <b>¥{totals.price}{maxPrice>totals.price?' – '+maxPrice:''}</b></div>
      </>}
    </div>
    {skuType===2&&<div className="pw-variant-card">
      {isGift && <span className="pe-muted">{t('未单独选组的规格沿用默认礼品卡组。卡面额由卡组决定，售价可单独设置。')}</span>}
      <div className="pe-between pe-sku-tools">
        <strong><ClipboardList size={18}/>{t('规格明细')} <span className="pe-count">{visible.length}</span></strong>
        <Space wrap>
          <Input prefix={<IconSearch />} showClear style={{ width: 172 }} placeholder={t('搜索规格或编码')} value={query} onChange={setQuery} />
          <Select aria-label={t('筛选状态')} style={{ width: 112 }} value={filter} onChange={v => setFilter(String(v))}
            optionList={[{ value: 'all', label: t('全部状态') }, { value: 'enabled', label: t('已启用') }, { value: 'disabled', label: t('已停用') }]} />
          {hasRoutes && <Button theme="borderless" onClick={() => (onSupply || setOpenSupply)('')}>
            {t('默认货源')}{defaults.length ? ' (' + defaults.length + ')' : ''}
          </Button>}
          {hasRoutes && <Button theme="borderless" disabled={groups.length > 1}
            title={groups.length > 1 ? t('多规格组请在规格值中添加组合') : undefined}
            onClick={()=>setCreating(true)}>{t('按货源新建规格')}</Button>}
          <Button theme={batchOpen ? 'solid' : 'light'} onClick={() => setBatchOpen(!batchOpen)}>{t('批量设置')}</Button>
        </Space>
      </div>
      {batchOpen && <div className="pe-batch-box">
        <div className="pe-batch">
          {batchFields.map(key => <label key={key}>{t(labels[key])}<InputNumber min={0} precision={key === 'skuStock' ? 0 : 2}
            placeholder={t('保持不变')} value={batch[key] ?? ''} onChange={v => setBatch({ ...batch, [key]: v })} /></label>)}
        </div>
        <div className="pe-between"><span className="pe-muted">{t('仅修改筛选结果中已启用的规格，跳过自动库存和询价售价。')}</span>
          <Space><Button theme="borderless" onClick={() => { setBatch({}); setBatchOpen(false); }}>{t('取消')}</Button>
          <Button theme="solid" disabled={!targets.length || !Object.keys(edits).length} onClick={() => {
            setRows(rows.map(r => {
              if (!targets.includes(r)) return r;
              const next = { ...r, ...edits };
              if (routes(r).length) next.skuStock = r.skuStock;
              if (r.isInquiry || values.isInquiry) next.skuPrice = r.skuPrice;
              return next;
            }));
            setBatch({});
            setBatchOpen(false);
          }}>{t('应用到 {count} 个规格', { count: targets.length })}</Button></Space>
        </div>
      </div>}
      <div className="pe-scroll">
        <div className="pe-sku-line pe-muted" style={grid}>
          {[...(groups.length ? ['图片'] : []), (groups.length ? '规格组合 · 点击试选' : '规格值'), '售价 (¥)', '库存', isGift ? '礼品卡组' : hasRoutes ? '货源与交付' : 'SKU编码', '启用', '默认', '更多'].map(k => <span key={k}>{t(k)}</span>)}
        </div>
        {!visible.length && <div className="pe-empty">{t('没有匹配的规格')}<Button theme="borderless" onClick={resetFilter}>{t('清除筛选')}</Button></div>}
        {visible.map(row => {
          const supply = routes(row);
          const choices=groups.map((g,i)=>g.choices.find(c=>c.id===row.choiceIds?.[i]));
          const pictured = choices.find(c => c?.meta.attrPic || c?.meta.attrPicThumb) || choices[0];
          const linked = values.bindings.some((b: UpstreamBindingRow) => b.skuKey === row.key && !b.removed);
          return <div key={row.key} className="pe-sku" data-disabled={!row.isEnabled}>
            <div className="pe-sku-line" style={grid}>
              {groups.length > 0 && (pictured ? pictureButton(pictured) : <span>—</span>)}
              {groups.length ? <button type="button" className="pw-sku-trial" aria-pressed={trial===row.key} disabled={!row.isEnabled} onClick={()=>onTrial?.(row.key)}>
               <span>{choices.map((c,i)=><span key={groups[i].id}>{c?.value||'—'}</span>)}</span></button> :
              <Input value={row.skuValue} placeholder={t('如 红色 / 大号')} onChange={skuValue => update(row, { skuValue })} />}
              <InputNumber value={row.skuPrice} min={0} precision={2} disabled={!!row.isInquiry || !!values.isInquiry}
                onChange={skuPrice => update(row, { skuPrice })} />
              {booking || supply.length || isCard ? <span className="pe-auto-stock" title={t('库存由货源或预约设置管理')}>{booking ? t('按预约') : row.skuStock ?? '—'}</span> : <InputNumber value={row.skuStock}
                min={0} precision={0} onChange={skuStock => update(row, { skuStock })} />}
              {isGift ? <Select filter style={{width:'100%'}} aria-label={row.skuValue + t('礼品卡组')}
                value={Number(row.giftCardGroupsId || 0)}
                optionList={row.giftCardGroupsId && !giftGroups.some(g=>g.value===row.giftCardGroupsId)
                  ? [...giftOptions, {value:row.giftCardGroupsId,label:t('原卡组')+' #'+row.giftCardGroupsId,disabled:true}]
                  : giftOptions}
                onChange={id=>update(row,{giftCardGroupsId:Number(id)})} /> : hasRoutes ? <button type="button" className="pe-source-action" aria-haspopup="dialog"
                aria-label={(row.skuValue || t('当前规格')) + ' · ' + t('配置货源与交付')}
                title={supply.map(b => b.upstreamName || b.displayName).join(' → ') || t('配置货源与交付')}
                onClick={() => (row.isEnabled && onSupply || setOpenSupply)(row.key)}>
                {row.cardGroupId ? <span className="pe-route-names">{t('本地卡密')}</span> : supply.length ? <>
                  <span className="pe-route-names">{supply[0].skuKey ? supply[0].upstreamName || supply[0].displayName : t('默认货源')}</span>
                  {supply.length > 1 && <small>+{supply.length - 1}</small>}
                  <span className="pe-method">{delivery(supply[0])}</span>
                </> : <span className="pe-route-add">+ {t('配置货源')}</span>}
                <IconChevronDown size="small" />
              </button> : <Input value={row.skuSn || ''} placeholder={t('自动生成')} onChange={skuSn => update(row, { skuSn })} />}
              <label className="pe-sku-status" title={t('停用后无法购买，保留价格和货源设置')}>
                <Switch size="small" aria-label={row.skuValue + t('销售状态')} checked={!!row.isEnabled} onChange={v => update(row, { isEnabled: +v, isDefault: v ? row.isDefault : 0 })} />

              </label>
              <Radio checked={preferred === row} disabled={!row.isEnabled} onChange={() => setRows(rows.map(r => ({ ...r, isDefault: +(r === row) })))} />
              <Space spacing={0}>
                <Button theme="borderless" size="small" onClick={() => setExpanded(expanded === row.key ? '' : row.key)} aria-label={t(expanded === row.key ? '收起' : '更多')} aria-expanded={expanded === row.key}><IconChevronDown /></Button>
                {!groups.length && <Popconfirm title={t('确定移除此规格？')} onConfirm={() => setRows(rows.filter(r => r !== row))}>
                  <Button theme="borderless" size="small" type="danger" disabled={linked || (!!row.skuId && !row.isEnabled)}>{t('移除')}</Button>
                </Popconfirm>}
              </Space>
            </div>
            {expanded === row.key && <div className="pe-sku-extra">
              {(hasRoutes || isGift) && <label>{t('SKU编码')}<Input value={row.skuSn || ''} placeholder={t('自动生成')} onChange={skuSn => update(row, { skuSn })} /></label>}
              {['marketPrice', 'costPrice'].map(key => <label key={key}>{t(labels[key])}
                <InputNumber min={0} precision={2} value={row[key]} onChange={v => update(row, { [key]: v })} /></label>)}
              <label>{t('规格条码')}<Input value={row.skuTsn || ''} onChange={skuTsn => update(row, { skuTsn })} /></label>
              <label>{t('询价')}<Switch checked={!!row.isInquiry} onChange={v => update(row, { isInquiry: +v })} /></label>
              {values.productType === 1 && <>
                {values.isDish && !values.kitchenUnavailable && <label>{t('菜品净重（克/份）')}<InputNumber value={row.kitchenGrams ?? ''} min={1} max={99999} precision={0} onChange={kitchenGrams => update(row, { kitchenGrams, recipeChanged:true })} /></label>}
                <label>{t('重量 (kg)')}<InputNumber value={row.skuWeight ?? ''} min={0} precision={3} onChange={skuWeight => update(row, { skuWeight })} /></label>
                <label>{t('体积 (m³)')}<InputNumber value={row.skuVolume ?? ''} min={0} precision={5} onChange={skuVolume => update(row, { skuVolume })} /></label>
              </>}
            </div>}
          </div>;
        })}
      </div>
      {creating && <SourcePicker create values={values} patch={changes=>{resetFilter();patch(changes);}} close={()=>setCreating(false)}/>}
      {hasRoutes && openSupply !== null && <SupplyDialog values={values} patch={patch}
        initialTarget={openSupply} close={() => setOpenSupply(null)} />}
      {!groups.length && <Button onClick={() => setRows([...rows, add()])}>{t('+ 添加规格')}</Button>}
    </div>}
  </div>;
}

function ChoiceList({ group, reorder, children }: {group:Axis; reorder:(from:number,to:number)=>void; children:React.ReactNode}) {
  const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:4}}),
    useSensor(KeyboardSensor,{coordinateGetter:sortableKeyboardCoordinates}));
  const [activeId,setActiveId]=useState('');
  const item=group.choices.find(c=>c.id===activeId);
  return <DndContext sensors={sensors} collisionDetection={closestCenter}
    onDragStart={({active})=>setActiveId(String(active.id))}
    onDragCancel={()=>setActiveId('')}
    onDragEnd={({active,over})=>{
      setActiveId('');
      const from=group.choices.findIndex(c=>c.id===active.id);
      const to=group.choices.findIndex(c=>c.id===over?.id);
      if(from>=0 && to>=0 && from!==to) reorder(from,to);
    }}>
    <SortableContext items={group.choices.map(c=>c.id)} strategy={rectSortingStrategy}>{children}</SortableContext>
    <DragOverlay adjustScale={false} dropAnimation={{duration:190,easing:'cubic-bezier(.2,.8,.2,1)'}}>
      {item && <div className="pe-choice pe-lifted-choice"><IconHandle size="small"/>
        {item.meta.attrPic && <img alt="" src={item.meta.attrPicThumb || item.meta.attrPic}/>}
        <span>{item.value}</span><IconChevronDown size="extra-small"/><IconClose size="extra-small"/>
      </div>}
    </DragOverlay>
  </DndContext>;
}

function SortableChoice({id,children}:{id:string;children:React.ReactNode}) {
  const {t}=useI18n();
  const {setNodeRef,setActivatorNodeRef,attributes,listeners,transform,transition,isDragging}=useSortable({
    id,transition:{duration:230,easing:'cubic-bezier(.2,.8,.2,1)'}
  });
  return <div ref={setNodeRef} className="pe-choice" data-placeholder={isDragging}
    style={{transform:CSS.Transform.toString(transform),transition}}>
    <button type="button" ref={setActivatorNodeRef} className="pe-grip" title={t('拖动排序')}
      {...attributes} {...listeners}><IconHandle size="small"/></button>
    {children}
  </div>;
}
