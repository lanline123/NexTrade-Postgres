import type { Metadata } from 'next';
import MemberAuthGuard from '@/components/MemberAuthGuard';
import { TwoFactorStepUpModal } from '@/components/TwoFactorClient';

export const metadata: Metadata = { title: '会员中心', robots: { index: false, follow: false } };

/**
 * 会员段根 layout：只留登录守卫。
 * 性能专项阶段 3（CSS 按域拆分）后，会员样式不再在此全量引入：
 * 公共件 member-base/member-common 随 (shell) layout 加载，业务样式按域
 * 随各页面组 segment layout 加载（auth 组见 (auth)/layout.tsx，会员首页
 * 见 (shell)/page.tsx），每页只下发本域用到的切片。
 */
export default function SegmentLayout({ children }: { children: React.ReactNode }) {
  return (
    <MemberAuthGuard>
      {children}
      <TwoFactorStepUpModal />
    </MemberAuthGuard>
  );
}
