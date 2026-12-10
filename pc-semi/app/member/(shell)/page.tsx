import '../../pages-member-home.scss';
import '../../member-order-home.scss';
import '../../member-home.scss';
import type { Metadata } from 'next';
import MemberCenterClient from '@/components/MemberCenterClient';

export const metadata: Metadata = { title: '会员中心 · 万物新生', robots: { index: false, follow: false } };

/** 源码 pages/member/index.vue —— 现代化仪表盘改版（.mh-*，样式见 member-home.scss）。
 *  公共头部/容器/页脚由 (shell)/layout 的 MemberFrame 持久化渲染（阶段 2），本页只留业务内容。 */
export default function MemberPage() {
  return (
    <div className="pc-container mh-page">
      <MemberCenterClient />
    </div>
  );
}
