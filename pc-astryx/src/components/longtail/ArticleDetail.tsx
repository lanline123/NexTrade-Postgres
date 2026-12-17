import Link from 'next/link';
import { fmtDate } from './shared';

// 文章详情共享渲染：正文 content 为后台富文本 HTML（同 pc-semi dangerouslySetInnerHTML 口径）。
export default function ArticleDetail({ item, prev, next, detailBase, backHref, backLabel }: {
  item: any; prev?: any; next?: any; detailBase: string; backHref: string; backLabel: string;
}) {
  if (!item) {
    return <section className="pc2-section"><div className="pc2-empty">文章不存在或已下线，<Link href={backHref}>返回{backLabel}</Link></div></section>;
  }
  return (
    <section className="pc2-section" style={{ maxWidth: 860, margin: '0 auto' }}>
      <div style={{ fontSize: 13, color: '#999', marginBottom: 12 }}>
        <Link href="/">首页</Link> / <Link href={backHref}>{backLabel}</Link>
      </div>
      <h1 style={{ fontSize: 26, lineHeight: 1.4, margin: '0 0 12px' }}>{item.articleTitle}</h1>
      <div style={{ color: '#999', fontSize: 13, display: 'flex', gap: 16, paddingBottom: 16, borderBottom: '1px solid #f0f0f0' }}>
        <span>{item.articleAuthor || '平台资讯'}</span>
        <span>{fmtDate(item.addTime)}</span>
        {item.clickCount != null ? <span>浏览 {item.clickCount}</span> : null}
      </div>
      {item.articleThumb ? <img src={item.articleThumb} alt="" style={{ width: '100%', borderRadius: 12, margin: '16px 0' }} /> : null}
      <div style={{ lineHeight: 1.9, fontSize: 15 }} dangerouslySetInnerHTML={{ __html: item.content || item.description || '' }} />
      {(prev || next) ? (
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, marginTop: 32, paddingTop: 16, borderTop: '1px solid #f0f0f0', fontSize: 14 }}>
          {prev ? <Link href={`${detailBase}?articleId=${prev.articleId}`}>上一篇：{prev.articleTitle}</Link> : <span />}
          {next ? <Link href={`${detailBase}?articleId=${next.articleId}`}>下一篇：{next.articleTitle}</Link> : null}
        </div>
      ) : null}
    </section>
  );
}
