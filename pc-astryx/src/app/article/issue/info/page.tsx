import type { Metadata } from 'next';
import { serverGetOrNull } from '@/lib/api';
import ArticleDetail from '@/components/longtail/ArticleDetail';

export const dynamic = 'force-dynamic';

// 帮助/资讯详情 /article/issue/info?articleId=。口径同 pc-semi：article/article/issueInfo?id=
// （返回含 item/prev/next 时取之，否则整体即文章）。
export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string>> }): Promise<Metadata> {
  const sp = await searchParams;
  const data: any = sp.articleId ? await serverGetOrNull('article/article/issueInfo', { id: sp.articleId }) : null;
  const item = data?.item || data;
  return { title: item?.articleTitle || '文章详情', description: item?.description || '' };
}
export default async function ArticleIssueInfoPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const data: any = sp.articleId ? await serverGetOrNull('article/article/issueInfo', { id: sp.articleId }) : null;
  return <ArticleDetail item={data?.item || data} prev={data?.prev} next={data?.next}
    detailBase="/article/issue/info" backHref="/help" backLabel="帮助中心" />;
}
