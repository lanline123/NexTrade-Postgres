import type { Metadata } from 'next';

/** 私有页 TDK：页名 + 根布局站名模板；noindex（口径对齐 pc-semi register/layout）。 */
export const metadata: Metadata = { title: '注册', robots: { index: false, follow: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
