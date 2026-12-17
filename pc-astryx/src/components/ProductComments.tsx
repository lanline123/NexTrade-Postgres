'use client';

// 商品评价区：统计 GET product/product/getComment + 列表 GET product/product/getCommentList
// （{ id, page, shopId, type? }，后端固定 10/页，type 2好评/3中评/4差评）。
// 列表行是评论实体原始下划线字段（comment_rank / add_time 秒级时间戳 / show_pics JSON 串 /
// is_anonymous），pc-semi 按 rank/addTime/pics 读会全丢，此处双写归一化。
// 评价开关 common/config/base 的 productCommentEnabled=0 时整区隐藏（同 pc-semi）。

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet } from '@/lib/api';

interface CommentRow {
  id: number;
  username: string;
  avatar: string;
  rank: number;
  content: string;
  time: string;
  pics: string[];
  replies: string[];
}

interface Stat {
  total: number;
  goodCount: number;
  moderateCount: number;
  badCount: number;
  goodPercent: string;
  averageRank: number;
}

const FILTERS: Array<{ type?: number; label: string }> = [
  { label: '全部' },
  { type: 2, label: '好评' },
  { type: 3, label: '中评' },
  { type: 4, label: '差评' },
];

function pick(row: Record<string, any>, ...keys: string[]) {
  for (const k of keys) if (row[k] !== undefined && row[k] !== null && row[k] !== '') return row[k];
  return undefined;
}

function formatTime(v: unknown): string {
  if (v === undefined || v === null || v === '') return '';
  const n = Number(v);
  const d = Number.isFinite(n) && n > 0
    ? new Date(n < 1e12 ? n * 1000 : n)
    : new Date(String(v).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return String(v);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function parsePics(v: unknown): string[] {
  let arr: unknown = v;
  if (typeof v === 'string') {
    if (!v.trim()) return [];
    try { arr = JSON.parse(v); } catch { return [v]; }
  }
  if (!Array.isArray(arr)) return [];
  return arr
    .map((p) => (typeof p === 'string' ? p : String(pick((p ?? {}) as Record<string, any>, 'picUrl', 'pic_url', 'url', 'pic', 'picThumb', 'pic_thumb') ?? '')))
    .filter(Boolean);
}

function normalize(row: Record<string, any>): CommentRow {
  const anonymous = Number(pick(row, 'isAnonymous', 'is_anonymous') ?? 0) === 1;
  const replies = Array.isArray(row.replies) ? row.replies : [];
  return {
    id: Number(pick(row, 'commentId', 'comment_id', 'id') ?? 0),
    username: anonymous ? '匿名用户' : String(pick(row, 'username', 'nickname') ?? '匿名用户'),
    avatar: anonymous ? '' : String(pick(row, 'avatar') ?? ''),
    rank: Math.min(5, Math.max(1, Number(pick(row, 'commentRank', 'comment_rank', 'rank') ?? 5) || 5)),
    content: String(pick(row, 'content') ?? ''),
    time: formatTime(pick(row, 'addTime', 'add_time', 'createTime', 'create_time')),
    pics: parsePics(pick(row, 'showPics', 'show_pics', 'pics')),
    replies: replies
      .map((r: any) => String(pick((r ?? {}) as Record<string, any>, 'content', 'replyContent', 'reply_content') ?? ''))
      .filter(Boolean),
  };
}

export default function ProductComments({ productId, shopId }: { productId: number; shopId?: number }) {
  const [enabled, setEnabled] = useState(true);
  const [stat, setStat] = useState<Stat | null>(null);
  const [rows, setRows] = useState<CommentRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [type, setType] = useState<number | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const reqSeq = useRef(0);

  useEffect(() => {
    if (!productId) return;
    let alive = true;
    apiGet<any>('common/config/base')
      .then((base) => { if (alive && base?.productCommentEnabled !== undefined && base?.productCommentEnabled !== null) setEnabled(Number(base.productCommentEnabled) !== 0); })
      .catch(() => undefined);
    apiGet<any>('product/product/getComment', { id: productId, shopId: shopId || undefined })
      .then((s) => {
        if (!alive || !s) return;
        setStat({
          total: Number(s.total ?? 0),
          goodCount: Number(s.goodCount ?? 0),
          moderateCount: Number(s.moderateCount ?? 0),
          badCount: Number(s.badCount ?? 0),
          goodPercent: String(s.goodPercent ?? '0.00'),
          averageRank: Number(s.averageRank ?? 0),
        });
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [productId, shopId]);

  const loadPage = useCallback(async (nextPage: number, nextType: number | undefined, append: boolean) => {
    const seq = ++reqSeq.current;
    setLoading(true);
    setError('');
    try {
      const result: any = await apiGet('product/product/getCommentList', {
        id: productId, page: nextPage, shopId: shopId || undefined, type: nextType,
      });
      if (seq !== reqSeq.current) return;
      const records: any[] = result?.records || result?.list || (Array.isArray(result) ? result : []);
      const normalized = records.map((r) => normalize(r ?? {}));
      setRows((prev) => (append ? [...prev, ...normalized] : normalized));
      setTotal(Number(result?.total ?? normalized.length));
      setPage(nextPage);
    } catch (e: any) {
      if (seq === reqSeq.current) setError(e?.message || '评价加载失败');
    } finally {
      if (seq === reqSeq.current) setLoading(false);
    }
  }, [productId, shopId]);

  useEffect(() => {
    if (productId && enabled) void loadPage(1, undefined, false);
  }, [productId, enabled, loadPage]);

  if (!enabled) return null;

  return (
    <section className="pc2-section">
      <h2>商品评价{stat ? `（${stat.total}）` : ''}</h2>
      {stat && stat.total > 0 && (
        <div style={{ display: 'flex', gap: 40, alignItems: 'center', paddingBottom: 16, borderBottom: '1px solid #f0f0f0', marginBottom: 16 }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 36, fontWeight: 700, color: '#e1251b', lineHeight: 1.1 }}>{stat.averageRank || '-'}</div>
            <div style={{ color: '#999', fontSize: 12 }}>综合评分</div>
          </div>
          <div style={{ fontSize: 14, lineHeight: 1.9 }}>
            <div>好评率 <b style={{ color: '#e1251b' }}>{stat.goodPercent}%</b></div>
            <div style={{ color: '#666' }}>好评 {stat.goodCount} · 中评 {stat.moderateCount} · 差评 {stat.badCount}</div>
          </div>
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        {FILTERS.map((f) => (
          <button
            key={f.label}
            type="button"
            onClick={() => { setType(f.type); void loadPage(1, f.type, false); }}
            style={{
              padding: '6px 18px', borderRadius: 16, cursor: 'pointer', fontSize: 14,
              background: type === f.type ? 'var(--pc2-brand)' : '#fff',
              color: type === f.type ? '#fff' : '#333',
              border: type === f.type ? '1px solid var(--pc2-brand)' : '1px solid #ddd',
            }}
          >
            {f.label}
          </button>
        ))}
      </div>
      {error && (
        <div style={{ color: '#e1251b', padding: '12px 0' }}>
          {error}{' '}
          <button type="button" onClick={() => void loadPage(1, type, false)} style={{ color: 'var(--pc2-brand)', background: 'none', border: 0, cursor: 'pointer' }}>
            重试
          </button>
        </div>
      )}
      {rows.length === 0 && !error ? (
        <div className="pc2-empty">{loading ? '评价加载中…' : '暂无评价'}</div>
      ) : (
        <div>
          {rows.map((c, i) => (
            <div key={c.id || i} style={{ padding: '16px 0', borderBottom: '1px solid #f5f5f5' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {c.avatar
                  ? <img src={c.avatar} alt="" style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover' }} />
                  : <span style={{ width: 32, height: 32, borderRadius: '50%', background: '#eee', display: 'inline-block' }} />}
                <b style={{ fontSize: 14 }}>{c.username}</b>
                <span style={{ color: '#f5a623', letterSpacing: 2 }}>{'★'.repeat(c.rank)}{'☆'.repeat(5 - c.rank)}</span>
                {c.time && <span style={{ color: '#999', fontSize: 12 }}>{c.time}</span>}
              </div>
              <p style={{ margin: '10px 0 0 42px', fontSize: 14, lineHeight: 1.7 }}>{c.content || '（无文字评价）'}</p>
              {c.pics.length > 0 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0 0 42px' }}>
                  {c.pics.slice(0, 6).map((src, j) => (
                    <a key={j} href={src} target="_blank" rel="noreferrer">
                      <img src={src} alt="评价晒图" style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 8 }} />
                    </a>
                  ))}
                </div>
              )}
              {c.replies.map((r, j) => (
                <div key={j} style={{ margin: '10px 0 0 42px', background: '#fafafa', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: '#666' }}>
                  商家回复：{r}
                </div>
              ))}
            </div>
          ))}
          {rows.length < total && (
            <div style={{ textAlign: 'center', paddingTop: 20 }}>
              <button type="button" className="pc2-btn pc2-btn-ghost" disabled={loading} onClick={() => void loadPage(page + 1, type, true)}>
                {loading ? '加载中…' : '加载更多评价'}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
