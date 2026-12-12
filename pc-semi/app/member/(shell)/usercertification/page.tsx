import type { Metadata } from 'next';
import CertificationClient from '@/components/CertificationClient';

export const metadata: Metadata = { title: '会员实名认证', robots: { index: false, follow: false } };

export default function UserCertificationPage() {
  return (
    <>
      <CertificationClient />
    </>
  );
}
