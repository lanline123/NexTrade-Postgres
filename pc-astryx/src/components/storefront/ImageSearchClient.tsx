'use client';

/**
 * 以图搜图（原版有 · 接口口径对齐 pc-semi ImageSearchClient）：
 * - GET  search/image/capabilities（enabled/pcEnabled/formats）
 * - POST search/image/search multipart(file, client=pc, size=30[, shopId])
 *   → {searchToken} 或直返 {records,total}（Rust 当前实现直返、无会话）
 * - 有 token 时筛选/分页：POST search/search/getFilter / getProduct {searchToken,...}
 * - 游客带 X-Image-Search-Session，登录态带 Bearer；错误码 40001 过期/403 关闭/-1/-2
 * - 头部入口暂存图 sessionStorage pcImageSearchPendingPreview 落地自动检索（只消费一次）
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { getToken } from '@/lib/api';
import ProductCard, { type ProductLike } from '@/components/ProductCard';

const PAGE_SIZE = 30;
const GUEST_KEY = 'imageSearchGuestSession';
const PREVIEW_KEY = 'imageSearchPreview';
const PENDING_KEY = 'pcImageSearchPendingPreview';

const SORTS = [
  { key: 'default', label: '默认', sort: '', order: '' },
  { key: 'sale', label: '销量', sort: 'sale', order: 'desc' },
  { key: 'price-asc', label: '价格 ↑', sort: 'price', order: 'asc' },
  { key: 'price-desc', label: '价格 ↓', sort: 'price', order: 'desc' },
  { key: 'time', label: '最新', sort: 'time', order: 'desc' },
];

interface ImgError { code: number; message: string }

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    let session = sessionStorage.getItem(GUEST_KEY) || '';
    if (!/^[A-Za-z0-9_-]{16,80}$/.test(session)) {
      session = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
      sessionStorage.setItem(GUEST_KEY, session);
    }
    if (!token) headers['X-Image-Search-Session'] = session;
  } catch { /* 隐私模式禁用 storage 时后端按匿名处理 */ }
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
  try { json = text ? JSON.parse(text) : {}; } catch {
    throw { code: 0, message: `接口返回格式异常（HTTP ${response.status}）` } as ImgError;
  }
  if (!response.ok || (json.code !== undefined && json.code !== 0)) {
    throw { code: Number(json.code ?? response.status), message: String(json.msg || json.message || `请求失败（HTTP ${response.status}）`) } as ImgError;
  }
  return (json.data ?? json) as T;
}

function errorText(e: unknown): string {
  const item = e as ImgError;
  if (item?.code === -1) return '已取消搜索';
  if (item?.code === -2) return '图搜请求超时，请稍后重试';
  if (item?.code === 403) return '以图搜图功能已关闭';
  if (item?.code === 40001) return '原图已过期，请重新上传图片搜索';
  return item?.message || '以图搜图失败';
}

const qParam = (name: string) => (typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get(name) || '');

export default function ImageSearchClient() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [caps, setCaps] = useState<any>(null);
  const [capsLoading, setCapsLoading] = useState(true);
  const [preview, setPreview] = useState('');
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [records, setRecords] = useState<ProductLike[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [brand, setBrand] = useState('');
  const [cat, setCat] = useState('');
  const [priceMin, setPriceMin] = useState('');
  const [priceMax, setPriceMax] = useState('');
  const [sortKey, setSortKey] = useState('default');
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState('');

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const available = Boolean(caps?.enabled && caps?.pcEnabled !== false);
  const formats = (caps?.formats?.length ? caps.formats : ['JPEG', 'PNG', 'WEBP', 'BMP']).join(' / ');

  const loadFilter = useCallback(async (searchToken: string) => {
    try {
      const result: any = await requestJson('search/search/getFilter', { body: { searchToken } });
      const filter = result?.filter || {};
      const bl = filter.brand || filter.brands || [];
      const cl = filter.category || filter.categories || [];
      setBrands(bl.map((b: any) => ({ id: String(b?.id ?? b?.brandId ?? ''), name: String(b?.brandName ?? b?.name ?? '') })).filter((b: any) => b.id && b.name));
      setCategories(cl.map((c: any) => ({ id: String(c?.id ?? c?.categoryId ?? ''), name: String(c?.categoryName ?? c?.name ?? '') })).filter((c: any) => c.id && c.name));
    } catch (e) {
      const code = (e as ImgError)?.code;
      if (code === 40001 || code === 403) setError(errorText(e));
    }
  }, []);

  const loadResults = useCallback(async (searchToken: string, nextPage: number, opts: { brand?: string; cat?: string; min?: string; max?: string; sortKey?: string } = {}) => {
    setLoading(true);
    setError('');
    try {
      const s = SORTS.find((x) => x.key === (opts.sortKey || 'default')) || SORTS[0];
      const result: any = await requestJson('search/search/getProduct', {
        body: {
          searchToken, page: nextPage, size: PAGE_SIZE,
          ...(opts.brand ? { brand: opts.brand } : {}),
          ...(opts.cat ? { cat: opts.cat } : {}),
          ...(opts.min ? { min: opts.min } : {}),
          ...(opts.max ? { max: opts.max } : {}),
          ...(s.sort ? { sort: s.sort, order: s.order } : {}),
        },
      });
      setRecords(Array.isArray(result?.records) ? result.records : []);
      setTotal(Number(result?.total || 0));
      setSearched(true);
    } catch (e) {
      setError(errorText(e));
      const code = (e as ImgError)?.code;
      if (code === 40001 || code === 403) {
        setToken('');
        window.history.replaceState(null, '', '/search/image');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const upload = useCallback(async (file: File) => {
    setLoading(true);
    setSearched(false);
    setRecords([]);
    setTotal(0);
    setBrand(''); setCat(''); setPriceMin(''); setPriceMax(''); setSortKey('default'); setPage(1);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('client', 'pc');
      form.append('size', String(PAGE_SIZE));
      const shopId = qParam('shopId');
      if (shopId) form.append('shopId', shopId);
      const result: any = await requestJson('search/image/search', { form });
      const searchToken = String(result?.searchToken || '');
      if (searchToken) {
        setToken(searchToken);
        window.history.replaceState(null, '', `/search/image?searchToken=${encodeURIComponent(searchToken)}`);
        await Promise.all([loadFilter(searchToken), loadResults(searchToken, 1)]);
      } else if (Array.isArray(result?.records)) {
        // 后端直返相似商品（无会话）：直接渲染，不调后续分页/筛选接口
        setToken('');
        setRecords(result.records);
        setTotal(Number(result.total ?? result.records.length));
        setSearched(true);
      } else {
        throw { code: 0, message: '图搜会话创建失败（接口未返回 searchToken 或 records）' } as ImgError;
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [loadFilter, loadResults]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result: any = await requestJson('search/image/capabilities', { method: 'GET' });
        if (!cancelled) setCaps(result || null);
      } catch (e) {
        if (!cancelled) setError(errorText(e));
      } finally {
        if (!cancelled) setCapsLoading(false);
      }
    })();
    const urlToken = qParam('searchToken') || qParam('token');
    if (urlToken) {
      setToken(urlToken);
      try { const saved = sessionStorage.getItem(PREVIEW_KEY); if (saved) setPreview(saved); } catch { /* ignore */ }
      void loadFilter(urlToken);
      void loadResults(urlToken, 1);
    }
    return () => { cancelled = true; };
  }, [loadFilter, loadResults]);

  // 头部入口带图跳转：消费暂存 dataURL 自动检索（只消费一次）
  const pendingRef = useRef(false);
  useEffect(() => {
    if (pendingRef.current) return;
    if (qParam('searchToken') || qParam('token')) return;
    let dataUrl = '';
    try {
      dataUrl = sessionStorage.getItem(PENDING_KEY) || '';
      if (dataUrl) sessionStorage.removeItem(PENDING_KEY);
    } catch { /* ignore */ }
    if (!dataUrl) return;
    pendingRef.current = true;
    setPreview(dataUrl);
    try { sessionStorage.setItem(PREVIEW_KEY, dataUrl); } catch { /* ignore */ }
    void fetch(dataUrl).then((r) => r.blob()).then((blob) => {
      void upload(new File([blob], 'image-search.png', { type: blob.type || 'image/png' }));
    }).catch(() => undefined);
  }, [upload]);

  const onChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const formatOk = /^image\/(jpeg|png|webp|bmp|gif|tiff|avif|heic|heif)$/.test(file.type)
      || /\.(jpe?g|png|webp|bmp|gif|tiff?|avif|heic|heif)$/i.test(file.name);
    if (!formatOk) { setError(`请选择 ${formats} 格式图片`); return; }
    if (file.size > 4 * 1024 * 1024) { setError('图片不能超过 4MB'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setPreview(dataUrl);
      try { sessionStorage.setItem(PREVIEW_KEY, dataUrl); } catch { /* ignore */ }
    };
    reader.readAsDataURL(file);
    void upload(file);
  };

  const applyFilter = (next: { brand?: string; cat?: string; min?: string; max?: string; sortKey?: string }) => {
    if (!token) return;
    const merged = {
      brand: next.brand !== undefined ? next.brand : brand,
      cat: next.cat !== undefined ? next.cat : cat,
      min: next.min !== undefined ? next.min : priceMin,
      max: next.max !== undefined ? next.max : priceMax,
      sortKey: next.sortKey !== undefined ? next.sortKey : sortKey,
    };
    setBrand(merged.brand); setCat(merged.cat); setSortKey(merged.sortKey); setPage(1);
    void loadResults(token, 1, merged);
  };

  const reset = () => {
    setPreview(''); setToken(''); setRecords([]); setTotal(0); setSearched(false);
    setError(''); setBrands([]); setCategories([]);
    try { sessionStorage.removeItem(PREVIEW_KEY); } catch { /* ignore */ }
    window.history.replaceState(null, '', '/search/image');
  };

  const btn = (on: boolean): React.CSSProperties => ({
    border: 0, background: 'transparent', cursor: 'pointer', fontSize: 14, padding: 0,
    color: on ? 'var(--pc2-brand)' : '#333', fontWeight: on ? 700 : 400,
  });

  return (
    <div>
      <nav style={{ marginBottom: 12, fontSize: 14 }}>
        <Link href="/">首页</Link> / <Link href="/search">搜索</Link> / <span>以图搜图</span>
      </nav>
      <section className="pc2-section">
        <h2>以图搜图</h2>
        {capsLoading ? (
          <div className="pc2-empty">正在检查图搜能力…</div>
        ) : !available ? (
          <div className="pc2-empty">
            以图搜图功能未开启，请先在后台开启「图像搜索」并配置 PC 端。<br />
            <Link href="/search" style={{ color: 'var(--pc2-brand)' }}>返回商品搜索</Link>
          </div>
        ) : (
          <>
            <div
              role="button" tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click(); }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) void upload(file);
              }}
              style={{ border: '1px dashed #ccc', borderRadius: 12, minHeight: 180, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#888', textAlign: 'center', padding: 16 }}
            >
              {preview
                ? <img src={preview} alt="搜索图片" style={{ maxHeight: 240, maxWidth: '100%', borderRadius: 8 }} />
                : <span>点击或拖拽上传商品图片<br /><small>支持 {formats}，最大 4MB</small></span>}
            </div>
            <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/bmp,image/gif,image/tiff,image/avif,image/heic,image/heif,.heic,.heif,.avif" hidden onChange={onChange} />
            <div style={{ display: 'flex', gap: 12, marginTop: 14 }}>
              <button type="button" className="pc2-btn" disabled={loading} onClick={() => inputRef.current?.click()}>
                {loading ? '搜索中…' : preview ? '重新选择图片' : '选择图片搜索'}
              </button>
              {token || preview ? <button type="button" className="pc2-btn pc2-btn-ghost" onClick={reset}>重新搜索</button> : null}
            </div>
            {error ? <p style={{ color: '#cc0c1c', marginTop: 12 }}>{error}</p> : null}
          </>
        )}
      </section>

      {token && (brands.length > 0 || categories.length > 0) ? (
        <section className="pc2-section" style={{ fontSize: 14 }}>
          {categories.length ? (
            <div style={{ display: 'flex', gap: 16, padding: '8px 0', borderBottom: '1px solid #f0f0f0' }}>
              <span style={{ color: '#888', width: 56 }}>分类</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 18px' }}>
                <button type="button" style={btn(!cat)} onClick={() => applyFilter({ cat: '' })}>全部</button>
                {categories.map((c) => <button key={c.id} type="button" style={btn(cat === c.id)} onClick={() => applyFilter({ cat: c.id })}>{c.name}</button>)}
              </div>
            </div>
          ) : null}
          {brands.length ? (
            <div style={{ display: 'flex', gap: 16, padding: '8px 0', borderBottom: '1px solid #f0f0f0' }}>
              <span style={{ color: '#888', width: 56 }}>品牌</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 18px' }}>
                {brands.map((b) => <button key={b.id} type="button" style={btn(brand === b.id)} onClick={() => applyFilter({ brand: brand === b.id ? '' : b.id })}>{b.name}</button>)}
              </div>
            </div>
          ) : null}
          <div style={{ display: 'flex', gap: 20, alignItems: 'center', paddingTop: 12 }}>
            {SORTS.map((s) => <button key={s.key} type="button" style={btn(sortKey === s.key)} onClick={() => applyFilter({ sortKey: s.key })}>{s.label}</button>)}
            <form onSubmit={(e) => { e.preventDefault(); applyFilter({}); }} style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
              <input value={priceMin} onChange={(e) => setPriceMin(e.target.value)} placeholder="最低价" style={{ width: 76, height: 28, border: '1px solid #ddd', borderRadius: 6, padding: '0 8px' }} />
              <span>–</span>
              <input value={priceMax} onChange={(e) => setPriceMax(e.target.value)} placeholder="最高价" style={{ width: 76, height: 28, border: '1px solid #ddd', borderRadius: 6, padding: '0 8px' }} />
              <button type="submit" className="pc2-btn" style={{ padding: '4px 16px', fontSize: 13 }}>确定</button>
            </form>
          </div>
        </section>
      ) : null}

      {searched || token || records.length ? (
        <section className="pc2-section">
          <h2>相似商品{total ? `（${total}）` : ''}</h2>
          {records.length ? (
            <div className="pc2-grid">{records.map((p, i) => <ProductCard key={`${p.productId ?? i}-${i}`} p={p} />)}</div>
          ) : loading ? (
            <div className="pc2-empty">正在通过图片检索相似商品…</div>
          ) : (
            <div className="pc2-empty">没有找到相似商品，试试更换图片或调整筛选条件</div>
          )}
          {pages > 1 && token ? (
            <nav style={{ display: 'flex', gap: 14, justifyContent: 'center', marginTop: 24, fontSize: 14 }}>
              {page > 1
                ? <button type="button" style={btn(false)} onClick={() => { setPage(page - 1); void loadResults(token, page - 1, { brand, cat, min: priceMin, max: priceMax, sortKey }); }}>上一页</button>
                : <span style={{ color: '#ccc' }}>上一页</span>}
              <span>第 {page} / {pages} 页</span>
              {page < pages
                ? <button type="button" style={btn(false)} onClick={() => { setPage(page + 1); void loadResults(token, page + 1, { brand, cat, min: priceMin, max: priceMax, sortKey }); }}>下一页</button>
                : <span style={{ color: '#ccc' }}>下一页</span>}
            </nav>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
