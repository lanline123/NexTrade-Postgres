import type { Metadata } from 'next';
import PayChannelClient from '../pay/PayChannelClient';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '微信支付', robots: { index: false, follow: false } };

/** 支付渠道页（同 pc-semi app/order/wechat/page.tsx，逻辑在 PayChannelClient）。 */
export default function PayChannelPage() {
  return <PayChannelClient brand="wechat" />;
}
