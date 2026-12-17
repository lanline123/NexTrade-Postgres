import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { serverGetOrNull } from '@/lib/api';
import { AuctionDetailClient } from '@/components/storefront/AuctionClient';

export const dynamic = 'force-dynamic';

/**
 * 拍卖详情 /auction/{itemId}（我方新增 · 对照 pc-semi app/auction/[id]/page.tsx）：
 * SSR 首屏 GET promotion/auction/detail?id=（无登录态），
 * 我的保证金/出价状态由客户端带登录态补拉同一接口。
 */
async function load(id: string) {
  const itemId = Number(id);
  if (!Number.isFinite(itemId) || itemId <= 0) return null;
  const detail: any = await serverGetOrNull('promotion/auction/detail', { id: itemId });
  return detail && typeof detail === 'object' ? { itemId, detail } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const loaded = await load(id);
  return { title: loaded?.detail?.title ? `${loaded.detail.title} · 拍卖` : '拍卖详情' };
}

export default async function AuctionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const loaded = await load(id);
  if (!loaded) notFound();
  return <AuctionDetailClient itemId={loaded.itemId} initial={loaded.detail} />;
}
