import type { Metadata } from 'next';

/** 会员中心私有页 TDK：noindex（口径对齐 pc-semi member/layout）。 */
export const metadata: Metadata = { title: '会员中心', robots: { index: false, follow: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
