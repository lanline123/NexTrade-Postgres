import { Suspense } from 'react';
import PayChannelClient from '../pay/PayChannelClient';

export default function CodepayPage() {
  return (
    <Suspense>
      <PayChannelClient brand="codepay" />
    </Suspense>
  );
}
