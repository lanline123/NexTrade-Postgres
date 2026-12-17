import type { Metadata } from 'next';
import { CertificationPage } from '@/components/member/profile';

export const metadata: Metadata = { title: '会员实名认证', robots: { index: false, follow: false } };

export default function Page() {
  return <CertificationPage />;
}
