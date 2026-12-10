import type { Metadata } from 'next';
import OfflineClaimClient from '@/components/OfflineClaimClient';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '认款信息 · 万物新生', robots: { index: false, follow: false } };

export default function ClaimInfoPage({ searchParams }: { searchParams?: { [key: string]: string | string[] | undefined } }) {
  const raw = searchParams?.orderId || searchParams?.id;
  const orderId = Number(Array.isArray(raw) ? raw[0] : raw) || 0;
  return (
    <>
      {/* 旧版 claimInfo.vue：CommonPageContainer > .menu(MemberNav) + .info-row */}
      <div className="mp-claim-info">
        <div className="info-row">
          <OfflineClaimClient orderId={orderId} />
        </div>
      </div>
    </>
  );
}
