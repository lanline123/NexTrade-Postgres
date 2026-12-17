'use client';

/**
* 领券中心 / 优惠券详情（原版有 · 口径对齐 pc-semi CouponCenterClient/CouponDetailClient）：
* - 中心：GET user/coupon/getList {page:1, size:100, isShow:1, shopId(?shopId= 指定店铺，默认 -1 全部)}
* 券类型 1 满减（couponMoney）/ 其它折扣（couponDiscount 折）；
* 有效期 sendType=1 用 useStartDate~useEndDate，sendType=0 按 delayDay/useDay；
* 领取三态：limitNum=0 时 isReceive=1→已领取、receiveNum>0→再次领取、否则马上领；
* limitNum>0 时 isReceive=0→马上领、receiveNum>=limitNum→已领取、否则再次领取；
* 点击领取 POST user/coupon/claim {couponId}，已领取提示超出上限；未登录引导登录。
* - 详情：GET user/coupon/detail?id=（已领取券），展示券名/面额/有效期/使用条件。
*/
import { useCallback, useEffect, useState} from 'react';
import Link from 'next/link';
import { apiGet, apiPost, getToken, money} from '@/lib/api';

function couponStatus(c: any): '已领取' | '马上领' | '再次领取' {
const isReceive = Number(c.isReceive || 0);
const limitNum = Number(c.limitNum || 0);
const receiveNum = Number(c.receiveNum || 0);
if (limitNum === 0) {
if (isReceive === 1) return '已领取';
if (receiveNum > 0) return '再次领取';
return '马上领';
}
if (isReceive === 0) return '马上领';
if (receiveNum >= limitNum) return '已领取';
return '再次领取';
}

function validityText(c: any): string {
if (Number(c.sendType) === 1) return `${c.useStartDate || ''} 至 ${c.useEndDate || ''}`;
const delayDay = Number(c.delayDay || 0);
const useDay = Number(c.useDay || 0);
if (delayDay > 0) return `领券${delayDay}天后生效，有效期${useDay}天`;
return `领券当日起${useDay}天内可用`;
}

const isLoginError = (e: unknown) => {
const m = e instanceof Error? e.message: '';
return m.includes('登录') || m.includes('401');
};

export function CouponCenterClient({ shopId}: { shopId: number}) {
const [rows, setRows] = useState<any[]>([]);
const [total, setTotal] = useState(0);
const [loading, setLoading] = useState(true);
const [claimingId, setClaimingId] = useState(0);
const [needLogin, setNeedLogin] = useState(false);
const [notice, setNotice] = useState<{ ok: boolean; text: string} | null>(null);

const load = useCallback(() => {
setLoading(true);
apiGet<any>('user/coupon/getList', { page: 1, size: 100, isShow: 1, shopId: shopId > 0? shopId: -1})
.then((result) => {
setRows(result?.records || []);
setTotal(Number(result?.total || 0));
})
.catch((e) => {
if (isLoginError(e) ||!getToken()) setNeedLogin(true);
else setNotice({ ok: false, text: e instanceof Error? e.message: '优惠券加载失败'});
setRows([]);
setTotal(0);
})
.finally(() => setLoading(false));
}, [shopId]);

useEffect(() => { load();}, [load]);

const claim = async (coupon: any) => {
if (claimingId) return;
if (couponStatus(coupon) === '已领取') {
setNotice({ ok: false, text: '您已超出领取上限'});
return;
}
setClaimingId(coupon.couponId);
setNotice(null);
try {
await apiPost('user/coupon/claim', { couponId: coupon.couponId});
setNotice({ ok: true, text: '领取成功，可在「我的优惠券」中查看'});
load();
} catch (e) {
if (isLoginError(e)) setNeedLogin(true);
else setNotice({ ok: false, text: e instanceof Error? e.message: '领取失败'});
} finally {
setClaimingId(0);
}
};

if (needLogin) {
return (
<div className="pc2-empty">
登录后可查看并领取集券中心优惠券。<br />
<Link href={`/login?redirect=${encodeURIComponent(shopId > 0? `/coupon/list?shopId=${shopId}`: '/coupon/list')}`} className="pc2-btn" style={{ marginTop: 16}}>去登录</Link>
</div>
);
}
if (loading) return <div className="pc2-empty">优惠券加载中…</div>;
if (!rows.length) {
return (
<div className="pc2-empty">
{notice &&!notice.ok? <p style={{ color: '#cc0c1c'}}>{notice.text}</p>: null}
暂无可领取的优惠券～
</div>
);
}
return (
<div>
{notice? <p style={{ color: notice.ok? '#0a8a4a': '#cc0c1c', marginTop: 0}}>{notice.text}</p>: null}
<div className="pc2-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)'}}>
{rows.map((coupon) => {
const status = couponStatus(coupon);
const done = status === '已领取';
return (
<div
key={coupon.couponId}
onClick={() => void claim(coupon)}
style={{
border: '1px solid #ffd9d4', background: done? '#fafafa': '#fff7f5', borderRadius: 12,
padding: 18, cursor: done? 'not-allowed': 'pointer', opacity: done? 0.72: 1,
}}
>
<div style={{ color: '#e1251b', fontSize: 30, fontWeight: 700}}>
{Number(coupon.couponType) === 1
? <><small style={{ fontSize: 16}}>¥</small>{money(coupon.couponMoney)}</>
: <>{Number(coupon.couponDiscount || 0)}<small style={{ fontSize: 16}}>折</small></>}
</div>
<div style={{ fontWeight: 600, marginTop: 6}}>{coupon.couponName? ``: '优惠券'}</div>
<div style={{ color: '#888', fontSize: 13, marginTop: 4}}>{validityText(coupon)}</div>
{coupon.couponDesc? <div style={{ color: '#888', fontSize: 13, marginTop: 4}}>{coupon.couponDesc}</div>: null}
{coupon.minOrderAmount? <div style={{ color: '#888', fontSize: 13, marginTop: 4}}>满 ¥{money(coupon.minOrderAmount)} 可用</div>: null}
<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14}}>
<span style={{ color: '#98a2b3', fontSize: 12}}>{coupon.shopId? '店铺券 · ': ''}共 {total} 张可领</span>
<button
type="button"
className={done? 'pc2-btn pc2-btn-ghost': 'pc2-btn'}
style={{ padding: '5px 20px', fontSize: 14}}
disabled={done || claimingId === coupon.couponId}
onClick={(e) => { e.stopPropagation(); void claim(coupon);}}
>
{claimingId === coupon.couponId? '领取中…': status}
</button>
</div>
</div>
);
})}
</div>
<p style={{ marginTop: 18, fontSize: 14}}>
<Link href="/member/coupon" style={{ color: 'var(--pc2-brand)'}}>查看我的优惠券</Link>
</p>
</div>
);
}

export function CouponDetailClient({ couponId}: { couponId: string}) {
const [data, setData] = useState<any>(null);
const [loading, setLoading] = useState(true);
const [failed, setFailed] = useState('');

useEffect(() => {
if (!couponId) {
setLoading(false);
setFailed('缺少优惠券 ID');
return;
}
apiGet<any>('user/coupon/detail', { id: couponId})
.then((result) => setData(result || null))
.catch((e) => setFailed(e instanceof Error? e.message: '优惠券加载失败'))
.finally(() => setLoading(false));
}, [couponId]);

if (loading) return <div className="pc2-empty">加载中…</div>;
if (failed) {
return (
<div className="pc2-empty">
<p style={{ color: '#cc0c1c'}}>{failed}</p>
<Link href="/coupon/list" className="pc2-btn pc2-btn-ghost">返回集券中心</Link>
</div>
);
}
if (!data) return <div className="pc2-empty">优惠券不存在</div>;
const isDiscount = Number(data.couponType)!== 1;
return (
<div style={{ maxWidth: 560, margin: '0 auto', border: '1px solid #ffd9d4', background: '#fff7f5', borderRadius: 12, padding: 24}}>
<div style={{ display: 'flex', justifyContent: 'space-between', gap: 16}}>
<div>
<h3 style={{ margin: '0 0 8px', fontSize: 20}}>{data.couponName || '优惠券'}</h3>
{data.couponDesc? <p style={{ color: '#888', margin: '4px 0'}}>{data.couponDesc}</p>: null}
{data.shopName? <p style={{ color: '#888', margin: '4px 0'}}>{data.shopName}</p>: null}
</div>
<div style={{ color: '#e1251b', fontSize: 34, fontWeight: 700, whiteSpace: 'nowrap'}}>
{isDiscount? `${data.couponDiscount}折`: `¥${money(data.couponMoney)}`}
</div>
</div>
<div style={{ color: '#666', marginTop: 14}}>{data.useStartDate || ''} 至 {data.useEndDate || ''}</div>
{data.useCondition? <div style={{ color: '#666', marginTop: 8}}>{String(data.useCondition)}</div>: null}
<div style={{ display: 'flex', gap: 12, marginTop: 20}}>
<button type="button" className="pc2-btn" disabled>已领取</button>
<Link href="/member/coupon" className="pc2-btn pc2-btn-ghost">在「我的优惠券」中查看使用</Link>
</div>
</div>
);
}
