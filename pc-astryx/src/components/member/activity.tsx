'use client';

/** 活动：我的拼团 / 拼团详情 / 我的拍卖 / 账期支付（原版有+我方新增拍卖，
 * 接口照 pc-semi MyGrouponClient / PinListClient / group/info /
 * MyAuctionClient（lib/auction）/ termpay 页 + SettlementDialog）。 */

import Link from 'next/link';
import { useEffect, useState } from 'react';
import MemberShell from '@/components/MemberShell';
import { apiGet } from '@/lib/api';
import { GoodsCell, Kv, Pager, Section, State, Tabs, fmtTime, money, qs, recordsOf, useData, usePaged } from './kit';

function GrouponCard({ r }: { r: any }) {
  return (
    <div className="pc2-mem-card">
      <div className="pc2-mem-card-head">
        <span>{r.orderSn ? <>订单号：<Link href={`/member/order/info?id=${r.orderId}`}>{r.orderSn}</Link>　</> : null}{fmtTime(r.orderAddTime || r.startTime)}</span>
        <span className="pc2-mem-tag">{r.joinStatusDesc || ''}</span>
      </div>
      <GoodsCell it={r} />
      <div className="pc2-mem-row" style={{ justifyContent: 'space-between', marginTop: 10 }}>
        <span className="pc2-mem-muted">
          拼团价 <b className="pc2-mem-price">¥{money(r.grouponPrice ?? r.minGrouponPrice)}</b>
          {r.productPrice ? <>　原价 <s>¥{money(r.productPrice)}</s></> : null}
          {r.minGroupNum ? `　${r.minGroupNum} 人团` : ''}{r.joinNumCount !== undefined ? `　已参团 ${r.joinNumCount} 人` : ''}
          {r.endTime ? `　截止 ${fmtTime(r.endTime)}` : ''}
        </span>
        <span className="pc2-mem-ops">
          <Link href={`/member/group/info?id=${r.grouponPromotionRecordId}`}>拼团详情</Link>
          {r.orderId ? <Link href={`/member/order/info?id=${r.orderId}`}>订单详情</Link> : null}
        </span>
      </div>
    </div>
  );
}

export function GroupList() {
  const [joinType, setJoinType] = useState('1');
  const list = usePaged('promotion/groupon/record/list', { joinType: Number(joinType), isMine: true, joining: 1 }, 10);
  return (
    <MemberShell>
      <Section title="我的拼团">
        <Tabs value={joinType} onChange={(k) => { setJoinType(k); list.setPage(1); }}
          items={[{ key: '1', name: '我发起的团' }, { key: '2', name: '我参与的团' }]} />
        <State err={list.err} loading={list.loading} empty={!list.rows.length} emptyText="暂无拼团记录" />
        {list.rows.map((r: any) => <GrouponCard key={r.grouponPromotionRecordId} r={r} />)}
        <Pager page={list.page} total={list.total} size={10} onPage={list.setPage} />
      </Section>
    </MemberShell>
  );
}

/** 拼团订单列表（pin/list，按 joinStatus 筛）。 */
export function PinList() {
  const [joinStatus, setJoinStatus] = useState('');
  const list = usePaged('promotion/groupon/record/list', {
    isMine: true, ...(joinStatus ? { joinStatus: Number(joinStatus) } : {}),
  }, 10);
  return (
    <MemberShell>
      <Section title="拼团订单">
        <Tabs value={joinStatus} onChange={(k) => { setJoinStatus(k); list.setPage(1); }}
          items={[{ key: '', name: '全部' }, { key: '1', name: '拼团中' }, { key: '2', name: '拼团成功' }, { key: '3', name: '拼团失败' }]} />
        <State err={list.err} loading={list.loading} empty={!list.rows.length} emptyText="暂无拼团订单" />
        {list.rows.map((r: any) => <GrouponCard key={r.grouponPromotionRecordId} r={r} />)}
        <Pager page={list.page} total={list.total} size={10} onPage={list.setPage} />
      </Section>
    </MemberShell>
  );
}

export function GroupInfo() {
  const [id, setId] = useState('');
  useEffect(() => { setId(qs('id') || qs('grouponPromotionRecordId')); }, []);
  const detail = useData('promotion/groupon/record/details', id ? { grouponPromotionRecordId: Number(id) } : {});
  const d: any = detail.data || {};
  return (
    <MemberShell>
      <Section title="拼团详情">
        <State err={detail.err} loading={detail.loading || !id} empty={!d.grouponPromotionRecordId && !detail.loading} emptyText="拼团记录不存在" />
        {d.grouponPromotionRecordId && (<>
          <GoodsCell it={d} />
          <Kv rows={[
            ['拼团状态', d.joinStatusDesc],
            ['拼团价', `¥${money(d.minGrouponPrice)}`],
            ['原价', d.productPrice ? `¥${money(d.productPrice)}` : ''],
            ['成团人数', d.minGroupNum ? `${d.minGroupNum} 人` : ''],
            ['已参团', d.joinNumCount !== undefined ? `${d.joinNumCount} 人` : ''],
            ['截止时间', d.endTime ? fmtTime(d.endTime) : ''],
            ['店铺', d.shopTitle],
            ['订单', d.orderId ? <Link key="o" href={`/member/order/info?id=${d.orderId}`}>查看订单</Link> : ''],
          ]} />
          {(d.joinUsers || []).length > 0 && (<>
            <h3 style={{ margin: '18px 0 10px' }}>参团成员</h3>
            <div className="pc2-mem-row">
              {d.joinUsers.map((u: any, i: number) => (
                <span key={i} className="pc2-mem-row">
                  {u.avatar ? <img src={u.avatar} alt="" style={{ width: 36, height: 36, borderRadius: '50%', objectFit: 'cover' }} /> : null}
                  <span>{u.nickname || '会员'}{u.leader ? '（团长）' : ''}</span>
                </span>
              ))}
            </div>
          </>)}
        </>)}
      </Section>
    </MemberShell>
  );
}

export function AuctionPage() {
  const [tab, setTab] = useState('joins');
  const [joins, setJoins] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const deposits = usePaged('promotion/auction/my/deposits', {}, 10);
  useEffect(() => {
    apiGet('promotion/auction/my/joins')
      .then((d: any) => setJoins(recordsOf(d)))
      .catch((e: any) => setErr(e?.message || '加载失败'))
      .finally(() => setLoading(false));
  }, []);
  const penalty = deposits.rows.filter((d: any) => Number(d.penaltyAmount || 0) > 0);
  return (
    <MemberShell>
      <Section title="我的拍卖">
        <Tabs value={tab} onChange={setTab}
          items={[{ key: 'joins', name: '我的竞拍' }, { key: 'deposits', name: '保证金' }, { key: 'penalty', name: '违约记录' }]} />
        {tab === 'joins' && (<>
          <State err={err} loading={loading} empty={!joins.length} emptyText="暂无竞拍记录" />
          {joins.map((r: any) => (
            <div key={r.itemId || r.id} className="pc2-mem-card">
              <div className="pc2-mem-card-head">
                <span>{r.title || r.productName || r.itemTitle}</span>
                <span className="pc2-mem-tag">{r.myStatusName || r.statusName || ''}</span>
              </div>
              <div className="pc2-mem-muted">
                当前价 <b className="pc2-mem-price">¥{money(r.currentPrice)}</b>　我的最高出价 ¥{money(r.myHighestBid)}
                {r.payDeadline ? `　付款截止 ${fmtTime(r.payDeadline)}` : ''}
              </div>
              <div className="pc2-mem-ops" style={{ marginTop: 8 }}>
                {r.orderId ? <Link href={`/member/order/info?id=${r.orderId}`}>查看订单</Link> : null}
              </div>
            </div>
          ))}
        </>)}
        {tab !== 'joins' && (<>
          <State err={deposits.err} loading={deposits.loading}
            empty={!(tab === 'penalty' ? penalty : deposits.rows).length}
            emptyText={tab === 'penalty' ? '暂无违约记录' : '暂无保证金记录'} />
          {(tab === 'penalty' ? penalty : deposits.rows).map((d: any) => (
            <div key={d.depositId} className="pc2-mem-card">
              <div className="pc2-mem-row" style={{ justifyContent: 'space-between' }}>
                <span>{d.itemTitle}</span><span className="pc2-mem-tag">{d.statusName || ''}</span>
              </div>
              <div className="pc2-mem-muted" style={{ marginTop: 6 }}>
                保证金 ¥{money(d.amount)}{Number(d.penaltyAmount || 0) > 0 ? `　违约扣除 ¥${money(d.penaltyAmount)}` : ''}　{fmtTime(d.addTimeText || d.addTime)}
              </div>
            </div>
          ))}
          <Pager page={deposits.page} total={deposits.total} size={10} onPage={deposits.setPage} />
        </>)}
      </Section>
    </MemberShell>
  );
}

export function TermPayPage() {
  const [tab, setTab] = useState('pending');
  const [showSettlement, setShowSettlement] = useState(false);
  const detail = useData('user/user/creditDetail');
  const settlement = useData('order/pay/index');
  const d: any = detail.data;
  const orders: any[] = tab === 'settled' ? d?.settledOrders || [] : d?.pendingOrders || [];
  const offline: Record<string, string> = settlement.data?.offlinePaymentList || {};
  const OFFLINE_LABELS: Record<string, string> = {
    thirdPartyPaymentTransfer: '第三方支付转账', offlinePayBank: '银行汇款',
    offlinePayCompany: '企业汇款', otherPaymentRemittance: '其他汇款',
  };
  return (
    <MemberShell>
      <Section title="账期支付">
        <State err={detail.err} loading={detail.loading} empty={!d && !detail.loading} emptyText="暂无账期支付资格" />
        {d && (<>
          <div className="pc2-mem-stats">
            <div className="pc2-mem-stat"><b>¥{money(d.creditLimit)}</b><span>授信额度</span></div>
            <div className="pc2-mem-stat"><b>¥{money(d.availableAmount)}</b><span>可用额度</span></div>
            <div className="pc2-mem-stat"><b>{Number(d.settlementType) === 2 ? '季结' : '月结'} / {d.settlementDays || 30} 天</b><span>结算周期</span></div>
            <div className="pc2-mem-stat"><b>{d.remainingDays ?? '-'} 天</b><span>剩余天数</span></div>
          </div>
          <button className="pc2-btn" style={{ marginBottom: 16 }} onClick={() => setShowSettlement((v) => !v)}>结算账号</button>
          {showSettlement && (
            <div className="pc2-mem-card">
              {Object.keys(offline).length ? Object.entries(offline).map(([k, v]) => (
                <div key={k} style={{ marginBottom: 12 }}>
                  <b>{OFFLINE_LABELS[k] || k}</b>
                  <div className="pc2-mem-muted" dangerouslySetInnerHTML={{ __html: String(v) }} />
                </div>
              )) : <div className="pc2-mem-muted">暂无结算账号信息</div>}
            </div>
          )}
          <Tabs value={tab} onChange={setTab}
            items={[
              { key: 'pending', name: `未结算（${d.pendingOrders?.length || 0}）` },
              { key: 'settled', name: `已结算（${d.settledOrders?.length || 0}）` },
            ]} />
          {!orders.length && <div className="pc2-empty">{tab === 'pending' ? '暂无未结算订单' : '暂无已结算订单'}</div>}
          {orders.map((o: any) => (
            <div key={o.orderId} className="pc2-mem-card">
              <div className="pc2-mem-card-head">
                <span className="pc2-mem-tag">{o.riskStatusText || o.settlementStatusText || '待结算'}</span>
                <span>订单号：<Link href={`/member/order/info?id=${o.orderId}`}>{o.orderSn}</Link>　{fmtTime(o.orderTime)}</span>
              </div>
              {(o.items || []).slice(0, 4).map((it: any, i: number) => (
                <div key={i} style={{ marginBottom: 6 }}><GoodsCell it={it} /></div>
              ))}
              <div className="pc2-mem-muted">共 {o.totalQuantity || 0} 件　账期金额 <b className="pc2-mem-price">¥{money(o.creditAmount)}</b></div>
            </div>
          ))}
        </>)}
      </Section>
    </MemberShell>
  );
}
