import type { Metadata } from 'next';

/** 私有页 TDK：页名 + 根布局站名模板；noindex（口径对齐 pc-semi 同名页）。 */
export const metadata: Metadata = { title: '联邦登录授权', robots: { index: false, follow: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
