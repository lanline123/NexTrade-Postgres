'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { getToken, setToken } from '@/lib/api';

export default function Header({ siteName, nav }: { siteName: string; nav: { name: string; href: string }[] }) {
  const router = useRouter();
  const [kw, setKw] = useState('');
  const [logged, setLogged] = useState(false);
  useEffect(() => {
    const sync = () => setLogged(Boolean(getToken()));
    sync();
    window.addEventListener('pc2-auth-change', sync);
    return () => window.removeEventListener('pc2-auth-change', sync);
  }, []);
  return (
    <>
      <header className="pc2-topbar">
        <div className="pc2-wrap pc2-topbar-in">
          <Link href="/" className="pc2-logo">{siteName}</Link>
          <form
            className="pc2-search"
            onSubmit={(e) => { e.preventDefault(); router.push(`/search?keyword=${encodeURIComponent(kw)}`); }}
          >
            <input value={kw} onChange={(e) => setKw(e.target.value)} placeholder="搜索商品" />
            <Button label="搜索" variant="primary" />
          </form>
          <Link href="/chat">客服</Link>
          <Link href="/join">商家入驻</Link>
          <Link href="/cart">购物车</Link>
          {logged ? (
            <>
              <Link href="/member/order">我的订单</Link>
              <a href="#" onClick={(e) => { e.preventDefault(); setToken(null); router.push('/'); }}>退出</a>
            </>
          ) : (
            <Link href="/login">登录</Link>
          )}
        </div>
      </header>
      <nav className="pc2-nav">
        <div className="pc2-wrap pc2-nav-in">
          <Link href="/category">全部商品分类</Link>
          <Link href="/shop">店铺街</Link>
          <Link href="/seckill">限时秒杀</Link>
          <Link href="/joining">拼团</Link>
          {nav.map((n, i) => (
            <Link key={i} href={n.href}>{n.name}</Link>
          ))}
        </div>
      </nav>
    </>
  );
}
