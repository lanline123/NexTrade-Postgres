import type { Metadata } from 'next';
import { serverGetOrNull } from '@/lib/api';
import ArticleList from '@/components/longtail/ArticleList';
import { Tabs, recordsOf, totalOf } from '@/components/longtail/shared';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '资讯中心' };

// 资讯中心 /article。口径同 pc-semi：article/article/list?page&size=12。
export default async function ArticlePage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const size = 12;
  const data: any = await serverGetOrNull('article/article/list', { page, size });
  const records = recordsOf(data);
  return (
    <section className="pc2-section">
      <h2>资讯中心</h2>
      <Tabs items={[
        { label: '资讯中心', href: '/article', on: true },
        { label: '新闻动态', href: '/article/news/list' },
        { label: '帮助中心', href: '/help' },
      ]} />
      <ArticleList records={records} total={totalOf(data, records.length)} page={page} size={size}
        detailBase="/article/issue/info" listHref={(p) => `/article?page=${p}`} />
    </section>
  );
}
