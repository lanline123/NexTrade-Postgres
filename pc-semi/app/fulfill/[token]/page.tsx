import type { Metadata } from 'next';
import FulfillLinkClient from '@/components/FulfillLinkClient';

/**
 * 履约链接页（我方新增，buff link 模式）：匿名凭 token 打开，
 * 不挂商城头尾、不显示价格与任何其他订单信息，只做填单 + 看进度。
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: '履约填单 · 万物新生',
  robots: { index: false, follow: false },
};

export default function FulfillPage({ params }: { params: { token: string } }) {
  return (
    <main>
      <FulfillLinkClient token={decodeURIComponent(params.token || '')} />
    </main>
  );
}
