import GuestOrders from '@/components/GuestOrders';
import PcHeader from '@/components/PcHeaderWithData';
import PcFooter from '@/components/PcFooter';

export const metadata = { title: '游客查单', robots: { index: false, follow: false } };

export default function Page() {
  return <><PcHeader /><GuestOrders /><PcFooter /></>;
}
