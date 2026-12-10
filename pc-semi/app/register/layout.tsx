import '../pages-auth.scss';
import '../auth-page.scss';
import '../auth-element-base.scss';
import '../auth-modern.scss';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: '注册', robots: { index: false, follow: false } };

export default function SegmentLayout({ children }: { children: React.ReactNode }) {
  return children;
}
