import type { Metadata } from 'next';
import SecurityClient from '@/components/SecurityClient';

export const metadata: Metadata = { title: '账户安全 · 万物新生', robots: { index: false, follow: false } };

/** 源码 pages/member/security/dialogInfo.vue：账户安全（手机/邮箱/登录密码） */
export default function SecurityDialogInfoPage() {
  return (
    <>
      <SecurityClient />
    </>
  );
}
