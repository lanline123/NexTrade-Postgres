import type { Metadata } from 'next';
import AddressClient from '@/components/AddressClient';

export const metadata: Metadata = { title: '收货地址 · 万物新生', robots: { index: false, follow: false } };

export default function AddressPage() {
  return (
    <>
      <AddressClient />
    </>
  );
}
