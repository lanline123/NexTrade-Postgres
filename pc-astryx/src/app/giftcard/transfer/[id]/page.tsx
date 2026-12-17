import type { Metadata } from 'next';
import Link from 'next/link';
import { serverGetOrNull } from '@/lib/api';
import { GiftCardClaimClient } from '@/components/storefront/GiftClient';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '礼品卡兑换', robots: { index: false, follow: false } };

/**
 * 礼品卡转赠领取页 /giftcard/transfer/{giftCardSn}（原版有 · 对照 pc-semi）：
 * SSR 取 GET promotion/giftCardGroups/detail?giftCardSn= 首屏，
 * 领取/查看卡密/卡号卡密兑换/转赠链接见 GiftCardClaimClient。
 * 详情取不到不 404：保留领取操作（同 pc-semi 接口失败兜底口径）。
 */
export default async function GiftCardTransferPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let sn = id;
  try { sn = decodeURIComponent(id); } catch { /* 保持原样 */ }
  const card: any = await serverGetOrNull('promotion/giftCardGroups/detail', { giftCardSn: sn });
  return (
    <section className="pc2-section">
      <nav style={{ marginBottom: 12, fontSize: 14 }}>
        <Link href="/">首页</Link> / <span>礼品卡兑换</span>
      </nav>
      <h2>礼品卡兑换</h2>
      <GiftCardClaimClient giftCardSn={sn} initial={card} />
    </section>
  );
}
