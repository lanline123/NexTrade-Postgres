'use client';

/** 会员中心共享件（我方新增的工程收敛；接口口径逐页照 pc-semi 同名页面）。
 * 列表信封兼容 records/list/数组；分页、空态、错误、时间格式化全站一份。 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet, getToken, money } from '@/lib/api';

export { money };

export function recordsOf(d: any): any[] {
  if (Array.isArray(d)) return d;
  return d?.records || d?.list || d?.items || [];
}
export function totalOf(d: any, rows: any[]): number {
  return Number(d?.total ?? d?.totalCount ?? rows.length) || rows.length;
}
/** 时间：秒/毫秒时间戳或字符串统一 yyyy-MM-dd HH:mm。 */
export function fmtTime(v: any): string {
  if (v === null || v === undefined || v === '') return '-';
  const n = Number(v);
  const d = Number.isFinite(n) && String(v).trim() !== '' && !String(v).includes('-')
    ? new Date(n < 1e12 ? n * 1000 : n)
    : new Date(String(v).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return String(v);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
export function qs(name: string): string {
  if (typeof window === 'undefined') return '';
  return new URLSearchParams(window.location.search).get(name) || '';
}

export interface Paged {
  rows: any[]; total: number; page: number; setPage: (p: number) => void;
  err: string; loading: boolean; reload: () => void; raw: any;
}
/** 分页列表 hook：path + 固定参数（变化时自动重拉并回第 1 页由调用方 setPage(1)）。 */
export function usePaged(path: string, params: Record<string, unknown> = {}, size = 10): Paged {
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [raw, setRaw] = useState<any>(null);
  const [nonce, setNonce] = useState(0);
  const key = JSON.stringify(params);
  useEffect(() => {
    let alive = true;
    setLoading(true); setErr('');
    apiGet(path, { page, size, ...JSON.parse(key) })
      .then((d: any) => { if (!alive) return; const r = recordsOf(d); setRows(r); setTotal(totalOf(d, r)); setRaw(d); })
      .catch((e: any) => { if (alive) { setErr(e?.message || '加载失败'); setRows([]); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [path, page, size, key, nonce]);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { rows, total, page, setPage, err, loading, reload, raw };
}

export function useData<T = any>(path: string, params: Record<string, unknown> = {}): { data: T | null; err: string; loading: boolean; reload: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const key = JSON.stringify(params);
  useEffect(() => {
    let alive = true;
    setLoading(true); setErr('');
    apiGet(path, JSON.parse(key))
      .then((d: any) => { if (alive) setData(d); })
      .catch((e: any) => { if (alive) setErr(e?.message || '加载失败'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [path, key, nonce]);
  return { data, err, loading, reload: () => setNonce((n) => n + 1) };
}

export function Section({ title, extra, children }: { title: string; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="pc2-section pc2-mem-section">
      <div className="pc2-mem-head"><h2>{title}</h2>{extra}</div>
      {children}
    </section>
  );
}
export function State({ err, loading, empty, emptyText = '暂无数据' }: { err?: string; loading?: boolean; empty?: boolean; emptyText?: string }) {
  if (err) return <div className="pc2-mem-err">{err}</div>;
  if (loading) return <div className="pc2-empty">加载中…</div>;
  if (empty) return <div className="pc2-empty">{emptyText}</div>;
  return null;
}
export function Pager({ page, total, size, onPage }: { page: number; total: number; size: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return null;
  return (
    <div className="pc2-mem-pager">
      <button disabled={page <= 1} onClick={() => onPage(page - 1)}>上一页</button>
      <span>{page} / {pages}（共 {total} 条）</span>
      <button disabled={page >= pages} onClick={() => onPage(page + 1)}>下一页</button>
    </div>
  );
}
export function Tabs({ items, value, onChange }: { items: Array<{ key: string; name: string; badge?: number }>; value: string; onChange: (k: string) => void }) {
  return (
    <div className="pc2-tabs pc2-mem-tabs">
      {items.map((t) => (
        <button key={t.key} className={value === t.key ? 'on' : ''} onClick={() => onChange(t.key)}>
          {t.name}{t.badge ? <i className="pc2-mem-badge">{t.badge}</i> : null}
        </button>
      ))}
    </div>
  );
}
export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="pc2-mem-field"><span>{label}</span>{children}</label>;
}
export function Kv({ rows }: { rows: Array<[string, React.ReactNode]> }) {
  return (
    <table className="pc2-table pc2-mem-kv"><tbody>
      {rows.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => (
        <tr key={k}><th>{k}</th><td>{v}</td></tr>
      ))}
    </tbody></table>
  );
}
/** 商品小图+名（链到商详）。 */
export function GoodsCell({ it }: { it: any }) {
  const img = it?.picThumb || it?.picUrl || it?.productPicThumb || it?.productImage || '';
  const name = it?.productName || it?.name || '';
  return (
    <a className="pc2-mem-goods" href={it?.productId ? `/product/${it.productId}` : undefined}>
      {img ? <img src={img} alt="" /> : <span className="pc2-mem-goods-noimg" />}
      <span>{name}{it?.quantity ? <em> ×{it.quantity}</em> : null}</span>
    </a>
  );
}
/** 通用图片上传：POST /api/user/user/uploadImg（pc-semi 售后/评价/认证同口径），返回图片 URL。 */
export async function uploadImage(file: File): Promise<string> {
  const body = new FormData();
  body.append('file', file);
  const t = getToken();
  const r = await fetch('/api/user/user/uploadImg', {
    method: 'POST', credentials: 'include', body,
    headers: t ? { Authorization: `Bearer ${t}` } : undefined,
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok || (json?.code !== undefined && json.code !== 0)) throw new Error(json?.msg || json?.message || '上传失败');
  const d = json?.data ?? json;
  return typeof d === 'string' ? d : String(d?.picUrl || d?.url || d?.path || '');
}
export function useMsg(): [string, (m: string) => void] {
  const [msg, setMsg] = useState('');
  const timer = useRef<any>(null);
  const show = useCallback((m: string) => {
    setMsg(m);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(''), 3500);
  }, []);
  return [msg, show];
}
export function Msg({ msg }: { msg: string }) {
  return msg ? <div className="pc2-mem-msg">{msg}</div> : null;
}
