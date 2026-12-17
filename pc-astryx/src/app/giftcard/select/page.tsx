import type { Metadata } from 'next';
import { GiftCardSelectClient } from '@/components/storefront/GiftClient';
import { readParam, type SearchParams } from '@/components/storefront/SearchListing';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '礼品卡选品', robots: { index: false, follow: false } };

/** 兑换卡任选选品页 /giftcard/select?giftCardsId&giftCardSn（原版有 · 对照 pc-semi）。 */
export default async function GiftCardSelectPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  return (
    <section className="pc2-section">
      <h2>礼品卡选品</h2>
      <GiftCardSelectClient
        giftCardsId={Number(readParam(sp, 'giftCardsId')) || 0}
        giftCardSn={readParam(sp, 'giftCardSn').trim()}
      />
    </section>
  );
}
