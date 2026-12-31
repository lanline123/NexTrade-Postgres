import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Button,
  Input,
  InputNumber,
  Modal,
  RadioGroup,
  Select,
  Space,
  Spin,
  Switch,
  Tag,
  TextArea,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Boxes,
  Package,
  FileText,
  ShieldCheck,
  Link2,
  SlidersHorizontal,
  Search,
  Truck,
  NotebookPen,
  Store,
  Tags,
  Check,
  Smartphone,
  Folder,
  ClipboardList,
  FileDown,
} from 'lucide-react';
import {
  Choices,
  OrderedSelection,
  RelatedProducts,
  InternalNote,
  DeliveryArt,
  saleChannels,
  saleModes,
  type Entry,
} from './ProductPanels';
import { QuickChoice, SellingPoints } from './ProductIdentity';
import ProductPublishing from './ProductPublishing';
import TransparentPicture from './TransparentPicture';
import ProductStory from './ProductStory';
import ProductLivePreview from './ProductLivePreview';
const { Text } = Typography;
import { apiGet, apiPost, isDemo } from '../api';
import { useI18n } from '../i18n';
import ImageUploader from './ImageUploader';

import BarcodeScanButton from './BarcodeScanner';
import ProductVideoField from './ProductVideoField';
import DeliveryFilesField from './DeliveryFilesField';
import ProductTypeSelector, { productTypeLabels } from './ProductTypeSelector';
import { DeliveryContent, ProductSourceSelect, ReservationTimes } from './ProductTypeFields';
import ProductSources from './ProductSources';
import PresaleEditor from './PresaleEditor';
import { readMatrix, specAttributes } from './skuMatrix';
import ProductSkus from './ProductSkus';
import {
  bindingFromApi,
  coveredBySupply,
  emptyValues,
  fromDetail,
  hasSupply,
  validateProduct,
  type Fields,
  type UpstreamBindingRow,
} from './productEditorModel';
import { saveProduct, type SavedProduct } from './saveProduct';
import './ProductEditor.css';
import './ProductWorkspace.css';

const standardTabs = [
  { id: 'basic', label: '商品信息', icon: Package, sections: ['basic', 'media'] },
  { id: 'price', label: '价格与库存', icon: Boxes, sections: ['price'] },
  { id: 'detail', label: '商品详情', icon: FileText, sections: ['detail', 'parameters'] },
  { id: 'service', label: '服务说明', icon: ShieldCheck, sections: ['service'] },
  { id: 'related', label: '推荐与关联', icon: Link2, sections: ['recommend', 'related', 'articles'] },
  {
    id: 'sales',
    label: '销售设置',
    icon: SlidersHorizontal,
    sections: ['publish', 'presale', 'shipping', 'vendors'],
  },
  { id: 'seo', label: '搜索与备注', icon: Search, sections: ['seo', 'note'] },
];
const icons: Record<string, typeof Package> = {
  media: Tags,
  parameters: ClipboardList,
  shipping: Truck,
  delivery: FileDown,
  vendors: Store,
  recommend: Tags,
  articles: Folder,
  note: NotebookPen,
};
const commonErrors: Record<string, string> = {
  remark: 'seo',
  cardGroupId: 'price',
  limitNumber: 'price',
  sku: 'price',
  productPrice: 'price',
  bindings: 'price',
  parameters: 'detail',
  shipping: 'sales',
  content: 'sales',
  sale: 'sales',
  productArticleList: 'related',
  seoIdentification: 'seo',
};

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

function useOptions() {
  const [options, setOptions] = useState<Record<string, Entry[]>>({});
  useEffect(() => {
    let live = true;
    const load = async (field: string, url: string, id: string, label: string) => {
      try {
        const rows: Fields[] = [];
        for (let page = 1; live; page++) {
          const data = await apiGet<any>(url, { page, size: 200 });
          const list: Fields[] = Array.isArray(data) ? data : data?.records || data?.list || [];
          if (!list.length || (page > 1 && list[0][id] === rows[0][id])) break;
          rows.push(...list);
          if (!(rows.length < Number(data?.total))) break;
        }
        if (live)
          setOptions((o) => ({
            ...o,
            [field]: rows.map((r) => ({
              description: r.productServiceDesc,
              image: r.icoImg,
              label: r[label] || r.shipping_tpl_name || r.name || String(r[id]),
              value: Number(r[id] ?? r.shipping_tpl_id),
            })),
          }));
      } catch {
        if (live) setOptions((o) => ({ ...o, [field]: [] }));
      }
    };
    void load('shippingTplId', '/product/product/shippingTplList', 'shippingTplId', 'shippingTplName');
    void load('shopCategoryId', '/merchant/shopProductCategory/list', 'categoryId', 'categoryName');
    void load('productServiceIds', '/product/productServices/list', 'productServiceId', 'productServiceName');
    void load('productArticleList', '/content/article/list', 'articleId', 'articleTitle');
    void load('suppliersId', '/authority/suppliers/list', 'suppliersId', 'suppliersName');
    return () => {
      live = false;
    };
  }, []);
  return options;
}

export default function ProductFormDrawer({ visible, ...props }: ProductFormDrawerProps) {
  return visible ? <ProductEditor key={props.productId ?? 'new'} {...props} /> : null;
}

function ProductEditor({
  productId,
  categories,
  brands,
  onCancel,
  onSaved,
}: Omit<ProductFormDrawerProps, 'visible'>) {
  const { t } = useI18n();
  const options = useOptions();
  const [giftGroups, setGiftGroups] = useState<{ value: number; label: string }[]>([]);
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
  const [expanded, setExpanded] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [visited, setVisited] = useState(new Set(['basic']));
  const activate = (id: string) => {
    setActive(id);
    setVisited((prev) => new Set([...prev, id]));
    scroller.current?.scrollTo(0, 0);
  };
  useEffect(() => {
    const saved = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const background = document.getElementById('root');
    const wasInert = background?.inert;
    if (background) background.inert = true;
    return () => {
      document.body.style.overflow = saved;
      if (background) background.inert = !!wasInert;
    };
  }, []);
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
        values.effectiveSaleStatus = Number(sale.saleStatus ?? values.manualSaleStatus);
        values.saleReason = sale.saleReason;
        values.saleTime = Number((values.manualSaleStatus ? sale.saleBanTime : sale.saleRecoverTime) || 0);
        if (values.saleTime && values.saleTime <= Date.now() / 1000) {
          values.manualSaleStatus = values.manualSaleStatus ? 0 : 1;
          values.saleTime = 0;
        }
      } else values.saleUnavailable = true;
      values.bindings = bindings.map(bindingFromApi);
      values.originalGiftGroup = detail.giftCardGroupsId;
      if (live) setValues(values);
    };
    init()
      .catch((e) => {
        if (live) setLoadError(e.message || t('加载失败'));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [productId, reload, t]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const patch = (changes: Fields) => {
    if (pending || saving) return;
    setFailure('');
    setDirty(true);
    setValues((current) => ({ ...current, ...changes }));
  };
  const set = (key: string, value: any) => {
    if (v[key] === value) return;
    if (['productDesc', 'virtualSample'].includes(key) && !v[key] && value === '<p><br></p>') return;
    if (key === 'productPrice' && hasSupply(v)) {
      patch({
        productPrice: value,
        bindings: v.bindings.map((b: UpstreamBindingRow) =>
          !b.removed && b.scope === 'product' ? { ...b, salePrice: Number(value), changed: true } : b,
        ),
      });
      return;
    }
    patch({ [key]: value });
  };
  const ctx = { values: v, formApi: { setValue: set, getValue: (key: string) => v[key] } };
  const type = v.productType;
  const [noteDraft, editNote] = useState<string>();
  const [requestedSource, requestSource] = useState<{ key: string }>();
  const [trial, focus] = useState<string>();
  const special = [
    '',
    '',
    '货源与交付',
    '货源与交付',
    '付费内容',
    '到店预约',
    '上门服务',
    '实体礼品卡',
    '电子礼品卡',
  ][type];
  const tabs = [...standardTabs];
  if (special)
    tabs.splice(2, 0, {
      id: 'fulfill',
      label: special,
      icon: type >= 5 ? ClipboardList : FileDown,
      sections: ['supply', 'source', 'delivery'],
    });
  const errorTabs: Record<string, string> = {
    ...commonErrors,
    presale: 'sales',
    source: 'fulfill',
    bindings: 'fulfill',
    content: 'fulfill',
    cardGroupId: 'fulfill',
  };

  const physical = [1, 7].includes(type);
  const deliver = [2, 4].includes(type);
  const single = v.skuType === 1;
  const binds = hasSupply(v) && v.bindings.some((b: UpstreamBindingRow) => b.changed);
  const errors = attempted ? validateProduct(v) : {};
  const errorCount = Object.keys(errors).length;
  const close = () => {
    if (saving) return;
    if (uploading) {
      Toast.info(t('请等待详情图片上传完成'));
      return;
    }
    if (!dirty) return onCancel();
    Modal.confirm({
      title: t(pending ? '还有步骤未完成，确定关闭？' : '放弃未保存的修改？'),
      content: t(pending ? '商品已保存，关闭后可在商品列表重新编辑。' : '关闭后本次表单修改会丢失。'),
      okText: t('确定关闭'),
      cancelText: t('继续编辑'),
      onOk: onCancel,
    });
  };
  const firstError = () => {
    const key = Object.keys(validateProduct(v))[0];
    activate(errorTabs[key] || 'basic');
    requestAnimationFrame(() => {
      const node = scroller.current?.querySelector<HTMLElement>(
        '[data-field="' + (key === 'cardGroupId' ? 'bindings' : key) + '"]',
      );
      node?.scrollIntoView({ block: 'center' });
      node
        ?.querySelector<HTMLElement>('input:not(:disabled), textarea, [contenteditable=true], button')
        ?.focus({ preventScroll: true });
    });
  };
  const submit = async () => {
    if (saving || uploading || loading || loadError) return;
    if (noteDraft !== undefined && noteDraft !== v.remark) {
      activate('seo');
      Toast.warning(t('请先保存备注或取消编辑'));
      return;
    }
    if (isDemo()) {
      Toast.warning(t('演示模式不支持保存，请登录后操作'));
      return;
    }
    if (!pending && Object.keys(validateProduct(v)).length) {
      setAttempted(true);
      firstError();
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
    } finally {
      setSaving(false);
    }
  };

  const field = (key: string, label: string, child: ReactNode, span = 1, required = false, hint = '') => (
    <div key={key} className={'pe-field pe-span-' + span} data-field={key} data-invalid={!!errors[key]}>
      {label && (
        <div className="pe-label">
          {t(label)}
          {required && <b> *</b>}
        </div>
      )}
      {child}
      {hint && <div className="pe-muted">{t(hint)}</div>}
      {errors[key] && (
        <div className="pe-error" role="alert">
          {t(errors[key])}
        </div>
      )}
    </div>
  );
  const input = (key: string, label: string, placeholder = '', span = 1, max?: number, required = false) =>
    field(
      key,
      label,
      <Input
        aria-label={t(label)}
        placeholder={t(placeholder || label)}
        showClear
        maxLength={max}
        value={v[key] ?? ''}
        onChange={(value) => set(key, value)}
      />,
      span,
      required,
    );
  const number = (key: string, label: string, precision = 0, disabled = false, hint = '') =>
    field(
      key,
      label,
      <InputNumber
        min={0}
        precision={precision}
        disabled={disabled}
        aria-label={t(label)}
        value={v[key] ?? ''}
        onChange={(value) => set(key, value)}
      />,
      1,
      key === 'productPrice' && !disabled,
      hint,
    );
  const select = (key: string, label: string, choices?: Entry[], multiple = false, span = 1) =>
    field(
      key,
      label,
      <Select
        filter
        showClear
        multiple={multiple}
        placeholder={t('请选择')}
        aria-label={t(label)}
        value={v[key]}
        optionList={choices || options[key] || []}
        loading={!choices && !options[key]}
        onChange={(value) => set(key, multiple ? value || [] : value)}
      />,
      span,
      key === 'categoryId',
    );
  const toggle = (key: string, label: string) => (
    <label key={key} className="pe-toggle">
      <Switch size="small" checked={!!v[key]} onChange={(value) => set(key, value)} />
      {t(label)}
    </label>
  );
  const parameters = v.parameters as Fields[];
  const sections: { id: string; title: string; body: ReactNode; note?: string }[] = [];
  const section = (id: string, title: string, body: ReactNode, note?: string) =>
    sections.push({ id, title, body, note });

  section(
    'basic',
    '基本信息',
    <>
      <div className="pe-span-3 pw-media">
        <div className="pw-gallery">
          <div className="pe-label">
            {t('商品图片')} <b>*</b>
          </div>
          {field(
            'gallery',
            '',
            <>
              <ImageUploader
                addLabel="添加图片"
                value={v.gallery}
                onChange={(urls) => set('gallery', urls)}
              />
              {v.gallery.length > 0 && (
                <Button size="small" onClick={() => setErase(true)}>
                  {t('AI智能消除')}
                </Button>
              )}
              {erase && (
                <AiEraseModal
                  visible
                  imgUrls={v.gallery}
                  onCancel={() => setErase(false)}
                  onApplied={(url, next) => {
                    set(
                      'gallery',
                      v.gallery.map((x: string) => (x === url ? next : x)),
                    );
                    setErase(false);
                  }}
                />
              )}
            </>,
            3,
            true,
          )}
        </div>
        <div className="pw-extra-media">
          <div>
            <div className="pe-label">{t('透明图')}</div>
            <TransparentPicture
              value={v.transparentPicUrl}
              onChange={(url) => set('transparentPicUrl', url)}
            />
            <small>{t('建议透明 PNG')}</small>
          </div>
          <div>
            <div className="pe-label">{t('商品视频')}</div>
            <ProductVideoField
              addLabel="添加视频"
              value={v.productVideo}
              onChange={(url) => set('productVideo', url)}
            />
            <small>{t('从素材中心选择')}</small>
          </div>
        </div>
      </div>
      {input('productName', '商品名称', '请输入商品名称', 3, 200, true)}
      {field(
        'brief',
        '商品卖点',
        <SellingPoints value={v.productBrief} onChange={(text) => set('productBrief', text)} />,
        3,
      )}
      <div className="pe-span-3 pw-classify">
        {field(
          'categoryId',
          '商品类目',
          <QuickChoice
            options={categories}
            name={v.productName}
            kind="category"
            value={v.categoryId}
            onChange={(id) => set('categoryId', id)}
          />,
          1,
          true,
        )}
        {field(
          'brandId',
          '商品品牌',
          <QuickChoice
            options={brands}
            name={v.productName}
            kind="brand"
            value={v.brandId}
            onChange={(id) => set('brandId', id)}
          />,
        )}
      </div>
    </>,
  );
  section(
    'media',
    '类型与编码',
    <>
      {!productId &&
        field(
          'type',
          '商品类型',
          <ProductTypeSelector
            value={type}
            onChange={(next) => {
              if (next === type) return;
              const change = () => {
                const skuRows = v.skuRows
                  .filter((r: Fields) => !r.fromPicker)
                  .map((r: Fields) => ({ ...r, cardGroupId: 0, giftCardGroupsId: 0 }));
                focus(undefined);
                requestSource(undefined);
                patch({
                  productType: next,
                  giftCardGroupsId: undefined,
                  cardGroupId: 0,
                  saleMode: 0,
                  reservationTplId: undefined,
                  reservationTimes: [],
                  skuType: skuRows.length ? v.skuType : 1,
                  bindings: [],
                  supplyTarget: undefined,
                  skuRows,
                  matrix: readMatrix(skuRows, v.matrix ? specAttributes(v.matrix) : v.attrList?.spe),
                });
              };
              if (v.bindings.length)
                Modal.confirm({
                  title: t('切换类型将移除待绑定的货源及其生成的规格，继续吗？'),
                  onOk: change,
                });
              else change();
            }}
          />,
          3,
          true,
          '保存后不能更改商品类型',
        )}
      {select('shopCategoryId', '店铺商品分类')}
      {input('productSn', '商品编码', '新建时留空自动生成，编辑时留空保留原编码')}
      {field(
        'productTsn',
        '商品条码',
        <div className="pe-inline">
          <Input
            value={v.productTsn}
            placeholder={t('输入或扫码')}
            onChange={(value) => set('productTsn', value)}
            showClear
          />
          <BarcodeScanButton
            onScan={async (code) => {
              set('productTsn', code);
              const hit = await apiGet<Fields>('/product/product/findByBarcode', { code }).catch(() => null);
              if (hit?.matched && hit.product && Number(hit.product.productId) !== Number(productId || 0))
                Toast.warning(
                  t('该条码已属于商品「{name}」，请确认是否重复建品', { name: hit.product.productName }),
                );
            }}
          />
        </div>,
      )}
      {input('productUnit', '计量单位', '如 件、盒、套')}
    </>,
  );

  if (type >= 5)
    section(
      'source',
      type >= 7 ? '礼品卡分组' : type === 5 ? '到店预约' : '上门预约',
      field(
        'source',
        type >= 7 ? '默认礼品卡组' : '预约模板',
        <>
          <ProductSourceSelect
            key={type}
            {...ctx}
            existingGroup={v.originalGiftGroup}
            productId={productId}
            onGroups={setGiftGroups}
          />
          {type < 7 ? (
            <ReservationTimes {...ctx} />
          ) : (
            <div className="pw-type-hint">
              {t(type === 7 ? '实体卡按销售设置中的配送方式交付。' : '购买后在线领取卡号和卡密，无需物流。')}
              <Button onClick={() => activate('price')}>{t('配置规格卡组')}</Button>
            </div>
          )}
        </>,
        3,
        true,
      ),
    );
  if (hasSupply(v))
    section(
      'supply',
      '货源与交付',
      field(
        'bindings',
        '',
        <ProductSources
          requested={requestedSource}
          key={type}
          v={v}
          patch={patch}
          focus={focus}
          pricing={() => activate('price')}
        />,
        3,
      ),
      type === 3 ? '付款后按货源顺序发卡' : '可直接交付内容，也可绑定上游商品',
    );
  section(
    'price',
    '规格与价格',
    <>
      {field(
        'sku',
        '',
        <ProductSkus
          values={v}
          patch={patch}
          giftGroups={giftGroups}
          onSupply={(key) => {
            requestSource({ key });
            activate('fulfill');
          }}
        />,
        3,
      )}

      {single && (
        <div className="pe-span-3 pe-single-prices">
          {number('productPrice', '销售价', 2, !!v.isInquiry)}
          {number('marketPrice', '市场价', 2, !!v.isInquiry)}
          {number('costPrice', '成本价', 2)}
          {![3, 5, 6].includes(type) && number('productStock', '库存')}
        </div>
      )}
      {special && (
        <button type="button" className="pe-span-3 pw-go-type" onClick={() => activate('fulfill')}>
          {t(special)} ·{' '}
          {t(
            type === 3 || type === 2
              ? '选择货源与交付方式'
              : type >= 7
                ? '选择礼品卡组'
                : type === 4
                  ? '编辑购买后可见内容'
                  : '配置模板与时段',
          )}{' '}
          →
        </button>
      )}
      <div className="pe-span-3 pe-purchase">
        {number('minBuyCount', '起售量', 0, false, '0 或 1 表示不限')}
        {number('limitNumber', '限购数量', 0, false, '0 表示不限')}
        {field(
          'priceMode',
          '',
          <Space wrap spacing={24}>
            {toggle('isInquiry', '询价商品')}
            {type === 1 && toggle('isWeighing', '称重商品')}
            {type === 1 && !!v.isWeighing && (
              <Select
                value={v.weighUnitGrams}
                onChange={(n) => set('weighUnitGrams', n)}
                optionList={Array.from(new Set([500, 1000, 250, 100, v.weighUnitGrams])).map((n) => ({
                  value: n,
                  label: t('每') + ' ' + n + ' g',
                }))}
              />
            )}
          </Space>,
          3,
        )}
      </div>
    </>,
  );
  section(
    'detail',
    '商品详情',
    field(
      'productDesc',
      '',
      <ProductStory
        value={v.productDesc}
        gallery={v.gallery}
        onChange={(html) => set('productDesc', html)}
        onUploading={setUploading}
      />,
      3,
    ),
    deliver ? '公开展示，请勿填写交付密钥' : undefined,
  );
  section(
    'parameters',
    '商品参数',
    <>
      {field(
        'parameters',
        '',
        <>
          {parameters.map((p, i) => (
            <div key={i} className="pe-param">
              {['attrName', 'attrValue'].map((key, index) => (
                <Input
                  key={key}
                  value={p[key]}
                  placeholder={t(index ? '参数值' : '参数名')}
                  onChange={(value) =>
                    set(
                      'parameters',
                      parameters.map((row) => (row === p ? { ...row, [key]: value } : row)),
                    )
                  }
                />
              ))}
              <Button
                type="danger"
                theme="borderless"
                onClick={() =>
                  set(
                    'parameters',
                    parameters.filter((row) => row !== p),
                  )
                }
              >
                {t('移除')}
              </Button>
            </div>
          ))}
          <Button onClick={() => set('parameters', [...parameters, { attrName: '', attrValue: '' }])}>
            {t('+ 添加参数')}
          </Button>
        </>,
        3,
      )}
    </>,
  );

  const ordered = (key: string, name: string, kind: 'service' | 'vendor' | 'article', choices?: Entry[]) =>
    field(
      key,
      '',
      <OrderedSelection
        kind={kind}
        name={name}
        options={choices || []}
        loading={!choices}
        value={v[key]}
        onChange={(ids) => set(key, ids)}
      />,
      3,
    );
  section(
    'service',
    '服务说明',
    ordered('productServiceIds', '服务', 'service', options.productServiceIds),
    '按选中顺序展示给买家',
  );
  section(
    'recommend',
    '推荐展示',
    <>
      {field(
        'recommend',
        '推荐标签',
        <div className="pw-flags">
          {[
            ['isBest', '精品', '精选商品'],
            ['isNew', '新品', '新上架商品'],
            ['isHot', '热销', '人气商品'],
          ].map(([key, title, desc]) => (
            <button type="button" key={key} aria-pressed={!!v[key]} onClick={() => set(key, !v[key])}>
              <span>{t(title)}</span>
              <small>{t(desc)}</small>
              {!!v[key] && <Check size={16} />}
            </button>
          ))}
        </div>,
        2,
      )}
      {number('virtualSales', '显示销量')}
    </>,
  );
  section(
    'related',
    '相关商品',
    field(
      'related',
      '',
      <RelatedProducts
        productId={productId}
        value={v.productRelated}
        onChange={(ids) => set('productRelated', ids)}
      />,
      3,
    ),
  );
  section(
    'articles',
    '关联文章',
    ordered('productArticleList', '文章', 'article', options.productArticleList),
  );
  section(
    'publish',
    '销售与发布',
    <>
      {field('sale', '', <ProductPublishing values={v} patch={patch} />, 3)}
      {field(
        'saleChannel',
        '销售渠道',
        <Choices choices={saleChannels} value={v.saleChannel} change={(n) => set('saleChannel', n)} />,
        3,
      )}
      {type === 1 &&
        field(
          'saleMode',
          '销售模式',
          <Choices choices={saleModes} value={v.saleMode ? 1 : 0} change={(n) => set('saleMode', n)} />,
          3,
        )}
    </>,
  );

  if (type === 1 && v.saleMode)
    section(
      'presale',
      '预售方式',
      field('presale', '', <PresaleEditor v={v} patch={patch} trial={trial} focus={focus} />, 3),
    );
  if (physical)
    section(
      'shipping',
      '配送与售后',
      <>
        {field(
          'shipping',
          '配送方式',
          <>
            {type === 1 && toggle('noShipping', '无需配送')}
            {(!v.noShipping || type === 7) && (
              <div className="pw-delivery">
                {[
                  ['isLogistics', '快递发货'],
                  ['isShopPickup', '门店自提'],
                  ['isShopDelivery', '同城配送'],
                ].map(([key, label], i) => (
                  <button type="button" key={key} aria-pressed={!!v[key]} onClick={() => set(key, !v[key])}>
                    <DeliveryArt index={i} />
                    {t(label)}
                    <span>{!!v[key] && <Check size={13} />}</span>
                  </button>
                ))}
              </div>
            )}
            {(!v.noShipping || type === 7) && !!v.isLogistics && (
              <div className="pe-freight">
                <RadioGroup
                  value={v.freight}
                  onChange={(e) => set('freight', e.target.value)}
                  options={[
                    { value: 'free', label: t('包邮') },
                    { value: 'fixed', label: t('固定运费') },
                    { value: 'template', label: t('运费模板') },
                  ]}
                />
                {v.freight === 'template' && (
                  <Select
                    filter
                    placeholder={t('请选择运费模板')}
                    value={v.shippingTplId}
                    optionList={options.shippingTplId}
                    onChange={(value) => set('shippingTplId', value)}
                  />
                )}
                {v.freight === 'fixed' && (
                  <InputNumber
                    min={0}
                    precision={2}
                    value={v.fixedShippingFee}
                    onChange={(value) => set('fixedShippingFee', value)}
                  />
                )}
              </div>
            )}
          </>,
          3,
        )}
        {number('productWeight', '商品重量 (kg)', 3)}
        {number('productVolume', '商品体积 (m³)', 5)}
        {field(
          'service',
          '',
          <Space wrap spacing={24}>
            {toggle('isSupportReturn', '支持退货')}
            {(!v.noShipping || type === 7) && toggle('isSupportCod', '支持货到付款')}
          </Space>,
          3,
        )}
      </>,
    );

  if (deliver)
    section(
      'delivery',
      type === 4 ? '购买后可见内容' : '直接交付内容',
      <>
        {field('content', '', <DeliveryContent key={type} {...ctx} optional={coveredBySupply(v)} />, 3)}
        {field(
          'files',
          '交付附件',
          <DeliveryFilesField productId={productId} />,
          3,
          false,
          productId ? '附件单独保存，上传和删除立即生效。' : '',
        )}
      </>,
    );

  section(
    'vendors',
    '供应商',
    ordered('supplierIds', '供应商', 'vendor', options.suppliersId),
    '第一家为主供应商',
  );
  section(
    'seo',
    '搜索优化',
    <>
      {input('keywords', '搜索关键词', '用空格分隔多个关键词')}
      {input('seoIdentification', 'SEO 标识', '小写字母、数字和中划线', 2)}
      {input('seoTitle', 'SEO 标题', v.productName || '留空时使用商品名称', 3, 150)}
      {field(
        'seoDescription',
        'SEO 描述',
        <TextArea
          rows={4}
          maxCount={400}
          maxLength={400}
          value={v.seoDescription}
          onChange={(value) => set('seoDescription', value)}
          placeholder={v.productBrief || t('留空时使用商品描述')}
        />,
        3,
      )}
      <div className="pe-span-3 pw-serp">
        <small>{t('搜索结果示意')}</small>
        <strong>{v.seoTitle || v.productName || t('商品名称')}</strong>
        <span>
          {location.host}/{v.seoIdentification || '…'}
        </span>
        <div>{v.seoDescription || v.productBrief || t('填写描述后在此预览')}</div>
      </div>
    </>,
    '选填',
  );
  section(
    'note',
    '内部备注',
    field(
      'remark',
      '',
      <InternalNote
        draft={noteDraft}
        edit={(value) => {
          editNote(value);
          if (value !== undefined) setDirty(true);
        }}
        value={v.remark}
        onChange={(text) => set('remark', text)}
        suppliers={v.supplierIds.map(
          (id: number) => options.suppliersId?.find((x) => x.value === id)?.label || '#' + id,
        )}
      />,
      3,
    ),
    '仅后台可见',
  );
  return createPortal(
    <div
      className="pw-screen"
      role="dialog"
      aria-modal="true"
      aria-label={t(productId ? '编辑商品' : '新增商品')}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !document.querySelector('.semi-modal-wrap,.semi-sidesheet'))
          expanded ? setExpanded(false) : close();
      }}
    >
      <header className="pw-bar">
        <button className="pw-back" onClick={close} disabled={saving} title={t('返回商品列表')}>
          <ArrowLeft size={18} />
        </button>
        <strong>{t(productId ? '编辑商品' : '新增商品')}</strong>
        <nav aria-label={t('商品编辑导航')}>
          {tabs.map(({ id, label, icon: Icon }) => (
            <button key={id} aria-current={active === id ? 'page' : undefined} onClick={() => activate(id)}>
              <Icon size={16} />
              {t(label)}
              {Object.keys(errors).some((key) => (errorTabs[key] || 'basic') === id) && <i />}
            </button>
          ))}
        </nav>
        <button className="pw-mobile" title={t('商城预览')} onClick={() => setExpanded(true)}>
          <Smartphone size={18} />
        </button>
        <label className="pe-toggle">
          <Switch
            size="small"
            checked={!!v.productStatus}
            disabled={saving || !!pending || loading || !!loadError}
            onChange={(checked) => set('productStatus', Number(checked))}
          />
          {t(v.productStatus ? '上架' : '下架')}
        </label>
        <Button
          theme="solid"
          icon={<Check size={15} />}
          disabled={uploading || loading || !!loadError || saving}
          loading={saving}
          onClick={submit}
        >
          {t(
            pending
              ? '重试未完成步骤'
              : productId
                ? '保存修改'
                : v.productStatus
                  ? '保存并上架'
                  : '保存为下架',
          )}
        </Button>
      </header>
      {(failure || errorCount > 0 || binds || uploading) && (
        <div className="pw-alert" aria-live="polite">
          {failure ? (
            <div className="pe-error" role="alert">
              {pending && (
                <strong>
                  {t('商品已保存')} #{pending.id} · {pending.held && t('暂未上架')}{' '}
                </strong>
              )}
              {failure}
            </div>
          ) : errorCount ? (
            <Button type="danger" theme="borderless" onClick={firstError}>
              {t('有 {count} 处需要检查', { count: errorCount })}
            </Button>
          ) : binds ? (
            <span className="pe-muted">
              {t(v.productStatus ? '保存时先下架，完成货源绑定后再上架。' : '商品与货源将一并保存。')}
            </span>
          ) : uploading ? (
            t('正在上传详情图片…')
          ) : null}
        </div>
      )}
      {loading || loadError ? (
        <div className="pe-loading">
          {loading ? (
            <Spin size="large" />
          ) : (
            <Space>
              {loadError}
              <Button onClick={() => setReload((n) => n + 1)}>{t('重试')}</Button>
            </Space>
          )}
        </div>
      ) : (
        <div className="pw-body">
          <main className="pw-scroll" ref={scroller}>
            <div
              className="pe-sections"
              ref={(el) => {
                el?.toggleAttribute('inert', saving || !!pending);
              }}
            >
              {sections.map((s) => {
                const tab = tabs.find((tab) => tab.sections.includes(s.id))!;
                if (!visited.has(tab.id) && !(type >= 7 && s.id === 'source')) return null;
                const Icon = icons[s.id] || tab.icon;
                return (
                  <section hidden={active !== tab.id} key={s.id} data-section={s.id}>
                    <header>
                      <Icon size={18} />
                      <h3>{t(s.title)}</h3>
                      {s.note && <span className="pe-muted">{t(s.note)}</span>}
                      {s.id === 'basic' && productId && (
                        <Tag>
                          {t(productTypeLabels[type])} · #{productId}
                        </Tag>
                      )}
                    </header>
                    <div className="pe-grid">{s.body}</div>
                  </section>
                );
              })}
            </div>
          </main>
          <ProductLivePreview
            focusKey={active === 'fulfill' || active === 'sales' ? trial : undefined}
            v={v}
            productId={productId}
            services={options.productServiceIds}
            active={active}
            expanded={expanded}
            setExpanded={setExpanded}
          />
        </div>
      )}
    </div>,
    document.body,
  );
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
    <Modal title={t('AI智能消除')} visible={visible} footer={null} onCancel={onCancel} width={620}>
      <Text type="tertiary" size="small" style={{ display: 'block', marginBottom: 10 }}>
        {t('消除图片中的文字水印（调用 AI 图片智能消除服务）。')}
      </Text>
      <div className="ai-erase-grid">
        {imgUrls.map((url) => (
          <div key={url} className="ai-erase-item">
            <img src={url} alt="" />
            <Button size="small" loading={erasing === url} onClick={() => erase(url)}>
              {t('消除文字')}
            </Button>
          </div>
        ))}
      </div>
    </Modal>
  );
}
