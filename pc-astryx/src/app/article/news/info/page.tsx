import type { Metadata } from 'next';
import { serverGetOrNull } from '@/lib/api';
import ArticleDetail from '@/components/longtail/ArticleDetail';

export const dynamic = 'force-dynamic';

// 新闻详情 /article/news/info?articleId=。口径同 pc-semi：article/article/newsInfo?id=。
export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string>> }): Promise<Metadata> {
  const sp = await searchParams;
  const data: any = sp.articleId ? await serverGetOrNull('article/article/newsInfo', { id: sp.articleId }) : null;
  const item = data?.item || data;
  return { title: item?.articleTitle || '新闻详情', description: item?.description || '' };
}
export default async function ArticleNewsInfoPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const data: any = sp.articleId ? await serverGetOrNull('article/article/newsInfo', { id: sp.articleId }) : null;
  return <ArticleDetail item={data?.item || data} prev={data?.prev} next={data?.next}
    detailBase="/article/news/info" backHref="/article/news/list" backLabel="新闻动态" />;
}
