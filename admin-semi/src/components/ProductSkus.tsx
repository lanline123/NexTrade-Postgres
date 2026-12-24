import ImageUploader from './ImageUploader';
import { axis, choice, readMatrix, rebuild, type Axis } from './skuMatrix';
import { useState } from 'react';
import { Button, Input, InputNumber, Popconfirm, Radio, RadioGroup, Select, Space, Switch, Toast } from '@douyinfe/semi-ui';

import { useI18n } from '../i18n';
import { enabledSkus, newSku, summary, type Fields, type UpstreamBindingRow } from './productEditorModel';

export default function ProductSkus({ values, patch }: { values: Fields; patch: (changes: Fields) => void }) {
  const { t } = useI18n();
  const skuType = Number(values.skuType || 1);
  /** 卡密商品（类型 3）SKU 级卡券组（2026-12-09 下沉）：选项来自卡券组列表端点。 */
  const isCard = Number(values.productType || 0) === 3;
  const booking = [5, 6].includes(Number(values.productType));
  const rows: Fields[] = values.skuRows;
  const [batch, setBatch] = useState<Fields>({});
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
    try { if (JSON.parse(b.formSchemaText)?.timing === 'after') return t('付款后填写'); } catch { /* 历史模板 */ }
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
    } catch (e) { Toast.warning(t((e as Error).message)); }
  };
  const editGroup = (group: Axis, edits: Partial<Axis>) =>
    changeGroups(groups.map(g => g === group ? { ...g, ...edits } : g));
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
  const grid = groups.length ? {
    gridTemplateColumns: 'repeat(' + groups.length + ', minmax(100px, 1fr)) 104px 92px minmax(100px,1fr) 44px 40px 58px',
    minWidth: 510 + groups.length * 110,
  } : undefined;

  return <div className="pe-skus">
    <div className="pe-between">
      <RadioGroup type="button" value={skuType} onChange={event => switchTo(Number(event.target.value))}
        options={[{ label: t('单规格'), value: 1 }, { label: t('多规格'), value: 2 }]} />
      {skuType === 2 && <span className="pe-muted">{t('已启用')} {active.length} / {rows.length} · {t('库存合计')} {summary(values).stock}</span>}
    </div>
    {skuType === 1 && rows.some(r => r.skuId && r.isEnabled) &&
      <div className="pe-error">{t('保存单规格后将移除原有启用规格，切回多规格可继续编辑。')}</div>}
    {skuType === 2 && <>
      {!!groups.length && <>
        <strong>{t('商品规格')}</strong>
        {groups.map((g, i) => <div className="pe-axis" key={g.id}>
          <div className="pe-inline">
            <span className="pe-grip" title={t('拖动调整规格组顺序')} {...drag('groups', i, (from, offset) => changeGroups(move(groups, from, offset)))}>⠿</span>
            <Input value={g.name} placeholder={t('规格名，如额度')} aria-label={t('规格名')}
              onChange={name => editGroup(g, { name })} />
            <Button size="small" disabled={!i} onClick={() => changeGroups(move(groups, i, -1))}>{t('上移')}</Button>
            <Button size="small" disabled={i === groups.length - 1} onClick={() => changeGroups(move(groups, i, 1))}>{t('下移')}</Button>
            {groups.length > 1 && <Popconfirm title={t('移除该规格组并保留其余明细？')}
              onConfirm={() => changeGroups(groups.filter(group => group !== g))}>
              <Button size="small" type="danger" disabled={g.choices.length > 1}>{t('移除组')}</Button>
            </Popconfirm>}
          </div>
          {g.choices.map((item, j) => <div key={item.id} className="pe-choice">
            <div className="pe-inline">
              <span className="pe-grip" title={t('拖动调整规格值顺序')} {...drag(g.id, j, (from, offset) => editGroup(g, { choices: move(g.choices, from, offset) }))}>⠿</span>
              <Input value={item.value} placeholder={t('规格值，如 100 额度')} aria-label={t('规格值')}
              onChange={value => editGroup(g, { choices: g.choices.map(c => c === item ? { ...c, value } : c) })} />
            </div>
            <Space spacing={4}>
              <Button size="small" disabled={!j} onClick={() => editGroup(g, { choices: move(g.choices, j, -1) })}>{t('上移')}</Button>
              <Button size="small" disabled={j === g.choices.length - 1} onClick={() => editGroup(g, { choices: move(g.choices, j, 1) })}>{t('下移')}</Button>
              <Popconfirm title={t('移除该规格值和对应的全部明细？')}
                onConfirm={() => editGroup(g, { choices: g.choices.filter(c => c !== item) })}>
                <Button size="small" theme="borderless" type="danger" disabled={g.choices.length === 1}>{t('移除')}</Button>
              </Popconfirm>
            </Space>
            <details>
              <summary>{t(item.meta.attrPic ? '已设置规格图' : '添加规格图')}</summary>
              <ImageUploader single value={item.meta.attrPic ? [item.meta.attrPic] : []}
                onChange={pics => editGroup(g, { choices: g.choices.map(c => c === item ?
                  { ...c, meta: { ...c.meta, attrPic: pics[0] || '', attrPicThumb: pics[0] || '' } } : c) })} />
            </details>
          </div>)}
          <Space wrap>
            <Button size="small" onClick={() => editGroup(g, { choices: [...g.choices, choice()] })}>{t('+ 增加规格值')}</Button>
            {groups.length > 1 && g.choices.length > 1 && <span className="pe-muted">{t('移除组前请只保留一个规格值')}</span>}
          </Space>
        </div>)}
        <Space wrap>
          <Button onClick={() => changeGroups([...groups, axis()])}>{t('+ 添加规格组')}</Button>
          <span className="pe-muted">{t('明细随规格自动更新。')}{[2, 3].includes(values.productType) && t('新增组合默认继承商品货源，可单独设置。')}</span>
        </Space>
      </>}
      <strong>{t('规格明细')}</strong>
      <details>
        <summary>{t('批量设置价格与库存')}</summary>
        <div className="pe-batch">
          {batchFields.map(key => <InputNumber key={key} min={0} precision={key === 'skuStock' ? 0 : 2}
            placeholder={t(labels[key])} value={batch[key] ?? ''} onChange={v => setBatch({ ...batch, [key]: v })} />)}
          <Button onClick={() => {
            const edits = Object.fromEntries(Object.entries(batch).filter(([, v]) => v !== '' && v != null));
            setRows(rows.map(r => {
              if (!r.isEnabled) return r;
              const next = { ...r, ...edits };
              if (routes(r).length) next.skuStock = r.skuStock;
              return next;
            }));
            setBatch({});
          }}>{t('应用到启用规格')}</Button>
        </div>
      </details>
      <div className="pe-scroll">
        <div className="pe-sku-line pe-muted" style={grid}>
          {groups.map(g => <span key={g.id}>{g.name || t('规格名')}</span>)}
          {[...(groups.length ? [] : ['规格值']), '售价', '库存', 'SKU编码', '启用', '默认', '操作'].map(k => <span key={k}>{t(k)}</span>)}
        </div>
        {rows.map(row => {
          const supply = routes(row);
          const linked = values.bindings.some((b: UpstreamBindingRow) => b.skuKey === row.key && !b.removed);
          return <div key={row.key} className="pe-sku">
            <div className="pe-sku-line" style={grid}>
              {groups.length ? groups.map((g, i) => <span key={g.id}>{g.choices.find(c => c.id === row.choiceIds[i])?.value || '—'}</span>) :
              <Input value={row.skuValue} placeholder={t('如 红色 / 大号')} onChange={skuValue => update(row, { skuValue })} />}
              <InputNumber value={row.skuPrice} min={0} precision={2} disabled={!!row.isInquiry || !!values.isInquiry}
                onChange={skuPrice => update(row, { skuPrice })} />
              <InputNumber value={row.skuStock} disabled={booking || !!supply.length || isCard}
                min={0} precision={0} onChange={skuStock => update(row, { skuStock })} />
              <Input value={row.skuSn || ''} placeholder={t('自动生成')} onChange={skuSn => update(row, { skuSn })} />
              <Switch size="small" checked={!!row.isEnabled} onChange={v => update(row, { isEnabled: +v, isDefault: v ? row.isDefault : 0 })} />
              <Radio checked={preferred === row} disabled={!row.isEnabled} onChange={() => setRows(rows.map(r => ({ ...r, isDefault: +(r === row) })))} />
              <Space spacing={0}>
                <Button theme="borderless" size="small" onClick={() => setExpanded(expanded === row.key ? '' : row.key)}>{t(expanded === row.key ? '收起' : '更多')}</Button>
                {!groups.length && <Popconfirm title={t('确定移除此规格？')} onConfirm={() => setRows(rows.filter(r => r !== row))}>
                  <Button theme="borderless" size="small" type="danger" disabled={linked || (!!row.skuId && !row.isEnabled)}>{t('移除')}</Button>
                </Popconfirm>}
              </Space>
            </div>
            {[2, 3].includes(values.productType) && <div className="pe-source-action">
              <Button size="small" theme="borderless" onClick={() => {
                patch({ supplyTarget: row.key });
                requestAnimationFrame(() => document.querySelector('[data-field="bindings"]')?.scrollIntoView({ block: 'center' }));
              }}>{t('配置货源与交付')}</Button>
              <span className="pe-muted">{row.cardGroupId ? t('本地卡密') : supply.length ?
                [delivery(supply[0]), !supply[0].skuKey && t('商品默认'), supply.map(b => b.upstreamName || b.displayName).join(' → ')]
                  .filter(Boolean).join(' · ') : t('未配置货源')}</span>
            </div>}
            {expanded === row.key && <div className="pe-sku-extra">
              {['marketPrice', 'costPrice'].map(key => <label key={key}>{t(labels[key])}
                <InputNumber min={0} precision={2} value={row[key]} onChange={v => update(row, { [key]: v })} /></label>)}
              <label>{t('规格条码')}<Input value={row.skuTsn || ''} onChange={skuTsn => update(row, { skuTsn })} /></label>
              <label>{t('询价')}<Switch checked={!!row.isInquiry} onChange={v => update(row, { isInquiry: +v })} /></label>
              {values.productType === 1 && <>
                <label>{t('重量 (kg)')}<InputNumber value={row.skuWeight ?? ''} min={0} precision={3} onChange={skuWeight => update(row, { skuWeight })} /></label>
                <label>{t('体积 (m³)')}<InputNumber value={row.skuVolume ?? ''} min={0} precision={5} onChange={skuVolume => update(row, { skuVolume })} /></label>
              </>}
            </div>}
          </div>;
        })}
      </div>
      <Space wrap>
        {!groups.length && <Button onClick={() => setRows([...rows, add()])}>{t('+ 添加规格')}</Button>}
        <span className="pe-muted">{t('仅启用规格参与汇总。已保存的规格可停用，更多设置含条码和成本。')}</span>
      </Space>
    </>}
  </div>;
}
