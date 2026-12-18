import { useCallback, useEffect, useState } from 'react';
import { Button, Checkbox, DatePicker, Input, InputNumber, Modal, Popconfirm, Radio, RadioGroup, Select, Space, Switch, Table, Tag, TextArea, Toast, Typography } from '@douyinfe/semi-ui';

const { Text } = Typography;
import { apiGet, apiPost, isDemo } from '../api';
import { descHtmlToEditorHtml, editorHtmlToDescHtml } from '../utils/descHtml';
import { useI18n } from '../i18n';
import FormDrawer from '../framework/FormDrawer';
import ImageUploader from './ImageUploader';
import RichTextEditor from './RichTextEditor';
import ProductPicker from './ProductPicker';
import BarcodeScanButton from './BarcodeScanner';
import ProductVideoField from './ProductVideoField';
import DeliveryFilesField from './DeliveryFilesField';
import ProductTypeSelector from './ProductTypeSelector';
import { DeliveryContent, paidBlocks, prepareProductType, ProductSourceSelect, ReservationTimes } from './ProductTypeFields';

interface Option {
  id: number;
  name: string;
}

interface ProductFormDrawerProps {
  visible: boolean;
  productId?: number;
  categories: Option[];
  brands: Option[];
  onCancel: () => void;
  onSaved: () => void;
}

interface ShippingTpl {
  shippingTplId: number;
  shippingTplName: string;
}

/** 询价标志归一：后端 JSON 与表单值可能是 boolean 或 0/1 数字。 */
const isInquiryOn = (value: any) => value === true || Number(value) === 1;

const emptyValues: Record<string, any> = {
  productType: 1,
  productName: '',
  productSn: '',
  productTsn: '',
  categoryId: undefined,
  brandId: undefined,
  productPrice: 0,
  marketPrice: 0,
  costPrice: 0,
  productStock: 0,
  productStatus: 1,
  productBrief: '',
  productVideo: '',
  productDesc: '',
  remark: '',
  keywords: '',
  productWeight: 0,
  saleMode: 0,
  isInquiry: 0,
  limitNumber: 0,
  minBuyCount: 0,
  saleChannel: 0,
  isWeighing: 0,
  weighUnitGrams: 500,
  shippingTplId: undefined,
  freeShipping: true,
  isLogistics: true,
  isShopPickup: false,
  noShipping: false,
  isBest: false,
  isNew: false,
  isHot: false,
  virtualSales: 0,
  seoIdentification: '',
  seoTitle: '',
  seoDescription: '',
  isSupportReturn: true,
  isSupportCod: true,
  gallery: [],
  skuType: 1,
  skuRows: [],
};

const types = (...ids: number[]) => (_mode: string, values: Record<string, any>) => ids.includes(Number(values.productType));

function CardGroupField({ formApi, values }: { formApi: any; values: Record<string, any> }) {
  const { t } = useI18n();
  const [groups, setGroups] = useState<Option[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    const load = async () => {
      const options: Option[] = [];
      let offset = 0;
      for (let page = 1; alive; page++) {
        const result = await apiGet<{ records: { groupId: number; groupName: string; isUse: number }[]; total: number }>(
          '/product/eCardGroup/list', { page, size: 100 },
        );
        const rows = result.records || [];
        for (const row of rows) {
          if (Number(row.isUse) === 1) options.push({ id: row.groupId, name: row.groupName });
        }
        offset += rows.length;
        if (!rows.length || offset >= result.total || !result.total) break;
      }
      if (alive) setGroups(options);
    };
    load().catch(err => { if (alive) setError(err.message || t('加载失败')); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [reload, t]);
  const upstream = values.cardGroupId === 0;
  return <Space vertical align="start">
    <Space>
      <Select filter loading={loading} style={{ width: 320 }} placeholder={t('请选择电子卡券分组')}
        className="product-card-group" aria-label={t('电子卡券分组')}
        value={values.cardGroupId}
        optionList={[...groups.map(g => ({ value: g.id, label: g.name })),
          { value: 0, label: t(Number(values.skuType) === 2 ? '使用上游货源或规格独立分组' : '使用上游货源') }]}
        onSelect={id => formApi.setValue('cardGroupId', Number(id))} />
      <Button type="tertiary" disabled={loading} onClick={() => setReload(n => n + 1)}>{t('刷新')}</Button>
    </Space>
    {error && <Text type="danger">{error}</Text>}
    {!loading && !error && !groups.length && !upstream && <Text type="warning">{t('暂无可用分组，请先在电子卡券管理中创建并启用分组，再刷新。')}</Text>}
    <Text type="tertiary" size="small">{upstream
      ? t('未绑定货源的商品无法自动发卡，请在绑定完成后再上架。')
      : t('库存按分组内未使用的卡券数量计算，无需物流配送。')}</Text>
  </Space>;
}

function SkuEditor({ formApi, values }: { formApi: any; values: Record<string, any> }) {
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
          records.map((g: any) => ({ groupId: Number(g.groupId), groupName: g.groupName || '' })),
        );
      })
      .catch(() => undefined);
  }, [isCard]);
  const rows: Array<Record<string, any>> = values.skuRows || [];

  const setRows = (next: Array<Record<string, any>>) => formApi?.setValue('skuRows', next);

  const updateRow = (index: number, key: string, value: any) => {
    const next = rows.map((row, i) => (i === index ? { ...row, [key]: value } : row));
    setRows(next);
  };

  const addRow = () => {
    setRows([
      ...rows,
      { skuValue: '', skuSn: '', skuPrice: 0, marketPrice: 0, costPrice: 0, skuStock: 0, isInquiry: 0, isDefault: 0, cardGroupId: 0 },
    ]);
  };

  /** 默认规格单选语义：选中一行时其余行清零（后端保存时再互斥兜底）。 */
  const setDefaultRow = (index: number) => {
    setRows(rows.map((row, i) => ({ ...row, isDefault: i === index ? 1 : 0 })));
  };

  return (
    <div className="product-sku-editor">
      <RadioGroup
        value={skuType}
        onChange={(value) => {
          const next = Number(value.target.value);
          formApi?.setValue('skuType', next);
          if (next === 2 && !rows.length) addRow();
        }}
        options={[
          { label: t('单规格'), value: 1 },
          { label: t('多规格'), value: 2 },
        ]}
      />
      {skuType === 2 && (
        <div className="product-sku-table">
          <div className={`product-sku-row product-sku-head${isCard ? ' product-sku-row--card' : ''}`}>
            <span>{t('规格值')}</span>
            <span>{t('SKU编码')}</span>
            <span>{t('售价')}</span>
            <span>{t('市场价')}</span>
            <span>{t('成本价')}</span>
            <span>{t(booking ? '预约库存' : '库存')}</span>
            {isCard && <span>{t('卡券组')}</span>}
            <span>{t('询价')}</span>
            <span>{t('默认')}</span>
            <span />
          </div>
          {rows.map((row, index) => (
            <div className={`product-sku-row${isCard ? ' product-sku-row--card' : ''}`} key={index}>
              <Input
                value={row.skuValue || ''}
                placeholder={t('如 红色 / 大号')}
                onChange={(value) => updateRow(index, 'skuValue', value)}
              />
              <Input
                value={row.skuSn || ''}
                placeholder={t('SKU编码')}
                onChange={(value) => updateRow(index, 'skuSn', value)}
              />
              <InputNumber
                value={row.skuPrice}
                min={0}
                precision={2}
                disabled={isInquiryOn(row.isInquiry)}
                onChange={(value) => updateRow(index, 'skuPrice', value)}
              />
              <InputNumber
                value={row.marketPrice}
                min={0}
                precision={2}
                disabled={isInquiryOn(row.isInquiry)}
                onChange={(value) => updateRow(index, 'marketPrice', value)}
              />
              <InputNumber
                value={row.costPrice}
                min={0}
                precision={2}
                onChange={(value) => updateRow(index, 'costPrice', value)}
              />
              <InputNumber
                value={row.skuStock}
                disabled={booking || isCard}
                min={0}
                precision={0}
                onChange={(value) => updateRow(index, 'skuStock', value)}
              />
              {isCard && (
                <Select
                  value={row.cardGroupId ? Number(row.cardGroupId) : undefined}
                  placeholder={t('回落商品级')}
                  style={{ width: '100%' }}
                  optionList={cardGroups.map((g) => ({ label: g.groupName, value: g.groupId }))}
                  onChange={(value) => updateRow(index, 'cardGroupId', value ? Number(value) : 0)}
                />
              )}
              <Switch
                checked={isInquiryOn(row.isInquiry)}
                onChange={(checked) => updateRow(index, 'isInquiry', checked ? 1 : 0)}
              />
              <Radio checked={Number(row.isDefault || 0) === 1} onChange={() => setDefaultRow(index)} />
              <Button
                theme="borderless"
                type="danger"
                size="small"
                onClick={() => setRows(rows.filter((_, i) => i !== index))}
              >
                {t('删除')}
              </Button>
            </div>
          ))}
          <Button theme="light" onClick={addRow}>
            {t('+ 添加规格')}
          </Button>
        </div>
      )}
    </div>
  );
}

function RecommendField({ formApi, values }: { formApi: any; values: Record<string, any> }) {
  const { t } = useI18n();
  const fields = ['isBest', 'isNew', 'isHot'];
  const [checked, setChecked] = useState<Record<string, boolean>>(() => ({
    isBest: Boolean(values.isBest),
    isNew: Boolean(values.isNew),
    isHot: Boolean(values.isHot),
  }));

  useEffect(() => {
    setChecked({
      isBest: Boolean(values.isBest),
      isNew: Boolean(values.isNew),
      isHot: Boolean(values.isHot),
    });
  }, [values.isBest, values.isNew, values.isHot]);

  const labels: Record<string, string> = {
    isBest: '精品',
    isNew: '新品',
    isHot: '热销',
  };

  return (
    <div className="product-recommend-field">
      {fields.map((field) => (
        <Checkbox
          key={field}
          checked={checked[field]}
          onChange={(event) => {
            const next = Boolean(event.target.checked);
            setChecked((current) => ({ ...current, [field]: next }));
            formApi?.setValue(field, next);
          }}
        >
          {t(labels[field])}
        </Checkbox>
      ))}
    </div>
  );
}

/* ================= 虚拟货源规格（Shop Bot 上游货源，我方新增） =================
 * 仅虚拟(2)/卡密(3)商品显示；绑定走 /product/upstream/binding/* 独立端点保存
 * （每行独立保存按钮，不并入商品主表单提交，对齐 deliveryFiles/saleStatus 侧端点模式）。
 * 履约类型：stock 即时库存型 / buff 填单服务型；buff 带表单/组单/结果三段 JSON 配置，
 * 以及履约链接模式四项（fulfillmentMode/quotaField/quotaPerUnit/linkValidDays，方案 3.4）。 */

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

interface UpstreamBindingRow {
  _key: string;
  id?: number;
  skuId?: number;
  /** 绑定层级（2026-12-09 双层改造）：product 商品级 / sku SKU 级。 */
  scope: string;
  upstreamProductRef: string;
  upstreamName?: string;
  displayName: string;
  salePrice: number;
  costPriceUsdt?: number | string;
  upstreamStock?: number;
  sort: number;
  enabled: boolean;
  fulfillmentType: string; // 'stock' | 'buff'
  formSchemaText: string;
  submitTemplateText: string;
  resultMappingText: string;
  fulfillmentMode: string; // 'immediate' | 'link'
  quotaField: string;
  quotaPerUnit: number;
  linkValidDays: number;
}

interface UpstreamPickerProduct {
  id: number;
  sourceId?: number;
  upstreamProductId?: string | number;
  name?: string;
  nameZh?: string;
  priceUsdt?: number | string;
  stock?: number;
  status?: string;
}

function jsonToText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return '';
  }
}

function bindingFromApi(item: any, index: number): UpstreamBindingRow {
  return {
    _key: item.id ? `b-${item.id}` : `b-new-${index}-${item.upstreamProductRef || ''}`,
    id: item.id || undefined,
    skuId: item.skuId || undefined,
    scope: item.scope || (item.skuId ? 'sku' : 'product'),
    upstreamProductRef: item.upstreamProductRef !== undefined && item.upstreamProductRef !== null ? String(item.upstreamProductRef) : '',
    upstreamName: item.upstreamName || '',
    displayName: item.displayName || '',
    salePrice: Number(item.salePrice || 0),
    costPriceUsdt: item.costPriceUsdt,
    upstreamStock: item.upstreamStock,
    sort: Number(item.sort || 0),
    enabled: item.enabled !== false,
    fulfillmentType: item.fulfillmentType || 'stock',
    formSchemaText: jsonToText(item.formSchema),
    submitTemplateText: jsonToText(item.submitTemplate),
    resultMappingText: jsonToText(item.resultMapping),
    // 履约链接模式四项（GET bindings 回显；缺失时用立即提交/quantity/1/不限兜底）
    fulfillmentMode: item.fulfillmentMode || 'immediate',
    quotaField: item.quotaField || 'quantity',
    quotaPerUnit: item.quotaPerUnit !== undefined && item.quotaPerUnit !== null ? Number(item.quotaPerUnit) : 1,
    linkValidDays: item.linkValidDays !== undefined && item.linkValidDays !== null ? Number(item.linkValidDays) : 0,
  };
}

function UpstreamBindingsField({ productId }: { productId?: number }) {
  const { t } = useI18n();
  const [rows, setRows] = useState<UpstreamBindingRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  /** 组单预览样例值：binding _key -> 样例行数组（每行 fieldKey -> 值）。 */
  const [samples, setSamples] = useState<Record<string, Array<Record<string, string>>>>({});
  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerRows, setPickerRows] = useState<UpstreamPickerProduct[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerSelected, setPickerSelected] = useState<number[]>([]);
  const [pickerAdding, setPickerAdding] = useState(false);
  /** 新建绑定的层级（2026-12-09 双层改造）：auto 自动建规格 / sku 挂已有 SKU / product 商品级。 */
  const [pickerScope, setPickerScope] = useState<'auto' | 'sku' | 'product'>('auto');
  const [pickerSkuId, setPickerSkuId] = useState<number | undefined>(undefined);
  const [skuOptions, setSkuOptions] = useState<Array<{ label: string; value: number }>>([]);

  useEffect(() => {
    if (!productId) return;
    apiGet<Record<string, any>>('/product/product/detail', { id: productId })
      .then((detail) => {
        const list = Array.isArray(detail?.productList) ? detail.productList : [];
        setSkuOptions(
          list.map((sku: any) => ({
            label: sku.skuValue || `SKU #${sku.skuId}`,
            value: Number(sku.skuId),
          })),
        );
      })
      .catch(() => undefined);
  }, [productId]);

  const load = useCallback(async () => {
    if (!productId) return;
    setLoading(true);
    try {
      const data = await apiGet<any[]>('/product/upstream/bindings', { productId });
      setRows((Array.isArray(data) ? data : []).map(bindingFromApi));
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!productId) {
    return (
      <Text type="tertiary" size="small">
        {t('保存商品后可绑定上游货源规格。')}
      </Text>
    );
  }

  const updateRow = (key: string, patch: Partial<UpstreamBindingRow>) =>
    setRows((cur) => cur.map((row) => (row._key === key ? { ...row, ...patch } : row)));

  const applyBuffPreset = (key: string) =>
    updateRow(key, {
      formSchemaText: JSON.stringify(BUFF_PRESET_FORM_SCHEMA, null, 2),
      submitTemplateText: JSON.stringify(BUFF_PRESET_SUBMIT_TEMPLATE, null, 2),
      resultMappingText: JSON.stringify(BUFF_PRESET_RESULT_MAPPING, null, 2),
      ...BUFF_PRESET_LINK_DEFAULTS,
    });

  const parseJsonField = (text: string, label: string): any => {
    if (!text.trim()) return undefined;
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(t('{label} 不是合法 JSON', { label }));
    }
  };

  const saveRow = async (row: UpstreamBindingRow) => {
    setSavingKey(row._key);
    try {
      const payload: Record<string, any> = {
        productId,
        upstreamProductRef: Number(row.upstreamProductRef) || 0,
        displayName: row.displayName,
        salePrice: Number(row.salePrice) || 0,
        sort: Number(row.sort) || 0,
        enabled: row.enabled,
        fulfillmentType: row.fulfillmentType,
        // 履约链接模式四项随 binding/save 一并提交（方案 3.4；stock 行也带默认值，后端可忽略）
        fulfillmentMode: row.fulfillmentMode || 'immediate',
        quotaField: row.quotaField || 'quantity',
        quotaPerUnit: Number(row.quotaPerUnit) || 0,
        linkValidDays: Number(row.linkValidDays) || 0,
      };
      if (row.id) payload.id = row.id;
      if (row.skuId) payload.skuId = row.skuId;
      // 层级随行回带（更新时后端以库中绑定为准，层级不可迁移）
      payload.scope = row.scope || (row.skuId ? 'sku' : 'product');
      if (row.fulfillmentType === 'buff') {
        payload.formSchema = parseJsonField(row.formSchemaText, 'formSchema');
        payload.submitTemplate = parseJsonField(row.submitTemplateText, 'submitTemplate');
        payload.resultMapping = parseJsonField(row.resultMappingText, 'resultMapping');
      }
      await apiPost('/product/upstream/binding/save', payload);
      Toast.success({ content: t('货源规格已保存') });
      await load();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存货源规格失败') });
    } finally {
      setSavingKey(null);
    }
  };

  const removeRow = async (row: UpstreamBindingRow) => {
    if (!row.id) {
      setRows((cur) => cur.filter((r) => r._key !== row._key));
      return;
    }
    try {
      await apiPost('/product/upstream/binding/del', { id: row.id });
      Toast.success({ content: t('绑定已删除') });
      await load();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('删除绑定失败') });
    }
  };

  const openPicker = async () => {
    setPickerVisible(true);
    setPickerSelected([]);
    setPickerLoading(true);
    try {
      // 货源表全量简表选择：单页拉大页量（pageSize=200）。
      const data = await apiGet<any>('/product/upstream/products', { page: 1, pageSize: 200 });
      const list = data?.list || data?.records || (Array.isArray(data) ? data : []);
      setPickerRows(list);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('加载货源表失败') });
      setPickerRows([]);
    } finally {
      setPickerLoading(false);
    }
  };

  const addFromPicker = async () => {
    const chosen = pickerRows.filter((item) => pickerSelected.includes(item.id));
    if (!chosen.length) {
      Toast.warning(t('请先勾选货源商品'));
      return;
    }
    if (pickerScope === 'sku' && !pickerSkuId) {
      Toast.warning(t('挂已有 SKU 时请先选择目标 SKU'));
      return;
    }
    if (pickerScope !== 'auto' && chosen.length > 1) {
      Toast.warning(t('商品级/挂已有 SKU 的绑定一次只能添加一个货源商品'));
      return;
    }
    setPickerAdding(true);
    try {
      let sortBase = rows.reduce((max, r) => Math.max(max, Number(r.sort) || 0), 0);
      for (const item of chosen) {
        sortBase += 1;
        await apiPost('/product/upstream/binding/save', {
          productId,
          // 层级（2026-12-09 双层改造）：auto 不传 = 后端旧行为自动建规格；
          // product = 商品级（不建 SKU）；sku = 挂所选已有 SKU。
          ...(pickerScope === 'product'
            ? { scope: 'product' }
            : pickerScope === 'sku'
              ? { scope: 'sku', skuId: pickerSkuId }
              : {}),
          upstreamProductRef: String(item.id),
          displayName: item.nameZh || item.name || '',
          salePrice: 0,
          sort: sortBase,
          enabled: true,
          fulfillmentType: 'stock',
          fulfillmentMode: 'immediate',
          quotaField: 'quantity',
          quotaPerUnit: 1,
          linkValidDays: 0,
        });
      }
      Toast.success({ content: t('已添加 {count} 个货源规格，请逐行定价后保存', { count: chosen.length }) });
      setPickerVisible(false);
      await load();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('添加货源规格失败') });
    } finally {
      setPickerAdding(false);
    }
  };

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

  return (
    <div style={{ display: 'grid', gap: 12, width: 640, maxWidth: '100%' }}>
      <Text type="tertiary" size="small">
        {t('绑定上游货源作为规格选项（可绑多个），每规格手动定价；绑定独立保存，不随商品主表单提交。成本仅提供 USDT 原值参考（抽屉内无汇率字段，不做折算）。层级：商品级 = 整品默认绑定（不建规格 SKU，同商品至多一条启用）；SKU 级 = 只对单个规格生效、优先于商品级。注意：已挂卡券组的规格/商品与上游绑定二选一，同层同开会在保存时被拦截。')}
      </Text>
      {loading ? (
        <Text type="tertiary" size="small">
          {t('加载中…')}
        </Text>
      ) : rows.length === 0 ? (
        <Text type="tertiary" size="small">
          {t('暂未绑定货源规格。')}
        </Text>
      ) : (
        rows.map((row) => {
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
                {row.scope === 'sku' && row.skuId ? (
                  <Text type="tertiary" size="small">
                    SKU #{row.skuId}
                  </Text>
                ) : null}
                <Text type="tertiary" size="small">
                  {t('成本参考')}：{row.costPriceUsdt !== undefined && row.costPriceUsdt !== null ? `${row.costPriceUsdt} USDT` : '-'}
                  {row.upstreamStock !== undefined ? ` · ${t('上游库存')}：${row.upstreamStock}` : ''}
                </Text>
              </Space>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px 80px 130px', gap: 10 }}>
                <div>
                  <div style={labelStyleLocal}>{t('规格显示名')}</div>
                  <Input value={row.displayName} onChange={(v) => updateRow(row._key, { displayName: v })} />
                </div>
                <div>
                  <div style={labelStyleLocal}>{t('售价')}</div>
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
                  <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr 110px 110px', gap: 10 }}>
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
                        precision={0}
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
                <Button type="primary" size="small" loading={savingKey === row._key} onClick={() => void saveRow(row)}>
                  {t('保存此规格')}
                </Button>
                <Popconfirm title={t('确定删除该货源绑定？')} onConfirm={() => void removeRow(row)}>
                  <Button theme="borderless" type="danger" size="small">
                    {t('删除')}
                  </Button>
                </Popconfirm>
              </Space>
            </div>
          );
        })
      )}
      <div>
        <Button theme="light" onClick={() => void openPicker()}>
          {t('从货源表添加')}
        </Button>
      </div>

      <Modal
        title={t('从货源表添加规格')}
        visible={pickerVisible}
        onCancel={() => setPickerVisible(false)}
        onOk={() => void addFromPicker()}
        okText={t('添加所选')}
        confirmLoading={pickerAdding}
        width={760}
      >
        <div style={{ marginBottom: 10, display: 'grid', gap: 8 }}>
          <RadioGroup
            value={pickerScope}
            onChange={(event) => setPickerScope(event.target.value)}
            options={[
              { label: t('自动新建规格（SKU 级）'), value: 'auto' },
              { label: t('挂已有 SKU'), value: 'sku' },
              { label: t('商品级绑定'), value: 'product' },
            ]}
          />
          {pickerScope === 'sku' && (
            <Select
              value={pickerSkuId}
              placeholder={t('选择目标 SKU')}
              style={{ width: 320 }}
              optionList={skuOptions}
              onChange={(value) => setPickerSkuId(value ? Number(value) : undefined)}
            />
          )}
          <Text type="tertiary" size="small">
            {pickerScope === 'product'
              ? t('商品级绑定：整品默认，不建规格 SKU；同商品至多一条启用中的商品级绑定，其售价应与商品售价保持一致。')
              : pickerScope === 'sku'
                ? t('挂已有 SKU：绑定只对所选规格生效，不新建 SKU、不改写该规格的价格与名称；同一规格至多一条启用绑定。')
                : t('自动新建规格：为每个所选货源新建一个规格 SKU 挂靠（原有行为）。')}
          </Text>
        </div>
        <Table
          dataSource={pickerRows}
          rowKey="id"
          loading={pickerLoading}
          pagination={{ pageSize: 10 }}
          rowSelection={{
            selectedRowKeys: pickerSelected,
            onChange: (keys: any) => setPickerSelected((keys || []).map((k: any) => Number(k))),
          }}
          columns={[
            { title: t('上游ID'), dataIndex: 'upstreamProductId', width: 100, render: (v: any) => v ?? '-' },
            {
              title: t('名称'),
              width: 240,
              render: (_: any, r: UpstreamPickerProduct) => r.nameZh || r.name || '-',
            },
            {
              title: t('进货价'),
              dataIndex: 'priceUsdt',
              width: 110,
              render: (v: any) => (v !== undefined && v !== null ? `${v} USDT` : '-'),
            },
            {
              title: t('库存'),
              dataIndex: 'stock',
              width: 80,
              render: (v: number) =>
                Number(v || 0) <= 0 ? (
                  <Text type="danger" strong>
                    0
                  </Text>
                ) : (
                  <span>{v}</span>
                ),
            },
            { title: t('状态'), dataIndex: 'status', width: 100, render: (v: string) => v || '-' },
          ] as any}
        />
      </Modal>
    </div>
  );
}

export default function ProductFormDrawer({
  visible,
  productId,
  categories,
  brands,
  onCancel,
  onSaved,
}: ProductFormDrawerProps) {
  const { t } = useI18n();
  const [initialValues, setInitialValues] = useState<Record<string, any>>(emptyValues);
  const [shippingTpls, setShippingTpls] = useState<ShippingTpl[]>([]);
  const [services, setServices] = useState<Array<{ productServiceId: number; productServiceName: string }>>([]);
  const [loading, setLoading] = useState(false);
  /** 店铺商品分类（对应旧版 BasicInfo 店铺商品分类下拉）。 */
  const [shopCategories, setShopCategories] = useState<Array<{ categoryId: number; categoryName: string }>>([]);
  /** AI 智能消除（对应旧版 AiEraseDialog：图片文字消除） */
  const [aiEraseTarget, setAiEraseTarget] = useState<string[]>([]);
  /** 定时可售/禁售状态（GET/POST /product/product/saleStatus，仅编辑态）。 */
  const [saleState, setSaleState] = useState<{
    loaded: boolean;
    manualSaleStatus: number;
    saleBanTime: string;
    saleRecoverTime: string;
  }>({ loaded: false, manualSaleStatus: 1, saleBanTime: '', saleRecoverTime: '' });

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    if (!productId) {
      setInitialValues(emptyValues);
      return () => {
        alive = false;
      };
    }
    setLoading(true);
    apiGet<Record<string, any>>('/product/product/detail', { id: productId })
      .then((detail) => {
        if (!alive) return;
        const images = (detail.imgList || []).map((item: any) => item.picUrl).filter(Boolean);
        if (!images.length && detail.picUrl) images.push(detail.picUrl);
        setInitialValues({
          ...emptyValues,
          productType: Number(detail.productType || 1),
          virtualSample: detail.virtualSample || '',
          paidContent: paidBlocks(detail.paidContent),
          giftCardGroupsId: detail.giftCardGroupsId || undefined,
          reservationTplId: detail.reservationTplId || undefined,
          reservationTimes: detail.reservationTimes || [],
          cardGroupId: Number(detail.cardGroupId || 0),
          productName: detail.productName || '',
          productSn: detail.productSn || '',
          productTsn: detail.productTsn || '',
          categoryId: detail.categoryId || undefined,
          brandId: detail.brandId || undefined,
          productPrice: Number(detail.productPrice || 0),
          marketPrice: Number(detail.marketPrice || 0),
          costPrice: Number(detail.costPrice || 0),
          productStock: Number(detail.productStock || 0),
          productStatus: Number(detail.productStatus ?? 1),
          productBrief: detail.productBrief || '',
          productVideo: detail.productVideo || '',
          productDesc: descHtmlToEditorHtml(detail.productDesc || ''),
          remark: detail.remark || '',
          keywords: detail.keywords || '',
          productWeight: Number(detail.productWeight || 0),
          saleMode: Number(detail.saleMode || 0),
          isInquiry: Number(detail.isInquiry || 0) === 1,
          limitNumber: Number(detail.limitNumber || 0),
          minBuyCount: Number(detail.minBuyCount || 0),
          saleChannel: Number(detail.saleChannel || 0),
          isWeighing: Number(detail.isWeighing || 0) === 1,
          weighUnitGrams: Number(detail.weighUnitGrams || 500),
          shippingTplId: detail.shippingTplId || undefined,
          freeShipping: Number(detail.freeShipping || 0) === 1,
          isLogistics: Number(detail.isLogistics ?? 1) === 1,
          isShopPickup: Number(detail.isShopPickup || 0) === 1,
          noShipping: Number(detail.noShipping || 0) === 1,
          isBest: Number(detail.isBest || 0) === 1,
          isNew: Number(detail.isNew || 0) === 1,
          isHot: Number(detail.isHot || 0) === 1,
          virtualSales: Number(detail.virtualSales || 0),
          seoIdentification: detail.seoIdentification || '',
          seoTitle: detail.seoTitle || '',
          seoDescription: detail.seoDescription || '',
          isSupportReturn: Number(detail.isSupportReturn ?? 1) === 1,
          isSupportCod: Number(detail.isSupportCod ?? 1) === 1,
          gallery: images,
          skuType: Number(detail.skuType || 1),
          skuRows: (detail.productList || []).map((sku: any) => ({
            skuId: sku.skuId,
            skuValue: sku.skuValue || '',
            skuSn: sku.skuSn || '',
            skuPrice: Number(sku.skuPrice || 0),
            marketPrice: Number(sku.marketPrice || 0),
            costPrice: Number(sku.costPrice || 0),
            skuStock: Number(sku.skuStock || 0),
            isInquiry: Number(sku.isInquiry || 0),
            isDefault: Number(sku.isDefault || 0),
            cardGroupId: Number(sku.cardGroupId || 0),
          })),
          productServiceIds: detail.productServiceIds || [],
          productRelated: detail.productRelated || [],
          productArticleList: detail.productArticleList || [],
          shopCategoryId: detail.shopCategoryId || undefined,
        });
        // 读取当前定时可售状态
        apiGet<any>('/product/product/saleStatus', { productId })
          .then((state) => {
            if (!alive) return;
            const toLocal = (seconds: unknown) => {
              const num = Number(seconds || 0);
              if (!num) return '';
              const date = new Date(num * 1000);
              const pad = (n: number) => String(n).padStart(2, '0');
              return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
            };
            setSaleState({
              loaded: true,
              manualSaleStatus: Number(state?.manualSaleStatus ?? 1),
              saleBanTime: toLocal(state?.saleBanTime),
              saleRecoverTime: toLocal(state?.saleRecoverTime),
            });
          })
          .catch(() => undefined);
      })
      .catch((error) => Toast.error({ content: error.message }))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [visible, productId]);

  useEffect(() => {
    if (!visible) return;
    apiGet<ShippingTpl[]>('/product/product/shippingTplList')
      .then((result) => setShippingTpls(result || []))
      .catch(() => undefined);
    apiGet<any>('/merchant/shopProductCategory/list', { page: 1, size: 100 })
      .then((result) => {
        const records = Array.isArray(result) ? result : result?.records || [];
        setShopCategories(
          records.map((item: any) => ({ categoryId: item.categoryId, categoryName: item.categoryName || item.name || '' })),
        );
      })
      .catch(() => undefined);
    apiGet<{ records?: Array<any> }>('/product/productServices/list', { page: 1, size: 100 })
      .then((result) => {
        const list = Array.isArray(result) ? result : result?.records || [];
        setServices(
          list.map((item: any) => ({
            productServiceId: item.productServiceId,
            productServiceName: item.productServiceName,
          })),
        );
      })
      .catch(() => undefined);
  }, [visible]);

  const submit = async (payload: Record<string, any>) => {
    if (isDemo()) {
      Toast.warning({ content: t('演示模式不支持保存，请登录后操作') });
      return;
    }
    const typeError = prepareProductType(payload);
    if (typeError) {
      document.querySelector('.product-form [data-type-fields]')?.scrollIntoView({ block: 'center' });
      throw new Error(t(typeError));
    }
    if (Number(payload.productType) === 3) {
      if (payload.cardGroupId == null) {
        document.querySelector('.product-form .product-card-group')?.scrollIntoView({ block: 'center' });
        throw new Error(t('请选择电子卡券分组'));
      }
      delete payload.productStock;
    } else {
      delete payload.cardGroupId;
    }
    if (payload.skuType === 2) {
      if (!payload.productList.length) throw new Error(t('请至少添加一个规格'));
      if (payload.productList.some((row: any) => !String(row.skuValue || '').trim())) {
        throw new Error(t('请填写完整的规格值'));
      }
    }
    // 详情 HTML 转回 tigshop 存储格式（desc-pic-item 块 + data-division 分隔），
    // 与加载时的 descHtmlToEditorHtml 互逆，避免编辑器格式污染存储与前台切块。
    if (typeof payload.productDesc === 'string') {
      payload.productDesc = editorHtmlToDescHtml(payload.productDesc);
    }
    await apiPost(productId ? '/product/product/update' : '/product/product/create', payload);
    // 定时可售/禁售走独立 saleStatus 端点（对齐旧版 SaleControl）。
    if (productId && saleState.loaded) {
      const toSeconds = (value: string | number | undefined) => {
        if (value === undefined || value === null || value === '' || Number(value) === 0) return 0;
        const date = new Date(value);
        return Number.isFinite(date.getTime()) ? Math.floor(date.getTime() / 1000) : 0;
      };
      await apiPost('/product/product/saleStatus', {
        productId,
        saleStatus: Number(saleState.manualSaleStatus ?? 1),
        saleBanTime: Number(saleState.manualSaleStatus) === 0 ? toSeconds(saleState.saleBanTime) : 0,
        saleRecoverTime: Number(saleState.manualSaleStatus) === 1 ? toSeconds(saleState.saleRecoverTime) : 0,
      }).catch((error) => {
        Toast.warning({ content: error instanceof Error ? error.message : t('定时可售设置保存失败') });
      });
    }
    Toast.success({ content: productId ? t('商品已更新') : t('商品已创建') });
    onSaved();
    onCancel();
  };

  return (
    <FormDrawer
      visible={visible}
      mode={productId ? 'edit' : 'create'}
      initialValues={initialValues}
      onCancel={onCancel}
      onSubmit={submit}
      saving={loading}
      config={{
        title: '商品',
        addText: '新增商品',
        width: 950,
        labelWidth: 'auto',
        inputWidth: 420,
        createApi: '/product/product/create',
        updateApi: '/product/product/update',
        idField: 'productId',
        sections: [
          {
            key: 'basic',
            title: '基本信息',
            fields: [
              {
                field: 'productType',
                label: t('商品类型'),
                type: 'custom',
                render: ({ formApi, values }) => (
                  <ProductTypeSelector
                    value={Number(values.productType || 1)}
                    disabled={Boolean(productId)}
                    onChange={(next) => {
                      if (next === Number(values.productType)) return;
                      if ([3, 7, 8].includes(next)) formApi.setValue('skuType', 1);
                      if ([7, 8].includes(next)) formApi.setValue('giftCardGroupsId', undefined);
                      formApi.setValue('productType', next);
                    }}
                  />
                ),
              },
              {
                field: 'cardGroupId',
                label: t('电子卡券分组') + ' *',
                type: 'custom',
                visibleWhen: (_, values) => Number(values.productType) === 3,
                render: ({ formApi, values }) => <CardGroupField formApi={formApi} values={values} />,
              },
              {
                field: 'giftCardGroupsId',
                label: t('礼品卡名称') + ' *',
                type: 'custom',
                visibleWhen: types(7, 8),
                render: ctx => <div data-type-fields><ProductSourceSelect key={ctx.values.productType} {...ctx} existingGroup={initialValues.giftCardGroupsId} /></div>,
              },
              {
                field: 'reservationTplId',
                label: t('预约模板') + ' *',
                type: 'custom',
                visibleWhen: types(5, 6),
                render: ctx => <div data-type-fields><ProductSourceSelect {...ctx} /></div>,
              },
              {
                field: 'reservationTimes',
                label: t('预约时间段') + ' *',
                type: 'custom',
                visibleWhen: types(5, 6),
                render: ctx => <ReservationTimes {...ctx} />,
              },
              {
                field: 'productName',
                label: t('商品名称'),
                required: true,
                placeholder: t('请输入商品名称'),
              },
              {
                field: 'categoryId',
                label: t('商品类目'),
                type: 'select',
                required: true,
                placeholder: t('请选择商品类目'),
                options: categories.map((item) => ({ label: item.name, value: item.id })),
              },
              {
                field: 'brandId',
                label: t('商品品牌'),
                type: 'select',
                placeholder: t('请选择商品品牌'),
                options: brands.map((item) => ({ label: item.name, value: item.id })),
              },
              {
                field: 'shopCategoryId',
                label: t('店铺商品分类'),
                type: 'select',
                placeholder: t('请选择店铺商品分类'),
                options: shopCategories.map((item) => ({ label: item.categoryName, value: item.categoryId })),
              },
              { field: 'productSn', label: t('商品编码'), placeholder: t('不填自动生成') },
              {
                field: 'productTsn',
                label: t('商品条码'),
                type: 'custom',
                render: ({ formApi, values }) => (
                  <Space>
                    <Input
                      style={{ width: 240 }}
                      placeholder={t('如 69 开头的 13 位标准码')}
                      value={values.productTsn || ''}
                      onChange={(value) => formApi?.setValue('productTsn', value)}
                      showClear
                    />
                    <BarcodeScanButton
                      onScan={async (code) => {
                        formApi?.setValue('productTsn', code);
                        // 扫到的码若已属于其他商品，提醒防重复建品（不阻塞回填）。
                        try {
                          const hit = await apiGet<any>('/product/product/findByBarcode', { code });
                          if (
                            hit?.matched &&
                            hit.product &&
                            Number(hit.product.productId) !== Number(productId || 0)
                          ) {
                            Toast.warning({
                              content: t('该条码已属于商品「{name}」，请确认是否重复建品', {
                                name: hit.product.productName || '',
                              }),
                            });
                          }
                        } catch {
                          /* 查询失败不阻塞回填 */
                        }
                      }}
                    />
                  </Space>
                ),
              },
              { field: 'productWeight', label: t('商品重量'), type: 'number', visibleWhen: types(1, 7) },
              {
                field: 'productStatus',
                label: t('是否上架'),
                type: 'radio',
                options: [
                  { label: t('上架'), value: 1 },
                  { label: t('下架'), value: 0 },
                ],
              },
              {
                field: 'gallery',
                label: t('商品图片'),
                type: 'custom',
                render: ({ formApi, values }) => (
                  <div>
                    <ImageUploader
                      value={values.gallery || []}
                      onChange={(urls) => formApi?.setValue('gallery', urls)}
                    />
                    {(values.gallery || []).length > 0 && (
                      <Button
                        size="small"
                        style={{ marginTop: 6 }}
                        onClick={() => setAiEraseTarget((values.gallery || []) as string[])}
                      >
                        {t('AI智能消除')}
                      </Button>
                    )}
                    <AiEraseModal
                      visible={aiEraseTarget.length > 0}
                      imgUrls={aiEraseTarget}
                      onCancel={() => setAiEraseTarget([])}
                      onApplied={(originalUrl, resultUrl) => {
                        const next = ((values.gallery || []) as string[]).map((url: string) =>
                          url === originalUrl ? resultUrl : url,
                        );
                        formApi?.setValue('gallery', next);
                        setAiEraseTarget([]);
                      }}
                    />
                  </div>
                ),
              },
              {
                field: 'productVideo',
                label: t('商品视频'),
                type: 'custom',
                render: ({ formApi, values }) => (
                  <ProductVideoField
                    value={values.productVideo || ''}
                    onChange={(url) => formApi?.setValue('productVideo', url)}
                  />
                ),
              },
              { field: 'keywords', label: t('搜索关键词'), placeholder: t('多个关键词用空格分隔') },
              { field: 'productBrief', label: t('商品描述'), type: 'textarea' },
              {
                field: 'seoIdentification',
                label: t('SEO标识'),
                placeholder: t('小写字母、数字与中划线，留空清除'),
                extraText: t('用于 SEO 链接，留空可由批量生成补齐'),
              },
              {
                field: 'seoTitle',
                label: t('SEO标题'),
                placeholder: t('留空时使用商品名称（最多 150 个字符）'),
              },
              {
                field: 'seoDescription',
                label: t('SEO描述'),
                type: 'textarea',
                placeholder: t('留空时使用商品描述（最多 400 个字符）'),
              },
            ],
          },
          {
            key: 'sale',
            title: '销售信息',
            fields: [
              {
                field: 'saleMode',
                visibleWhen: types(1),
                label: t('销售模式'),
                type: 'radio',
                options: [
                  { label: t('现货销售'), value: 0 },
                  { label: t('预售模式'), value: 1 },
                ],
              },
              {
                field: 'saleChannel',
                label: t('销售渠道'),
                type: 'radio',
                options: [
                  { label: t('全渠道'), value: 0 },
                  { label: t('仅线上'), value: 1 },
                  { label: t('仅 POS 线下'), value: 2 },
                ],
              },
              {
                field: 'isInquiry',
                label: t('询价商品'),
                type: 'switch',
                checkedText: t('询价'),
                uncheckedText: t('正常售卖'),
              },
              {
                // 询价开启时禁用填价：框架 number 字段的 disabled 是静态配置，
                // 故走 custom 渲染读实时 values 联动（值仍经 formApi.setValue 进表单状态）。
                field: 'productPrice',
                label: t('销售价'),
                type: 'custom',
                render: ({ formApi, values }) => (
                  <InputNumber
                    value={values.productPrice}
                    min={0}
                    disabled={isInquiryOn(values.isInquiry)}
                    onChange={(value) => formApi?.setValue('productPrice', value)}
                    style={{ width: 420 }}
                  />
                ),
              },
              {
                field: 'marketPrice',
                label: t('市场价'),
                type: 'custom',
                render: ({ formApi, values }) => (
                  <InputNumber
                    value={values.marketPrice}
                    min={0}
                    disabled={isInquiryOn(values.isInquiry)}
                    onChange={(value) => formApi?.setValue('marketPrice', value)}
                    style={{ width: 420 }}
                  />
                ),
              },
              { field: 'costPrice', label: t('成本价'), type: 'number' },
              { field: 'productStock', label: t('库存'), type: 'number', visibleWhen: types(1, 2, 4, 7, 8) },
              { field: 'limitNumber', label: t('限购数量'), type: 'number' },
              { field: 'minBuyCount', label: t('起售量'), type: 'number' },
              {
                field: 'isWeighing',
                visibleWhen: types(1),
                label: t('称重商品'),
                type: 'switch',
                checkedText: t('按重量计价'),
                uncheckedText: t('按件计价'),
              },
              {
                // 称重计价单位：销售价为每该克数的价格（默认 500 = 元/500g）。
                // 未开启称重时禁用，走 custom 渲染读实时 values 联动（同 productPrice 先例）。
                field: 'weighUnitGrams',
                visibleWhen: types(1),
                label: t('称重计价单位'),
                type: 'custom',
                render: ({ formApi, values }) => {
                  const presets = [500, 1000, 250, 100];
                  const current = Number(values.weighUnitGrams || 500);
                  const options = (presets.includes(current) ? presets : [current, ...presets]).map((grams) => ({
                    label:
                      grams === 500
                        ? t('每 500 克（1 斤）')
                        : grams === 1000
                          ? t('每 1000 克（1 公斤）')
                          : `${t('每')} ${grams} ${t('克')}`,
                    value: grams,
                  }));
                  return (
                    <Select
                      value={current}
                      optionList={options}
                      disabled={!isInquiryOn(values.isWeighing)}
                      onChange={(value) => formApi?.setValue('weighUnitGrams', Number(value))}
                      style={{ width: 420 }}
                    />
                  );
                },
              },
              {
                field: 'skuType',
                visibleWhen: (_, values) => ![3, 7, 8].includes(Number(values.productType)) || Number(initialValues.skuType) === 2,
                label: t('规格类型'),
                type: 'custom',
                render: ({ formApi, values }) => <SkuEditor formApi={formApi} values={values} />,
              },
              {
                field: 'saleSchedule',
                label: t('定时可售/禁售'),
                type: 'custom',
                render: () =>
                  productId ? (
                    <div className="product-sale-schedule">
                      <RadioGroup
                        value={saleState.manualSaleStatus}
                        onChange={(event) =>
                          setSaleState((current) => ({ ...current, manualSaleStatus: Number(event.target.value) }))
                        }
                      >
                        <Radio value={1}>{t('可售')}</Radio>
                        <Radio value={0}>{t('禁售')}</Radio>
                      </RadioGroup>
                      {Number(saleState.manualSaleStatus) === 0 && (
                        <div style={{ marginTop: 6 }}>
                          <div style={{ fontSize: 12, color: 'var(--semi-color-text-2)', marginBottom: 4 }}>
                            {t('启用定时禁售')}
                          </div>
                          <DatePicker
                            type="dateTime"
                            format="yyyy-MM-dd HH:mm:ss"
                            style={{ width: 240 }}
                            placeholder={t('禁售开始时间')}
                            value={saleState.saleBanTime || undefined}
                            onChange={(next) =>
                              setSaleState((current) => ({
                                ...current,
                                saleBanTime: next ? String(next) : '',
                              }))
                            }
                          />
                        </div>
                      )}
                      {Number(saleState.manualSaleStatus) === 1 && (
                        <div style={{ marginTop: 6 }}>
                          <div style={{ fontSize: 12, color: 'var(--semi-color-text-2)', marginBottom: 4 }}>
                            {t('启用定时可售')}
                          </div>
                          <DatePicker
                            type="dateTime"
                            format="yyyy-MM-dd HH:mm:ss"
                            style={{ width: 240 }}
                            placeholder={t('恢复可售时间')}
                            value={saleState.saleRecoverTime || undefined}
                            onChange={(next) =>
                              setSaleState((current) => ({
                                ...current,
                                saleRecoverTime: next ? String(next) : '',
                              }))
                            }
                          />
                        </div>
                      )}
                    </div>
                  ) : (
                    <Text type="tertiary" size="small">
                      {t('保存商品后可设置定时可售/禁售。')}
                    </Text>
                  ),
              },
              {
                // 文件型交付（我方新增）：仅虚拟/付费内容商品显示；
                // 附件走独立端点保存，不随主表单提交（对齐 saleStatus 模式）。
                field: 'deliveryFiles',
                visibleWhen: (_, values) => [2, 4].includes(Number(values.productType)),
                label: t('交付附件'),
                type: 'custom',
                render: () => <DeliveryFilesField productId={productId} />,
              },
              {
                // 虚拟货源规格（Shop Bot 上游货源，我方新增）：仅虚拟(2)/卡密(3)显示；
                // 绑定走独立端点逐行保存，不随主表单提交（见 UpstreamBindingsField）。
                field: 'upstreamBindings',
                visibleWhen: (_, values) => Number(values.productType) === 2 ||
                  (Number(values.productType) === 3 && (values.cardGroupId === 0 || !!productId)),
                label: t('虚拟货源规格'),
                type: 'custom',
                render: () => <UpstreamBindingsField productId={productId} />,
              },
            ],
          },
          {
            key: 'logistics',
            title: '物流及配送',
            fields: [
              {
                field: 'shippingTplId',
                visibleWhen: types(1, 7),
                label: t('运费模板'),
                type: 'select',
                options: shippingTpls.map((item) => ({
                  label: item.shippingTplName,
                  value: item.shippingTplId,
                })),
              },
              {
                field: 'freeShipping',
                visibleWhen: types(1, 7),
                label: t('是否包邮'),
                type: 'switch',
                checkedText: t('包邮'),
                uncheckedText: t('自定义运费'),
              },
              {
                field: 'isLogistics',
                visibleWhen: types(1, 7),
                label: t('支持物流'),
                type: 'switch',
                checkedText: t('支持'),
                uncheckedText: t('不支持'),
              },
              {
                field: 'isShopPickup',
                visibleWhen: types(1, 7),
                label: t('支持自提'),
                type: 'switch',
                checkedText: t('支持'),
                uncheckedText: t('不支持'),
              },
              {
                field: 'noShipping',
                visibleWhen: types(1),
                label: t('无需配送'),
                type: 'switch',
                checkedText: t('无需'),
                uncheckedText: t('需要'),
              },
              {
                field: 'isSupportReturn',
                visibleWhen: types(1, 7),
                label: t('支持退货'),
                type: 'switch',
                checkedText: t('支持'),
                uncheckedText: t('不支持'),
              },
              {
                field: 'isSupportCod',
                visibleWhen: types(1, 7),
                label: t('支持货到付款'),
                type: 'switch',
                checkedText: t('支持'),
                uncheckedText: t('不支持'),
              },
            ],
          },
          {
            key: 'detail',
            title: '商品详情',
            fields: [
              {
                field: 'deliveryContent',
                label: t('交付内容'),
                type: 'custom',
                hideLabel: true,
                visibleWhen: types(2, 4),
                render: ctx => <div data-type-fields><DeliveryContent key={ctx.values.productType} {...ctx} /></div>,
              },
              {
                field: 'productDesc',
                label: t('商品详情'),
                hideLabel: true,
                type: 'custom',
                render: ({ formApi, values }) => (
                  <div style={{ width: '100%' }}>
                  {[2, 4].includes(Number(values.productType)) && <Text strong>{t('普通商品详情')}</Text>}
                  <RichTextEditor
                    value={values.productDesc || ''}
                    onChange={(html) => formApi?.setValue('productDesc', html)}
                    height={420}
                  />
                  </div>
                ),
              },
            ],
          },
          {
            key: 'advanced',
            title: '高级信息',
            fields: [
              {
                field: 'isBest',
                label: t('加入推荐'),
                type: 'custom',
                render: ({ formApi, values }) => (
                  <RecommendField formApi={formApi} values={values} />
                ),
              },
              {
                field: 'productServiceIds',
                label: t('服务说明'),
                type: 'checkbox',
                options: services.map((item) => ({
                  label: item.productServiceName,
                  value: item.productServiceId,
                })),
              },
              {
                field: 'virtualSales',
                label: t('显示销量'),
                type: 'number',
                extraText: t('显示销量会随下单而增加，但不是真实销售数据'),
              },
              {
                field: 'productRelated',
                label: t('相关商品'),
                type: 'custom',
                render: ({ formApi, values }) => (
                  <ProductPicker
                    value={values.productRelated || []}
                    onChange={(ids) => formApi?.setValue('productRelated', ids)}
                    max={10}
                  />
                ),
              },
              {
                field: 'productArticleList',
                label: t('关联文章'),
                type: 'select',
                multiple: true,
                optionsApi: '/content/article/list',
                optionsParams: { page: 1, pageSize: 100 },
                optionLabel: 'articleTitle',
                optionValue: 'articleId',
                placeholder: t('最多添加 10 篇文章'),
              },
            ],
          },
        ],
        toPayload: (values) => ({
          productId: productId || undefined,
          ...values,
          picUrl: (values.gallery || [])[0] || '',
          imgList: (values.gallery || []).map((picUrl: string) => ({ picUrl })),
          freeShipping: values.freeShipping ? 1 : 0,
          isLogistics: values.isLogistics ? 1 : 0,
          isShopPickup: values.isShopPickup ? 1 : 0,
          noShipping: values.noShipping ? 1 : 0,
          isBest: values.isBest ? 1 : 0,
          isNew: values.isNew ? 1 : 0,
          isHot: values.isHot ? 1 : 0,
          isSupportReturn: values.isSupportReturn ? 1 : 0,
          isSupportCod: values.isSupportCod ? 1 : 0,
          isInquiry: values.isInquiry ? 1 : 0,
          isWeighing: values.isWeighing ? 1 : 0,
          weighUnitGrams: Math.max(1, Math.floor(Number(values.weighUnitGrams || 500))),
          skuType: Number(values.skuType || 1),
          productList:
            Number(values.skuType) === 2
              ? (values.skuRows || []).map((row: any) => ({
                  skuId: row.skuId,
                  skuValue: row.skuValue,
                  skuSn: row.skuSn,
                  skuPrice: row.skuPrice,
                  marketPrice: row.marketPrice,
                  costPrice: row.costPrice,
                  skuStock: row.skuStock,
                  isInquiry: row.isInquiry ? 1 : 0,
                  isDefault: row.isDefault ? 1 : 0,
                  cardGroupId: row.cardGroupId ? Number(row.cardGroupId) : 0,
                  isEnabled: 1,
                  skuData: [{ name: '规格', value: row.skuValue }],
                  attrValues: [row.skuValue],
                }))
              : [],
        }),
      }}
    />
  );
}

/**
 * AI 智能消除弹窗（对齐旧版 file/aiImage/AiEraseDialog + AiImageInpaintParams）。
 * POST /file/aiImage/inpaint {imgUrls, inpaintOptions:["text"]} → {results:[{originalUrl, resultUrl, success}]}
 */
function AiEraseModal({
  visible,
  imgUrls,
  onCancel,
  onApplied,
}: {
  visible: boolean;
  imgUrls: string[];
  onCancel: () => void;
  onApplied: (originalUrl: string, resultUrl: string) => void;
}) {
  const { t } = useI18n();
  const [erasing, setErasing] = useState<string | null>(null);

  const erase = async (url: string) => {
    setErasing(url);
    try {
      const result = await apiPost<any>('/file/aiImage/inpaint', {
        imgUrls: [url],
        inpaintOptions: ['text'],
      });
      const items = result?.results || result || [];
      const first = Array.isArray(items) ? items[0] : items;
      if (first?.success && first?.resultUrl) {
        Toast.success({ content: t('消除成功') });
        onApplied(url, first.resultUrl);
      } else {
        Toast.error({ content: t('消除失败') });
      }
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('消除失败') });
    } finally {
      setErasing(null);
    }
  };

  return (
    <Modal
      title={t('AI智能消除')}
      visible={visible}
      footer={null}
      onCancel={onCancel}
      width={620}
    >
      <Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 10 }}>
        {t('消除图片中的文字水印（调用 AI 图片智能消除服务）。')}
      </Text>
      <div className="ai-erase-grid">
        {imgUrls.map((url) => (
          <div key={url} className="ai-erase-item">
            <img src={url} alt="" />
            <Button
              size="small"
              loading={erasing === url}
              onClick={() => erase(url)}
            >
              {t('消除文字')}
            </Button>
          </div>
        ))}
      </div>
    </Modal>
  );
}
