import MemberLoadingSkeleton from '@/components/MemberLoadingSkeleton';

/** 会员区切换即时骨架（壳几何）；登录/注册/找回/绑手机由各自段 loading 覆盖为 auth 变体。 */
export default function MemberLoading() {
  return <MemberLoadingSkeleton />;
}
