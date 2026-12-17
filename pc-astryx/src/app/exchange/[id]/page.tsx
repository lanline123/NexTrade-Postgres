import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { serverGetOrNull } from '@/lib/api';
import { ExchangeDetailClient } from '@/components/storefront/ExchangeClient';

export const dynamic = 'force-dynamic';

/**
 * 积分兑换详情 /exchange/{id}（原版有 · 对照 pc-semi app/exchange/[id]/page.tsx）：
 * GET product/exchange/detail?id=（ClientProductDetailVO + exchangeInfo），
 * 规格选择 + 立即兑换/加入购物车见 ExchangeDetailClient。
 */
async function load(id: string) {
  const exchangeId = Number(id);
  if (!Number.isFinite(exchangeId) || exchangeId <= 0) return null;
  const data: any = await serverGetOrNull('product/exchange/detail', { id: exchangeId });
  return data || null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const data = await load(id);
  const name = data?.exchangeInfo?.productName || data?.item?.productName || data?.productName;
  return { title: name ? `${name} · 积分兑换` : '积分兑换详情' };
}

export default async function ExchangeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [data, base]: any[] = await Promise.all([load(id), serverGetOrNull('common/config/base')]);
  if (!data) notFound();
  const integralName = String(base?.integralName || '').trim() || '积分';
  return <ExchangeDetailClient data={data} integralName={integralName} />;
}
