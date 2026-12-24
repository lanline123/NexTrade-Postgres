import { readMatrix, specAttributes } from './skuMatrix';
import { useEffect, useState } from 'react';
import { Button, Input, InputNumber, Modal, Popconfirm, RadioGroup, Select, Space, Switch, Table, Tag, TextArea, Toast, Typography } from '@douyinfe/semi-ui';
import FulfillmentTemplates, { templateSettings, timings, useTemplates } from './FulfillmentTemplates';
import { apiGet } from '../api';
import { useI18n } from '../i18n';
import { bindingFromApi, enabledSkus, newSku, summary, type Fields, type UpstreamBindingRow, type UpstreamPickerProduct } from './productEditorModel';

const { Text } = Typography;
interface Props {
  values: Fields;
  patch: (changes: Fields) => void;
}

function SourcePicker({ values, patch, close }: Props & { close: () => void }) {
  const { t } = useI18n();
  const [scope, setScope] = useState(values.supplyTarget ? 'sku' : 'product');
  const [skuKey, setSkuKey] = useState<string>(values.supplyTarget || '');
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

  return <Modal title={t('链接上游货源')} visible width="min(820px, 96vw)" onCancel={close}
    onOk={add} okText={t('添加所选') + ' (' + selected.length + ')'}
    okButtonProps={{ disabled: !selected.length || (scope === 'sku' && !skuKey) }}>
    <div className="pe-picker">
      <RadioGroup value={scope} onChange={event => { setScope(event.target.value); setSelected([]); }}
        options={[
          { value: 'product', label: t('商品默认货源') },
          { value: 'sku', label: t('绑定已有规格'), disabled: !options.length },
          { value: 'auto', label: t('按货源新建规格'), disabled: values.matrix?.length > 1 },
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
              onClick={() => setSelected(checked ? selected.filter(s => s.id !== r.id) : [...selected, r])}>
              {t(blocked ? '不可用' : checked ? '已选择' : '选择')}</Button>;
          } },
        ]} />
      {!!selected.length && <Space wrap>{selected.map(item =>
        <Tag key={item.id} closable onClose={() => setSelected(selected.filter(s => s.id !== item.id))}>
          {item.nameZh || item.name}</Tag>)}</Space>}
    </div>
  </Modal>;
}


let serial = 0;
type Binding = UpstreamBindingRow;

function settings(row: Binding) {
  const { fulfillmentType, fulfillmentMode, formSchemaText, submitTemplateText, resultMappingText,
    quotaField, quotaPerUnit, linkValidDays } = row;
  return { fulfillmentType, fulfillmentMode, formSchemaText, submitTemplateText, resultMappingText,
    quotaField, quotaPerUnit, linkValidDays };
}

function withStock(values: Fields, changes: Fields) {
  const available = (key?: string) => (changes.bindings as Binding[]).filter(b => b.enabled && !b.removed && b.skuKey === key);
  const stock = (rows: Binding[]) => Math.max(0, ...rows.map(b => Number(b.upstreamStock || 0)));
  const defaults = available();
  const skuRows = (changes.skuRows || values.skuRows).map((sku: Fields) => {
    const rows = available(sku.key);
    const sources = rows.length ? rows : defaults;
    return sources.length ? { ...sku, skuStock: stock(sources) } : sku;
  });
  return { ...changes, skuRows, ...(defaults.length ? { productStock: stock(defaults) } : {}) };
}

export default function ProductSupply({ values, patch }: Props) {
  const { t } = useI18n();
  const templates = useTemplates();
  const [manage, setManage] = useState(false);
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
      if (live) setGroups(result.filter(g => Number(g.isUse) === 1));
    };
    load().catch(e => { if (live) setError(e.message); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [card, version]);

  const apply = (bindings: Binding[], other: Fields = {}) => patch(withStock(values, { bindings, ...other }));
  const configure = (edits: Partial<Binding>) => apply(all.map(b =>
    b.skuKey === key && !b.removed ? { ...b, ...edits, changed: true, replaceSettings: true } : b));
  const addLocal = (id: number, migrate = false) => {
    const group = groups.find(g => Number(g.groupId) === id);
    if (!group || rows.some(b => b.localGroupId === id)) return;
    const name = group.groupName;
    const row: Binding = {
      ...bindingFromApi({ localGroupId: id, upstreamName: name, displayName: target?.skuValue || name,
        salePrice: target?.skuPrice ?? summary(values).price, skuId: target?.skuId, scope: key ? 'sku' : 'product',
        sort: (rows[rows.length - 1]?.sort || 0) + 1, upstreamStock: group.unusedCount ?? group.stock }, 0),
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

  return <div className="pe-supply">
    <div className="pe-between">
      <strong>{t('货源与交付')}</strong>
      <Button theme="borderless" onClick={() => setManage(true)}>{t('管理填单模板')}</Button>
    </div>
    {multi && <div className="pe-targets">
      {[{ key: '', skuValue: t('商品默认') }, ...targets].map((r, i) =>
        <Button key={r.key} theme={(key || '') === r.key ? 'solid' : 'light'}
          onClick={() => patch({ supplyTarget: r.key })}>
          {r.skuValue || t('规格') + ' ' + i} · {all.filter(b => !b.removed && b.enabled && (b.skuKey || '') === r.key).length}
        </Button>)}
    </div>}
    <div className="pe-muted">{t('按排列顺序供货。单个来源库存不足时依次尝试下一个，不拆分。未指定来源的规格使用商品默认设置。')}</div>
    {legacy > 0 && <div className="pe-between">
      <span>{t('原卡券组')} · {groups.find(g => g.groupId === legacy)?.groupName || '#' + legacy}</span>
      {key && !target?.cardGroupId
        ? <Button onClick={() => patch({ supplyTarget: '' })}>{t('前往商品默认设置转换')}</Button>
        : <Button disabled={!groups.some(g => g.groupId === legacy)} onClick={() => addLocal(legacy, true)}>{t('加入货源列表并配置备用')}</Button>}
    </div>}
    <Space wrap>
      {card && <Select filter loading={loading} placeholder={t('+ 添加本地卡密组')} style={{ width: 220 }}
        key={rows.length + '-' + key} disabled={buff || !!legacy}
        optionList={groups.map(g => ({ label: g.groupName, value: g.groupId, disabled: rows.some(b => b.localGroupId === g.groupId) }))}
        onSelect={v => addLocal(Number(v))} />}
      <Button disabled={!!legacy} onClick={() => setPicker(true)}>{t('+ 链接上游货源')}</Button>
      {card && <Button theme="borderless" onClick={() => setVersion(n => n + 1)}>{t('刷新卡券组')}</Button>}
    </Space>
    {error && <span className="pe-error">{error}</span>}
    {rows.map((row, i) => <div key={row._key} className="pe-route">
      <span>{i + 1}</span>
      <Tag color={row.localGroupId ? 'green' : 'blue'}>{t(row.localGroupId ? '本地卡密' : '上游货源')}</Tag>
      <div><strong>{row.upstreamName || row.displayName}</strong>
        <div className="pe-muted">{t('库存')} {row.upstreamStock ?? t('保存后同步')}
          {!row.localGroupId && ' · ' + (row.costPriceUsdt ?? '—') + ' USDT'}</div></div>
      <Switch size="small" checked={row.enabled} onChange={enabled => apply(all.map(b => b === row ? { ...b, enabled, changed: true } : b))} />
      <Space spacing={0}>
        <Button size="small" theme="borderless" disabled={i === 0} onClick={() => move(i, -1)}>{t('上移')}</Button>
        <Button size="small" theme="borderless" disabled={i === rows.length - 1} onClick={() => move(i, 1)}>{t('下移')}</Button>
        <Popconfirm title={t('解除该来源？规格将保留。')} onConfirm={() => apply(row.id ?
          all.map(b => b === row ? { ...b, changed: true, removed: true } : b) : all.filter(b => b !== row))}>
          <Button size="small" type="danger" theme="borderless">{t('移除')}</Button>
        </Popconfirm>
      </Space>
    </div>)}
    {head && <>
      <Space wrap>
        <strong>{t('交付方式')}</strong>
        <Select style={{ width: 245 }} filter value={buff ? schema.templateId || -1 : 0}
          optionList={[
            { label: t('自动发卡'), value: 0 },
            ...(buff && !templates.rows.some(r => r.id === schema.templateId && r.id) ?
              [{ label: schema.templateName || t('原自定义填单'), value: schema.templateId || -1, disabled: true }] : []),
            ...templates.rows.map(r => ({ value: r.id!, label: r.name + ' · ' + t(timings[r.timing]), disabled: rows.some(b => b.localGroupId) })),
          ]}
          onChange={id => {
            const template = templates.rows.find(row => row.id === id);
            configure(template ? templateSettings(template) : { fulfillmentType: 'stock', fulfillmentMode: 'immediate', formSchemaText: '' });
          }} />
        {buff && <>{t('每件额度')}<InputNumber min={1} precision={0} value={head.quotaPerUnit}
          onChange={v => configure({ quotaPerUnit: Number(v) })} /></>}
      </Space>
      {buff && <div className="pe-muted">
        {t(timings[schema.timing as keyof typeof timings] || (head.fulfillmentMode === 'link' ? '付款后填写' : '付款前填写'))}
        {' · '}{schema.fields?.map((field: Fields) => field.label).join(' / ')}
        {schema.fixedQuantity && ' · ' + t('额度自动填写')}
      </div>}
      {buff && !schema.fixedQuantity && <details>
        <summary>{t('原自定义配置')}</summary>
        {(['formSchemaText', 'submitTemplateText', 'resultMappingText'] as const).map(k =>
          <label key={k}>{k}<TextArea rows={4} value={head[k]} onChange={value => configure({ [k]: value })} /></label>)}
      </details>}
      {templates.error && <div className="pe-error">{templates.error} <Button onClick={templates.reload}>{t('重试')}</Button></div>}
    </>}
    {picker && <SourcePicker values={{ ...values, supplyTarget: key }} patch={patch} close={() => setPicker(false)} />}
    {manage && <Modal visible width="min(760px,96vw)" onCancel={() => setManage(false)} footer={null}>
      <FulfillmentTemplates onSaved={templates.reload} />
    </Modal>}
  </div>;
}
