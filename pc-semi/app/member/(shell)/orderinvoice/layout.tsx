import '../../../pages-member-orderinvoice.scss';
import '../../../member-order-orderinvoice.scss';
import '../../../member-order-modern.scss';
import '../../../member-invoice-modern.scss';
import '../../../member-group-modern.scss';
import '../../../member-comment-modern.scss';
import '../../../member-pages-orderinvoice.scss';

/**
 * 会员中心 orderinvoice 域样式段（性能专项阶段 3 CSS 按域拆分）。
 * 本段只引入本域用到的会员样式切片，import 顺序与拆分前 app/member/layout.tsx
 * 的全局顺序一致（pages-member → member-order → 现代化域文件 → member-pages），
 * 公共件 member-base/member-common 随 (shell) layout 先行加载。
 */
export default function MemberDomainLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
