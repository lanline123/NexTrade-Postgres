import '../../pages-member-auth.scss';
import '../../member-order-auth.scss';

/**
 * 会员 auth 组样式段（性能专项阶段 3 CSS 按域拆分）。
 * 登录/注册/找回密码/绑手机只带其实际用到的会员样式切片（绑手机节 + el 控件替身/
 * 工具类节，逐字搬运自 pages-member.scss / member-order.scss），不再全量下发会员业务 CSS；
 * 会员框架公共件 member-base 的选择器均以 .pc-member-shell__main 为祖先，auth 页无此
 * 祖先（骨架 auth 变体亦不用），故不引入。import 顺序与拆分前全局顺序一致。
 */
export default function MemberAuthLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
