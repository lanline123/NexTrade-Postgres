import LoadingSkeleton from '../framework/LoadingSkeleton';
import { useEffect, useState } from 'react';
import {
  Avatar,
  Button,
  Card,
  Input,
  InputNumber,
  Popconfirm,
  Popover,
  Dropdown,
  Space,
  Spin,
  Switch,
  Checkbox,
  Select,
  Tag,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { IconMore, IconEdit, IconBox, IconGridView, IconList, IconPlus, IconRefresh, IconSearch } from '@douyinfe/semi-icons';
import { apiGet, apiPost, isDemo } from '../api';
import { FilterChip, ListPager, SelectionBar, StatusBadge, StatusFilter, useListWidth, type StatusTone } from '../framework/ListControls';
import EmptyState from '../framework/EmptyState';
import { confirmAction, confirmDelete } from '../framework/confirm';
import { formatListAmount } from '../framework/valueFormat';
import { getRefData } from '../refData';
import { useI18n } from '../i18n';
import { mockProductPage } from '../mock';
import type { PageResult, ProductRow } from '../types';
import ProductFormDrawer from '../components/ProductFormDrawer';
import { productTypeLabels } from '../components/ProductTypeSelector';
import ProductTranslateModal from '../components/ProductTranslateModal';

import './Products.css';

const { Text } = Typography;

/** 列表页签（对齐旧版 List.vue：出售中/下架/待审核/审核失败/回收站）。 */
const buildStatusOptions = (t: (key: string) => string) => [
  { label: t('全部状态'), value: '' },
  { label: t('在售'), value: '1' },
  { label: t('下架'), value: '0' },
  { label: t('待审核'), value: 'check:0' },
  { label: t('审核失败'), value: 'check:2' },
  { label: t('回收站'), value: 'recycle' },
];

interface Option {
  id: number;
  name: string;
}

/** GET /product/product/skuList 返回的规格行（ProductStockPop 契约所需字段） */
interface SkuRow {
  skuId: number;
  skuValue?: string;
  skuSn?: string;
  skuStock?: number;
  isEnabled?: number;
}

/** 规格值展示：a|b → a;b（对齐旧版 formatSpecValue） */
const formatSkuValue = (value?: string) =>
  (value || '')
    .split('|')
    .map((item) => item.trim())
    .filter(Boolean)
    .join(';') || '-';

/**
 * 库存编辑弹层（对应原版 ProductStockPop.vue）：
 * 打开时用 GET /product/product/skuList 拉规格库存；多规格逐行改库存，
 * 保存走 POST /product/product/updateField {field:'productSku', val:[{skuId, skuStock}]}；
 * 单规格/无规格时编辑商品库存，保存 field='productStock'。
 */
function StockPopover({
  productId,
  stock,
  onSaved,
}: {
  productId: number;
  stock: number;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [skus, setSkus] = useState<SkuRow[]>([]);
  const [singleStock, setSingleStock] = useState<string>(String(stock || 0));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible || !productId || isDemo()) return;
    let alive = true;
    setLoading(true);
    setSkus([]);
    apiGet<PageResult<SkuRow>>('/product/product/skuList', { id: productId, page: 1, size: 100 })
      .then((result) => {
        if (!alive) return;
        const records = (result?.records || []).filter((item) => Number(item.isEnabled ?? 1) !== 0);
        setSkus(records);
        if (!records.length) setSingleStock(String(stock || 0));
      })
      .catch((error) => alive && Toast.error({ content: error.message }))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, productId]);

  const save = async () => {
    if (isDemo()) {
      Toast.warning({ content: t('演示模式不支持操作') });
      return;
    }
    if (skus.length > 0) {
      const empty = skus.find((item) => item.skuStock === undefined || item.skuStock === null || String(item.skuStock) === '');
      if (empty) {
        Toast.error({ content: t('请填写库存') });
        return;
      }
    } else if (singleStock === '') {
      Toast.error({ content: t('请填写库存') });
      return;
    }
    setSaving(true);
    try {
      if (skus.length > 0) {
        await apiPost('/product/product/updateField', {
          id: productId,
          field: 'productSku',
          val: skus.map((item) => ({ skuId: item.skuId, skuStock: Number(item.skuStock || 0) })),
        });
      } else {
        await apiPost('/product/product/updateField', {
          id: productId,
          field: 'productStock',
          val: Number(singleStock || 0),
        });
      }
      Toast.success({ content: t('操作成功') });
      setVisible(false);
      onSaved();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Popover
      trigger="custom"
      visible={visible}
      onClickOutSide={() => setVisible(false)}
      content={
        <div style={{ width: skus.length > 0 ? 320 : 180, padding: 4 }}>
          <Spin spinning={loading}>
            {skus.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 280, overflowY: 'auto' }}>
                {skus.map((item) => (
                  <div key={item.skuId} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {formatSkuValue(item.skuValue)}
                      </div>
                      {item.skuSn ? (
                        <Text type="tertiary" size="small">
                          {item.skuSn}
                        </Text>
                      ) : null}
                    </div>
                    <InputNumber
                      precision={0}
                      min={0}
                      style={{ width: 100 }}
                      value={Number(item.skuStock || 0)}
                      onChange={(next) =>
                        setSkus((current) =>
                          current.map((row) =>
                            row.skuId === item.skuId ? { ...row, skuStock: Number(next || 0) } : row,
                          ),
                        )
                      }
                    />
                  </div>
                ))}
              </div>
            ) : (
              <InputNumber
                precision={0}
                min={0}
                style={{ width: 140 }}
                value={Number(singleStock || 0)}
                onChange={(next) => setSingleStock(String(Number(next || 0)))}
              />
            )}
          </Spin>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
            <Button size="small" onClick={() => setVisible(false)}>
              {t('取消')}
            </Button>
            <Button size="small" theme="solid" type="primary" loading={saving} onClick={save}>
              {t('保存')}
            </Button>
          </div>
        </div>
      }
    >
      <button
        type="button"
        aria-label={t('编辑库存') + ' · ' + stock}
        style={{ border: 0, padding: 0, color: 'inherit', background: 'none', font: 'inherit', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 2 }}
        onClick={(event) => {
          event.stopPropagation();
          setVisible(true);
        }}
      >
        {stock}
        <IconEdit size="small" style={{ color: 'var(--semi-color-text-2)' }} />
      </button>
    </Popover>
  );
}

export default function Products() {
  const { t } = useI18n();
  const statusOptions = buildStatusOptions(t);
  const { ref: resultsRef, width: resultsWidth } = useListWidth();
  const [rows, setRows] = useState<ProductRow[]>(isDemo() ? mockProductPage.records : []);
  const [total, setTotal] = useState(isDemo() ? mockProductPage.total : 0);
  const [categoryId, setCategoryId] = useState<number>();
  const [brandId, setBrandId] = useState<number>();
  const [grid, setGrid] = useState(false);
  const compact = resultsWidth > 0 && resultsWidth < 860;
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');
  const [loadError, setLoadError] = useState('');
  const [pageSize, setPageSize] = useState(10);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(!isDemo());
  const [reloadKey, setReloadKey] = useState(0);
  const [categories, setCategories] = useState<Option[]>(isDemo() ? [
    { id: 1010, name: '拆解设备' },
    { id: 1011, name: '环保设备' },
    { id: 1012, name: '自动化' },
  ] : []);
  const [brands, setBrands] = useState<Option[]>(isDemo() ? [{ id: 2, name: '万物新生' }] : []);
  const [modalOpen, setModalOpen] = useState(
    () => new URLSearchParams(window.location.search).get('modal') === 'product',
  );
  const [editingId, setEditingId] = useState<number | undefined>(undefined);
  /** 在售状态切换中的商品（防重复点击） */
  const [salePendingId, setSalePendingId] = useState<number | undefined>(undefined);
  /** 批量选择（对齐旧版批量操作栏） */
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  /** 商品多语言翻译弹窗（对齐旧版 BatchTranslateDialog） */
  const [translateTarget, setTranslateTarget] = useState<number | undefined>(undefined);
  /** URL 携带的商品 ID 过滤（如库存预警「相关商品」跳转） */
  const [urlProductIds, setUrlProductIds] = useState<number[]>(() => {
    const raw = new URLSearchParams(window.location.search).get('productIds') || '';
    return raw
      .split(',')
      .map((item) => Number(item.trim()))
      .filter((item) => Number.isFinite(item) && item > 0);
  });

  useEffect(() => {
    if (isDemo()) return;
    let alive = true;
    // 分类/品牌是参考数据：走共享层（refData），会话内只拉一次、多页共享，
    // 分类/品牌设置页保存后自动失效（见 refData 的失效规则）
    getRefData(
      'catAndBrand',
      () => apiGet<{ catList: Array<{ categoryId: number; categoryName: string; parentId?: number }>; brandList: Array<{ brandId: number; brandName: string; firstWord?: string; brandLogo?:string }> }>(
        '/product/product/catAndBrandList',
      ),
      { persist: true },
    )
      .then((result) => {
        if (!alive) return;
        const cats = result.catList || [];
        const byId = new Map(cats.map(item => [item.categoryId, item]));
        setCategories(cats.map(item => {
          const names = [item.categoryName];
          const seen = new Set([item.categoryId]);
          let parent = byId.get(item.parentId || 0);
          while (parent && !seen.has(parent.categoryId)) {
            names.unshift(parent.categoryName);
            seen.add(parent.categoryId);
            parent = byId.get(parent.parentId || 0);
          }
          return { id: item.categoryId, name: names.join(' / ') };
        }));
        setBrands((result.brandList || []).map((item) => ({ id: item.brandId, name: item.brandName, firstWord:item.firstWord, brandLogo:item.brandLogo })));
      })
      .catch(error => alive && Toast.error({ content: error.message || t('加载商品类目与品牌失败') }));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (isDemo()) {
      const term = appliedKeyword.toLowerCase();
      const matching = mockProductPage.records.filter(row => {
        if (urlProductIds.length && !urlProductIds.includes(row.productId)) return false;
        if (categoryId && row.categoryId !== categoryId) return false;
        if (brandId && row.brandId !== brandId) return false;
        if (term && ![row.productName, row.productSn].some(value => value?.toLowerCase().includes(term))) return false;
        if (status === 'recycle') return false;
        if (status.startsWith('check:')) return row.checkStatus === Number(status.slice(6));
        return !status || row.productStatus === Number(status);
      });
      setRows(matching.slice((page - 1) * pageSize, page * pageSize));
      setTotal(matching.length);
      return;
    }
    let alive = true;
    setLoading(true);
    setLoadError('');
    apiGet<PageResult<ProductRow>>('/product/product/list', {
      page,
      pageSize,
      categoryId, brandId,
      keyword: appliedKeyword || undefined,
      // 页签映射（对齐旧版 onTabChange）：
      // check:N → checkStatus=N；recycle → isDelete=1；其余 → productStatus
      ...(status.startsWith('check:')
        ? { checkStatus: Number(status.split(':')[1]), isDelete: 0 }
        : status === 'recycle'
          ? { isDelete: 1 }
          : { productStatus: status || undefined, isDelete: 0 }),
      productIds: urlProductIds.length ? urlProductIds.join(',') : undefined,
    })
      .then((result) => {
        if (!alive) return;
        if (page > 1 && !result.records?.length) {
          setPage(Math.max(1, Math.min(page - 1, Math.ceil(result.total / pageSize))));
          return;
        }
        setRows(result.records || []);
        setTotal(result.total || 0);
      })
      .catch((error) => {
        if (!alive) return;
        setLoadError(error.message || t('加载失败'));
        setRows([]);
        setTotal(0);
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [page, pageSize, appliedKeyword, categoryId, brandId, status, reloadKey, urlProductIds]);

  useEffect(() => {
    setSelectedIds([]);
  }, [page, pageSize, appliedKeyword, categoryId, brandId, status, reloadKey, urlProductIds]);

  const clearRelated = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('productIds');
    window.history.replaceState(window.history.state, '', url);
    setUrlProductIds([]);
    setPage(1);
  };

  const reset = () => {
    setKeyword('');
    setAppliedKeyword('');
    setCategoryId(undefined);
    setBrandId(undefined);
    setStatus('');
    clearRelated();
  };

  useEffect(() => {
    const term = keyword.trim();
    if (term === appliedKeyword) return;
    const timer = window.setTimeout(() => {
      setAppliedKeyword(term);
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [keyword, appliedKeyword]);

  const search = () => {
    setAppliedKeyword(keyword.trim());
    setPage(1);
    setReloadKey((key) => key + 1);
  };

  const [changingStatus, setChangingStatus] = useState<number[]>([]);
  const toggleStatus = async (record: ProductRow) => {
    if (changingStatus.includes(record.productId)) return;
    if (isDemo()) {
      Toast.warning({ content: t('演示模式不支持操作') });
      return;
    }
    try {
      setChangingStatus(ids => [...ids, record.productId]);
      const next = Number(record.productStatus) === 1 ? 0 : 1;
      await apiPost('/product/product/batch', {
        ids: [record.productId],
        type: next ? 'up' : 'down',
      });
      Toast.success({ content: next === 1 ? t('商品已上架') : t('商品已下架') });
      setReloadKey((key) => key + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
    } finally {
      setChangingStatus(ids => ids.filter(id => id !== record.productId));
    }
  };

  /** 在售状态切换（v5.8.61，对齐原版 List.vue changeSaleStatus：POST /product/product/saleStatus） */
  const changeSaleStatus = async (record: ProductRow, val: number) => {
    if (isDemo()) {
      Toast.warning({ content: t('演示模式不支持操作') });
      return;
    }
    setSalePendingId(record.productId);
    try {
      await apiPost('/product/product/saleStatus', {
        productId: record.productId,
        saleStatus: val,
        saleBanTime: 0,
      });
      Toast.success({ content: val === 1 ? t('商品已设为可售') : t('商品已设为禁售') });
      setReloadKey((key) => key + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
    } finally {
      setSalePendingId(undefined);
    }
  };

  const remove = async (record: ProductRow) => {
    if (isDemo()) {
      Toast.warning({ content: t('演示模式不支持操作') });
      return;
    }
    try {
      await apiPost('/product/product/del', { id: record.productId });
      Toast.success({ content: t('商品已删除') });
      setReloadKey((key) => key + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('删除失败') });
    }
  };

  /** 复制商品（对齐旧版 List.vue「复制」：POST /product/product/copy {id}）。 */
  const copyProduct = async (record: ProductRow) => {
    if (isDemo()) {
      Toast.warning({ content: t('演示模式不支持操作') });
      return;
    }
    try {
      await apiPost('/product/product/copy', { id: record.productId });
      Toast.success({ content: t('商品已复制') });
      setReloadKey((key) => key + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('复制失败') });
    }
  };

  /** 单商品批量操作（行内「移入回收站 / 还原」）。 */
  const submitRowBatch = async (type: 'recycle' | 'restore', record: ProductRow) => {
    if (isDemo()) {
      Toast.warning({ content: t('演示模式不支持操作') });
      return;
    }
    try {
      await apiPost('/product/product/batch', { ids: [record.productId], type });
      Toast.success({ content: type === 'recycle' ? t('商品已移入回收站') : t('商品已还原') });
      setReloadKey((key) => key + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
    }
  };

  /** 行内排序编辑（对齐旧版 PopForm 排序：updateField field=sortOrder）。 */
  const updateSort = async (record: ProductRow, value: number) => {
    if (isDemo()) return;
    try {
      await apiPost('/product/product/updateField', {
        id: record.productId,
        field: 'sortOrder',
        val: Number(value || 0),
      });
      Toast.success({ content: t('排序已更新') });
      setReloadKey((key) => key + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
    }
  };

  /** 批量操作（对齐旧版 onBatchSubmit：up/down/recycle/restore/audit/del）。 */
  const batchSubmit = async (type: 'up' | 'down' | 'recycle' | 'restore' | 'audit' | 'del') => {
    if (isDemo()) {
      Toast.warning({ content: t('演示模式不支持操作') });
      return;
    }
    if (selectedIds.length === 0) return;
    const successText: Record<string, string> = {
      up: t('商品已上架'),
      down: t('商品已下架'),
      recycle: t('商品已移入回收站'),
      restore: t('商品已还原'),
      audit: t('批量审核通过'),
      del: t('商品已删除'),
    };
    try {
      await apiPost('/product/product/batch', { ids: selectedIds, type });
      Toast.success({ content: successText[type] });
      setSelectedIds([]);
      setReloadKey((key) => key + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
    }
  };

  const openEditor = (id?: number) => {
    setEditingId(id);
    setModalOpen(true);
  };
  const filtered = Boolean(appliedKeyword || categoryId || brandId || urlProductIds.length || status);
  const auditStates: Record<number, { color: StatusTone; text: string }> = {
    0: { color: 'warning', text: t('待审核') },
    1: { color: 'positive', text: t('已通过') },
    2: { color: 'danger', text: t('未通过') },
  };

  return (
    <>
      <Card className="table-card framework-list products-list">
        <div className="catalog-top">
          <StatusFilter label={t('商品状态')} value={status}
            options={statusOptions.map(item => item.value === status && !loading && !loadError ? { ...item, count: total } : item)}
            onChange={(next) => { setStatus(next); setPage(1); }} />
          <Button theme="solid" icon={<IconPlus />} onClick={() => openEditor()}>{t('新增商品')}</Button>
        </div>
        <div className="catalog-tools">
          <Input showClear prefix={<IconSearch />} aria-label={t('搜索商品名称 / 编号')} placeholder={t('搜索商品名称 / 编号')}
            value={keyword} onChange={setKeyword} onEnterPress={search}
            onClear={() => { setKeyword(''); setAppliedKeyword(''); setPage(1); }} />
          <Select filter showClear aria-label={t('商品分类')} placeholder={t('全部分类')} value={categoryId}
            optionList={categories.map(({ id, name }) => ({ value: id, label: name }))}
            onChange={id => { setCategoryId(Number(id) || undefined); setPage(1); }} />
          <Select filter showClear aria-label={t('商品品牌')} placeholder={t('全部品牌')} value={brandId}
            optionList={brands.map(({ id, name }) => ({ value: id, label: name }))}
            onChange={id => { setBrandId(Number(id) || undefined); setPage(1); }} />
          {(filtered || keyword) && <Button theme="borderless" type="tertiary" onClick={reset}>{t('重置')}</Button>}
          <div className="catalog-display">
            <Button theme="borderless" type="tertiary" title={t('刷新')} aria-label={t('刷新')} loading={loading}
              icon={<IconRefresh />} onClick={() => setReloadKey(key => key + 1)} />
            {!compact && <div className="catalog-views">
              <button type="button" aria-pressed={!grid} title={t('列表视图')} aria-label={t('列表视图')} onClick={() => setGrid(false)}><IconList /></button>
              <button type="button" aria-pressed={grid} title={t('卡片视图')} aria-label={t('卡片视图')} onClick={() => setGrid(true)}><IconGridView /></button>
            </div>}
          </div>
        </div>
        {urlProductIds.length > 0 && <div className="framework-active-filters">
          <FilterChip onRemove={clearRelated}>{t('相关商品') + ' · ' + urlProductIds.length}</FilterChip>
        </div>}
        <SelectionBar count={selectedIds.length} onClear={() => setSelectedIds([])}>
          <Space spacing={4} wrap>
            <Popconfirm title={t('您确认要批量上架吗？')} onConfirm={() => batchSubmit('up')}>
              <Button size="small">{t('批量上架')}</Button>
            </Popconfirm>
            <Popconfirm title={t('您确认要批量下架吗？')} onConfirm={() => batchSubmit('down')}>
              <Button size="small">{t('批量下架')}</Button>
            </Popconfirm>
            {status !== 'recycle' && (
              <Popconfirm okType="danger" title={t('您确认要批量移入回收站吗？')} onConfirm={() => batchSubmit('recycle')}>
                <Button size="small">{t('批量移入回收站')}</Button>
              </Popconfirm>
            )}
            {status === 'recycle' && (
              <Popconfirm title={t('您确认要批量还原吗？')} onConfirm={() => batchSubmit('restore')}>
                <Button size="small">{t('批量还原')}</Button>
              </Popconfirm>
            )}
            {status === 'check:0' && (
              <Popconfirm title={t('您确认要批量通过审核吗？')} onConfirm={() => batchSubmit('audit')}>
                <Button size="small">{t('批量通过审核')}</Button>
              </Popconfirm>
            )}
            {status === 'recycle' && (
              <Popconfirm okType="danger" title={t('您确认要批量删除吗？删除后不可恢复')} onConfirm={() => batchSubmit('del')}>
                <Button size="small" type="danger">{t('批量删除')}</Button>
              </Popconfirm>
            )}
          </Space>
        </SelectionBar>
        <div className="framework-results" ref={resultsRef} aria-busy={loading}>
          {!rows.length ? loading ? <LoadingSkeleton /> : loadError ? (
            <EmptyState variant="error" description={loadError} onAction={() => setReloadKey(key => key + 1)} />
          ) : filtered ? <EmptyState variant="filtered" onAction={reset} /> : <EmptyState /> : (
            <Spin spinning={loading}>
              <table className="catalog-table" data-grid={grid || compact} aria-label={t('商品列表')}>
                <thead><tr>
                  <th><Checkbox aria-label={t('全选本页')} checked={selectedIds.length === rows.length}
                    indeterminate={selectedIds.length > 0 && selectedIds.length < rows.length}
                    onChange={e => setSelectedIds(e.target.checked ? rows.map(row => row.productId) : [])} />
                    {(grid || compact) && <span className="catalog-select-label">{t('全选本页')}</span>}
                  </th>
                  <th>{t('商品')}</th><th>{t('销售价')}</th><th>{t('库存')}</th>
                  <th>{t('上架状态')} / {t('审核')}</th><th>{t('允许销售')}</th>
                  <th>{t('排序')}</th><th>{t('操作')}</th>
                </tr></thead>
                <tbody>{rows.map(record => {
                  const selected = selectedIds.includes(record.productId);
                  const onSale = Number(record.saleStatus ?? 1) === 1;
                  const audit = auditStates[record.checkStatus] || auditStates[0];
                  const type = productTypeLabels[record.isDish ? 9 : record.productType ?? -1];
                  return (
                    <tr key={record.productId} data-selected={selected}>
                      <td><Checkbox aria-label={record.productName} checked={selected}
                        onChange={e => setSelectedIds(ids => e.target.checked ? [...ids, record.productId] : ids.filter(id => id !== record.productId))} /></td>
                      <td>
                        <div className="product-cell">
                          {record.picThumb ? <Avatar shape="square" src={record.picThumb} style={{ width: 48, height: 48 }} /> :
                            <div className="product-thumb"><IconBox size="large" /></div>}
                          <div>
                            <button className="product-name" type="button" title={record.productName}
                              onClick={() => openEditor(record.productId)}>{record.productName}</button>
                            <div className="catalog-meta">
                              {type && <Tag size="small" color="grey">{t(type)}</Tag>}
                              <span title={record.productSn}>{record.productSn || '—'}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td data-label={t('销售价')}><span className="money">{formatListAmount(record.productPrice)}</span></td>
                      <td data-label={t('库存')} data-empty={record.productStock === 0}>
                        {record.productType === 3 ? record.productStock : <StockPopover productId={record.productId}
                          stock={Number(record.productStock || 0)} onSaved={() => setReloadKey(key => key + 1)} />}
                      </td>
                      <td><div className="catalog-state">
                        <StatusBadge tone={record.productStatus === 1 ? 'positive' : 'neutral'}>
                          {t(record.productStatus === 1 ? '在售' : '下架')}
                        </StatusBadge>
                        <span data-audit={audit.color}>{audit.text}</span>
                      </div></td>
                      <td data-label={t('允许销售')}>
                        <Popconfirm
                          title={onSale ? t('确定将所选商品设为禁售状态吗?') : t('确定将所选商品设为可售状态吗?')}
                          onConfirm={() => changeSaleStatus(record, onSale ? 0 : 1)}
                        >
                          <Switch
                            size="small"
                            aria-label={t('允许销售') + ' · ' + record.productName}
                            checked={onSale}
                            loading={salePendingId === record.productId}
                          />
                        </Popconfirm>
                      </td>
                      <td data-label={t('排序')}>
                        <InputNumber
                          size="small"
                          style={{ width: 60 }}
                          precision={0}
                          disabled={isDemo()}
                          aria-label={t('排序') + ' · ' + record.productName}
                          defaultValue={Number(record.sortOrder || 0)}
                          onBlur={(event) => {
                            const next = Number((event.target as HTMLInputElement)?.value || 0);
                            if (next !== Number(record.sortOrder || 0)) updateSort(record, next);
                          }}
                        />
                      </td>
                      <td>
                        <Space spacing={4}>
                          <Button
                            theme="borderless"
                            size="small"
                            onClick={() => openEditor(record.productId)}
                          >
                            {t('编辑')}
                          </Button>
                          <Button theme="borderless" size="small" loading={changingStatus.includes(record.productId)} onClick={() => toggleStatus(record)}>
                            {Number(record.productStatus) === 1 ? t('下架') : t('上架')}
                          </Button>
                          <Dropdown trigger="click" position="bottomRight" menu={[
                            { node: 'item', name: t('复制'), onClick: () => copyProduct(record) },
                            { node: 'item', name: t('翻译'), onClick: () => setTranslateTarget(record.productId) },
                            { node: 'divider' },
                            { node: 'item', name: status === 'recycle' ? t('还原') : t('移入回收站'),
                              onClick: () => confirmAction({
                                title: status === 'recycle' ? t('确定将该商品还原吗？') : t('确定把该商品移入回收站吗？'),
                                content: record.productName,
                                danger: status !== 'recycle',
                                onOk: () => submitRowBatch(status === 'recycle' ? 'restore' : 'recycle', record),
                              }) },
                            { node: 'item', name: t('删除'), type: 'danger',
                              onClick: () => confirmDelete({
                                title: t('确定删除该商品？'), content: record.productName,
                                okText: t('删除'), onOk: () => remove(record),
                              }) },
                          ]}>
                            <Button theme="borderless" type="tertiary" size="small" aria-label={t('更多') + ' · ' + record.productName} icon={<IconMore />} />
                          </Dropdown>
                        </Space>
                      </td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </Spin>
          )}
          <ListPager page={page} pageSize={pageSize} total={total} onChange={setPage}
            onSizeChange={size => { setPageSize(size); setPage(1); }} />
        </div>
      </Card>

      <ProductFormDrawer
        visible={modalOpen}
        productId={editingId}
        categories={categories}
        brands={brands}
        onCancel={() => setModalOpen(false)}
        onSaved={() => setReloadKey((key) => key + 1)}
      />

      <ProductTranslateModal
        visible={translateTarget !== undefined}
        productId={translateTarget}
        onCancel={() => setTranslateTarget(undefined)}
        onSaved={() => setReloadKey((key) => key + 1)}
      />
    </>
  );
}
