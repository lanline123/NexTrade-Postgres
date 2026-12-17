import Link from 'next/link';
import { Pager, fmtDate } from './shared';

// 文章列表共享渲染（资讯中心 / 新闻列表共用）。详情链口径同 pc-semi：
// 资讯走 /article/issue/info?articleId=，新闻走 /article/news/info?articleId=。
export default function ArticleList({ records, total, page, size, detailBase, listHref }: {
  records: any[]; total: number; page: number; size: number;
  detailBase: string; listHref: (p: number) => string;
}) {
  if (!records.length) return <div className="pc2-empty">暂无文章</div>;
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 14 }}>
        {records.map((a: any, i: number) => (
          <article key={a.articleId ?? i} className="pc2-card" style={{ padding: 16 }}>
            {a.articleThumb ? <img src={a.articleThumb} alt="" loading="lazy" style={{ borderRadius: 8, aspectRatio: '16/9', marginBottom: 10 }} /> : null}
            <Link href={`${detailBase}?articleId=${a.articleId}`} style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.5 }}>{a.articleTitle}</Link>
            {a.description ? <p style={{ color: '#666', fontSize: 13, lineHeight: 1.6, margin: '8px 0' }}>{a.description}</p> : null}
            <div style={{ color: '#999', fontSize: 12, display: 'flex', gap: 12 }}>
              <span>{a.articleAuthor || a.articleTag || '平台资讯'}</span>
              <span>{fmtDate(a.addTime)}</span>
              {a.clickCount != null ? <span>浏览 {a.clickCount}</span> : null}
            </div>
          </article>
        ))}
      </div>
      <Pager page={page} total={total} size={size} href={listHref} />
    </div>
  );
}
