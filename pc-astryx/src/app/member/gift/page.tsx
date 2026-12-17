import type { Metadata } from 'next';
import { GiftReceived } from '@/components/member/assets';

export const metadata: Metadata = { title: '我收到的礼物', robots: { index: false, follow: false } };

export default function Page() {
  return <GiftReceived />;
}
