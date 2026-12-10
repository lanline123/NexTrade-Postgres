import type { Metadata } from 'next';
import SecurityClient from '@/components/SecurityClient';

export const metadata: Metadata = { title: '账户安全 · 万物新生', robots: { index: false, follow: false } };

export default function SecurityPage() {
  return (
    <>
      <SecurityClient />
    </>
  );
}
