import { Suspense } from 'react';
import PayChannelClient from '../pay/PayChannelClient';

export default function AlipayF2fPage() {
  return (
    <Suspense>
      <PayChannelClient brand="alipayf2f" />
    </Suspense>
  );
}
