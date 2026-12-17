import type { Metadata } from 'next';
import { serverGetOrNull } from '@/lib/api';
import ArticleList from '@/components/longtail/ArticleList';
import { Tabs, recordsOf, totalOf } from '@/components/longtail/shared';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '新闻动态' };

// 新闻列表 /article/news/list?categorySn=。口径同 pc-semi getArticleNewsList：
// article/article/list?page&size&categorySn（zxzx 资讯 / bzgg 公告 / kfzx 客服资讯）。
const CATS = [
  { sn: '', label: '全部' },
  { sn: 'zxzx', label: '资讯' },
  { sn: 'bzgg', label: '公告' },
  { sn: 'kfzx', label: '客服资讯' },
];
export default async function ArticleNewsListPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const size = 12;
  const categorySn = CATS.some((c) => c.sn === sp.categorySn) ? sp.categorySn : '';
  const data: any = await serverGetOrNull('article/article/list', { page, size, ...(categorySn ? { categorySn } : {}) });
  const records = recordsOf(data);
  return (
    <section className="pc2-section">
      <h2>新闻动态</h2>
      <Tabs items={CATS.map((c) => ({
        label: c.label,
        href: `/article/news/list${c.sn ? `?categorySn=${c.sn}` : ''}`,
        on: c.sn === categorySn,
      }))} />
      <ArticleList records={records} total={totalOf(data, records.length)} page={page} size={size}
        detailBase="/article/news/info"
        listHref={(p) => `/article/news/list?page=${p}${categorySn ? `&categorySn=${categorySn}` : ''}`} />
    </section>
  );
}
