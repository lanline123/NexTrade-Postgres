'use client';

// 商品收藏：初始态 GET product/product/isCollect（未登录返回 false），
// 切换 POST user/collectProduct/save|cancel，body 均为 { productId }
// （Rust CollectProductDTO 只认 productId；uniapp 取消传 { id } 对不上后端，不照抄）。
// pc-semi 商详只切换不查初始态，已收藏商品刷新后仍显「收藏」，此处补齐。

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiGet, apiPost, getToken } from '@/lib/api';

export default function ProductCollectButton({ productId, shopId }: { productId: number; shopId?: number }) {
  const router = useRouter();
  const [collected, setCollected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const refresh = useCallback(() => {
    if (!productId || !getToken()) { setCollected(false); return; }
    apiGet<boolean>('product/product/isCollect', { id: productId, shopId: shopId || undefined })
      .then((v) => setCollected(Boolean(v)))
      .catch(() => setCollected(false));
  }, [productId, shopId]);

  useEffect(() => {
    refresh();
    window.addEventListener('pc2-auth-change', refresh);
    return () => window.removeEventListener('pc2-auth-change', refresh);
  }, [refresh]);

  async function toggle() {
    if (!getToken()) { router.push(`/login?redirect=/product/${productId}`); return; }
    if (busy) return;
    setBusy(true);
    setMsg('');
    try {
      if (collected) {
        await apiPost('user/collectProduct/cancel', { productId });
        setCollected(false);
        setMsg('已取消收藏');
      } else {
        await apiPost('user/collectProduct/save', { productId });
        setCollected(true);
        setMsg('已收藏商品');
      }
    } catch (e: any) {
      setMsg(e?.message || '收藏失败');
      refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <button
        type="button"
        className="pc2-btn pc2-btn-ghost"
        disabled={busy}
        aria-pressed={collected}
        onClick={() => void toggle()}
        style={collected ? { color: '#e1251b', borderColor: '#e1251b' } : undefined}
      >
        {collected ? '♥ 已收藏' : '♡ 收藏'}
      </button>
      {msg && (
        <span style={{ fontSize: 13, color: msg.includes('已') ? '#1a9e54' : '#e1251b' }}>{msg}</span>
      )}
    </span>
  );
}
