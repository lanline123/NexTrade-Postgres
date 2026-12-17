'use client';

// 优惠券区：可用/不可用双页签多选，勾选即走 order/check/updateCoupon 后端重算
//（由父级 recalcCoupon 执行）；「自动选择最优」走 useDefaultCouponIds=1
//（pc-semi 快照里 recalcCoupon(true) 定义了却无调用方，此处补上入口接通）。
import { useState} from 'react';
import { money} from '@/lib/api';
import { fmtDate, type CouponItem} from './types';

interface Props {
enableCoupons: CouponItem[];
disableCoupons: CouponItem[];
/** 已选的用户券 id（selectUserCouponIds） */
selectedUserCouponIds: number[];
busy: boolean;
onToggle: (coupon: CouponItem) => void;
onAutoSelect: () => void;
}

function couponFace(c: CouponItem): string {
// pc-semi 口径：couponType=1 或 couponMoney>0 显示金额，否则显示折扣
if (Number(c.couponType) === 1 || Number(c.couponMoney || 0) > 0) return `¥${money(c.couponMoney)}`;
const d = c.couponDiscount;
return d === undefined || d === null || d === ''? '-': `${d}折`;
}

function CouponRow({ c, checked, disabled, onClick}: {
c: CouponItem; checked: boolean; disabled?: boolean; onClick?: () => void;
}) {
const start = fmtDate(c.startDate);
const end = fmtDate(c.endDate);
return (
<div
style={{
display: 'flex', gap: 12, alignItems: 'flex-start', padding: '12px 14px',
border: `1px solid ${checked? 'var(--pc2-brand)': '#eee'}`, borderRadius: 10,
background: checked? '#f0f3ff': disabled? '#fafafa': '#fff',
opacity: disabled? 0.55: 1, cursor: disabled? 'default': 'pointer',
}}
onClick={disabled? undefined: onClick}
>
{/* 只挂容器 onClick 切换，checkbox 只读展示，避免双击叠加净效果不变（pc-semi 2026-11-22 体检修复同款） */}
<input type="checkbox" checked={checked} disabled={disabled} readOnly style={{ marginTop: 4}} />
<span style={{ color: '#e1251b', fontSize: 20, fontWeight: 700, minWidth: 86}}>{couponFace(c)}</span>
<span style={{ flex: 1}}>
<span style={{ display: 'block', fontSize: 14}}>{c.couponName || '优惠券'}</span>
{Number(c.minOrderAmount || 0) > 0 && (
<span style={{ display: 'block', color: '#999', fontSize: 12, marginTop: 2}}>
满 ¥{money(c.minOrderAmount)} 可用
</span>
)}
{(start || end) && (
<span style={{ display: 'block', color: '#999', fontSize: 12, marginTop: 2}}>
{start? `${start} 至 ${end}`: `${end} 前有效`}
</span>
)}
{c.couponDesc && (
<span style={{ display: 'block', color: '#999', fontSize: 12, marginTop: 2}}>{c.couponDesc}</span>
)}
</span>
</div>
);
}

export default function CouponSection({ enableCoupons, disableCoupons, selectedUserCouponIds, busy, onToggle, onAutoSelect}: Props) {
const [tab, setTab] = useState(0);
const list = tab === 0? enableCoupons: disableCoupons;
return (
<section className="pc2-section">
<div style={{ display: 'flex', alignItems: 'center', gap: 20, marginBottom: 16}}>
<h2 style={{ margin: 0}}>优惠券</h2>
<span style={{ display: 'flex', gap: 16, fontSize: 14}}>
<a href="#" onClick={(e) => { e.preventDefault(); setTab(0);}}
style={tab === 0? { color: 'var(--pc2-brand)', fontWeight: 700}: { color: '#666'}}>
可用（{enableCoupons.length}）
</a>
<a href="#" onClick={(e) => { e.preventDefault(); setTab(1);}}
style={tab === 1? { color: 'var(--pc2-brand)', fontWeight: 700}: { color: '#666'}}>
不可用（{disableCoupons.length}）
</a>
</span>
{tab === 0 && enableCoupons.length > 0 && (
<button type="button" className="pc2-btn pc2-btn-ghost" disabled={busy}
style={{ marginLeft: 'auto', padding: '6px 18px', fontSize: 13}} onClick={onAutoSelect}>
{busy? '计算中…': '自动选择最优'}
</button>
)}
</div>
{list.length === 0? (
<div className="pc2-empty" style={{ padding: '24px 0'}}>
{tab === 0? '没有可用的优惠券': '没有不可用的优惠券'}
</div>
): (
<div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12}}>
{list.map((c, i) => (
<CouponRow
key={`${c.userCouponId?? 'x'}-${i}`}
c={c}
checked={tab === 0 && selectedUserCouponIds.includes(Number(c.userCouponId || 0))}
disabled={tab === 1 || busy}
onClick={() => onToggle(c)}
/>
))}
</div>
)}
{tab === 0 && selectedUserCouponIds.length > 0 && (
<div style={{ color: '#666', fontSize: 13, marginTop: 12}}>
已选 {selectedUserCouponIds.length} 张，抵扣金额以右侧订单详情后端重算为准
</div>
)}
</section>
);
}
