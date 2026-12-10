import MemberLoadingSkeleton from '@/components/MemberLoadingSkeleton';

/** 会员壳内切换骨架（阶段 2）：公共框架由 (shell)/layout 持久化、不重挂载，
 *  loading 只占右侧业务内容区（content 变体），不再重复画顶栏/左导航几何。 */
export default function MemberShellLoading() {
  return <MemberLoadingSkeleton variant="content" />;
}
