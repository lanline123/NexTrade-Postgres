import type { Metadata } from 'next';
import { ProfilePage } from '@/components/member/profile';

export const metadata: Metadata = { title: '个人资料', robots: { index: false, follow: false } };

export default function Page() {
  return <ProfilePage />;
}
