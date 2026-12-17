import Link from 'next/link';
import type { Metadata } from 'next';
import { serverGetOrNull } from '@/lib/api';
import { Tabs, recordsOf } from '@/components/longtail/shared';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '帮助中心' };

// 帮助中心 /help（客服入口之一）。口径同 pc-semi 页脚帮助分类：
// article/category/indexBzzxList?categorySize=5&articleSize=4，文章链到 issue/info。
export default async function HelpPage() {
  const data: any = await serverGetOrNull('article/category/indexBzzxList', { categorySize: 10, articleSize: 10 });
  const cats = recordsOf(data);
  return (
    <section className="pc2-section">
      <h2>帮助中心</h2>
      <Tabs items={[
        { label: '帮助中心', href: '/help', on: true },
        { label: '在线客服', href: '/chat' },
        { label: '资讯中心', href: '/article' },
      ]} />
      {cats.length ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 20 }}>
          {cats.map((c: any, i: number) => {
            const articles = c.articleList || c.articles || c.children || [];
            return (
              <div key={c.articleCategoryId ?? i}>
                <h3 style={{ fontSize: 16, margin: '0 0 10px' }}>{c.articleCategoryName || c.categoryName || c.name || '帮助分类'}</h3>
                {articles.map((a: any, j: number) => (
                  <div key={a.articleId ?? j} style={{ margin: '8px 0', fontSize: 14 }}>
                    <Link href={`/article/issue/info?articleId=${a.articleId}`}>{a.articleTitle}</Link>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ) : <div className="pc2-empty">暂无帮助文章，有问题可<Link href="/chat" style={{ color: 'var(--pc2-brand)' }}>联系在线客服</Link></div>}
      <div style={{ marginTop: 28, paddingTop: 16, borderTop: '1px solid #f0f0f0' }}>
        没找到答案？<Link href="/chat" className="pc2-btn" style={{ marginLeft: 12 }}>在线客服</Link>
      </div>
    </section>
  );
}
