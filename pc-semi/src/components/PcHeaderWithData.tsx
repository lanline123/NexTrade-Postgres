import PcHeader from '@/components/PcHeader';
import { getHeaderBootstrap, getPcHeader } from '@/lib/api';
import type { PcHeaderConfig } from '@/decorate/types';

/**
 * PC 头部服务端包装：
 * 在服务端并发预取 Logo / 语言 / 货币等公共数据，作为 props 注入客户端头部组件，
 * 让 Logo、语言、我的、购物车在首屏 HTML 中同时就绪，而不是等 hydration 后各自请求。
 */
export default async function PcHeaderWithData(props: {
  config?: PcHeaderConfig | null;
  isWhite?: boolean;
  page?: string;
  shopSearch?: boolean;
}) {
  const [bootstrap, config] = await Promise.all([
    getHeaderBootstrap(),
    // 未传 config 的页面（shopcategory 等裸挂页）此前 styleType 恒跨境、
    // 开关全走兜底；现服务端补取全站头部装修配置，与传 config 的页面同口径。
    props.config ? Promise.resolve(props.config) : getPcHeader().catch(() => null),
  ]);
  return <PcHeader {...props} config={config as PcHeaderConfig | null} bootstrap={bootstrap} />;
}