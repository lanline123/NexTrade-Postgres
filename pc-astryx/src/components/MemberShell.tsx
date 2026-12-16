'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { getToken } from '@/lib/api';

export default function MemberShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!getToken()) router.replace('/login?redirect=/member/order');
    else setOk(true);
  }, [router]);
  if (!ok) return <div className="pc2-empty">加载中…</div>;
  return (
    <div className="pc2-side">
      <aside className="pc2-side-nav">
        <b>会员中心</b>
        <Link href="/member/order">我的订单</Link>
        <Link href="/member/address">收货地址</Link>
        <Link href="/member/coupon">优惠券</Link>
        <Link href="/cart">购物车</Link>
      </aside>
      <div>{children}</div>
    </div>
  );
}
