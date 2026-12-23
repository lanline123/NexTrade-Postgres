import { useEffect, useState } from 'react';
import { Button, Input, InputNumber, Popconfirm, Radio, RadioGroup, Select, Space, Switch, Toast } from '@douyinfe/semi-ui';
import { apiGet } from '../api';
import { useI18n } from '../i18n';
import { enabledSkus, newSku, summary, type Fields, type UpstreamBindingRow } from './productEditorModel';

export default function ProductSkus({ values, patch }: { values: Fields; patch: (changes: Fields) => void }) {
  const { t } = useI18n();
  const skuType = Number(values.skuType || 1);
  /** 卡密商品（类型 3）SKU 级卡券组（2026-12-09 下沉）：选项来自卡券组列表端点。 */
  const isCard = Number(values.productType || 0) === 3;
  const booking = [5, 6].includes(Number(values.productType));
  const [cardGroups, setCardGroups] = useState<Array<{ groupId: number; groupName: string }>>([]);
  useEffect(() => {
    if (!isCard) return;
    apiGet<any>('/product/eCardGroup/list', { page: 1, size: 200 })
      .then((result) => {
        const records = Array.isArray(result) ? result : result?.records || [];
        setCardGroups(
          records.filter((g: any) => Number(g.isUse) === 1).map((g: any) => ({ groupId: Number(g.groupId), groupName: g.groupName || '' })),
        );
      })
      .catch(() => undefined);
  }, [isCard]);
  const rows: Fields[] = values.skuRows;
  const [batch, setBatch] = useState<Fields>({});
  const [expanded, setExpanded] = useState('');
  const [dims, setDims] = useState([{ name: '', values: '' }]);
  const active = enabledSkus(values);
  const preferred = active.find(r => r.isDefault) || active[0];
  const setRows = (skuRows: Fields[]) => {
    const bindings = values.bindings.map((b: UpstreamBindingRow) => {
      if (!b.enabled || b.removed || !b.skuKey) return b;
      const before = rows.find(r => r.key === b.skuKey);
      const after = skuRows.find(r => r.key === b.skuKey);
      if (!before || !after) return b;
      const edits: Fields = {};
      if (before.skuPrice !== after.skuPrice) edits.salePrice = Number(after.skuPrice);
      if (before.skuValue !== after.skuValue && before.skuValue === b.displayName) edits.displayName = after.skuValue;
      return Object.keys(edits).length ? { ...b, ...edits, changed: true } : b;
    });
    patch({ skuRows, bindings });
  };
  const update = (row: Fields, edits: Fields) => setRows(rows.map(r => r === row ? { ...r, ...edits } : r));
  const add = () => newSku({ skuPrice: values.productPrice, marketPrice: values.marketPrice, costPrice: values.costPrice });
  const switchTo = (type: number) => {
    if (type === 1) {
      const { price, stock } = summary(values);
      patch({ skuType: 1, productPrice: price, productStock: stock });
    } else patch({ skuType: 2, skuRows: rows.length ? rows : [{ ...add(), skuStock: values.productStock }] });
  };
  const batchFields = ['skuPrice', 'marketPrice', 'costPrice', ...(!booking && !isCard ? ['skuStock'] : [])];
  const labels: Fields = { skuPrice: '售价', marketPrice: '市场价', costPrice: '成本价', skuStock: '库存' };
  const generate = () => {
    const groups = dims.map(d => ({ name: d.name.trim(), items: Array.from(new Set(d.values.split(/[,，]/).map(s => s.trim()).filter(Boolean))) }));
    if (groups.some(g => !g.name || !g.items.length) || new Set(groups.map(g => g.name)).size !== groups.length) {
      Toast.warning(t('请补全规格名称和值，名称不能重复'));
      return;
    }
    if (groups.reduce((n, g) => n * g.items.length, 1) > 500) {
      Toast.warning(t('单次最多生成 500 个组合'));
      return;
    }
    let combinations: Fields[][] = [[]];
    for (const group of groups) combinations = combinations.flatMap(c => group.items.map(value => [...c, { name: group.name, value }]));
    const retained = rows.filter(r => r.skuId || r.skuValue || r.skuSn || r.fromPicker || r.skuTsn ||
      r.skuStock || r.skuPrice || r.costPrice || r.marketPrice || r.cardGroupId ||
      values.bindings.some((b: UpstreamBindingRow) => b.skuKey === r.key));
    const added = combinations.map(skuData => {
      const skuValue = skuData.map(d => d.value).join(' / ');
      return { ...add(), skuValue, originalValue: skuValue, skuData };
    }).filter(row => !retained.some(r => r.skuValue === row.skuValue));
    setRows([...retained, ...added]);
    Toast.info(t('已添加 {count} 个规格', { count: added.length }));
  };

  return <div className="pe-skus">
    <div className="pe-between">
      <RadioGroup type="button" value={skuType} onChange={event => switchTo(Number(event.target.value))}
        options={[{ label: t('单规格'), value: 1 }, { label: t('多规格'), value: 2 }]} />
      {skuType === 2 && <span className="pe-muted">{t('已启用')} {active.length} / {rows.length} · {t('库存合计')} {summary(values).stock}</span>}
    </div>
    {skuType === 1 && rows.some(r => r.skuId && r.isEnabled) &&
      <div className="pe-error">{t('保存单规格后将移除原有启用规格，切回多规格可继续编辑。')}</div>}
    {skuType === 2 && <>
      <details>
        <summary>{t('生成规格组合')}</summary>
        {dims.map((d, index) => <div key={index} className="pe-param">
          <Input value={d.name} placeholder={t('规格名，如颜色')} onChange={name => setDims(dims.map(x => x === d ? { ...x, name } : x))} />
          <Input value={d.values} placeholder={t('规格值，用逗号分隔，如红色，蓝色')} onChange={values => setDims(dims.map(x => x === d ? { ...x, values } : x))} />
          <Button theme="borderless" disabled={dims.length === 1} onClick={() => setDims(dims.filter(x => x !== d))}>{t('移除')}</Button>
        </div>)}
        <Space>
          <Button onClick={() => setDims([...dims, { name: '', values: '' }])}>{t('增加维度')}</Button>
          <Button theme="solid" onClick={generate}>{t('生成并追加')}</Button>
        </Space>
      </details>
      <details>
        <summary>{t('批量设置价格与库存')}</summary>
        <div className="pe-batch">
          {batchFields.map(key => <InputNumber key={key} min={0} precision={key === 'skuStock' ? 0 : 2}
            placeholder={t(labels[key])} value={batch[key] ?? ''} onChange={v => setBatch({ ...batch, [key]: v })} />)}
          <Button onClick={() => {
            const edits = Object.fromEntries(Object.entries(batch).filter(([, v]) => v !== '' && v != null));
            setRows(rows.map(r => r.isEnabled ? { ...r, ...edits } : r));
            setBatch({});
          }}>{t('应用到启用规格')}</Button>
        </div>
      </details>
      <div className="pe-scroll">
        <div className="pe-sku-line pe-muted">
          {['规格值', '售价', '库存', 'SKU编码', '启用', '默认', '操作'].map(k => <span key={k}>{t(k)}</span>)}
        </div>
        {rows.map(row => {
          const linked = values.bindings.some((b: UpstreamBindingRow) => b.skuKey === row.key && !b.removed);
          return <div key={row.key} className="pe-sku">
            <div className="pe-sku-line">
              <Input value={row.skuValue} placeholder={t('如 红色 / 大号')} onChange={skuValue => update(row, { skuValue })} />
              <InputNumber value={row.skuPrice} min={0} precision={2} disabled={!!row.isInquiry || !!values.isInquiry}
                onChange={skuPrice => update(row, { skuPrice })} />
              <InputNumber value={row.skuStock} disabled={booking || (isCard && !row.cardGroupId && !linked && !values.cardGroupId)}
                min={0} precision={0} onChange={skuStock => update(row, { skuStock })} />
              <Input value={row.skuSn || ''} placeholder={t('自动生成')} onChange={skuSn => update(row, { skuSn })} />
              <Switch size="small" checked={!!row.isEnabled} onChange={v => update(row, { isEnabled: +v, isDefault: v ? row.isDefault : 0 })} />
              <Radio checked={preferred === row} disabled={!row.isEnabled} onChange={() => setRows(rows.map(r => ({ ...r, isDefault: +(r === row) })))} />
              <Space spacing={0}>
                <Button theme="borderless" size="small" onClick={() => setExpanded(expanded === row.key ? '' : row.key)}>{t(expanded === row.key ? '收起' : '更多')}</Button>
                <Popconfirm title={t('确定移除此规格？')} onConfirm={() => setRows(rows.filter(r => r !== row))}>
                  <Button theme="borderless" size="small" type="danger" disabled={linked || (!!row.skuId && !row.isEnabled)}>{t('移除')}</Button>
                </Popconfirm>
              </Space>
            </div>
            {expanded === row.key && <div className="pe-sku-extra">
              {['marketPrice', 'costPrice'].map(key => <label key={key}>{t(labels[key])}
                <InputNumber min={0} precision={2} value={row[key]} onChange={v => update(row, { [key]: v })} /></label>)}
              <label>{t('规格条码')}<Input value={row.skuTsn || ''} onChange={skuTsn => update(row, { skuTsn })} /></label>
              <label>{t('询价')}<Switch checked={!!row.isInquiry} onChange={v => update(row, { isInquiry: +v })} /></label>
              {values.productType === 1 && <>
                <label>{t('重量 (kg)')}<InputNumber value={row.skuWeight ?? ''} min={0} precision={3} onChange={skuWeight => update(row, { skuWeight })} /></label>
                <label>{t('体积 (m³)')}<InputNumber value={row.skuVolume ?? ''} min={0} precision={5} onChange={skuVolume => update(row, { skuVolume })} /></label>
              </>}
              {isCard && <label>{t('卡券组')}<Select filter showClear value={row.cardGroupId || undefined} placeholder={t('使用商品分组')}
                optionList={cardGroups.map(g => ({ label: g.groupName, value: g.groupId }))}
                onChange={v => update(row, { cardGroupId: Number(v || 0) })} /></label>}
            </div>}
          </div>;
        })}
      </div>
      <Space wrap>
        <Button onClick={() => setRows([...rows, add()])}>{t('+ 添加规格')}</Button>
        <span className="pe-muted">{t('仅启用规格参与汇总。已保存的规格可停用，更多设置含条码和成本。')}</span>
      </Space>
    </>}
  </div>;
}
