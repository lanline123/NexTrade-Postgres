import type { Metadata } from 'next';
import { PointsPage } from '@/components/member/account';

export const metadata: Metadata = { title: '积分明细', robots: { index: false, follow: false } };

export default function Page() {
  return <PointsPage />;
}
