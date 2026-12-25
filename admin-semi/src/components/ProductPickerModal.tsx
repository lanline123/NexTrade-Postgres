/** 装修选品共用弹窗，按选择顺序跨页保留商品。 */
import { useEffect, useRef, useState } from 'react';
import { Button, Input, Modal, Pagination, Spin, Toast, Typography } from '@douyinfe/semi-ui';
import { IconChevronDown, IconChevronRight, IconSearch, IconTick } from '@douyinfe/semi-icons';
import { apiGet } from '../api';
import { useI18n } from '../i18n';
import ProductShopTag, { type ProductShop } from './ProductShopTag';
import './ProductPickerModal.css';

const { Text } = Typography;

/** 每页商品数（2026-11-21 改版 20 → 40；同日续改随弹窗放大与卡片收紧提升至 60，
 * 后端 list 仓储层 size 上限 clamp 200、管理链直通，60 在限内） */
const PAGE_SIZE = 60;

export interface ProductRow extends ProductShop {
  productId: number;
  productName?: string;
  productPrice?: number | string;
  picUrl?: string;
  picThumb?: string;
}

interface CategoryNode {
  categoryId: number;
  categoryName: string;
  children: CategoryNode[];
}

function normalizeCategoryTree(nodes: any): CategoryNode[] {
  if (!Array.isArray(nodes)) return [];
  return nodes
    .map((node) => ({
      categoryId: Number(node?.categoryId),
      categoryName: String(node?.categoryName || ''),
      children: normalizeCategoryTree(node?.children),
    }))
    .filter((node) => Number.isFinite(node.categoryId) && node.categoryId > 0);
}

export default function ProductPickerModal({
  visible,
  selectedIds,
  multiple = true,
  showShop = false,
  max,
  onOk,
  onCancel,
}: {
  visible: boolean;
  selectedIds: number[];
  multiple?: boolean;
  showShop?: boolean;
  /** 最多可选数量（不传 = 不限）；H5 商品来源字段沿旧口径传 50 */
  max?: number;
  onOk: (ids: number[], rows: ProductRow[]) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [keyword, setKeyword] = useState('');
  const [rows, setRows] = useState<ProductRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<number[]>(selectedIds);
  /** 已选行的信息缓存：onOk 时按 picked 顺序回传，调用方（商品/图集/主图卡）才能拿到缩略图与价格。 */
  const rowsByIdRef = useRef<Map<number, ProductRow>>(new Map());
  /** 左侧类目栏：0 = 全部商品；类目树每次打开时拉取，失败只保留「全部商品」不阻断选品。 */
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [categoryId, setCategoryId] = useState(0);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());

  const [review, setReview] = useState(false);
  const [failed, setFailed] = useState(false);
  const requestId = useRef(0);
  const grid = useRef<HTMLDivElement>(null);
  const load = (nextPage = page, nextKeyword = keyword, nextCategoryId = categoryId) => {
    const current = ++requestId.current;
    setReview(false);
    setFailed(false);
    setLoading(true);
    if (grid.current) grid.current.scrollTop = 0;
    apiGet<{ records?: ProductRow[]; list?: ProductRow[]; total?: number }>('/product/product/list', {
      keyword: nextKeyword.trim() || undefined,
      page: nextPage,
      size: PAGE_SIZE,
      categoryId: nextCategoryId > 0 ? nextCategoryId : undefined,
    })
      .then((res) => {
        if (current !== requestId.current) return;
        const list = res.records || res.list || [];
        list.forEach((row) => rowsByIdRef.current.set(row.productId, row));
        setRows(list);
        setTotal(Number(res.total ?? list.length));
      })
      .catch(() => {
        if (current !== requestId.current) return;
        setRows([]);
        setTotal(0);
        setFailed(true);
      })
      .finally(() => { if (current === requestId.current) setLoading(false); });
  };

  useEffect(() => {
    if (visible) {
      rowsByIdRef.current.clear();
      setPicked(selectedIds);
      setKeyword('');
      setPage(1);
      setCategoryId(0);
      load(1, '', 0);
      apiGet<any>('/product/category/getAllCategory')
        .then((tree) => {
          const normalized = normalizeCategoryTree(tree);
          setCategories(normalized);
          // 默认展开第一层类目，子类目按需点开
          setExpandedIds(new Set(normalized.map((node) => node.categoryId)));
        })
        .catch(() => setCategories([]));
    }
    return () => { requestId.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // 重新打开时，已选商品可能在其他页。按 ID 补齐，保留已下架或无法读取的 ID 供移除。
  const [, refreshReview] = useState(0);
  useEffect(() => {
    if (!visible || !review) return;
    let alive = true;
    const missing = picked.filter(id => !rowsByIdRef.current.has(id));
    for (let i = 0; i < missing.length; i += PAGE_SIZE) {
      const ids = missing.slice(i, i + PAGE_SIZE);
      apiGet<{ records?: ProductRow[]; list?: ProductRow[] }>('/product/product/list', {
        ids: ids.join(','), page: 1, size: ids.length,
      }).then(res => {
        if (!alive) return;
        const found = res.records || res.list || [];
        found.forEach(row => rowsByIdRef.current.set(row.productId, row));
        if (found.length) refreshReview(n => n + 1);
      }).catch(() => { if (alive) Toast.warning({ content: t('部分商品信息加载失败') }); });
    }
    return () => { alive = false; };
  }, [visible, review, picked, t]);

  const reset = () => {
    setKeyword('');
    setCategoryId(0);
    setPage(1);
    load(1, '', 0);
  };

  const toggle = (row: ProductRow) => {
    if (!review) rowsByIdRef.current.set(row.productId, row);
    setPicked((prev) => {
      if (prev.includes(row.productId)) return prev.filter((id) => id !== row.productId);
      if (!multiple) return [row.productId];
      if (max && prev.length >= max) {
        Toast.warning({ content: t('最多选择 {count} 个商品', { count: max }) });
        return prev;
      }
      return [...prev, row.productId];
    });
  };

  const selectCategory = (id: number) => {
    if (id === categoryId && !review) return;
    setCategoryId(id);
    setPage(1);
    load(1, keyword, id);
  };

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  /** 把类目树按展开状态压平为可见行（带层级深度），供左侧栏渲染。 */
  const visibleCategories: Array<{ node: CategoryNode; depth: number }> = [];
  const walkCategories = (nodes: CategoryNode[], depth: number) => {
    nodes.forEach((node) => {
      visibleCategories.push({ node, depth });
      if (node.children.length && expandedIds.has(node.categoryId)) {
        walkCategories(node.children, depth + 1);
      }
    });
  };
  walkCategories(categories, 0);

  const displayed: ProductRow[] = review
    ? picked.map(productId => rowsByIdRef.current.get(productId) || { productId })
    : rows;
  const confirm = () => onOk(picked, picked.map(id => rowsByIdRef.current.get(id))
    .filter((row): row is ProductRow => !!row));
  return (
    <Modal
      title={t('选择商品')}
      visible={visible}
      width="min(1360px, 94vw)"
      onCancel={onCancel}
      footer={<div className="dec-prod-picker__footer">
        <Button theme={review ? 'light' : 'borderless'} onClick={() => {
          setReview(!review);
          if (grid.current) grid.current.scrollTop = 0;
        }}>
          {review ? t('返回商品列表') : t('只看已选')} · {picked.length}{max ? ' / ' + max : ''}
        </Button>
        <Button theme="light" type="tertiary" onClick={onCancel}>{t('取消')}</Button>
        <Button theme="solid" onClick={confirm}>{t('确定')}</Button>
      </div>}
    >
      <div className="dec-prod-picker">
        <div className="dec-prod-picker__toolbar">
          <Input prefix={<IconSearch />} value={keyword} onChange={setKeyword}
            onEnterPress={() => { setPage(1); load(1); }}
            placeholder={t('搜索商品名称或货号')} showClear
            onClear={() => { setKeyword(''); setPage(1); load(1, ''); }} />
          <Button onClick={() => { setPage(1); load(1); }}>{t('搜索')}</Button>
          <Button theme="borderless" type="tertiary" onClick={reset}>{t('重置筛选')}</Button>
        </div>
        <div className="dec-prod-picker__layout">
          <div className="dec-prod-picker__cats">
            <div
              className={`dec-prod-picker__cat${!review && categoryId === 0 ? ' is-active' : ''}`}
              onClick={() => selectCategory(0)}
            >
              <span className="dec-prod-picker__cat-name">{t('全部商品')}</span>
            </div>
            {visibleCategories.map(({ node, depth }) => {
              const hasChildren = node.children.length > 0;
              const expanded = expandedIds.has(node.categoryId);
              return (
                <div
                  key={node.categoryId}
                  className={`dec-prod-picker__cat${!review && categoryId === node.categoryId ? ' is-active' : ''}`}
                  style={{ paddingLeft: 12 + depth * 16 }}
                  onClick={() => selectCategory(node.categoryId)}
                  title={node.categoryName}
                >
                  {hasChildren ? (
                    <span
                      className="dec-prod-picker__cat-arrow"
                      onClick={(event) => { event.stopPropagation(); toggleExpand(node.categoryId); }}
                    >
                      {expanded ? <IconChevronDown size="small" /> : <IconChevronRight size="small" />}
                    </span>
                  ) : (
                    <span className="dec-prod-picker__cat-arrow is-empty" />
                  )}
                  <span className="dec-prod-picker__cat-name">{node.categoryName}</span>
                </div>
              );
            })}
          </div>
          <div className="dec-prod-picker__main">
            <div className="dec-prod-picker__body" ref={grid}>
              {!review && loading ? <div className="dec-prod-picker__loading"><Spin /></div>
                : !review && failed ? <div className="dec-prod-picker__empty">
                    <Text type="tertiary">{t('商品加载失败')}</Text>
                    <Button theme="borderless" onClick={() => load()}>{t('重新加载')}</Button>
                  </div>
                : !displayed.length ? <div className="dec-prod-picker__empty">
                    <Text type="tertiary">{review ? t('还没有选择商品') : t('没有匹配的商品')}</Text>
                    <Button theme="borderless" onClick={review ? () => setReview(false) : reset}>
                      {review ? t('返回商品列表') : t('重置筛选')}
                    </Button>
                  </div>
                : displayed.map((row) => {
                const position = picked.indexOf(row.productId);
                const active = position >= 0;
                const url = String(row.picThumb || row.picUrl || '');
                return (
                  <button type="button" aria-pressed={active}
                    key={row.productId}
                    className={`dec-prod-picker__card${active ? ' is-active' : ''}`}
                    onClick={() => toggle(row)}
                    title={row.productName || t('商品#{id}', { id: row.productId })}
                  >
                    <div className="dec-prod-picker__pic">
                      {url ? <img src={url} alt="" loading="lazy" /> : <span className="dec-prod-picker__pic-empty">#{row.productId}</span>}
                      {active && <span className="dec-prod-picker__check">{multiple ? position + 1 : <IconTick size="small" />}</span>}
                    </div>
                    <div className="dec-prod-picker__meta">
                      <div className="dec-prod-picker__name">{row.productName || t('商品#{id}', { id: row.productId })}</div>
                      <div className="dec-prod-picker__price">¥{row.productPrice ?? '-'}</div>
                      {showShop && <ProductShopTag product={row} />}
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="dec-prod-picker__pager">
              <span className="dec-prod-picker__total">{review ? t('已选 {count} 个，点击商品移除', { count: picked.length }) : t('共 {count} 个商品', { count: total })}</span>
              {!review && total > PAGE_SIZE && (
                <Pagination
                  currentPage={page}
                  pageSize={PAGE_SIZE}
                  total={total}
                  onPageChange={(p) => { setPage(p); load(p); }}
                  size="small"
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
