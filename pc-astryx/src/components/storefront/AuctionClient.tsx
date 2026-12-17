'use client';

/**
 * 拍卖（我方新增 · 接口口径对齐 pc-semi src/lib/auction.ts + AuctionList/DetailClient）：
 * - 列表卡倒计时以服务端 remainSeconds 为锚（防本地时钟偏差）
 * - 详情：登录态补拉 promotion/auction/detail（含我的保证金/出价），
 *   预告/竞价中 5s 轮询 promotion/auction/poll；
 *   冻结保证金 POST promotion/auction/freeze {itemId}；
 *   出价 POST promotion/auction/bid {itemId, bidPrice, isBuyout, confirmHigh}
 *   （出价高于市场价先确认）；退出 POST promotion/auction/quit；
 *   开拍提醒 POST promotion/auction/remind {itemId, on}；
 *   出价记录 GET promotion/auction/bids?id&page&pageSize=20 分页加载。
 * 金额后端 Decimal 序列化为字符串，展示时格式化。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { apiGet, apiPost, getToken, money } from '@/lib/api';

export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return d > 0 ? `${d}天 ${pad(h)}:${pad(m)}:${pad(sec)}` : `${pad(h)}:${pad(m)}:${pad(sec)}`;
}
const anchored = (remain: number, atMs: number, nowMs: number) => Math.max(0, remain - Math.floor((nowMs - atMs) / 1000));
const num = (v: unknown) => { const n = Number(v ?? 0); return Number.isFinite(n) ? n : 0; };

const STATUS_BADGE: Record<number, string> = { 1: '预告中', 2: '竞价中', 3: '已成交', 4: '流拍', 5: '已撤拍', 6: '已结束' };

export function AuctionListClient({ records }: { records: any[] }) {
  const [now, setNow] = useState(() => Date.now());
  const anchorRef = useRef(Date.now());
  useEffect(() => {
    anchorRef.current = Date.now();
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [records]);

  if (!records.length) return <div className="pc2-empty">暂无拍品</div>;
  return (
    <div className="pc2-grid">
      {records.map((item) => {
        const remain = anchored(num(item.remainSeconds), anchorRef.current, now);
        const live = item.status === 1 || item.status === 2;
        const price = item.status === 3 && item.finalPrice ? item.finalPrice : item.currentPrice;
        return (
          <Link key={item.itemId} href={`/auction/${item.itemId}`} className="pc2-card">
            <div style={{ position: 'relative' }}>
              {item.picThumb || item.picUrl
                ? <img src={item.picThumb || item.picUrl} alt={item.title || ''} loading="lazy" />
                : <div style={{ aspectRatio: '1', background: '#fafafa' }} />}
              {STATUS_BADGE[item.status] ? (
                <span style={{ position: 'absolute', top: 8, left: 8, background: item.status === 2 ? '#e1251b' : 'rgba(0,0,0,.55)', color: '#fff', fontSize: 12, borderRadius: 10, padding: '2px 10px' }}>
                  {STATUS_BADGE[item.status]}
                </span>
              ) : null}
              {item.buyoutPrice ? (
                <span style={{ position: 'absolute', top: 8, right: 8, background: '#ff8a00', color: '#fff', fontSize: 12, borderRadius: 10, padding: '2px 10px' }}>一口价</span>
              ) : null}
            </div>
            <div className="pc2-card-body">
              <div className="pc2-card-name">{item.title}</div>
              <div style={{ fontSize: 12, color: '#999', marginTop: 6 }}>
                {item.status === 3 ? '成交价' : item.hasBid ? '当前价' : '起拍价'}
              </div>
              <div className="pc2-price" style={{ marginTop: 0 }}>¥{money(price)}</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#999', marginTop: 6 }}>
                <span>出价 {item.bidCount ?? 0} 次</span>
                {live ? (
                  <span style={{ color: item.status === 2 && remain <= 300 ? '#e1251b' : undefined }}>
                    {item.status === 1 ? '距开始' : '距结束'} {formatCountdown(remain)}
                  </span>
                ) : item.status === 3 && item.winnerMaskedName ? <span>中标 {item.winnerMaskedName}</span> : null}
              </div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}

export function AuctionDetailClient({ itemId, initial }: { itemId: number; initial: any }) {
  const [detail, setDetail] = useState<any>(initial);
  const [loggedIn, setLoggedIn] = useState(false);
  const [bidInput, setBidInput] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const anchorRef = useRef({ remain: num(initial.remainSeconds), at: Date.now() });
  const [extraBids, setExtraBids] = useState<any[]>([]);
  const [bidPage, setBidPage] = useState(1);
  const [bidsDone, setBidsDone] = useState(false);

  const applyDetail = useCallback((d: any) => {
    setDetail(d);
    anchorRef.current = { remain: num(d.remainSeconds), at: Date.now() };
    setExtraBids([]);
    setBidPage(1);
    setBidsDone(false);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const d: any = await apiGet('promotion/auction/detail', { id: itemId });
      if (d) applyDetail(d);
    } catch { /* 轮询失败静默，下轮重试 */ }
  }, [itemId, applyDetail]);

  useEffect(() => {
    setLoggedIn(Boolean(getToken()));
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (detail.status !== 1 && detail.status !== 2) return;
    const timer = setInterval(async () => {
      try {
        const p: any = await apiGet('promotion/auction/poll', { id: itemId });
        setDetail((prev: any) => ({
          ...prev,
          status: p.status, statusName: p.statusName, currentPrice: p.currentPrice,
          hasBid: p.hasBid, bidCount: p.bidCount, realEndTime: p.realEndTime,
          remainSeconds: p.remainSeconds, extendCount: p.extendCount,
          isLeader: p.isLeader, minNextBid: p.minNextBid, stepAmount: p.stepAmount,
          bids: p.latestBids?.length ? p.latestBids : prev.bids,
        }));
        anchorRef.current = { remain: num(p.remainSeconds), at: Date.now() };
        if (p.status !== 1 && p.status !== 2) void refresh();
      } catch { /* 静默 */ }
    }, 5000);
    return () => clearInterval(timer);
  }, [detail.status, itemId, refresh]);

  const remain = anchored(anchorRef.current.remain, anchorRef.current.at, now);
  const current = num(detail.hasBid || detail.status === 3 ? detail.currentPrice : detail.startPrice);
  const minNext = num(detail.minNextBid);
  const step = Math.max(1, num(detail.stepAmount));
  const frozen = detail.myDepositStatus === 1;
  const isRunning = detail.status === 2;
  const isPreview = detail.status === 1;
  const isFinished = detail.status >= 3;

  useEffect(() => {
    if (isRunning && !bidInput && minNext) setBidInput(String(minNext));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning, minNext]);

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setNotice(null);
    try { await fn(); } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : '操作失败，请重试' });
    } finally { setBusy(''); }
  };

  const loginHref = `/login?redirect=${encodeURIComponent(`/auction/${itemId}`)}`;

  const submitBid = (price: number, isBuyout = false) => act(isBuyout ? 'buyout' : 'bid', async () => {
    if (!price || price <= 0) { setNotice({ ok: false, text: '请输入出价金额' }); return; }
    const market = num(detail.productPrice);
    const needConfirm = !isBuyout && market > 0 && price > market;
    if (needConfirm && !window.confirm('您的出价高于该商品市场价，确认继续出价吗？')) return;
    const r: any = await apiPost('promotion/auction/bid', {
      itemId, bidPrice: price, isBuyout: isBuyout ? 1 : 0, confirmHigh: needConfirm ? 1 : 0,
    });
    setNotice({ ok: true, text: isBuyout || r?.isBuyout ? '一口价成交成功，请前往订单完成支付' : '出价成功，您是当前最高出价者' });
    await refresh();
  });

  const loadMoreBids = async () => {
    const next = bidPage + 1;
    const res: any = await apiGet('promotion/auction/bids', { id: itemId, page: next, pageSize: 20 }).catch(() => null);
    if (!res?.records?.length) { setBidsDone(true); return; }
    setExtraBids((p) => [...p, ...res.records]);
    setBidPage(next);
    if (res.records.length < 20) setBidsDone(true);
  };

  const bids: any[] = [...(detail.bids || []), ...extraBids];

  return (
    <div>
      <nav style={{ marginBottom: 12, fontSize: 14 }}>
        <Link href="/">首页</Link> / <Link href="/auction">拍卖专区</Link> / <span>{detail.title}</span>
      </nav>
      <section className="pc2-section" style={{ display: 'grid', gridTemplateColumns: '420px 1fr', gap: 28 }}>
        <div style={{ position: 'relative' }}>
          {detail.picUrl || detail.picThumb
            ? <img src={detail.picUrl || detail.picThumb} alt={detail.title || ''} style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 12, background: '#fafafa' }} />
            : <div style={{ aspectRatio: '1', background: '#fafafa', borderRadius: 12 }} />}
          <span style={{ position: 'absolute', top: 10, left: 10, background: isRunning ? '#e1251b' : 'rgba(0,0,0,.55)', color: '#fff', fontSize: 13, borderRadius: 12, padding: '3px 12px' }}>
            {detail.statusName || STATUS_BADGE[detail.status] || ''}
          </span>
        </div>
        <div>
          <h2 style={{ fontSize: 22, marginBottom: 8 }}>{detail.title}</h2>
          {detail.productBrief ? <p style={{ color: '#666', margin: '0 0 14px' }}>{detail.productBrief}</p> : null}
          <div style={{ background: '#fff7f5', borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 13, color: '#999' }}>
              {isFinished && detail.status === 3 ? '成交价' : detail.hasBid ? '当前价' : '起拍价'}
              {detail.isLeader && isRunning ? <span style={{ color: '#e1251b', marginLeft: 10 }}>您是最高出价者</span> : null}
              {detail.isWinner ? <span style={{ color: '#e1251b', marginLeft: 10 }}>您已中标</span> : null}
            </div>
            <div className="pc2-price" style={{ fontSize: 32 }}>¥{money(current)}</div>
            <div style={{ display: 'flex', gap: 24, fontSize: 13, color: '#888', marginTop: 8 }}>
              <span>起拍价 ¥{money(detail.startPrice)}</span>
              <span>市场价 ¥{money(detail.productPrice)}</span>
              <span>出价 {detail.bidCount ?? 0} 次</span>
              <span>保证金 ¥{money(detail.depositAmount)}</span>
              {detail.buyoutPrice ? <span>一口价 ¥{money(detail.buyoutPrice)}</span> : null}
            </div>
            <div style={{ marginTop: 10, fontSize: 15, color: isRunning && remain <= 300 ? '#e1251b' : '#333' }}>
              {isPreview || isRunning ? (
                <>{isPreview ? '距开拍' : '距结束'} <strong>{formatCountdown(remain)}</strong>
                  {detail.extendCount > 0 ? <span style={{ color: '#999', fontSize: 13 }}>（已延时 {detail.extendCount} 次）</span> : null}</>
              ) : detail.status === 3
                ? `已成交${detail.winnerMaskedName ? ` · 中标 ${detail.winnerMaskedName}` : ''}`
                : (detail.statusName || '')}
            </div>
            <div style={{ fontSize: 13, color: '#999', marginTop: 6 }}>
              {detail.startTimeText ? <span>{detail.startTimeText} 开拍</span> : null}
              {detail.endTimeText ? <span> · {detail.endTimeText} 结束</span> : null}
              {detail.hasReserve ? <span> · 有保留价</span> : null}
            </div>
          </div>

          {notice ? (
            <p style={{ color: notice.ok ? '#0a8a4a' : '#cc0c1c', marginTop: 14 }}>{notice.text}
              {notice.ok && detail.isWinner ? <> <Link href="/member/order" style={{ color: 'var(--pc2-brand)' }}>去我的订单支付</Link></> : null}
            </p>
          ) : null}
          {detail.banReason ? <p style={{ color: '#cc0c1c', marginTop: 12 }}>{detail.banReason}</p> : null}
          {detail.requireCertification && !detail.myCertified ? (
            <p style={{ color: '#b26a00', marginTop: 12 }}>本场拍卖需完成实名认证后参拍</p>
          ) : null}

          <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {!loggedIn ? (
              <Link href={loginHref} className="pc2-btn" style={{ alignSelf: 'flex-start' }}>登录后参拍</Link>
            ) : isPreview ? (
              <div style={{ display: 'flex', gap: 12 }}>
                {!frozen ? (
                  <button type="button" className="pc2-btn" disabled={busy === 'freeze'} onClick={() => void act('freeze', async () => {
                    await apiPost('promotion/auction/freeze', { itemId });
                    setNotice({ ok: true, text: '保证金已冻结，开拍后即可出价' });
                    await refresh();
                  })}>冻结保证金 ¥{money(detail.depositAmount)}</button>
                ) : <span style={{ color: '#0a8a4a', paddingTop: 10 }}>保证金已冻结</span>}
                <button type="button" className="pc2-btn pc2-btn-ghost" disabled={busy === 'remind'} onClick={() => void act('remind', async () => {
                  await apiPost('promotion/auction/remind', { itemId, on: !detail.reminded });
                  setDetail((p: any) => ({ ...p, reminded: !p.reminded }));
                })}>{detail.reminded ? '取消开拍提醒' : '开拍提醒'}</button>
              </div>
            ) : isRunning ? (
              !frozen ? (
                <button type="button" className="pc2-btn" style={{ alignSelf: 'flex-start' }} disabled={busy === 'freeze'} onClick={() => void act('freeze', async () => {
                  await apiPost('promotion/auction/freeze', { itemId });
                  setNotice({ ok: true, text: '保证金已冻结，可以出价了' });
                  await refresh();
                })}>冻结保证金 ¥{money(detail.depositAmount)} 后出价</button>
              ) : (
                <>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <button type="button" className="pc2-btn pc2-btn-ghost" style={{ padding: '8px 16px' }} onClick={() => setBidInput(String(Math.max(minNext, num(bidInput) - step)))}>−</button>
                    <input value={bidInput} onChange={(e) => setBidInput(e.target.value)} inputMode="decimal" className="pc2-input" style={{ width: 180 }} placeholder={`最低 ¥${money(minNext)}`} />
                    <button type="button" className="pc2-btn pc2-btn-ghost" style={{ padding: '8px 16px' }} onClick={() => setBidInput(String(num(bidInput) + step))}>+</button>
                    <span style={{ fontSize: 13, color: '#999' }}>加价幅度 ¥{money(step)}，最低出价 ¥{money(minNext)}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 12 }}>
                    <button type="button" className="pc2-btn" disabled={busy === 'bid'} onClick={() => void submitBid(num(bidInput))}>出价</button>
                    {detail.buyoutPrice ? (
                      <button type="button" className="pc2-btn" style={{ background: '#ff8a00' }} disabled={busy === 'buyout'} onClick={() => void submitBid(num(detail.buyoutPrice), true)}>
                        一口价 ¥{money(detail.buyoutPrice)}
                      </button>
                    ) : null}
                    <button type="button" className="pc2-btn pc2-btn-ghost" disabled={busy === 'quit'} onClick={() => void act('quit', async () => {
                      if (!window.confirm('退出参拍后保证金将解冻退回，确认退出？')) return;
                      await apiPost('promotion/auction/quit', { itemId });
                      setNotice({ ok: true, text: '已退出参拍，保证金已解冻' });
                      await refresh();
                    })}>退出参拍</button>
                  </div>
                  {num(detail.myHighestBid) > 0 ? (
                    <div style={{ fontSize: 13, color: '#888' }}>我的最高出价 ¥{money(detail.myHighestBid)}{detail.isLeader ? '（领先）' : '（已被超越）'}</div>
                  ) : null}
                </>
              )
            ) : isFinished ? (
              <div style={{ fontSize: 14, color: '#666' }}>
                {detail.status === 3
                  ? detail.isWinner
                    ? <>恭喜中标，成交价 ¥{money(detail.finalPrice ?? current)}，<Link href="/member/order" style={{ color: 'var(--pc2-brand)' }}>去我的订单完成支付</Link></>
                    : `已成交，成交价 ¥${money(detail.finalPrice ?? current)}`
                  : '本场拍卖已结束'}
                {frozen ? <span> · 保证金将自动解冻</span> : null}
              </div>
            ) : null}
            {detail.productId ? (
              <Link href={`/product/${detail.productId}`} style={{ fontSize: 14, color: 'var(--pc2-brand)' }}>查看商品详情</Link>
            ) : null}
          </div>
        </div>
      </section>

      <section className="pc2-section">
        <h2>出价记录（{detail.bidCount ?? bids.length}）</h2>
        {bids.length ? (
          <>
            <table className="pc2-table">
              <thead><tr><th>出价人</th><th>出价</th><th>时间</th><th>状态</th></tr></thead>
              <tbody>
                {bids.map((b: any, i: number) => (
                  <tr key={b.bidId ?? i}>
                    <td>{b.maskedName}{b.isMine ? '（我）' : ''}</td>
                    <td>¥{money(b.bidPrice)}{b.isBuyout ? '（一口价）' : ''}</td>
                    <td>{b.addTimeText || ''}</td>
                    <td>{b.isLeader ? <span style={{ color: '#e1251b' }}>领先</span> : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!bidsDone && bids.length < num(detail.bidCount) ? (
              <div style={{ textAlign: 'center', marginTop: 16 }}>
                <button type="button" className="pc2-btn pc2-btn-ghost" onClick={() => void loadMoreBids()}>加载更多</button>
              </div>
            ) : null}
          </>
        ) : <div className="pc2-empty">暂无出价</div>}
      </section>

      {detail.productDesc ? (
        <section className="pc2-section">
          <h2>拍品介绍</h2>
          <div dangerouslySetInnerHTML={{ __html: String(detail.productDesc) }} />
        </section>
      ) : null}
    </div>
  );
}
