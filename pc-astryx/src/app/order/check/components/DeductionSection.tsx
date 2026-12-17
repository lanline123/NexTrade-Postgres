'use client';
import type { CSSProperties } from 'react';

// 抵扣区：积分 / 余额 / 账期 / 礼品卡。
// 语义对齐 pc-semi：积分输入失焦（或回车）提交重算、上限 availablePoints；
// 余额勾选即全额抵扣（账户余额取 user/user/memberCenter，与 total.balance 本单抵扣额不同）；
// 账期与余额互斥；礼品卡单选、再点取消，flowType=12 时锁定。
// 所有金额变化一律走父级 order/check/update 后端重算，前端不自行算钱。
import { useEffect, useState} from 'react';
import { money} from '@/lib/api';
import type { AvailableGiftCard, CreditPaymentInfo} from './types';

interface Props {
flowType: number;
busy: boolean;
// 积分
usePoint: number;
availablePoints: number;
accountPoints: number;
pointsAmount: number;
onChangePoint: (next: number) => void;
// 余额
useBalance: number;
availableBalance: number;
onToggleBalance: (checked: boolean) => void;
// 账期（creditInfo.canUseCredit 且 flowType=1 才展示）
creditInfo: CreditPaymentInfo | null;
useCredit: number;
onChangeCredit: (checked: boolean) => void;
// 礼品卡
giftCards: AvailableGiftCard[];
useGiftCardId: number;
giftCardMode: boolean;
giftCardSn: string;
giftCardAmount: number;
onToggleGiftCard: (card: AvailableGiftCard) => void;
}

const rowStyle: CSSProperties = {
display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', fontSize: 14,
};
const hintStyle: CSSProperties = { color: '#999', fontSize: 13};

export default function DeductionSection(p: Props) {
const giftCardMode = p.giftCardMode;
const showPoint =!giftCardMode && p.flowType === 1;
const showBalance =!giftCardMode;
const canUseCredit = Boolean(p.creditInfo?.canUseCredit) && p.flowType === 1 &&!giftCardMode;
const creditDisabled = Number(p.creditInfo?.availableAmount || 0) <= 0 && p.useCredit === 0;
const showGiftCards = giftCardMode
? p.giftCards.length > 0 || Boolean(p.giftCardSn)
: p.giftCards.length > 0;

// 积分输入本地文本态：后端回显 usePoint 变化时同步（钳制/回滚都以回显为准）
const [pointText, setPointText] = useState(String(p.usePoint || 0));
useEffect(() => { setPointText(String(p.usePoint || 0));}, [p.usePoint]);

const commitPoint = () => {
let next = Math.floor(Number(pointText) || 0);
if (next > p.availablePoints) next = p.availablePoints;
if (next < 0) next = 0;
setPointText(String(next));
if (next!== p.usePoint) p.onChangePoint(next);
};

const selectedCard = p.giftCards.find((c) => Number(c.giftCardsId || 0) === p.useGiftCardId);
const scopedCardNoDeduct =!giftCardMode && selectedCard
&& Number(selectedCard.scopeType || 0)!== 0 && p.giftCardAmount <= 0;

if (!showPoint &&!showBalance &&!canUseCredit &&!showGiftCards) return null;

return (
<section className="pc2-section">
<h2>优惠抵扣</h2>

{showGiftCards && (
<div style={{ borderBottom: '1px solid #f5f5f5', paddingBottom: 6, marginBottom: 6}}>
<div style={{ fontWeight: 700, marginBottom: 4}}>礼品卡</div>
{p.giftCards.map((card) => {
const id = Number(card.giftCardsId || 0);
const selected = giftCardMode
? (!p.giftCardSn || card.giftCardSn === p.giftCardSn)
: p.useGiftCardId === id;
return (
<div key={id || card.giftCardSn || card.cardGroupName} style={{...rowStyle, cursor: giftCardMode? 'default': 'pointer'}}
onClick={giftCardMode || p.busy? undefined: () => p.onToggleGiftCard(card)}>
<input type="checkbox" checked={selected} disabled={giftCardMode || p.busy} readOnly />
<span>{card.cardGroupName || '礼品卡'}</span>
<span style={hintStyle}>
{card.cardNumberMasked || card.cardNumber || ''}
{card.balance!== undefined && card.balance!== null && card.balance!== ''
? ` · 余额 ¥${money(card.balance)}`
: card.faceAmount!== undefined && card.faceAmount!== null && card.faceAmount!== ''
? ` · 面额 ¥${money(card.faceAmount)}`
: ''}
{card.scopeDesc? ` · ${card.scopeDesc}`: ''}
{giftCardMode? ' · 本单锁定使用': ''}
</span>
</div>
);
})}
{giftCardMode && p.giftCards.length === 0 && p.giftCardSn && (
<div style={rowStyle}>
<input type="checkbox" checked disabled readOnly />
<span>礼品卡</span>
<span style={hintStyle}>本单锁定使用</span>
</div>
)}
{scopedCardNoDeduct && (
<div style={{ color: '#ed6a0c', fontSize: 12, marginTop: 4}}>
所选礼品卡仅适用于指定范围，本单暂无适用商品，未抵扣
</div>
)}
</div>
)}

{showPoint && (
<div style={{...rowStyle, borderBottom: '1px solid #f5f5f5'}}>
<span style={{ fontWeight: 700}}>使用积分</span>
<input
className="pc2-input"
style={{ width: 140, height: 36}}
type="number" min={0} max={p.availablePoints} step={1}
value={pointText}
disabled={p.availablePoints <= 0 || p.busy}
onChange={(e) => setPointText(e.target.value)}
onBlur={commitPoint}
onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur();}}
/>
<span style={hintStyle}>
当前账户共 {p.accountPoints} 积分，该订单最多可用 {p.availablePoints} 积分
{p.pointsAmount > 0 && <>，共抵扣 <span style={{ color: '#e1251b'}}>¥{money(p.pointsAmount)}</span></>}
</span>
</div>
)}

{showBalance && (
<div style={{...rowStyle, borderBottom: canUseCredit? '1px solid #f5f5f5': undefined}}>
<label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: p.availableBalance > 0? 'pointer': 'default'}}>
<input
type="checkbox"
checked={p.useBalance > 0}
disabled={p.availableBalance <= 0 || p.busy}
onChange={(e) => p.onToggleBalance(e.target.checked)}
/>
<span style={{ fontWeight: 700}}>使用余额</span>
</label>
<span style={hintStyle}>当前账户余额 ¥{money(p.availableBalance)}（勾选即全额抵扣，实际抵扣以重算为准）</span>
</div>
)}

{canUseCredit && (
<div style={rowStyle}>
<label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: creditDisabled? 'default': 'pointer'}}>
<input
type="checkbox"
checked={p.useCredit === 1}
disabled={creditDisabled || p.busy}
onChange={(e) => p.onChangeCredit(e.target.checked)}
/>
<span style={{ fontWeight: 700}}>账期支付</span>
</label>
<span style={hintStyle}>
{p.creditInfo?.disableReason
? p.creditInfo.disableReason
: `当前可用额度 ¥${money(p.creditInfo?.availableAmount)}`}
{Number(p.creditInfo?.settlementDays || 0) > 0 && ` · 账期 ${p.creditInfo?.settlementDays} 天`}
{' · 与余额互斥'}
</span>
</div>
)}
</section>
);
}
