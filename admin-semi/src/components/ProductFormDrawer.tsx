import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Checkbox, DatePicker, Input, InputNumber, Modal, RadioGroup, Select, SideSheet, Space, Spin, Switch, Tag, TextArea, Toast, Typography } from '@douyinfe/semi-ui';
import { IconGallery } from '@douyinfe/semi-icons';
const { Text } = Typography;
import { apiGet, apiPost, isDemo } from '../api';
import { useI18n } from '../i18n';
import ImageUploader from './ImageUploader';
import RichTextEditor from './RichTextEditor';
import ProductPicker from './ProductPicker';
import BarcodeScanButton from './BarcodeScanner';
import ProductVideoField from './ProductVideoField';
import DeliveryFilesField from './DeliveryFilesField';
import ProductTypeSelector, { productTypeLabels } from './ProductTypeSelector';
import { DeliveryContent, ProductSourceSelect, ReservationTimes } from './ProductTypeFields';
import ProductSupply from './ProductSupply';
import ProductSkus from './ProductSkus';
import { bindingFromApi, coveredBySupply, emptyValues, fromDetail, hasSupply, summary, validateProduct, type Fields, type UpstreamBindingRow } from './productEditorModel';
import { saveProduct, type SavedProduct } from './saveProduct';
import './ProductEditor.css';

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
    {!loading && !error && !groups.length && !upstream && <Text type="warning">{t('暂无本地分组，可选择上游货源，或在电子卡券管理中创建分组。')}</Text>}
    <Text type="tertiary" size="small">{upstream
      ? t('上架前，请确保每个规格都有发卡来源。')
      : t('库存按分组内未使用的卡券数量计算，无需物流配送。')}</Text>
  </Space>;
}

type Entry = { label: string; value: number };
function useOptions() {
  const [options, setOptions] = useState<Record<string, Entry[]>>({});
  useEffect(() => {
    let live = true;
    const load = async (field: string, url: string, id: string, label: string) => {
      try {
        const data = await apiGet<any>(url, { page: 1, size: 200 });
        const rows: Fields[] = Array.isArray(data) ? data : data?.records || data?.list || [];
        if (live) setOptions(o => ({ ...o, [field]: rows.map(r => ({
          label: r[label] || r.shipping_tpl_name || r.name || String(r[id]), value: Number(r[id] ?? r.shipping_tpl_id),
        })) }));
      } catch {
        if (live) setOptions(o => ({ ...o, [field]: [] }));
      }
    };
    void load('shippingTplId', '/product/product/shippingTplList', 'shippingTplId', 'shippingTplName');
    void load('shopCategoryId', '/merchant/shopProductCategory/list', 'categoryId', 'categoryName');
    void load('productServiceIds', '/product/productServices/list', 'productServiceId', 'productServiceName');
    void load('productArticleList', '/content/article/list', 'articleId', 'articleTitle');
    void load('suppliersId', '/authority/suppliers/list', 'suppliersId', 'suppliersName');
    return () => { live = false; };
  }, []);
  return options;
}

export default function ProductFormDrawer({ visible, ...props }: ProductFormDrawerProps) {
  return visible ? <ProductEditor key={props.productId ?? 'new'} {...props} /> : null;
}

function ProductEditor({ productId, categories, brands, onCancel, onSaved }: Omit<ProductFormDrawerProps, 'visible'>) {
  const { t } = useI18n();
  const options = useOptions();
  const [v, setValues] = useState<Fields>(emptyValues);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(!!productId);
  const [loadError, setLoadError] = useState('');
  const [reload, setReload] = useState(0);
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<SavedProduct>();
  const [failure, setFailure] = useState('');
  const [erase, setErase] = useState(false);
  const [active, setActive] = useState('basic');
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!productId) return;
    let live = true;
    setLoading(true);
    setLoadError('');
    const init = async () => {
      const detail = await apiGet<Fields>('/product/product/detail', { id: productId });
      if (Number(detail?.productId) !== productId) throw new Error(t('商品不存在或无权访问'));
      const values = fromDetail(detail);
      const [sale, bindings] = await Promise.all([
        apiGet<Fields>('/product/product/saleStatus', { productId }).catch(() => null),
        hasSupply(values) ? apiGet<Fields[]>('/product/upstream/bindings', { productId }) : [],
      ]);
      if (sale) {
        values.manualSaleStatus = Number(sale.manualSaleStatus ?? 1);
        values.saleTime = Number((values.manualSaleStatus ? sale.saleBanTime : sale.saleRecoverTime) || 0);
      } else values.saleUnavailable = true;
      values.bindings = bindings.map(bindingFromApi);
      values.originalGiftGroup = detail.giftCardGroupsId;
      if (live) setValues(values);
    };
    init().catch(e => { if (live) setLoadError(e.message || t('加载失败')); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [productId, reload, t]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const patch = (changes: Fields) => {
    if (pending || saving) return;
    setFailure('');
    setDirty(true);
    setValues(current => ({ ...current, ...changes }));
  };
  const set = (key: string, value: any) => {
    if (v[key] === value) return;
    if (['productDesc', 'virtualSample'].includes(key) && !v[key] && value === '<p><br></p>') return;
    if (key === 'productPrice' && hasSupply(v)) {
      patch({ productPrice: value, bindings: v.bindings.map((b: UpstreamBindingRow) =>
        b.enabled && !b.removed && b.scope === 'product' ? { ...b, salePrice: Number(value), changed: true } : b) });
      return;
    }
    patch({ [key]: value });
  };
  const ctx = { values: v, formApi: { setValue: set, getValue: (key: string) => v[key] } };
  const type = v.productType;
  const physical = [1, 7].includes(type);
  const deliver = [2, 4].includes(type);
  const single = v.skuType === 1;
  const totals = summary(v);
  const binds = hasSupply(v) && v.bindings.some((b: UpstreamBindingRow) => b.changed);
  const errors = attempted ? validateProduct(v) : {};
  const errorCount = Object.keys(errors).length;
  const close = () => {
    if (saving) return;
    if (!dirty) return onCancel();
    Modal.confirm({
      title: t(pending ? '还有步骤未完成，确定关闭？' : '放弃未保存的修改？'),
      content: t(pending ? '商品已保存，关闭后可在商品列表重新编辑。' : '关闭后本次表单修改会丢失。'),
      okText: t('确定关闭'), cancelText: t('继续编辑'), onOk: onCancel,
    });
  };
  const firstError = () => {
    const node = scroller.current?.querySelector<HTMLElement>('[data-invalid="true"]');
    node?.scrollIntoView({ block: 'center' });
    node?.querySelector<HTMLElement>('input:not(:disabled), textarea, [contenteditable=true], button')?.focus({ preventScroll: true });
  };
  const submit = async () => {
    if (saving || loading || loadError) return;
    if (isDemo()) { Toast.warning(t('演示模式不支持保存，请登录后操作')); return; }
    if (!pending && Object.keys(validateProduct(v)).length) {
      setAttempted(true);
      requestAnimationFrame(firstError);
      return;
    }
    setSaving(true);
    setFailure('');
    let saved = pending;
    try {
      if (!saved) saved = await saveProduct(v, productId);
      if (!saved.id && !productId && (binds || v.scheduleChanged)) {
        Toast.warning(t('商品已保存，接口未返回商品 ID，请从列表编辑并完成后续设置。'));
      } else {
        const steps = [...saved.steps];
        saved = { ...saved, steps };
        while (steps.length) {
          await steps[0].run();
          steps.shift();
        }
        Toast.success(t(productId ? '商品已更新' : '商品已创建'));
      }
      onSaved();
      onCancel();
    } catch (e) {
      const message = e instanceof Error ? e.message : t('保存失败');
      if (saved) {
        setPending(saved);
        setFailure(saved.steps[0]?.label + ' · ' + message);
        onSaved();
      } else {
        setFailure(message);
        Toast.error(message);
      }
    } finally { setSaving(false); }
  };

  const field = (key: string, label: string, child: ReactNode, span = 1, required = false, hint = '') =>
    <div key={key} className={'pe-field pe-span-' + span} data-field={key} data-invalid={!!errors[key]}>
      {label && <div className="pe-label">{t(label)}{required && <b> *</b>}</div>}
      {child}
      {hint && <div className="pe-muted">{t(hint)}</div>}
      {errors[key] && <div className="pe-error" role="alert">{t(errors[key])}</div>}
    </div>;
  const input = (key: string, label: string, placeholder = '', span = 1, max?: number, required = false) =>
    field(key, label, <Input aria-label={t(label)} placeholder={t(placeholder || label)} showClear maxLength={max}
      value={v[key] ?? ''} onChange={value => set(key, value)} />, span, required);
  const number = (key: string, label: string, precision = 0, disabled = false, hint = '') =>
    field(key, label, <InputNumber min={0} precision={precision} disabled={disabled} aria-label={t(label)}
      value={v[key] ?? ''} onChange={value => set(key, value)} />, 1, key === 'productPrice' && !disabled, hint);
  const select = (key: string, label: string, choices?: Entry[], multiple = false, span = 1) =>
    field(key, label, <Select filter showClear multiple={multiple} placeholder={t('请选择')} aria-label={t(label)}
      value={v[key]} optionList={choices || options[key] || []} loading={!choices && !options[key]}
      onChange={value => set(key, multiple ? value || [] : value)} />, span, key === 'categoryId');
  const toggle = (key: string, label: string) => <label key={key} className="pe-toggle">
    <Switch size="small" checked={!!v[key]} onChange={value => set(key, value)} />{t(label)}
  </label>;
  const radio = (key: string, labels: string[]) => <RadioGroup value={v[key]} onChange={e => set(key, e.target.value)}
    options={labels.map((label, value) => ({ label: t(label), value }))} />;
  const parameters = v.parameters as Fields[];
  const sections: { id: string; title: string; body: ReactNode; note?: string }[] = [];
  const section = (id: string, title: string, body: ReactNode, note?: string) => sections.push({ id, title, body, note });

  section('basic', '基本信息', <>
    {!productId && field('type', '商品类型', <ProductTypeSelector value={type} onChange={next => {
      if (next === type) return;
      const change = () => patch({ productType: next, giftCardGroupsId: undefined, cardGroupId: undefined,
        skuType: [7, 8].includes(next) ? 1 : v.skuType, bindings: [],
        skuRows: v.skuRows.filter((r: Fields) => !r.fromPicker).map((r: Fields) => ({ ...r, cardGroupId: 0 })) });
      if (v.bindings.length) Modal.confirm({ title: t('切换类型将移除待绑定的货源及其生成的规格，继续吗？'), onOk: change });
      else change();
    }} />, 3, true, '保存后不能更改商品类型')}
    {input('productName', '商品名称', '请输入商品名称', 3, 200, true)}
    {select('categoryId', '商品类目', categories.map(o => ({ label: o.name, value: o.id })))}
    {select('brandId', '商品品牌', brands.map(o => ({ label: o.name, value: o.id })))}
    {select('shopCategoryId', '店铺商品分类')}
    {input('productSn', '商品编码', '选填')}
    {field('productTsn', '商品条码', <div className="pe-inline">
      <Input value={v.productTsn} placeholder={t('输入或扫码')} onChange={value => set('productTsn', value)} showClear />
      <BarcodeScanButton onScan={async code => {
        set('productTsn', code);
        const hit = await apiGet<Fields>('/product/product/findByBarcode', { code }).catch(() => null);
        if (hit?.matched && hit.product && Number(hit.product.productId) !== Number(productId || 0))
          Toast.warning(t('该条码已属于商品「{name}」，请确认是否重复建品', { name: hit.product.productName }));
      }} />
    </div>)}
    {input('productUnit', '计量单位', '如 件、盒、套')}
    {[5, 6, 7, 8].includes(type) && field('source', type >= 7 ? '礼品卡名称' : '预约模板',
      <><ProductSourceSelect key={type} {...ctx} existingGroup={v.originalGiftGroup} />
      {type < 7 && <ReservationTimes {...ctx} />}</>, 3, true)}
  </>, productId ? '商品类型已锁定' : undefined);

  section('media', '图片与视频', <>
    {field('gallery', '商品图片', <>
      <ImageUploader value={v.gallery} onChange={urls => set('gallery', urls)} />
      {v.gallery.length > 0 && <Button size="small" onClick={() => setErase(true)}>{t('AI智能消除')}</Button>}
      {erase && <AiEraseModal visible imgUrls={v.gallery} onCancel={() => setErase(false)} onApplied={(url, next) => {
        set('gallery', v.gallery.map((x: string) => x === url ? next : x));
        setErase(false);
      }} />}
    </>, 2, true)}
    {field('video', '商品视频', <ProductVideoField value={v.productVideo} onChange={url => set('productVideo', url)} />)}
    {field('brief', '商品描述', <TextArea rows={2} placeholder={t('简要说明商品卖点')} value={v.productBrief} onChange={value => set('productBrief', value)} />, 3)}
  </>);

  if (hasSupply(v)) section('supply', '上游货源', <>
    {type === 3 && field('cardGroupId', '电子卡券分组', <CardGroupField {...ctx} />, 3, true)}
    {field('bindings', '', <ProductSupply values={v} patch={patch} />, 3)}
  </>, '随商品一起保存');

  section('price', '规格与价格', <>
    {(![7, 8].includes(type) || v.skuRows.length > 0) && field('sku', '', <ProductSkus values={v} patch={patch} />, 3)}
    {single && <>
      {number('productPrice', '销售价', 2, !!v.isInquiry)}
      {number('marketPrice', '市场价', 2, !!v.isInquiry)}
      {number('costPrice', '成本价', 2)}
      {![3, 5, 6].includes(type) && number('productStock', '库存')}
    </>}
    {number('minBuyCount', '起售量', 0, false, '0 或 1 表示不限')}
    {number('limitNumber', '限购数量', 0, false, '0 表示不限')}
    {field('priceMode', '', <Space wrap spacing={24}>
      {toggle('isInquiry', '询价商品')}
      {type === 1 && toggle('isWeighing', '称重商品')}
      {type === 1 && !!v.isWeighing && <Select value={v.weighUnitGrams} onChange={n => set('weighUnitGrams', n)}
        optionList={Array.from(new Set([500, 1000, 250, 100, v.weighUnitGrams])).map(n => ({ value: n, label: t('每') + ' ' + n + ' g' }))} />}
    </Space>, 3)}
    {field('parameters', '商品参数', <>
      {parameters.map((p, i) => <div key={i} className="pe-param">
        {['attrName', 'attrValue'].map((key, index) => <Input key={key} value={p[key]} placeholder={t(index ? '参数值' : '参数名')}
          onChange={value => set('parameters', parameters.map(row => row === p ? { ...row, [key]: value } : row))} />)}
        <Button type="danger" theme="borderless" onClick={() => set('parameters', parameters.filter(row => row !== p))}>{t('移除')}</Button>
      </div>)}
      <Button onClick={() => set('parameters', [...parameters, { attrName: '', attrValue: '' }])}>{t('+ 添加参数')}</Button>
    </>, 3)}
  </>);

  if (physical) section('shipping', '配送与售后', <>
    {field('shipping', '配送方式', <>
      <Space wrap spacing={20}>
        {type === 1 && <Checkbox checked={!!v.noShipping} onChange={e => set('noShipping', e.target.checked)}>{t('无需配送')}</Checkbox>}
        {(!v.noShipping || type === 7) && [['isLogistics', '快递发货'], ['isShopPickup', '门店自提'], ['isShopDelivery', '同城配送']].map(([key, label]) =>
          <Checkbox key={key} checked={!!v[key]} onChange={e => set(key, e.target.checked)}>{t(label)}</Checkbox>)}
      </Space>
      {(!v.noShipping || type === 7) && !!v.isLogistics && <div className="pe-freight">
        <RadioGroup value={v.freight} onChange={e => set('freight', e.target.value)} options={[
          { value: 'free', label: t('包邮') }, { value: 'fixed', label: t('固定运费') }, { value: 'template', label: t('运费模板') },
        ]} />
        {v.freight === 'template' && <Select filter placeholder={t('请选择运费模板')} value={v.shippingTplId}
          optionList={options.shippingTplId} onChange={value => set('shippingTplId', value)} />}
        {v.freight === 'fixed' && <InputNumber min={0} precision={2} value={v.fixedShippingFee} onChange={value => set('fixedShippingFee', value)} />}
      </div>}
    </>, 3)}
    {number('productWeight', '商品重量 (kg)', 3)}
    {number('productVolume', '商品体积 (m³)', 5)}
    {field('service', '', <Space wrap spacing={24}>
      {toggle('isSupportReturn', '支持退货')}
      {(!v.noShipping || type === 7) && toggle('isSupportCod', '支持货到付款')}
    </Space>, 3)}
  </>);

  if (deliver) section('delivery', '交付内容', <>
    {field('content', '', <DeliveryContent key={type} {...ctx} optional={coveredBySupply(v)} />, 3)}
    {field('files', '交付附件', <DeliveryFilesField productId={productId} />, 3,
      false, productId ? '附件单独保存，上传和删除立即生效。' : '')}
  </>);

  section('detail', '商品详情', field('productDesc', '', <RichTextEditor height={340}
    value={v.productDesc} onChange={html => set('productDesc', html)} />, 3), deliver ? '公开展示，请勿填写交付密钥' : undefined);

  section('publish', '销售与发布', <>
    {field('productStatus', '是否上架', radio('productStatus', ['下架', '上架']))}
    {field('saleChannel', '销售渠道', radio('saleChannel', ['全渠道', '仅线上', '仅 POS 线下']), 2)}
    {type === 1 && field('saleMode', '销售模式', radio('saleMode', ['现货销售', '预售模式']), 3)}
    {field('sale', '可售状态', v.saleUnavailable ? <span className="pe-muted">{t('可售设置读取失败，保存时将保留原设置。')}</span> :
      <Space wrap spacing={24}>
        <RadioGroup value={v.manualSaleStatus} onChange={e => patch({ manualSaleStatus: e.target.value, saleTime: 0, scheduleChanged: true })}
          options={[{ label: t('可售'), value: 1 }, { label: t('禁售'), value: 0 }]} />
        <DatePicker type="dateTime" format="yyyy-MM-dd HH:mm:ss" style={{ width: 238 }}
          placeholder={t(v.manualSaleStatus ? '定时禁售（可选）' : '定时恢复可售（可选）')}
          value={v.saleTime ? new Date(v.saleTime * 1000) : undefined}
          onChange={value => patch({ scheduleChanged: true, saleTime: value instanceof Date ? Math.floor(value.getTime() / 1000) : 0 })} />
      </Space>, 3)}
  </>);

  section('advanced', '推荐与关联', <>
    {field('recommend', '加入推荐', <Space wrap spacing={18}>
      {[['isBest', '精品'], ['isNew', '新品'], ['isHot', '热销']].map(([key, label]) =>
        <Checkbox key={key} checked={!!v[key]} onChange={e => set(key, e.target.checked)}>{t(label)}</Checkbox>)}
    </Space>, 2)}
    {number('virtualSales', '显示销量')}
    {select('suppliersId', '供应商')}
    {select('productServiceIds', '服务说明', undefined, true, 2)}
    {field('related', '相关商品', <ProductPicker max={10} value={v.productRelated} onChange={ids => set('productRelated', ids)} />, 3)}
    {select('productArticleList', '关联文章', undefined, true, 3)}
    {input('remark', '内部备注', '选填', 3)}
  </>);
  section('seo', '搜索优化', <>
    {input('keywords', '搜索关键词', '多个关键词用空格分隔', 3)}
    {input('seoIdentification', 'SEO 标识', '小写字母、数字与中划线', 3)}
    {input('seoTitle', 'SEO 标题', '留空时使用商品名称', 3, 150)}
    {field('seoDescription', 'SEO 描述', <TextArea rows={3} maxLength={400} value={v.seoDescription}
      onChange={value => set('seoDescription', value)} placeholder={t('留空时使用商品描述')} />, 3)}
  </>);
  const jump = (id: string) => {
    scroller.current?.querySelector('[data-section="' + id + '"]')?.scrollIntoView({ block: 'start' });
    setActive(id);
  };
  const track = () => {
    const el = scroller.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) setActive(sections[sections.length - 1].id);
    else {
      const top = el.getBoundingClientRect().top + 45;
      const seen = Array.from(el.querySelectorAll<HTMLElement>('[data-section]')).filter(n => n.getBoundingClientRect().top <= top);
      setActive(seen[seen.length - 1]?.dataset.section || 'basic');
    }
  };

  return <SideSheet visible onCancel={close} width="min(1180px, 100vw)" maskClosable={false}
    title={<Space>{t(productId ? '编辑商品' : '新增商品')}
      {!loading && !loadError && <Tag color="blue">{t(productTypeLabels[type])}</Tag>}
      {productId && <Text type="tertiary" size="small">#{productId}</Text>}
    </Space>}
    bodyStyle={{ padding: 0, overflow: 'hidden', display: 'flex' }}
    footer={<div className="pe-footer">
      <div aria-live="polite">
        {failure ? <div className="pe-error" role="alert">{pending && <strong>{t('商品已保存')} #{pending.id} · {pending.held && t('暂未上架')} </strong>}{failure}</div>
          : errorCount ? <Button type="danger" theme="borderless" onClick={firstError}>{t('有 {count} 处需要检查', { count: errorCount })}</Button>
          : binds ? <span className="pe-muted">{t(v.productStatus ? '保存时先下架，完成货源绑定后再上架。' : '商品与货源将一并保存。')}</span>
          : dirty ? <span className="pe-muted">{t('有未保存的修改')}</span> : null}
      </div>
      <Space>
        <Button onClick={close} disabled={saving}>{t(pending ? '关闭' : '取消')}</Button>
        <Button theme="solid" loading={saving} disabled={loading || !!loadError || saving} onClick={submit}>
          {t(pending ? '重试未完成步骤' : productId ? '保存修改' : v.productStatus ? '保存并上架' : '保存为下架')}
        </Button>
      </Space>
    </div>}>
    {loading || loadError ? <div className="pe-loading">{loading ? <Spin size="large" /> : <Space>
      {loadError}<Button onClick={() => setReload(n => n + 1)}>{t('重试')}</Button></Space>}</div> :
      <div className="pe-layout">
        <aside className="pe-rail">
          <div className="pe-summary">
            <div className="pe-cover">{v.gallery[0] ? <img src={v.gallery[0]} alt="" /> : <IconGallery size="extra-large" />}</div>
            <div className="pe-name">{v.productName || t('未命名商品')}</div>
            <div className="pe-price">{v.isInquiry ? t('询价') : (totals.price || 0).toFixed(2) + (single ? '' : ' ' + t('起'))}</div>
            <div className="pe-muted">
              {t(v.productStatus ? '上架' : '下架')} · {t('库存')} {type === 3 && single && v.cardGroupId ? t('按卡券组') : totals.stock || 0}
            </div>
          </div>
          <nav aria-label={t('商品编辑导航')}>
            {sections.map((s, i) => <button key={s.id} type="button" aria-current={active === s.id ? 'location' : undefined} onClick={() => jump(s.id)}>
              <span>{String(i + 1).padStart(2, '0')}</span>{t(s.title)}
              {s.id === 'supply' && <small>{v.bindings.filter((b: UpstreamBindingRow) => b.enabled && !b.removed).length}</small>}
            </button>)}
          </nav>
        </aside>
        <div className="pe-scrollbody" ref={scroller} onScroll={track}>
          <div className="pe-sections" ref={el => { el?.toggleAttribute('inert', saving || !!pending); }}>
            {sections.map(s => <section key={s.id} data-section={s.id}>
              <header><h3>{t(s.title)}</h3>{s.note && <span className="pe-muted">{t(s.note)}</span>}</header>
              <div className="pe-grid">{s.body}</div>
            </section>)}
          </div>
        </div>
      </div>}
  </SideSheet>;
}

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
