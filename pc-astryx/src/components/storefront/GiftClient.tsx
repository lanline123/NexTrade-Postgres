'use client';

/**
 * 礼物领取 / 礼品卡选品 / 礼品卡转赠领取（口径对齐 pc-semi
 * GiftClaimClient / GiftCardSelectClient / GiftCardClaimClient + gift-api）：
 * - 礼物领取 /gift/claim?token=：POST order/gift/claimPreview {token} 匿名看概要
 *   （不显示任何价格）；登录后选地址（GET user/address/list）POST order/gift/claim
 *   {token, addressId}；状态 0 待付款/1 可领取/2 已领取/3 已关闭/4 已取消。
 * - 礼品卡选品 /giftcard/select?giftCardsId&giftCardSn：商品池取
 *   GET promotion/giftCardGroups/myCardDetail，未下发时以 detail?giftCardSn 兜底；
 *   按 productId-skuId 加减、库存封顶、总件数=selectCount 才可提交；
 *   POST promotion/giftCardGroups/useCard {giftCardsId, items} → /order/check?flowType=12。
 * - 转赠领取 /giftcard/transfer/{sn}：POST promotion/giftCardGroups/claim {giftCardSn}；
 *   查看卡密 GET promotion/giftCardGroups/showCardPassword；
 *   卡号卡密兑换 POST promotion/giftCardGroups/exchange {cardNumber, cardPassword}；
 *   转赠链接 POST promotion/giftCardGroups/transfer {giftCardSn, isFrom:'2'}，
 *   失败兜底当前领取页链接。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { apiGet, apiPost, getToken, money } from '@/lib/api';

const loginRedirect = () => `/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;
const isLoginError = (e: unknown) => {
  const m = e instanceof Error ? e.message : '';
  return m.includes('登录') || m.includes('401');
};

/* ---------------- 礼物领取 ---------------- */

export function GiftClaimClient({ token }: { token: string }) {
  const [preview, setPreview] = useState<any>(null);
  const [error, setError] = useState('');
  const [addresses, setAddresses] = useState<any[]>([]);
  const [addressId, setAddressId] = useState(0);
  const [claiming, setClaiming] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [loggedIn, setLoggedIn] = useState(false);

  const load = useCallback(async () => {
    const logged = Boolean(getToken());
    setLoggedIn(logged);
    if (!token) { setError('领取链接无效'); return; }
    try {
      const data: any = await apiPost('order/gift/claimPreview', { token });
      setPreview(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : '领取链接无效或已失效');
      return;
    }
    if (logged) {
      const result: any = await apiGet('user/address/list', { page: 1, size: 99 }).catch(() => ({ records: [] }));
      const list = result?.records || [];
      setAddresses(list);
      const preferred = list.find((a: any) => a.isSelected) || list[0];
      if (preferred) setAddressId(preferred.addressId);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const doClaim = async () => {
    if (!addressId) { setNotice({ ok: false, text: '请选择收货地址' }); return; }
    setClaiming(true);
    setNotice(null);
    try {
      await apiPost('order/gift/claim', { token, addressId });
      setNotice({ ok: true, text: '领取成功' });
      await load();
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : '领取失败' });
      await load();
    } finally {
      setClaiming(false);
    }
  };

  if (error) return <div className="pc2-empty">{error}</div>;
  if (!preview) return <div className="pc2-empty">加载中…</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 760, margin: '0 auto' }}>
      <div style={{ border: '1px solid #f0f0f0', borderRadius: 12, padding: 20 }}>
        <div style={{ fontSize: 18, fontWeight: 600 }}>{preview.buyerNameMasked} 送你一份礼物</div>
        {preview.giftMessage ? <div style={{ marginTop: 8, color: '#666' }}>「{preview.giftMessage}」</div> : null}
        <div style={{ marginTop: 8, fontSize: 13, color: '#999' }}>
          状态：{preview.giftStatusName}
          {preview.giftStatus === 1 && preview.expireTime ? ` · 请在 ${preview.expireTime} 前领取` : ''}
        </div>
        {notice ? <p style={{ color: notice.ok ? '#0a8a4a' : '#cc0c1c' }}>{notice.text}</p> : null}
      </div>

      <div style={{ border: '1px solid #f0f0f0', borderRadius: 12, padding: 20 }}>
        <h3 style={{ marginTop: 0 }}>礼物清单</h3>
        {(preview.items || []).map((item: any) => (
          <div key={item.itemId} style={{ display: 'flex', gap: 12, marginBottom: 12, alignItems: 'center' }}>
            {item.picThumb ? <img src={item.picThumb} alt={item.productName || ''} style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, background: '#fafafa' }} /> : null}
            <div>
              <div>{item.productName}</div>
              {item.skuData ? <div style={{ color: '#999', fontSize: 13 }}>{item.skuData}</div> : null}
              <div style={{ color: '#999', fontSize: 13, marginTop: 4 }}>×{item.quantity}</div>
            </div>
          </div>
        ))}
      </div>

      {preview.giftStatus === 0 ? <div className="pc2-empty">好友还没完成付款，付款后即可领取</div> : null}

      {preview.giftStatus === 1 && !loggedIn ? (
        <div style={{ textAlign: 'center' }}>
          <p style={{ color: '#666' }}>领取需要先登录，并填写你的收货地址</p>
          <Link href={loginRedirect()} className="pc2-btn">去登录</Link>
        </div>
      ) : null}

      {preview.giftStatus === 1 && loggedIn ? (
        <div style={{ border: '1px solid #f0f0f0', borderRadius: 12, padding: 20 }}>
          <h3 style={{ marginTop: 0 }}>选择收货地址</h3>
          {addresses.length ? addresses.map((addr) => (
            <label key={addr.addressId} style={{ display: 'flex', gap: 10, padding: '10px 0', borderBottom: '1px solid #f5f5f5', cursor: 'pointer' }}>
              <input type="radio" name="gift-address" checked={addressId === addr.addressId} onChange={() => setAddressId(addr.addressId)} />
              <span>{addr.consignee} {addr.mobile} · {addr.formattedAddress || addr.fullAddress || addr.address}</span>
            </label>
          )) : <div style={{ color: '#999' }}>还没有收货地址，先去添加一个</div>}
          <div style={{ marginTop: 16, display: 'flex', gap: 12 }}>
            <button type="button" className="pc2-btn" disabled={claiming} onClick={() => void doClaim()}>
              {claiming ? '领取中…' : '确认领取'}
            </button>
            <Link href="/member/address" className="pc2-btn pc2-btn-ghost">管理收货地址</Link>
          </div>
        </div>
      ) : null}

      {preview.giftStatus === 2 ? (
        <div style={{ border: '1px solid #f0f0f0', borderRadius: 12, padding: 20 }}>
          <h3 style={{ marginTop: 0 }}>已领取</h3>
          {(preview.units || []).map((unit: any) => (
            <div key={unit.orderId} style={{ marginBottom: 6, color: '#666' }}>
              订单 {unit.orderSn} · {unit.orderStatusName}
              {unit.trackingNo ? ` · ${unit.logisticsName} ${unit.trackingNo}` : ''}
            </div>
          ))}
          <Link href="/member/order" className="pc2-btn" style={{ marginTop: 10 }}>查看我的订单</Link>
        </div>
      ) : null}

      {preview.giftStatus === 3 || preview.giftStatus === 4 ? (
        <div className="pc2-empty">
          {preview.giftStatus === 3 ? '这份礼物已关闭，款项已原路退回送礼人' : '这份礼物已被送礼人取消'}
        </div>
      ) : null}
    </div>
  );
}

/* ---------------- 礼品卡选品 ---------------- */

interface SelectProduct {
  productId: number; skuId: number; productName: string; picUrl: string;
  skuData: string; price: unknown; stock: number;
}
function readProducts(raw: unknown): SelectProduct[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((row: any) => ({
    productId: Number(row?.productId || 0),
    skuId: Number(row?.skuId || 0),
    productName: row?.productName ? String(row.productName) : '',
    picUrl: row?.picUrl || row?.picThumb ? String(row.picUrl || row.picThumb) : '',
    skuData: row?.skuData ? String(row.skuData) : '',
    price: row?.skuPrice ?? row?.productPrice,
    stock: Number(row?.skuStock ?? row?.productStock ?? row?.stock ?? 0),
  })).filter((row) => row.productId > 0);
}

export function GiftCardSelectClient({ giftCardsId: initialId, giftCardSn }: { giftCardsId: number; giftCardSn: string }) {
  const [giftCardsId, setGiftCardsId] = useState(initialId);
  const [cardName, setCardName] = useState('');
  const [selectCount, setSelectCount] = useState(1);
  const [products, setProducts] = useState<SelectProduct[]>([]);
  const [qtyMap, setQtyMap] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        let pool: SelectProduct[] = [];
        let count = 0;
        if (initialId > 0) {
          const detail: any = await apiGet('promotion/giftCardGroups/myCardDetail', { giftCardsId: initialId }).catch(() => null);
          if (detail) {
            if (!cancelled) setCardName(String(detail.cardGroupName || ''));
            count = Number(detail.selectCount || detail.maxSelectCount || 0);
            pool = readProducts(detail.giftCardProducts);
          }
        }
        if (!pool.length && giftCardSn) {
          const bySn: any = await apiGet('promotion/giftCardGroups/detail', { giftCardSn }).catch(() => null);
          if (bySn) {
            if (!initialId && Number(bySn.giftCardsId || 0) > 0 && !cancelled) setGiftCardsId(Number(bySn.giftCardsId));
            if (!count) count = Number(bySn.selectCount || bySn.maxSelectCount || bySn.giftCardGroups?.selectCount || 0);
            if (!cancelled) setCardName((prev) => prev || String(bySn.cardGroupName || bySn.giftCardGroups?.cardGroupName || ''));
            pool = readProducts(bySn.giftCardProducts || bySn.giftCardGroups?.giftCardProducts);
          }
        }
        if (cancelled) return;
        setProducts(pool);
        setSelectCount(count > 0 ? count : 1);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [initialId, giftCardSn]);

  const selectedTotal = useMemo(() => Object.values(qtyMap).reduce((s, n) => s + n, 0), [qtyMap]);
  const canSubmit = giftCardsId > 0 && selectedTotal === selectCount && !submitting;

  const changeQty = (product: SelectProduct, delta: number) => {
    const key = `${product.productId}-${product.skuId}`;
    setQtyMap((prev) => {
      const current = prev[key] || 0;
      let next = Math.max(0, current + delta);
      if (next > product.stock) {
        if (delta > 0) setNotice({ ok: false, text: '商品库存不足' });
        next = product.stock;
      }
      const others = Object.entries(prev).filter(([k]) => k !== key).reduce((s, [, n]) => s + n, 0);
      if (others + next > selectCount) next = Math.max(0, selectCount - others);
      return { ...prev, [key]: next };
    });
  };

  const submit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const items = products
        .map((p) => ({ productId: p.productId, skuId: p.skuId, quantity: qtyMap[`${p.productId}-${p.skuId}`] || 0 }))
        .filter((item) => item.quantity > 0);
      await apiPost('promotion/giftCardGroups/useCard', { giftCardsId, items });
      window.location.href = `/order/check?flowType=12${giftCardSn ? `&giftCardSn=${encodeURIComponent(giftCardSn)}` : ''}`;
    } catch (e) {
      if (isLoginError(e)) { window.location.href = loginRedirect(); return; }
      setNotice({ ok: false, text: e instanceof Error ? e.message : '兑换失败' });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="pc2-empty">加载中…</div>;
  return (
    <div style={{ maxWidth: 860, margin: '0 auto' }}>
      <h3 style={{ fontSize: 20, marginTop: 0 }}>{cardName || '礼品卡选品'}</h3>
      <div style={{ color: '#667085', fontSize: 14, marginBottom: 16 }}>
        可选 {selectCount} / 已选 {selectedTotal}
        <span style={{ marginLeft: 8 }}>以下商品任选 {selectCount} 件</span>
      </div>
      {notice ? <p style={{ color: notice.ok ? '#0a8a4a' : '#cc0c1c' }}>{notice.text}</p> : null}
      {products.length === 0 ? (
        <div className="pc2-empty">暂无可兑换商品{!getToken() ? <>，<Link href={loginRedirect()} style={{ color: 'var(--pc2-brand)' }}>登录后查看我的礼品卡</Link></> : null}</div>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {products.map((product) => {
            const key = `${product.productId}-${product.skuId}`;
            const qty = qtyMap[key] || 0;
            return (
              <div key={key} style={{ display: 'flex', gap: 16, alignItems: 'center', border: '1px solid #eaecf0', borderRadius: 12, padding: 14 }}>
                {product.picUrl ? <img src={product.picUrl} alt={product.productName} style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 8 }} /> : null}
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600 }}>{product.productName}</div>
                  {product.skuData ? <div style={{ fontSize: 13, color: '#667085', marginTop: 4 }}>{product.skuData}</div> : null}
                  <div style={{ fontSize: 13, color: '#667085', marginTop: 4 }}>
                    ¥{money(product.price)} · {product.stock > 0 ? `库存 ${product.stock}` : '无库存'}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button type="button" className="pc2-btn pc2-btn-ghost" style={{ padding: '4px 14px' }} disabled={qty <= 0} onClick={() => changeQty(product, -1)}>−</button>
                  <span style={{ minWidth: 24, textAlign: 'center' }}>{qty}</span>
                  <button type="button" className="pc2-btn pc2-btn-ghost" style={{ padding: '4px 14px' }} disabled={product.stock <= 0 || qty >= product.stock} onClick={() => changeQty(product, 1)}>+</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div style={{ marginTop: 20, textAlign: 'right' }}>
        <button type="button" className="pc2-btn" disabled={!canSubmit} onClick={() => void submit()}>
          {submitting ? '提交中…' : '确认兑换'}
        </button>
      </div>
    </div>
  );
}

/* ---------------- 礼品卡转赠领取 ---------------- */

export function GiftCardClaimClient({ giftCardSn, initial }: { giftCardSn: string; initial: any }) {
  const [detail, setDetail] = useState<any>(initial);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [cardPwd, setCardPwd] = useState('');
  const [transferLink, setTransferLink] = useState('');
  const [exchangeNumber, setExchangeNumber] = useState('');
  const [exchangePwd, setExchangePwd] = useState('');

  const group = detail?.giftCardGroups || {};
  const products: any[] = detail?.giftCardProducts || group.giftCardProducts || [];
  const records: any[] = detail?.claimRecords || detail?.receiveRecords || detail?.transferRecords || detail?.giftCardLogs || [];
  const claimed = String(detail?.isExchange) === '1' || Number(detail?.status) === 1;
  const cardName = detail?.cardGroupName || group.cardGroupName || '礼品卡';
  const faceValue = detail?.cardValue ?? detail?.faceValue ?? detail?.cardAmount ?? detail?.balance ?? detail?.denomination ?? detail?.amount;
  const expiredRaw = detail?.expiredTime;
  const expireText = !expiredRaw || Number(expiredRaw) === 0
    ? '长期有效'
    : `有效期至 ${typeof expiredRaw === 'number' ? new Date(expiredRaw * (expiredRaw < 1e12 ? 1000 : 1)).toLocaleDateString('zh-CN') : String(expiredRaw).slice(0, 10)}`;
  const masked = (v: string) => (v && v.length > 4 ? `${v.slice(0, 4)} **** ****` : v || '****');

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setNotice(null);
    try { await fn(); } catch (e) {
      if (isLoginError(e)) { window.location.href = loginRedirect(); return; }
      setNotice({ ok: false, text: e instanceof Error ? e.message : '操作失败' });
    } finally { setBusy(''); }
  };

  const claim = () => act('claim', async () => {
    await apiPost('promotion/giftCardGroups/claim', { giftCardSn });
    setNotice({ ok: true, text: '领取成功' });
    const fresh: any = await apiGet('promotion/giftCardGroups/detail', { giftCardSn }).catch(() => null);
    if (fresh) setDetail(fresh);
  });

  const revealCode = () => act('code', async () => {
    if (!showCode && !cardPwd) {
      const res: any = await apiGet('promotion/giftCardGroups/showCardPassword', { giftCardSn }).catch(() => null);
      setCardPwd(String(res?.cardPassword || detail?.cardPassword || ''));
      if (res?.cardNumber) setDetail((cur: any) => (cur ? { ...cur, cardNumber: res.cardNumber } : cur));
    }
    setShowCode((v) => !v);
  });

  const transfer = () => act('transfer', async () => {
    try {
      const result: any = await apiPost('promotion/giftCardGroups/transfer', { giftCardSn, isFrom: '2' });
      const link = typeof result === 'string' ? result : String(result?.receiptLink || result?.link || result?.url || result?.data || '');
      setTransferLink(link || `${window.location.origin}/giftcard/transfer/${giftCardSn}`);
    } catch {
      setTransferLink(`${window.location.origin}/giftcard/transfer/${giftCardSn}`);
      setNotice({ ok: false, text: '转赠链接生成失败，已为您提供当前领取链接' });
    }
  });

  const exchangeByCode = () => act('exchange', async () => {
    if (!exchangeNumber.trim() || !exchangePwd.trim()) {
      setNotice({ ok: false, text: '请输入卡号和卡密' });
      return;
    }
    await apiPost('promotion/giftCardGroups/exchange', { cardNumber: exchangeNumber.trim(), cardPassword: exchangePwd.trim() });
    setNotice({ ok: true, text: '兑换成功' });
    setExchangeNumber('');
    setExchangePwd('');
  });

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice({ ok: true, text: '已复制' });
    } catch {
      setNotice({ ok: false, text: '复制失败，请手动复制' });
    }
  };

  return (
    <div style={{ maxWidth: 860, margin: '0 auto' }}>
      <div style={{
        borderRadius: 16, padding: 24, color: '#fff', minHeight: 190,
        background: detail?.imageUrl || group.imageUrl
          ? `linear-gradient(rgba(0,0,0,.25), rgba(0,0,0,.25)), url(${detail?.imageUrl || group.imageUrl}) center/cover no-repeat`
          : 'linear-gradient(135deg, #bd983d, #a9781b)',
      }}>
        <div style={{ fontSize: 16, fontWeight: 600 }}>{detail?.shopTitle || '礼品卡'}</div>
        <div style={{ fontSize: 22, fontWeight: 700, marginTop: 10 }}>{cardName}</div>
        {faceValue !== undefined && faceValue !== null ? (
          <div style={{ fontSize: 30, fontWeight: 700, marginTop: 8 }}>¥{money(faceValue)}</div>
        ) : null}
        <div style={{ marginTop: 14, fontSize: 13, opacity: 0.9 }}>
          卡号 {showCode ? (detail?.cardNumber || giftCardSn) : masked(String(detail?.cardNumber || giftCardSn))}
          {showCode && cardPwd ? <span> · 卡密 {cardPwd}</span> : null}
        </div>
        <div style={{ marginTop: 6, fontSize: 13, opacity: 0.9 }}>
          {expireText} · {claimed ? '已领取' : '待领取'}
        </div>
      </div>

      {notice ? <p style={{ color: notice.ok ? '#0a8a4a' : '#cc0c1c', marginTop: 14 }}>{notice.text}</p> : null}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 18 }}>
        <button type="button" className="pc2-btn" disabled={claimed || busy === 'claim'} onClick={() => void claim()}>
          {claimed ? '已领取' : busy === 'claim' ? '领取中…' : '立即领取'}
        </button>
        <button type="button" className="pc2-btn pc2-btn-ghost" disabled={busy === 'code'} onClick={() => void revealCode()}>
          {showCode ? '隐藏卡密' : '查看卡密'}
        </button>
        {showCode ? (
          <button type="button" className="pc2-btn pc2-btn-ghost" onClick={() => void copyText(`卡号：${detail?.cardNumber || giftCardSn}\n卡密：${cardPwd}`)}>
            复制卡号卡密
          </button>
        ) : null}
        <button type="button" className="pc2-btn pc2-btn-ghost" disabled={busy === 'transfer'} onClick={() => void transfer()}>
          {busy === 'transfer' ? '生成中…' : '转赠好友'}
        </button>
        {detail?.giftCardsId || giftCardSn ? (
          <Link
            href={`/giftcard/select?${new URLSearchParams({
              ...(detail?.giftCardsId ? { giftCardsId: String(detail.giftCardsId) } : {}),
              giftCardSn,
            }).toString()}`}
            className="pc2-btn pc2-btn-ghost"
          >
            去选品兑换
          </Link>
        ) : null}
      </div>
      {transferLink ? (
        <div style={{ display: 'flex', gap: 10, marginTop: 14, alignItems: 'center' }}>
          <input readOnly value={transferLink} className="pc2-input" style={{ flex: 1 }} onFocus={(e) => e.target.select()} />
          <button type="button" className="pc2-btn" style={{ padding: '9px 22px' }} onClick={() => void copyText(transferLink)}>复制链接</button>
        </div>
      ) : null}

      <div style={{ border: '1px solid #f0f0f0', borderRadius: 12, padding: 20, marginTop: 22 }}>
        <h3 style={{ marginTop: 0 }}>使用步骤</h3>
        <ol style={{ color: '#666', lineHeight: 2, margin: 0, paddingLeft: 20 }}>
          <li>礼品卡下单</li>
          <li>礼品卡兑换</li>
          <li>输入卡号卡密</li>
          <li>立即兑换</li>
        </ol>
        <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
          <input value={exchangeNumber} onChange={(e) => setExchangeNumber(e.target.value)} placeholder="请输入卡号" className="pc2-input" style={{ width: 220 }} />
          <input value={exchangePwd} onChange={(e) => setExchangePwd(e.target.value)} placeholder="请输入卡密" className="pc2-input" style={{ width: 220 }} />
          <button type="button" className="pc2-btn" disabled={busy === 'exchange'} onClick={() => void exchangeByCode()}>
            {busy === 'exchange' ? '兑换中…' : '兑换'}
          </button>
        </div>
      </div>

      {products.length ? (
        <div style={{ border: '1px solid #f0f0f0', borderRadius: 12, padding: 20, marginTop: 22 }}>
          <h3 style={{ marginTop: 0 }}>可兑换商品</h3>
          <div className="pc2-grid" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>
            {products.map((p: any, i: number) => (
              <Link key={p.productId ?? i} href={p.productId ? `/product/${p.productId}` : '#'} className="pc2-card" style={{ border: '1px solid #f0f0f0' }}>
                {p.picUrl || p.picThumb ? <img src={p.picUrl || p.picThumb} alt={p.productName || ''} loading="lazy" /> : <div style={{ aspectRatio: '1', background: '#fafafa' }} />}
                <div className="pc2-card-body">
                  <div className="pc2-card-name">{p.productName}</div>
                  <div className="pc2-price">¥{money(p.skuPrice ?? p.productPrice)}</div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      {records.length ? (
        <div style={{ border: '1px solid #f0f0f0', borderRadius: 12, padding: 20, marginTop: 22 }}>
          <h3 style={{ marginTop: 0 }}>领取记录</h3>
          <table className="pc2-table">
            <thead><tr><th>领取人</th><th>时间</th><th>状态</th></tr></thead>
            <tbody>
              {records.map((r: any, i: number) => (
                <tr key={i}>
                  <td>{r.claimUserName || r.userName || r.nickname || '-'}</td>
                  <td>{String(r.claimTime || r.receiveTime || r.addTime || r.createTime || '-')}</td>
                  <td>{r.statusName || r.status || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
