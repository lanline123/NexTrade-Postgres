'use client';

/**
 * 礼物领取页（我方新增，路由 /gift/claim?token=）：逻辑口径移植 pc-semi
 * src/components/GiftClaimClient.tsx，视觉沿用 pc2- 样式。
 * 好友打开买家分享链接：可匿名看礼物概要（商品/赠言，不显示任何价格），
 * 领取必须登录并选择自己的收货地址；领取成功后订单进入正常履约链。
 * 接口：POST order/gift/claimPreview、POST order/gift/claim（@/lib/gift-api）。
 * 地址管理/我收到的礼物去向 pc-semi 为 /member/address/list、/member/gift，
 * pc-astryx 现有地址页为 /member/address；礼物列表页暂无，落 /member/order。
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { apiGet, getToken } from '@/lib/api';
import { giftClaim, giftClaimPreview, type GiftClaimPreviewVO } from '@/lib/gift-api';

interface Address {
  addressId: number;
  consignee?: string;
  mobile?: string;
  fullAddress?: string;
  formattedAddress?: string;
  address?: string;
  isSelected?: boolean;
}

export default function GiftClaimPage() {
  const [preview, setPreview] = useState<GiftClaimPreviewVO | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState(0);
  const [claiming, setClaiming] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [token, setTokenState] = useState('');

  const load = useCallback(async (claimToken: string, isLoggedIn: boolean) => {
    if (!claimToken) {
      setError('领取链接无效');
      return;
    }
    try {
      setPreview(await giftClaimPreview(claimToken));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '领取链接无效或已失效');
      return;
    }
    if (isLoggedIn) {
      const result = await apiGet<{ records?: Address[] }>('user/address/list', { page: 1, size: 99 })
        .catch(() => ({ records: [] as Address[] }));
      const list = result.records || [];
      setAddresses(list);
      const preferred = list.find((a) => a.isSelected) || list[0];
      if (preferred) setAddressId(preferred.addressId);
    }
  }, []);

  useEffect(() => {
    const claimToken = (new URLSearchParams(window.location.search).get('token') || '').trim();
    const isLoggedIn = !!getToken();
    setTokenState(claimToken);
    setLoggedIn(isLoggedIn);
    void load(claimToken, isLoggedIn);
  }, [load]);

  const doClaim = async () => {
    if (!addressId) return setError('请选择收货地址');
    setClaiming(true);
    setError('');
    try {
      await giftClaim(token, addressId);
      setNotice('领取成功');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '领取失败');
    } finally {
      setClaiming(false);
      void load(token, loggedIn);
    }
  };

  if (error && !preview) {
    return <section className="pc2-section"><div className="pc2-empty">{error}</div></section>;
  }
  if (!preview) {
    return <div className="pc2-empty">加载中...</div>;
  }

  return (
    <div style={{ maxWidth: 760, margin: '0 auto' }}>
      <h2 style={{ marginTop: 0 }}>领取礼物</h2>
      {notice && <div style={{ color: '#1a9e54', marginBottom: 12, fontSize: 14 }}>{notice}</div>}
      {error && <div role="alert" style={{ color: '#e1251b', marginBottom: 12, fontSize: 14 }}>{error}</div>}

      <section className="pc2-section">
        <div style={{ fontSize: 18, fontWeight: 600 }}>{preview.buyerNameMasked} 送你一份礼物</div>
        {preview.giftMessage ? <div style={{ marginTop: 8, color: '#475467' }}>「{preview.giftMessage}」</div> : null}
        <div style={{ marginTop: 8, fontSize: 13, color: '#98a2b3' }}>
          状态：{preview.giftStatusName}
          {preview.giftStatus === 1 && preview.expireTime ? ` · 请在 ${preview.expireTime} 前领取` : ''}
        </div>
      </section>

      <section className="pc2-section">
        <h2>礼物清单</h2>
        {preview.items.map((item) => (
          <div key={item.itemId} style={{ display: 'flex', gap: 12, marginBottom: 12 }}>
            <img src={item.picThumb} alt={item.productName}
              style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 6, background: '#f7f8fa' }} />
            <div>
              <div>{item.productName}</div>
              <div style={{ color: '#98a2b3', fontSize: 13, marginTop: 4 }}>×{item.quantity}</div>
            </div>
          </div>
        ))}
      </section>

      {preview.giftStatus === 0 && (
        <section className="pc2-section">好友还没完成付款，付款后即可领取</section>
      )}

      {preview.giftStatus === 1 && !loggedIn && (
        <section className="pc2-section">
          <div style={{ marginBottom: 12 }}>领取需要先登录，并填写你的收货地址</div>
          <Link className="pc2-btn"
            href={`/login?redirect=${encodeURIComponent(`/gift/claim?token=${token}`)}`}>
            去登录
          </Link>
        </section>
      )}

      {preview.giftStatus === 1 && loggedIn && (
        <section className="pc2-section">
          <h2>选择收货地址</h2>
          {addresses.map((addr) => (
            <label key={addr.addressId}
              style={{ display: 'block', padding: '10px 0', borderBottom: '1px solid #f5f5f5', cursor: 'pointer' }}>
              <input type="radio" name="gift-addr" checked={addressId === addr.addressId}
                onChange={() => setAddressId(addr.addressId)} />{' '}
              <b>{addr.consignee}</b> {addr.mobile} · {addr.formattedAddress || addr.fullAddress || addr.address}
            </label>
          ))}
          {addresses.length === 0 && (
            <div style={{ color: '#98a2b3', marginBottom: 8 }}>还没有收货地址，先去添加一个</div>
          )}
          <div style={{ marginTop: 12, display: 'flex', gap: 12 }}>
            <button type="button" className="pc2-btn" disabled={claiming} onClick={() => void doClaim()}>
              {claiming ? '领取中…' : '确认领取'}
            </button>
            <Link className="pc2-btn pc2-btn-ghost" href="/member/address">管理收货地址</Link>
          </div>
        </section>
      )}

      {preview.giftStatus === 2 && (
        <section className="pc2-section">
          <h2>已领取</h2>
          {preview.units.map((unit) => (
            <div key={unit.orderId} style={{ marginBottom: 6, color: '#475467' }}>
              订单 {unit.orderSn} · {unit.orderStatusName}
              {unit.trackingNo ? ` · ${unit.logisticsName} ${unit.trackingNo}` : ''}
            </div>
          ))}
          <Link className="pc2-btn" style={{ marginTop: 8 }} href="/member/order">查看我的订单</Link>
        </section>
      )}

      {(preview.giftStatus === 3 || preview.giftStatus === 4) && (
        <section className="pc2-section">
          {preview.giftStatus === 3 ? '这份礼物已关闭，款项已原路退回送礼人' : '这份礼物已被送礼人取消'}
        </section>
      )}
    </div>
  );
}
