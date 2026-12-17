import type { Metadata } from 'next';
import { AddressPage } from '@/components/member/profile';

export const metadata: Metadata = { title: '收货地址', robots: { index: false, follow: false } };

export default function Page() {
  return <AddressPage />;
}
