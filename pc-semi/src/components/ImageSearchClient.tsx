'use client';

/**
 * 以图搜图（PC）
 * 源码对照：java-b2b2c-overseas-v5.8.61/view/pc/pages/search/image.vue
 * 接口（旧版 api/search/imageSearch.ts，Rust 已迁移）：
 * - GET  /api/search/image/capabilities            能力开关（enabled/pcEnabled/formats）
 * - POST /api/search/image/search  multipart(file, client=pc, size=30) → { searchToken }
 * - POST /api/search/search/getProduct  body { searchToken, ...筛选/排序/分页 } → { records, total }
 * - POST /api/search/search/getFilter   body { searchToken, ... } → { filter: { brand, category } }
 *
 * 游客携带 X-Image-Search-Session（同一会话内上传/筛选/翻页保持一致）；登录态由后端按 token 识别。
 * 错误码：40001 图搜会话过期（需原图重传）、403 功能已关闭、-1 取消、-2 超时。
 */
import type { ReactNode } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Button, Card, Toast, Typography } from '@douyinfe/semi-ui';
import PcHeader from '@/components/PcHeader';
import ProductCard from '@/components/product/ProductCard';
import { useProductColumns } from '@/components/product/use-product-columns';
import '@/components/product/product-card.scss';

import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
const PAGE_SIZE = 30;
const GUEST_SESSION_KEY = 'imageSearchGuestSession';
const PREVIEW_KEY = 'imageSearchPreview';
/** 头部入口（PcImageSearchEntry）暂存待检索图片的键：此前结果页从不读它，入口选图到结果页必丢失（2026-11-22 体检修复） */
const PENDING_ENTRY_KEY = 'pcImageSearchPendingPreview';

interface Capabilities {
  enabled?: boolean;
  pcEnabled?: boolean;
  formats?: string[];
}

interface UploadResult {
  searchToken?: string;
  records?: ProductRecord[];
  total?: number;
  hasMore?: boolean;
  nextCursor?: number;
  candidateInfo?: unknown;
}

interface ImageSearchError {
  code: number;
  message: string;
}

interface ProductRecord {
  productId?: number;
  productName?: string;
  productPrice?: number | string;
  marketPrice?: number | string;
  picThumb?: string;
  picUrl?: string;
  seoLink?: string;
  productSn?: string;
  sales?: number | string;
}

interface FilterBrand {
  id?: string | number;
  brandId?: string | number;
  brandName?: string;
  name?: string;
  firstWord?: string;
}

interface FilterCategory {
  id?: string | number;
  categoryId?: string | number;
  categoryName?: string;
  name?: string;
}

interface FilterEnvelope {
  filter?: {
    brand?: FilterBrand[];
    brands?: FilterBrand[];
    category?: FilterCategory[];
    categories?: FilterCategory[];
  };
}

const SORTS = [
  { key: 'default', label: '默认', sort: '', order: '' },
  { key: 'sale', label: '销量', sort: 'sale', order: 'desc' },
  { key: 'price-asc', label: '价格 ↑', sort: 'price', order: 'asc' },
  { key: 'price-desc', label: '价格 ↓', sort: 'price', order: 'desc' },
  { key: 'time', label: '最新', sort: 'time', order: 'desc' },
];

function readQueryParam(name: string): string {
  if (typeof window === 'undefined') return '';
  return new URLSearchParams(window.location.search).get(name) || '';
}

function authHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const headers: Record<string, string> = {};
  const token = localStorage.getItem('accessToken');
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    let session = sessionStorage.getItem(GUEST_SESSION_KEY) || '';
    if (!/^[A-Za-z0-9_-]{16,80}$/.test(session)) {
      session = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
      sessionStorage.setItem(GUEST_SESSION_KEY, session);
    }
    if (!token) headers['X-Image-Search-Session'] = session;
  } catch {
    // 隐私模式禁用 storage 时后端按匿名处理
  }
  return headers;
}

async function requestJson<T>(path: string, options: { method?: 'GET' | 'POST'; body?: unknown; form?: FormData } = {}): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method: options.method || 'POST',
    credentials: 'include',
    headers: options.form ? authHeaders() : { 'Content-Type': 'application/json', ...authHeaders() },
    body: options.form || (options.body === undefined ? undefined : JSON.stringify(options.body)),
  });
  const text = await response.text();
  let json: any = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw { code: 0, message: i18n.t('接口返回格式异常（HTTP {code}）', { code: response.status }) as string } as ImageSearchError;
  }
  if (!response.ok || (json.code !== undefined && json.code !== 0)) {
    throw { code: Number(json.code ?? response.status), message: String(json.msg || json.message || (i18n.t('请求失败（HTTP {code}）', { code: response.status }) as string)) } as ImageSearchError;
  }
  return (json.data ?? json) as T;
}

function errorText(error: unknown): string {
  const item = error as ImageSearchError;
  if (item?.code === -1) return i18n.t('已取消搜索') as string;
  if (item?.code === -2) return i18n.t('图搜请求超时，请稍后重试') as string;
  if (item?.code === 403) return i18n.t('以图搜图功能已关闭') as string;
  if (item?.code === 40001) return i18n.t('原图已过期，请重新上传图片搜索') as string;
  return item?.message || (i18n.t('以图搜图失败') as string);
}

export default function ImageSearchClient({ footer, headerConfig = null }: { footer?: ReactNode; headerConfig?: Record<string, any> | null }) {
    const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  /** 相似商品网格：卡片统一走 ProductCard，列数按容器宽度算 5~6 列 */
  const imageGridRef = useRef<HTMLDivElement | null>(null);
  const imageColumns = useProductColumns(imageGridRef);
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [capabilitiesLoading, setCapabilitiesLoading] = useState(true);
  const [preview, setPreview] = useState('');
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [filterLoading, setFilterLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [records, setRecords] = useState<ProductRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [brand, setBrand] = useState('');
  const [cat, setCat] = useState('');
  const [priceMin, setPriceMin] = useState('');
  const [priceMax, setPriceMax] = useState('');
  const [sortKey, setSortKey] = useState('default');
  const [brands, setBrands] = useState<Array<{ id: string; name: string }>>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [error, setError] = useState('');

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const available = Boolean(capabilities?.enabled && capabilities?.pcEnabled !== false);
  const formats = (capabilities?.formats?.length ? capabilities.formats : ['JPEG', 'PNG', 'WEBP', 'BMP']).join(' / ');

  const loadFilter = useCallback(async (searchToken: string, options?: { brand?: string; cat?: string; min?: string; max?: string }) => {
    if (!searchToken) return;
    setFilterLoading(true);
    try {
      const body: Record<string, unknown> = { searchToken, brand: options?.brand || undefined, cat: options?.cat || undefined, min: options?.min || undefined, max: options?.max || undefined };
      const result = await requestJson<FilterEnvelope>('search/search/getFilter', { body });
      const filter = result?.filter || {};
      const brandList = (Array.isArray(filter.brand) && filter.brand) || (Array.isArray(filter.brands) && filter.brands) || [];
      const categoryList = (Array.isArray(filter.category) && filter.category) || (Array.isArray(filter.categories) && filter.categories) || [];
      setBrands(brandList.map((item) => ({ id: String(item?.id ?? item?.brandId ?? ''), name: String(item?.brandName ?? item?.name ?? '') })).filter((item) => item.id && item.name));
      setCategories(categoryList.map((item) => ({ id: String(item?.id ?? item?.categoryId ?? ''), name: String(item?.categoryName ?? item?.name ?? '') })).filter((item) => item.id && item.name));
    } catch (caught) {
      const item = caught as ImageSearchError;
      if (item?.code === 40001 || item?.code === 403) setError(errorText(caught));
    } finally {
      setFilterLoading(false);
    }
  }, []);

  const loadResults = useCallback(async (searchToken: string, nextPage: number, options?: { brand?: string; cat?: string; min?: string; max?: string; sortKey?: string }) => {
    if (!searchToken) return;
    setLoading(true);
    setError('');
    try {
      const currentSort = SORTS.find((item) => item.key === (options?.sortKey || 'default')) || SORTS[0];
      const body: Record<string, unknown> = {
        searchToken,
        page: nextPage,
        size: PAGE_SIZE,
        brand: options?.brand || undefined,
        cat: options?.cat || undefined,
        min: options?.min || undefined,
        max: options?.max || undefined,
        sort: currentSort.sort || undefined,
        order: currentSort.order || undefined,
      };
      const result = await requestJson<{ records?: ProductRecord[]; total?: number }>('search/search/getProduct', { body });
      setRecords(Array.isArray(result?.records) ? result.records : []);
      setTotal(Number(result?.total || 0));
      setSearched(true);
      if (!result?.records?.length) Toast.info({ content: '没有找到相似商品' });
    } catch (caught) {
      const item = caught as ImageSearchError;
      setError(errorText(caught));
      if (item?.code === 40001 || item?.code === 403) {
        setToken('');
        window.history.replaceState(null, '', '/search/image');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await requestJson<Capabilities>('search/image/capabilities', { method: 'GET' });
        if (!cancelled) setCapabilities(result || null);
      } catch (caught) {
        if (!cancelled) setError(errorText(caught));
      } finally {
        if (!cancelled) setCapabilitiesLoading(false);
      }
    })();
    const urlToken = readQueryParam('searchToken') || readQueryParam('token');
    if (urlToken) {
      setToken(urlToken);
      try {
        const saved = sessionStorage.getItem(PREVIEW_KEY);
        if (saved) setPreview(saved);
      } catch {
        // ignore
      }
      void loadFilter(urlToken);
      void loadResults(urlToken, 1);
    }
    return () => {
      cancelled = true;
    };
  }, [loadFilter, loadResults]);

  const pick = () => {
    if (!available) return;
    inputRef.current?.click();
  };

  const upload = async (file: File) => {
    setLoading(true);
    setSearched(false);
    setRecords([]);
    setTotal(0);
    setBrand('');
    setCat('');
    setPriceMin('');
    setPriceMax('');
    setSortKey('default');
    setPage(1);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('client', 'pc');
      form.append('size', String(PAGE_SIZE));
      const shopId = readQueryParam('shopId');
      if (shopId) form.append('shopId', shopId);
      const result = await requestJson<UploadResult>('search/image/search', { form });
      const searchToken = String(result?.searchToken || '');
      if (searchToken) {
        // Java 版接口：先上传换 searchToken，再分页/筛选查询。
        setToken(searchToken);
        window.history.replaceState(null, '', `/search/image?searchToken=${encodeURIComponent(searchToken)}`);
        await Promise.all([loadFilter(searchToken), loadResults(searchToken, 1)]);
      } else if (Array.isArray(result?.records)) {
        // Rust 当前实现：上传即返回相似商品（searchToken 恒为空串，/search/image/results 也返回空），
        // 直接渲染本次召回，不请求后续分页/筛选接口（后端未保存图搜会话）。
        setToken('');
        setRecords(result.records);
        setTotal(Number(result.total ?? result.records.length));
        setSearched(true);
        if (!result.records.length) Toast.info({ content: '没有找到相似商品' });
      } else {
        throw { code: 0, message: '图搜会话创建失败（接口未返回 searchToken 或 records）' } as ImageSearchError;
      }
    } catch (caught) {
      setError(errorText(caught));
      Toast.error({ content: errorText(caught) });
    } finally {
      setLoading(false);
    }
  };

  // 头部入口带图跳转落地：消费入口暂存的 dataURL 并自动上传检索（只消费一次；
  // URL 已带 searchToken 时走上面的令牌分支，不重复上传）
  const pendingConsumedRef = useRef(false);
  useEffect(() => {
    if (pendingConsumedRef.current) return;
    if (readQueryParam('searchToken') || readQueryParam('token')) return;
    let dataUrl = '';
    try {
      dataUrl = sessionStorage.getItem(PENDING_ENTRY_KEY) || '';
      if (dataUrl) sessionStorage.removeItem(PENDING_ENTRY_KEY);
    } catch {
      // ignore
    }
    if (!dataUrl) return;
    pendingConsumedRef.current = true;
    setPreview(dataUrl);
    try {
      sessionStorage.setItem(PREVIEW_KEY, dataUrl);
    } catch {
      // ignore
    }
    void fetch(dataUrl)
      .then((response) => response.blob())
      .then((blob) => {
        const file = new File([blob], 'image-search.png', { type: blob.type || 'image/png' });
        void upload(file);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    // 与服务端 capabilities.formats 对齐：AVIF/HEIC 放行，服务端转 JPG
    // 兜底（不能转码时回「当前存储不支持自动转码，请上传 JPG/PNG/WebP
    // 商品图」并在此原样展示）；其余 image/* 不再兜底放行。部分系统
    // HEIC 的 file.type 为空，故同时认扩展名。
    const formatOk =
      /^image\/(jpeg|png|webp|bmp|gif|tiff|avif|heic|heif)$/.test(file.type) ||
      /\.(jpe?g|png|webp|bmp|gif|tiff?|avif|heic|heif)$/i.test(file.name);
    if (!formatOk) {
      Toast.warning({ content: t('请选择 {f} 格式图片', { f: formats }) });
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      Toast.warning({ content: '图片不能超过 4MB' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setPreview(dataUrl);
      try {
        sessionStorage.setItem(PREVIEW_KEY, dataUrl);
      } catch {
        // ignore
      }
    };
    reader.readAsDataURL(file);
    void upload(file);
  };

  const applyFilter = async (next: { brand?: string; cat?: string; min?: string; max?: string; sortKey?: string }) => {
    if (!token) return;
    const nextBrand = next.brand !== undefined ? next.brand : brand;
    const nextCat = next.cat !== undefined ? next.cat : cat;
    const nextMin = next.min !== undefined ? next.min : priceMin;
    const nextMax = next.max !== undefined ? next.max : priceMax;
    const nextSort = next.sortKey !== undefined ? next.sortKey : sortKey;
    setBrand(nextBrand);
    setCat(nextCat);
    setPriceMin(nextMin);
    setPriceMax(nextMax);
    setSortKey(nextSort);
    setPage(1);
    await loadResults(token, 1, { brand: nextBrand, cat: nextCat, min: nextMin, max: nextMax, sortKey: nextSort });
  };

  const changePage = async (nextPage: number) => {
    if (!token) return;
    setPage(nextPage);
    await loadResults(token, nextPage, { brand, cat, min: priceMin, max: priceMax, sortKey });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const reset = () => {
    setPreview('');
    setToken('');
    setRecords([]);
    setTotal(0);
    setSearched(false);
    setError('');
    setBrands([]);
    setCategories([]);
    try {
      sessionStorage.removeItem(PREVIEW_KEY);
    } catch {
      // ignore
    }
    window.history.replaceState(null, '', '/search/image');
  };

  return (
    <main className="pc-static-page">
      <PcHeader config={headerConfig} />
      <div className="pc-container">
        <nav className="pc-breadcrumb">
          <Link href="/">{t('首页')}</Link><span>/</span><Link href="/search">{t('搜索')}</Link><span>/</span><span>{t('以图搜图')}</span>
        </nav>
        <h1 className="pc-cart-title">{t('以图搜图')}</h1>

        {capabilitiesLoading ? (
          <Card className="pc-image-search">{t('正在检查图搜能力...')}</Card>
        ) : !available ? (
          <Card className="pc-image-search">
            <p style={{ color: '#666' }}>{t('以图搜图功能未开启，请先在后台开启「图像搜索」并配置 PC 端。')}</p>
            <Link href="/search"><Button>{t('返回商品搜索')}</Button></Link>
          </Card>
        ) : (
          <Card className="pc-image-search">
            <div className="pc-image-search__box" onClick={pick} role="button" tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') pick(); }}>
              {preview ? <img src={preview} alt={t('搜索图片')} /> : <span>{t('点击上传商品图片')}<br /><small>支持 {formats}，最大 4MB</small></span>}
            </div>
            <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/bmp,image/gif,image/tiff,image/avif,image/heic,image/heif,.heic,.heif,.avif" hidden onChange={onChange} />
            <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>
              <Button theme="solid" type="primary" loading={loading} onClick={pick}>{loading ? t('搜索中...') : preview ? t('重新选择图片') : '选择图片搜索'}</Button>
              {token || preview ? <Button onClick={reset}>{t('重新搜索')}</Button> : null}
            </div>
            {error ? <p style={{ color: '#cc0c1c', marginTop: 10 }}>{error}</p> : null}
          </Card>
        )}

        {/* 筛选（图搜结果复用 search/search/getFilter，条件在本次图片召回范围内生效） */}
        {token && (brands.length || categories.length) ? (
          <Card style={{ marginTop: 16 }} loading={filterLoading}>
            {categories.length ? (
              <div className="pc-search-filter-row">
                <span className="pc-search-filter-row__label">{t('分类：')}</span>
                <div className="pc-search-filter-row__values">
                  <button type="button" onClick={() => void applyFilter({ cat: '' })} className={!cat ? 'is-active' : ''} style={{ border: 0, background: 'transparent', cursor: 'pointer' }}>{t('全部')}</button>
                  {categories.map((item) => (
                    <button key={item.id} type="button" onClick={() => void applyFilter({ cat: item.id })} className={cat === item.id ? 'is-active' : ''} style={{ border: 0, background: 'transparent', cursor: 'pointer' }}>{item.name}</button>
                  ))}
                </div>
              </div>
            ) : null}
            {brands.length ? (
              <div className="pc-search-filter-row">
                <span className="pc-search-filter-row__label">{t('品牌：')}</span>
                <div className="pc-search-filter-row__values">
                  {brands.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void applyFilter({ brand: brand === item.id ? '' : item.id })}
                      className={brand === item.id ? 'is-active' : ''}
                      style={{ border: 0, background: 'transparent', cursor: 'pointer' }}
                    >
                      {item.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="pc-list-toolbar">
              <div className="pc-list-sorts">
                {SORTS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => void applyFilter({ sortKey: item.key })}
                    className={sortKey === item.key ? 'is-active' : ''}
                    style={{ border: 0, background: 'transparent', cursor: 'pointer' }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <form
                className="pc-search-price-form"
                onSubmit={(event) => { event.preventDefault(); void applyFilter({}); }}
              >
                <input type="text" value={priceMin} onChange={(event) => setPriceMin(event.target.value)} placeholder={t('最低价')} className="pc-search-price-input" />
                <span>-</span>
                <input type="text" value={priceMax} onChange={(event) => setPriceMax(event.target.value)} placeholder={t('最高价')} className="pc-search-price-input" />
                <button type="submit">{t('确定')}</button>
              </form>
            </div>
          </Card>
        ) : null}

        {searched || token || records.length ? (
          <>
            <Typography.Title heading={4} style={{ margin: '24px 0 12px' }}>相似商品{total ? `（${total}）` : ''}</Typography.Title>
            {records.length ? (
              <div
                className="product-card-grid"
                ref={imageGridRef}
                style={{ '--you-like-columns': imageColumns } as React.CSSProperties}
              >
                {records.map((item, index) => (
                  <ProductCard
                    key={`${item.productId}-${index}`}
                    product={{ ...item, virtualSales: item.sales }}
                  />
                ))}
              </div>
            ) : loading ? (
              <p style={{ color: '#999', padding: '16px 0' }}>{t('正在通过图片检索相似商品...')}</p>
            ) : (
              <p className="pc-search-empty">{t('没有找到相似商品，试试更换图片或调整筛选条件')}</p>
            )}
            {/* 无 searchToken（后端直返 records）时翻页接口无从调用，此前页码可点却毫无反应：
                不渲染分页；有令牌时页码改滑动窗口（此前写死前 8 页，第 9 页起无高亮不可达）（2026-11-22 体检修复） */}
            {pages > 1 && token ? (
              <nav className="pc-pagination">
                {page > 1 ? <button type="button" onClick={() => void changePage(page - 1)}>{t('上一页')}</button> : <span className="is-disabled">{t('上一页')}</span>}
                {(() => {
                  const start = Math.min(Math.max(1, page - 3), Math.max(1, pages - 7));
                  return Array.from({ length: Math.min(pages, 8) }).map((_, index) => {
                    const next = start + index;
                    return (
                      <button key={next} type="button" className={next === page ? 'is-active' : ''} onClick={() => void changePage(next)}>
                        {next}
                      </button>
                    );
                  });
                })()}
                {page < pages ? <button type="button" onClick={() => void changePage(page + 1)}>{t('下一页')}</button> : <span className="is-disabled">{t('下一页')}</span>}
              </nav>
            ) : null}
          </>
        ) : null}
      </div>
      {footer}
    </main>
  );
}
