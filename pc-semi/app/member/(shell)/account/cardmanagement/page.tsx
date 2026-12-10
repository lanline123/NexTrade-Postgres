import type { Metadata } from 'next';
import CardManagementClient from '@/components/CardManagementClient';

export const metadata: Metadata = { title: '卡管理 · 万物新生', robots: { index: false, follow: false } };

export default function CardManagementPage() {
  return (
    <>
      <CardManagementClient />
    </>
  );
}
