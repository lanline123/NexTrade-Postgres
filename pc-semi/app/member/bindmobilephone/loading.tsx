import MemberLoadingSkeleton from '@/components/MemberLoadingSkeleton';

/** 无壳卡片页（登录/注册/找回/绑手机）不套会员壳骨架，用居中卡片占位。 */
export default function MemberAuthLoading() {
  return <MemberLoadingSkeleton variant="auth" />;
}
