import { Suspense } from 'react';
import PayChannelClient from '../pay/PayChannelClient';

export default function EpayPage() {
  return (
    <Suspense>
      <PayChannelClient brand="epay" />
    </Suspense>
  );
}
