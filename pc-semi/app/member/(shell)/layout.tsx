import '../../member-base.scss';
import '../../member-common.scss';
import type { Metadata } from 'next';
import PcHeaderWithData from '@/components/PcHeaderWithData';
import PcFooter from '@/components/PcFooter';
import MemberFrame from '@/components/MemberFrame';
import { getPcHeader } from '@/lib/api';
import { serverDecorateLocaleCode } from '@/i18n/server';

export const metadata: Metadata = { title: '会员中心', robots: { index: false, follow: false } };

/**
 * 会员中心持久化框架（性能专项阶段 2，我方新增的工程结构；呈现口径原版有）。
 *
 * 此前 50 个会员页各自组装 PcHeader + MemberShell(MemberNav) + PcFooter，
 * 路由切换整套卸载重挂（左栏展开状态丢失、角标/getNav 重发）。
 * 现公共头部 / 会员容器 / 页脚收进本 layout：同组路由切换只换右侧业务内容，
 * 框架不重挂载。登录/注册/找回密码/绑手机在 (auth) 组，不进会员框架（URL 不变）；
 * 跨组进出会员中心时框架整体挂载/卸载，符合预期。
 *
 * 标题/无导航/页脚显隐的逐页差异由 MemberFrame 按 pathname 路由映射决定
 * （页脚对照原版逐页表，见 MemberFrame 头注）；头部配置与页脚数据为服务端
 * 组件以 props 注入，取数口径与改造前逐页一致（getPcHeader 同参、PcFooter 同组件）。
 * 样式（阶段 3 按域拆分）：框架公共件 member-base（会员内容区壳）+ member-common
 * （外壳布局节）随本 layout 加载；业务样式按域随各 segment layout 加载，import 顺序
 * 与拆分前全局顺序一致。
 * 头部统一走 PcHeaderWithData（bootstrap 注水，此前仅会员首页如此，其余页
 * 为裸 PcHeader；统一后其余页首帧 logo/语言/货币同批就绪，属阶段 1 注水口径延伸）。
 */
export default async function MemberShellLayout({ children }: { children: React.ReactNode }) {
  const header = await getPcHeader(undefined, serverDecorateLocaleCode()).catch(() => null);
  return (
    <MemberFrame header={<PcHeaderWithData config={header as any} />} footer={<PcFooter />}>
      {children}
    </MemberFrame>
  );
}
