import type { Metadata } from 'next';

/** 私有/交易页 TDK：页名 + 根布局站名模板；noindex 不参与收录（口径对齐 pc-semi cart/layout）。 */
export const metadata: Metadata = { title: '我的优惠券', robots: { index: false, follow: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
