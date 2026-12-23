import { useEffect, useState } from 'react';
import { Button, Input, InputNumber, Modal, Popconfirm, RadioGroup, Select, Space, Switch, Table, Tag, TextArea, Toast, Typography } from '@douyinfe/semi-ui';
import { apiGet } from '../api';
import { useI18n } from '../i18n';
import { bindingFromApi, enabledSkus, newSku, summary, type Fields, type UpstreamBindingRow, type UpstreamPickerProduct } from './productEditorModel';

const { Text } = Typography;
const BUFF_PRESET_FORM_SCHEMA = {
  fields: [
    { key: 'invite_code', label: '邀请码', type: 'text', required: true },
    { key: 'quantity', label: '数量（B Token）', type: 'number', required: true, min: 1, max: 30 },
  ],
  multiRow: true,
};
const BUFF_PRESET_SUBMIT_TEMPLATE = { targetParam: 'orders_text', lineTemplate: '{invite_code} {quantity}', joiner: '\n' };
const BUFF_PRESET_RESULT_MAPPING = {
  batchIdPath: 'batch_id',
  displayTemplate: '已为 {invite_code} 充值 {quantity}B Token',
  statusMap: { done: 'completed', failed: 'failed', needs_check: 'manual', pending: 'processing' },
  pollIntervalSecs: 10,
  pollTimeoutSecs: 600,
};
/** Buff 预设同时填好的履约链接模式默认值（方案 3.4）。 */
const BUFF_PRESET_LINK_DEFAULTS = { fulfillmentMode: 'link', quotaField: 'quantity', quotaPerUnit: 20, linkValidDays: 0 };

interface Props {
  values: Fields;
  patch: (changes: Fields) => void;
}

function SourcePicker({ values, patch, close }: Props & { close: () => void }) {
  const { t } = useI18n();
  const [scope, setScope] = useState('product');
  const [skuKey, setSkuKey] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [list, setList] = useState<UpstreamPickerProduct[]>([]);
  const [selected, setSelected] = useState<UpstreamPickerProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const options = enabledSkus(values);
  const multi = scope === 'auto';
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    const timer = setTimeout(() => {
      apiGet<any>('/product/upstream/products', { page, pageSize: 8, keyword: keyword.trim() || undefined })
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
  }, [page, keyword, reload, t]);

  const add = () => {
    const target = options.find(r => r.key === skuKey);
    if (!selected.length || (scope === 'sku' && !target)) return;
    const bindings: UpstreamBindingRow[] = [...values.bindings];
    const skuRows = [...values.skuRows];
    const changes: Fields = { bindings };
    if (values.productType === 3 && !values.cardGroupId) changes.cardGroupId = 0;
    for (const item of selected) {
      const name = item.nameZh || item.name || '#' + item.upstreamProductId;
      const price = scope === 'sku' ? target?.skuPrice : summary(values).price;
      let sku = scope === 'sku' ? target : undefined;
      if (multi) {
        sku = newSku({ skuValue: name, skuPrice: price, skuStock: item.stock || 0, fromPicker: true });
        skuRows.push(sku);
        Object.assign(changes, { skuType: 2, skuRows });
      }
      if (bindings.some(b => !b.removed && b.enabled && b.skuKey === sku?.key)) {
        Toast.warning(t('同一商品或规格只能启用一个货源'));
        return;
      }
      const sort = Math.max(0, ...bindings.map(b => b.sort)) + 1;
      bindings.push({
        ...bindingFromApi({ upstreamProductRef: item.id, upstreamName: name,
          displayName: name, salePrice: price, costPriceUsdt: item.priceUsdt, upstreamStock: item.stock,
          scope: sku ? 'sku' : 'product', skuId: sku?.skuId, sort }, sort),
        skuKey: sku?.key, changed: true,
      });
      if (scope === 'product' && !values.productStock && !options.length) changes.productStock = item.stock || 0;
    }
    patch(changes);
    close();
  };

  return <Modal title={t('链接上游货源')} visible width="min(820px, 96vw)" onCancel={close}
    onOk={add} okText={t('添加所选') + ' (' + selected.length + ')'}
    okButtonProps={{ disabled: !selected.length || (scope === 'sku' && !skuKey) }}>
    <div className="pe-picker">
      <RadioGroup value={scope} onChange={event => { setScope(event.target.value); setSelected([]); }}
        options={[
          { value: 'product', label: t('商品默认货源') },
          { value: 'sku', label: t('绑定已有规格'), disabled: !options.length },
          { value: 'auto', label: t('按货源新建规格') },
        ]} />
      {scope === 'sku' && <Select filter placeholder={t('选择目标 SKU')} value={skuKey || undefined}
        optionList={options.map(r => ({ value: r.key, label: r.skuValue || t('未命名规格') }))}
        onChange={v => setSkuKey(String(v))} />}
      <Text type="tertiary" size="small">{t(multi ? '可跨页多选，每个货源生成一个规格。添加后请确认名称和售价。'
        : scope === 'sku' ? '仅为所选规格供货，优先于商品默认货源。' : '未单独绑定的规格共用此货源，不会新建规格。')}</Text>
      <Input showClear placeholder={t('搜索名称或上游 ID')} value={keyword} onChange={v => { setKeyword(v); setPage(1); }} />
      {error && <div role="alert">{error} <Button onClick={() => setReload(n => n + 1)}>{t('重试')}</Button></div>}
      <Table size="small" rowKey="id" dataSource={list} loading={loading}
        pagination={{ currentPage: page, pageSize: 8, total, onPageChange: setPage }}
        columns={[
          { title: t('货源商品'), render: (_, r: UpstreamPickerProduct) => <div>{r.nameZh || r.name}
            <div className="pe-muted">#{r.upstreamProductId} · {t('货源')} {r.sourceId}</div></div> },
          { title: t('进货价') + ' (USDT)', dataIndex: 'priceUsdt', width: 138 },
          { title: t('库存'), dataIndex: 'stock', width: 84 },
          { title: t('选择'), width: 92, render: (_, r: UpstreamPickerProduct) => {
            const checked = selected.some(s => s.id === r.id);
            const blocked = r.enabled === false || Number(r.status) === 3;
            return <Button size="small" disabled={blocked || loading} theme={checked ? 'solid' : 'light'}
              onClick={() => setSelected(checked ? selected.filter(s => s.id !== r.id) : multi ? [...selected, r] : [r])}>
              {t(blocked ? '不可用' : checked ? '已选择' : '选择')}</Button>;
          } },
        ]} />
      {!!selected.length && <Space wrap>{selected.map(item =>
        <Tag key={item.id} closable onClose={() => setSelected(selected.filter(s => s.id !== item.id))}>
          {item.nameZh || item.name}</Tag>)}</Space>}
    </div>
  </Modal>;
}

export default function ProductSupply({ values, patch }: Props) {
  const { t } = useI18n();
  const rows: UpstreamBindingRow[] = values.bindings;
  const [picker, setPicker] = useState(false);
  const [samples, setSamples] = useState<Record<string, Array<Record<string, string>>>>({});
  const updateRow = (key: string, change: Partial<UpstreamBindingRow>) => {
    const row = rows.find(r => r._key === key)!;
    const next: Fields = { bindings: rows.map(r => r === row ? { ...r, ...change, changed: true } : r) };
    const sku = values.skuRows.find((r: Fields) => r.key === row.skuKey);
    if ((row.enabled || change.enabled) && !row.removed) {
      if (sku && (sku.fromPicker || (sku.skuValue === row.displayName && Number(sku.skuPrice) === row.salePrice))) {
        const edits: Fields = {};
        if (change.displayName != null) edits.skuValue = change.displayName;
        if (change.salePrice != null) edits.skuPrice = change.salePrice;
        if (change.removed || change.enabled === false) edits.isEnabled = 0;
        if (change.enabled) edits.isEnabled = 1;
        next.skuRows = values.skuRows.map((r: Fields) => r === sku ? { ...r, ...edits } : r);
      } else if (sku && change.salePrice != null && !row.id) {
        next.skuRows = values.skuRows.map((r: Fields) => r === sku ? { ...r, skuPrice: change.salePrice } : r);
      } else if (row.scope === 'product' && values.skuType === 1 && change.salePrice != null) {
        next.productPrice = change.salePrice;
      }
    }
    patch(next);
  };
  const remove = (row: UpstreamBindingRow) => {
    if (row.id) return updateRow(row._key, { removed: true });
    const skuRows = values.skuRows.filter((r: Fields) => !r.fromPicker || r.key !== row.skuKey);
    patch({ bindings: rows.filter(r => r !== row), skuRows, skuType: skuRows.length ? values.skuType : 1 });
  };

  const applyBuffPreset = (key: string) =>
    updateRow(key, {
      formSchemaText: JSON.stringify(BUFF_PRESET_FORM_SCHEMA, null, 2),
      submitTemplateText: JSON.stringify(BUFF_PRESET_SUBMIT_TEMPLATE, null, 2),
      resultMappingText: JSON.stringify(BUFF_PRESET_RESULT_MAPPING, null, 2),
      ...BUFF_PRESET_LINK_DEFAULTS,
    });
  /** 组单预览：按 submitTemplate.lineTemplate 用样例值拼行，multiRow 时多行以 joiner 连接。 */
  const renderBuffPreview = (row: UpstreamBindingRow) => {
    let fields: Array<{ key: string; label?: string }> = [];
    let lineTemplate = '';
    let joiner = '\n';
    let multiRow = false;
    try {
      const schema = JSON.parse(row.formSchemaText || '{}');
      fields = Array.isArray(schema.fields) ? schema.fields : [];
      multiRow = Boolean(schema.multiRow);
    } catch {
      /* JSON 未填好时预览区只提示 */
    }
    try {
      const tpl = JSON.parse(row.submitTemplateText || '{}');
      lineTemplate = String(tpl.lineTemplate || '');
      if (typeof tpl.joiner === 'string') joiner = tpl.joiner;
    } catch {
      /* 同上 */
    }
    if (!fields.length || !lineTemplate) {
      return (
        <Text type="tertiary" size="small">
          {t('填好 formSchema 与 submitTemplate 后可在此预览组单结果。')}
        </Text>
      );
    }
    const sampleRows = samples[row._key]?.length ? samples[row._key] : [{}];
    const setSample = (rowIdx: number, fieldKey: string, value: string) =>
      setSamples((cur) => {
        const list = (cur[row._key]?.length ? cur[row._key] : [{}]).map((r) => ({ ...r }));
        list[rowIdx] = { ...list[rowIdx], [fieldKey]: value };
        return { ...cur, [row._key]: list };
      });
    const preview = sampleRows
      .map((sample) => lineTemplate.replace(/\{(\w+)\}/g, (_m, k: string) => sample[k] ?? `{${k}}`))
      .join(joiner);
    return (
      <div style={{ display: 'grid', gap: 8 }}>
        {sampleRows.map((sample, rowIdx) => (
          <Space key={rowIdx} wrap>
            {fields.map((field) => (
              <Input
                key={field.key}
                value={sample[field.key] || ''}
                onChange={(v) => setSample(rowIdx, field.key, v)}
                placeholder={field.label || field.key}
                style={{ width: 180 }}
              />
            ))}
            {multiRow && sampleRows.length > 1 && (
              <Button
                theme="borderless"
                type="danger"
                size="small"
                onClick={() =>
                  setSamples((cur) => ({ ...cur, [row._key]: sampleRows.filter((_, i) => i !== rowIdx) }))
                }
              >
                {t('删除行')}
              </Button>
            )}
          </Space>
        ))}
        {multiRow && (
          <Button
            theme="light"
            size="small"
            style={{ width: 120 }}
            onClick={() => setSamples((cur) => ({ ...cur, [row._key]: [...sampleRows, {}] }))}
          >
            {t('+ 加一行样例')}
          </Button>
        )}
        <div>
          <Text type="tertiary" size="small">
            {t('组单预览')}：
          </Text>
          <pre
            style={{
              margin: '4px 0 0',
              padding: 10,
              background: 'var(--semi-color-fill-0)',
              borderRadius: 6,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-all',
            }}
          >
            {preview}
          </pre>
        </div>
      </div>
    );
  };

  const labelStyleLocal = { marginBottom: 4, fontSize: 12, color: 'var(--semi-color-text-2)' } as const;

  return <div className="pe-supply">
    <div className="pe-between">
      <Text type="tertiary" size="small">{t('规格货源优先于商品默认货源。进货价以 USDT 显示，售价使用商城货币。')}</Text>
      <Button disabled={values.productType === 3 && !!values.cardGroupId} onClick={() => setPicker(true)}>
        {t('链接上游货源')}</Button>
    </div>
    {values.productType === 3 && !!values.cardGroupId &&
      <Text type="tertiary" size="small">{t('使用上游发卡时，请先将电子卡券分组切换为「使用上游货源」。')}</Text>}
    {rows.map(row => {
      if (row.removed) return <Text key={row._key} type="warning">{row.displayName} · {t('保存后解除绑定')}</Text>;
      const target = values.skuRows.find((r: Fields) => r.key === row.skuKey);
          const isBuff = row.fulfillmentType === 'buff';
          return (
            <div
              key={row._key}
              style={{ border: '1px solid var(--semi-color-border)', borderRadius: 6, padding: 12, display: 'grid', gap: 10 }}
            >
              <Space wrap align="center">
                <Text strong>{row.upstreamName || row.displayName || row.upstreamProductRef || '-'}</Text>
                <Tag color={isBuff ? 'violet' : 'blue'}>{isBuff ? 'buff' : 'stock'}</Tag>
                <Tag color={row.scope === 'product' ? 'green' : 'amber'}>
                  {row.scope === 'product' ? t('商品级') : t('SKU 级')}
                </Tag>
                {row.scope === 'sku' ? (
                  <Text type="tertiary" size="small">
                    {target?.skuValue || 'SKU #' + row.skuId}
                  </Text>
                ) : null}
                <Text type="tertiary" size="small">
                  {t('成本参考')}：{row.costPriceUsdt !== undefined && row.costPriceUsdt !== null ? `${row.costPriceUsdt} USDT` : '-'}
                  {row.upstreamStock !== undefined ? ` · ${t('上游库存')}：${row.upstreamStock}` : ''}
                </Text>
              </Space>
              <div className="pe-supply-fields">
                <div>
                  <div style={labelStyleLocal}>{t('货源显示名')}</div>
                  <Input value={row.displayName} onChange={(v) => updateRow(row._key, { displayName: v })} />
                </div>
                <div>
                  <div style={labelStyleLocal}>{t('货源售价')} *</div>
                  <InputNumber
                    value={row.salePrice}
                    min={0}
                    precision={2}
                    style={{ width: '100%' }}
                    onChange={(v) => updateRow(row._key, { salePrice: Number(v) || 0 })}
                  />
                </div>
                <div>
                  <div style={labelStyleLocal}>{t('排序')}</div>
                  <InputNumber
                    value={row.sort}
                    precision={0}
                    style={{ width: '100%' }}
                    onChange={(v) => updateRow(row._key, { sort: Number(v) || 0 })}
                  />
                </div>
                <div>
                  <div style={labelStyleLocal}>{t('履约类型')}</div>
                  <Select
                    value={row.fulfillmentType}
                    style={{ width: '100%' }}
                    onChange={(v) => updateRow(row._key, { fulfillmentType: String(v) })}
                    optionList={[
                      { label: `${t('即时库存')} stock`, value: 'stock' },
                      { label: `${t('填单服务')} buff`, value: 'buff' },
                    ]}
                  />
                </div>
              </div>
              {isBuff && (
                <div style={{ display: 'grid', gap: 10 }}>
                  <div className="pe-supply-fields">
                    <div>
                      <div style={labelStyleLocal}>{t('履约模式')}</div>
                      <Select
                        value={row.fulfillmentMode}
                        style={{ width: '100%' }}
                        onChange={(v) => updateRow(row._key, { fulfillmentMode: String(v) })}
                        optionList={[
                          { label: `${t('立即提交')} immediate`, value: 'immediate' },
                          { label: `${t('履约链接')} link`, value: 'link' },
                        ]}
                      />
                    </div>
                    <div>
                      <div style={labelStyleLocal}>{t('额度字段键')}</div>
                      <Input
                        value={row.quotaField}
                        onChange={(v) => updateRow(row._key, { quotaField: v })}
                        placeholder="quantity"
                      />
                    </div>
                    <div>
                      <div style={labelStyleLocal}>{t('每件额度数')}</div>
                      <InputNumber
                        value={row.quotaPerUnit}
                        min={0}
                        precision={4}
                        style={{ width: '100%' }}
                        onChange={(v) => updateRow(row._key, { quotaPerUnit: Number(v) || 0 })}
                      />
                    </div>
                    <div>
                      <div style={labelStyleLocal}>{t('链接有效期(天)')}</div>
                      <InputNumber
                        value={row.linkValidDays}
                        min={0}
                        precision={0}
                        style={{ width: '100%' }}
                        onChange={(v) => updateRow(row._key, { linkValidDays: Number(v) || 0 })}
                      />
                    </div>
                  </div>
                  <Text type="tertiary" size="small">
                    {t('链接有效期 0 = 不限；额度字段键为 formSchema 中表示额度的字段（默认 quantity），每件额度数如 20 表示每买 1 件含 20 额度。')}
                  </Text>
                  <div>
                    <div style={labelStyleLocal}>formSchema（{t('表单')} JSON）</div>
                    <TextArea
                      value={row.formSchemaText}
                      onChange={(v) => updateRow(row._key, { formSchemaText: v })}
                      rows={5}
                      style={{ fontFamily: 'monospace' }}
                    />
                  </div>
                  <div>
                    <div style={labelStyleLocal}>submitTemplate（{t('组单')} JSON）</div>
                    <TextArea
                      value={row.submitTemplateText}
                      onChange={(v) => updateRow(row._key, { submitTemplateText: v })}
                      rows={3}
                      style={{ fontFamily: 'monospace' }}
                    />
                  </div>
                  <div>
                    <div style={labelStyleLocal}>resultMapping（{t('结果')} JSON）</div>
                    <TextArea
                      value={row.resultMappingText}
                      onChange={(v) => updateRow(row._key, { resultMappingText: v })}
                      rows={5}
                      style={{ fontFamily: 'monospace' }}
                    />
                  </div>
                  <div>
                    <Button theme="light" size="small" onClick={() => applyBuffPreset(row._key)}>
                      {t('套用 Buff 预设')}
                    </Button>
                    <Text type="tertiary" size="small" style={{ marginLeft: 8 }}>
                      {t('预设同时填入三段 JSON 与履约链接默认值（link / quantity / 20 / 不限期）。')}
                    </Text>
                  </div>
                  <div>
                    <div style={labelStyleLocal}>{t('组单预览小工具')}</div>
                    {renderBuffPreview(row)}
                  </div>
                </div>
              )}
              <Space align="center">
                <Switch checked={row.enabled} onChange={(v) => updateRow(row._key, { enabled: v })} />
                <span>{t('启用')}</span>
                {row.changed && <Tag color="amber">{t('待保存')}</Tag>}
                <Popconfirm title={t('解除货源绑定？对应的同名同价规格也会停用。')} onConfirm={() => remove(row)}>
                  <Button theme="borderless" type="danger" size="small">{t('解除绑定')}</Button>
                </Popconfirm>
              </Space>
            </div>
          );
        })}
    {picker && <SourcePicker values={values} patch={patch} close={() => setPicker(false)} />}
  </div>;
}
