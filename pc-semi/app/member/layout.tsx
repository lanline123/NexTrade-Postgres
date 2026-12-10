import '../pages-member.scss';
import '../member-base.scss';
import '../member-order.scss';
import '../member-order-modern.scss';
import '../member-invoice-modern.scss';
import '../member-group-modern.scss';
import '../member-comment-modern.scss';
import '../member-history-modern.scss';
import '../member-pages.scss';
import '../member-home.scss';
import type { Metadata } from 'next';
import MemberAuthGuard from '@/components/MemberAuthGuard';

export const metadata: Metadata = { title: '会员中心', robots: { index: false, follow: false } };

export default function SegmentLayout({ children }: { children: React.ReactNode }) {
  return <MemberAuthGuard>{children}</MemberAuthGuard>;
}
