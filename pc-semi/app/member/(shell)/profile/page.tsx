import type { Metadata } from 'next';
import ProfileClient from '@/components/ProfileClient';

export const metadata: Metadata = { title: '账户资料 · 万物新生', robots: { index: false, follow: false } };

export default function ProfilePage() {
  return (
    <>
      <ProfileClient />
    </>
  );
}
