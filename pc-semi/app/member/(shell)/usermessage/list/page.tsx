import type { Metadata } from 'next';
import UserMessageCenter from '@/components/UserMessageCenter';

export const metadata: Metadata = { title: '站内信 · 万物新生', robots: { index: false, follow: false } };

/** 源码 pages/member/usermessage/List.vue */
export default function UserMessagePage() {
  return (
    <>
      <UserMessageCenter />
    </>
  );
}
