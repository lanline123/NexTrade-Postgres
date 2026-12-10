import type { Metadata } from 'next';
import PointsClient from '@/components/PointsClient';
import { getIntegralName } from '@/lib/api';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '我的积分 · 万物新生', robots: { index: false, follow: false } };

export default async function PointsPage() {
  const integralName = await getIntegralName();
  return (
    <>
      <PointsClient integralName={integralName} />
    </>
  );
}
