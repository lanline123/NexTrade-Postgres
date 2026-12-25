'use client';

// 结算页（pc-astryx 尾巴线B）：优惠券/积分/余额/发票全量接通，金额重算走后端。
// 契约移植 pc-semi CheckoutClient：
// - POST order/check/index 初始化；order/check/update 地址/积分/余额/账期/礼品卡变化后重算
// - POST order/check/updateCoupon 选券/自动选最优（useDefaultCouponIds）
// - GET user/user/memberCenter 账户余额/积分（≠ total.balance 本单抵扣额）
// - GET user/invoice/getStatus 增票资质；GET order/check/getInvoice 上次发票预填
// - POST order/check/submit 提交全量 formState + 幂等键
// 前端不自行算钱：所有金额展示取后端 total 回显。
// 支付方式/配送方式选择、送礼物、预售定金、门店自提已补齐（口径同 pc-semi CheckoutClient）：
// - GET order/check/getAvailablePaymentType 支付方式单选（isShow=false/disabled 过滤）
// - GET order/check/getStoreShippingType 每店配送单选（回落 item.storeShippingType），
//   变更走 order/check/update 重算；noShipping=1 显「无需配送」，无可选显「该收货地址不支持配送」
// - 送礼物：开启后不填收货地址（addressId=0），submit 带 isGiftOrder/giftMessage；
//   付款后分享 /gift/claim 链接给好友领取（礼品卡兑换流不展示）
// - 预售：productPresale 步骤条（定金三段/全款两段简化呈现），定金预售应付取
//   total.actualPayDepositAmount、提交钮「支付定金」，收银台按 presaleInfo 走定金支付
// - 门店自提：deliveryOption.deliveryType=2 时展示自提门店且不要求收货地址
// 本线范围外：上游规格表单（buff immediate/link，fulfill 取货页已补）。

import { useRouter} from 'next/navigation';
import { useCallback, useEffect, useRef, useState} from 'react';
import { apiGet, apiPost, getToken, money} from '@/lib/api';
import CouponSection from './components/CouponSection';
import DeductionSection from './components/DeductionSection';
import InvoiceSection from './components/InvoiceSection';
import TotalSection from './components/TotalSection';
import {
EMPTY_INVOICE,
type AvailableGiftCard,
type CheckFormState,
type CheckoutData,
type CouponItem,
type InvoiceData,
} from './components/types';

export default function CheckoutPage() {
const router = useRouter();
const [data, setData] = useState<CheckoutData | null>(null);
const [addrs, setAddrs] = useState<any[]>([]);
const [addressId, setAddressId] = useState(0);
const [note, setNote] = useState('');
const [err, setErr] = useState('');
const [recalcErr, setRecalcErr] = useState('');
const [loading, setLoading] = useState(true);
const [loadErr, setLoadErr] = useState('');
const [reloadTick, setReloadTick] = useState(0);
const [busy, setBusy] = useState(false);
const [updating, setUpdating] = useState(false);

// formState 各字段（与 pc-semi buildFormState 同构）
const [shippingType, setShippingType] = useState<Record<string, any>>({});
const [payTypeId, setPayTypeId] = useState(0);
const [couponIds, setCouponIds] = useState<number[]>([]);
const [userCouponIds, setUserCouponIds] = useState<number[]>([]);
const [usePoint, setUsePoint] = useState(0);
const [useBalance, setUseBalance] = useState(0);
const [useCredit, setUseCredit] = useState(0);
const [useGiftCardId, setUseGiftCardId] = useState(0);
const [invoiceData, setInvoiceData] = useState<InvoiceData>(EMPTY_INVOICE);
const [invoiceQualified, setInvoiceQualified] = useState(false);
const [memberCenter, setMemberCenter] = useState<{ balance: number; points: number}>({ balance: 0, points: 0 });
const [payments, setPayments] = useState<any[]>([]);
const [shippingData, setShippingData] = useState<Record<string, any[]>>({});
const [giftMode, setGiftMode] = useState(false);
const [giftMessage, setGiftMessage] = useState('');

const idem = useRef('');
const flowType = useRef(1);
const giftCardSn = useRef('');
const seq = useRef(0);
const lastFailed = useRef<{ path: string; body: unknown} | null>(null);

const giftCardMode = flowType.current === 12;

const giftCardParams = useCallback((selectedId: number = useGiftCardId) => (
giftCardMode && giftCardSn.current
? { useGiftCardId: 0, useGiftCardSn: giftCardSn.current}
: { useGiftCardId: selectedId, useGiftCardSn: ''}
), [giftCardMode, useGiftCardId]);

const buildFormState = useCallback((overrides: Record<string, unknown> = {}): CheckFormState => ({
addressId,
shippingType,
payTypeId,
usePoint,
useBalance,
useCredit,
useCouponIds: couponIds,
selectUserCouponIds: userCouponIds,
buyerNote: note,
invoiceData: giftCardMode? {}: invoiceData,
...giftCardParams(),
...overrides,
} as CheckFormState), [addressId, shippingType, payTypeId, usePoint, useBalance, useCredit,
couponIds, userCouponIds, note, invoiceData, giftCardMode, giftCardParams]);

/** 合并重算结果：防御性保留旧字段（update 可能不回 couponList/券 id 数组，缺失时不清空本地选择） */
const mergeResult = useCallback((result: CheckoutData | null | undefined) => {
if (!result) return;
setData((prev) => ({
...(prev || {}),
...result,
cartList: result.cartList?? prev?.cartList,
total: result.total?? prev?.total,
couponList: result.couponList?? prev?.couponList,
availableGiftCards: result.availableGiftCards?? prev?.availableGiftCards,
creditPaymentInfo: result.creditPaymentInfo?? prev?.creditPaymentInfo,
availablePoints: result.availablePoints?? prev?.availablePoints,
}));
if (Array.isArray(result.useCouponIds)) setCouponIds(result.useCouponIds.map(Number));
if (Array.isArray(result.selectUserCouponIds)) setUserCouponIds(result.selectUserCouponIds.map(Number));
const item = result.item;
if (item) {
if (item.addressId!== undefined) setAddressId(Number(item.addressId));
if (item.shippingType) setShippingType(item.shippingType);
if (item.payTypeId!== undefined) setPayTypeId(Number(item.payTypeId));
if (item.usePoint!== undefined) setUsePoint(Number(item.usePoint));
if (item.useBalance!== undefined) setUseBalance(Number(item.useBalance));
if (item.useCredit!== undefined) setUseCredit(Number(item.useCredit));
if (item.useGiftCardId!== undefined) setUseGiftCardId(Number(item.useGiftCardId));
}
}, []);

/** 统一重算通道：序号防乱序回显；失败保留选择、提示金额可能过期并可重试 */
const recalc = useCallback(async (path: string, body: unknown) => {
const mySeq = ++seq.current;
setUpdating(true);
try {
const result = await apiPost<CheckoutData>(path, body);
if (mySeq!== seq.current) return;
mergeResult(result);
setRecalcErr('');
lastFailed.current = null;
} catch (e: any) {
if (mySeq!== seq.current) return;
lastFailed.current = { path, body};
setRecalcErr(e?.message || '订单金额计算失败');
} finally {
if (mySeq === seq.current) setUpdating(false);
}
}, [mergeResult]);

const updateCheck = useCallback((overrides: Record<string, unknown> = {}) => {
void recalc('order/check/update', { flowType: flowType.current,...buildFormState(overrides)});
}, [recalc, buildFormState]);

const recalcCoupon = useCallback((useDefault: boolean, overrides: Record<string, unknown> = {}) => {
void recalc('order/check/updateCoupon',
buildFormState({ useDefaultCouponIds: useDefault? 1: 0,...overrides}));
}, [recalc, buildFormState]);

useEffect(() => {
if (!getToken()) { router.replace('/login?redirect=/order/check'); return;}
if (!idem.current) idem.current = crypto.randomUUID();
const q = new URLSearchParams(window.location.search);
flowType.current = Number(q.get('flowType') || 1);
giftCardSn.current = q.get('giftCardSn') || '';
let cancelled = false;
setLoading(true);
setLoadErr('');
(async () => {
try {
const [check, addr, member, invoiceStatus, paymentResult, shippingResult] = await Promise.all([
apiPost<CheckoutData>('order/check/index', { flowType: flowType.current}),
apiGet<any>('user/address/list', { page: 1, size: 99}).catch(() => null),
apiGet<any>('user/user/memberCenter').catch(() => null),
apiGet<any>('user/invoice/getStatus').catch(() => null),
apiGet<any[]>('order/check/getAvailablePaymentType', { flowType: flowType.current}).catch(() => []),
apiGet<Record<string, any[]>>('order/check/getStoreShippingType', { flowType: flowType.current}).catch(() => ({})),
]);
if (cancelled) return;
setData(check);
const records = addr?.records || [];
setAddrs(records);
setAddressId(Number(check?.item?.addressId
|| records.find((a: any) => a.isSelected)?.addressId
|| records.find((a: any) => a.isDefault)?.addressId
|| records[0]?.addressId || 0));
setMemberCenter({
balance: Number(member?.balance?? 0),
points: Number(member?.points?? 0),
});
const statusItem = invoiceStatus?.item?? invoiceStatus;
setInvoiceQualified(statusItem === true || Number(statusItem) === 1);
setShippingType(check?.item?.shippingType || {});
setShippingData((shippingResult || {}) as Record<string, any[]>);
const paymentList = (Array.isArray(paymentResult) ? paymentResult : [])
.filter((item: any) => item?.isShow !== false && !item?.disabled);
setPayments(paymentList);
setPayTypeId(Number(check?.item?.payTypeId || paymentList[0]?.typeId || 0));
setCouponIds(Array.isArray(check?.useCouponIds)? check.useCouponIds.map(Number): []);
setUserCouponIds(Array.isArray(check?.selectUserCouponIds)? check.selectUserCouponIds.map(Number): []);
setUsePoint(Number(check?.item?.usePoint || 0));
setUseBalance(Number(check?.item?.useBalance || 0));
setUseCredit(Number(check?.item?.useCredit || 0));
setUseGiftCardId(Number(check?.item?.useGiftCardId || 0));
setNote(String(check?.item?.buyerNote || ''));
if (check?.item?.invoiceData && typeof check.item.invoiceData === 'object') {
setInvoiceData({...EMPTY_INVOICE,...(check.item.invoiceData as InvoiceData)});
}
} catch (e: any) {
if (!cancelled) setLoadErr(e?.message || '结算加载失败');
} finally {
if (!cancelled) setLoading(false);
}
})();
return () => { cancelled = true;};
}, [router, reloadTick]);

// ---- 各抵扣项 handler（新选择必须以 overrides 传入，state 尚未生效时直接重算会发旧值） ----
const onChangeAddress = (id: number) => {
setAddressId(id);
updateCheck({ addressId: id});
};

const onChangeShipping = (shopId: number | undefined, option: any) => {
const typeId = Number(option.shippingTypeId || option.typeId || 0);
const next = {
...shippingType,
[String(shopId)]: { typeId, shopId, typeName: option.shippingTypeName || option.typeName || '' },
};
setShippingType(next);
updateCheck({ shippingType: next });
};

const toggleCoupon = (item: CouponItem) => {
const couponId = Number(item.couponId || 0);
const userCouponId = Number(item.userCouponId || 0);
if (!couponId ||!userCouponId) return;
const checked = userCouponIds.includes(userCouponId);
const nextCouponIds = checked? couponIds.filter((id) => id!== couponId): [...couponIds, couponId];
const nextUserIds = checked? userCouponIds.filter((id) => id!== userCouponId): [...userCouponIds, userCouponId];
setCouponIds(nextCouponIds);
setUserCouponIds(nextUserIds);
recalcCoupon(false, { useCouponIds: nextCouponIds, selectUserCouponIds: nextUserIds});
};

const changePoint = (next: number) => {
setUsePoint(next);
updateCheck({ usePoint: next});
};

/** 余额勾选即全额抵扣，与账期互斥 */
const toggleBalance = (checked: boolean) => {
const next = checked? memberCenter.balance: 0;
const nextCredit = next > 0? 0: useCredit;
setUseBalance(next);
setUseCredit(nextCredit);
updateCheck({ useBalance: next, useCredit: nextCredit});
};

/** 账期与余额互斥 */
const changeCredit = (checked: boolean) => {
const next = checked? 1: 0;
const nextBalance = next === 1? 0: useBalance;
setUseCredit(next);
setUseBalance(nextBalance);
updateCheck({ useCredit: next, useBalance: nextBalance});
};

const toggleGiftCard = (card: AvailableGiftCard) => {
if (giftCardMode) return;
const id = Number(card.giftCardsId || 0);
if (!id) return;
const next = useGiftCardId === id? 0: id;
setUseGiftCardId(next);
updateCheck({...giftCardParams(next)});
};

// ---- 发票 ----
const selectedAddress = addrs.find((a: any) => Number(a.addressId) === addressId);
const buildInvoiceBase = useCallback((): InvoiceData => {
const base: InvoiceData = {...EMPTY_INVOICE,...invoiceData};
if (!base.email && selectedAddress?.email) base.email = selectedAddress.email;
if (!base.mobile && selectedAddress?.mobile) base.mobile = selectedAddress.mobile;
if (Number(base.titleType) === 1 &&!base.companyName && selectedAddress?.consignee) {
base.companyName = selectedAddress.consignee;
}
return base;
}, [invoiceData, selectedAddress]);

const fetchLastInvoice = useCallback(async (base: InvoiceData): Promise<Partial<InvoiceData> | null> => {
const last = await apiGet<any>('order/check/getInvoice', {
invoiceType: Number(base.invoiceType) || 1,
titleType: Number(base.titleType) || 1,
});
const row = last && typeof last === 'object'? (last.item?? last): null;
return row && typeof row === 'object'? row: null;
}, []);

async function submit() {
if (needAddress &&!addressId) { setErr('请先选择收货地址'); return;}
if (!payTypeId) { setErr('请选择支付方式'); return;}
if (!shippingType) { setErr('请选择配送方式'); return;}
setBusy(true); setErr('');
try {
const r: any = await apiPost('order/check/submit', {
...buildFormState(),
addressId: giftMode ? 0 : addressId,
isGiftOrder: giftMode || undefined,
giftMessage: giftMode ? giftMessage : undefined,
idempotencyKey: idem.current,
});
if (r?.returnType === 2) router.push('/member/order');
else if (r?.orderId) router.push(`/order/pay?id=${r.orderId}`);
else router.push('/member/order');
} catch (e: any) { setErr(e?.message || '提交失败');}
finally { setBusy(false);}
}

if (loading) return <div className="pc2-empty">结算数据加载中…</div>;
if (loadErr) {
return (
<section className="pc2-section" style={{ textAlign: 'center'}}>
<div style={{ color: '#e1251b', marginBottom: 16}}>{loadErr}</div>
<button className="pc2-btn" onClick={() => setReloadTick((n) => n + 1)}>重新加载</button>
</section>
);
}

const total = data?.total || {};
const rows = (data?.cartList || []).flatMap((g: any) => g.carts || []);
const needShipping = (data?.cartList || []).some((g: any) => Number(g.noShipping) === 0);
const availablePoints = Number(data?.availablePoints || total.exchangePoints || 0);
const presale = data?.productPresale || null;
const isDepositPresale = Number(presale?.saleMode || 0) === 2;
const deliveryOption = data?.deliveryOption || null;
const selfPickup = Number(deliveryOption?.deliveryType || 0) === 2;
const showDeliveryOption = Boolean(deliveryOption)
&& (selfPickup || flowType.current === 9 || Number(deliveryOption?.deliveryType || 0) === 4);
const needAddress = !selfPickup && !giftMode && !giftCardMode;
const payAmount = isDepositPresale
? Number(total.actualPayDepositAmount ?? total.unpaidAmount ?? 0)
: Number(total.unpaidAmount ?? total.paidAmount ?? 0);

return (
<div>
<section className="pc2-section">
<h2>收货地址</h2>
{giftMode? <div style={{ color: '#475467', fontSize: 14}}>送礼物模式：不填收货地址，付款后分享链接给好友领取</div>
: addrs.length === 0? <div className="pc2-empty">暂无地址，请先到会员中心添加</div>: addrs.map((a: any) => (
<label key={a.addressId} style={{ display: 'block', padding: '10px 0', borderBottom: '1px solid #f5f5f5', cursor: 'pointer'}}>
<input type="radio" name="addr" checked={addressId === Number(a.addressId)}
disabled={updating} onChange={() => onChangeAddress(Number(a.addressId))} />{' '}
<b>{a.consignee}</b> {a.mobile} · {a.fullAddress || a.formattedAddress || `${a.regionName || ''} ${a.address || ''}`}
{a.isDefault? '（默认）': ''}
</label>
))}
</section>

<section className="pc2-section">
<h2>确认支付方式</h2>
{payments.length? payments.map((payment: any) => (
<label key={payment.typeId} style={{ display: 'block', padding: '10px 0', borderBottom: '1px solid #f5f5f5', cursor: 'pointer'}}>
<input type="radio" name="paytype" checked={payTypeId === Number(payment.typeId)}
disabled={updating} onChange={() => setPayTypeId(Number(payment.typeId))} />{' '}
{Number(payment.typeId) === 3 || payment.icon ? <img src={Number(payment.typeId) === 3 ? '/payment_method_offline.png' : payment.icon} alt="" style={{ width: 24, height: 24, verticalAlign: 'middle', marginRight: 6}} />: null}
{payment.typeName || payment.name || `支付方式 ${payment.typeId}`}
</label>
)): <div style={{ color: '#98a2b3', fontSize: 14}}>暂无可用支付方式</div>}
{payTypeId === 0 && <div style={{ color: '#e1251b', fontSize: 14, marginTop: 8}}>请选择支付方式</div>}
</section>

<section className="pc2-section">
<h2>配送方式</h2>
{(data?.cartList || []).map((group: any) => {
const groupOptions = shippingData[String(group.shopId)]
|| ((data?.item?.storeShippingType as Record<string, any[]>) || {})[String(group.shopId)] || [];
const selected = (shippingType as Record<string, { typeId?: number}>)[String(group.shopId)];
return (
<div key={`ship-${group.shopId}`} style={{ padding: '10px 0', borderBottom: '1px solid #f5f5f5'}}>
<div style={{ fontWeight: 600, marginBottom: 8}}>
{Number(group.shopId) === 0? '自营': group.shopTitle || ''} · 配送
</div>
{Number(group.noShipping) === 1? (
<span style={{ color: '#e1251b', fontSize: 14}}>无需配送</span>
): groupOptions.length? (
<div style={{ display: 'flex', gap: 12, flexWrap: 'wrap'}}>
{groupOptions.map((option: any, index: number) => {
const typeId = Number(option.shippingTypeId || option.typeId || 0);
const active = Number(selected?.typeId || 0) === typeId;
return (
<button key={`${typeId}-${index}`} type="button" disabled={updating}
onClick={() => onChangeShipping(group.shopId, option)}
style={{
padding: '8px 20px', borderRadius: 8, cursor: 'pointer', background: '#fff', fontSize: 14,
border: active? '2px solid var(--pc2-brand)': '1px solid #ddd',
}}>
{option.shippingTypeName || option.typeName || `配送 ${typeId}`}
</button>
);
})}
</div>
): (
<span style={{ color: '#e1251b', fontSize: 14}}>该收货地址不支持配送</span>
)}
</div>
);
})}
{showDeliveryOption && (
<div style={{ marginTop: 12, fontSize: 14, color: '#475467'}}>
{deliveryOption?.deliveryTypeName || (selfPickup? '门店自提': '配送')}
{(deliveryOption?.storeName || deliveryOption?.pickupName)
? `：${deliveryOption.storeName || deliveryOption.pickupName}`: ''}
{(deliveryOption?.storeAddress || deliveryOption?.pickupAddress || deliveryOption?.address)
? ` · ${deliveryOption.storeAddress || deliveryOption.pickupAddress || deliveryOption.address}`: ''}
</div>
)}
</section>

{presale && (
<section className="pc2-section">
<h2>预售</h2>
<div style={{ display: 'flex', gap: 12, alignItems: 'center', fontSize: 14, flexWrap: 'wrap'}}>
{isDepositPresale? (
<>
<span><b>1. 定金</b>（预售商品，定金不退）¥{money(total.actualPayDepositAmount ?? total.unpaidAmount)}</span>
<span>→</span>
<span>2. 尾款{presale.finalPaymentStartTime? `（${presale.finalPaymentStartTime} 开始）`: ''}</span>
<span>→</span>
<span>3. {selfPickup? '自提': '发货'}{presale.deliveryDate? `（${presale.deliveryDate} 开始）`: ''}</span>
</>
): (
<>
<span><b>1. 全款预售</b> ¥{money(total.totalAmount ?? total.unpaidAmount ?? total.productAmount)}</span>
<span>→</span>
<span>2. {selfPickup? '自提': '发货'}{presale.deliveryDate? `（${presale.deliveryDate} 开始）`: ''}</span>
</>
)}
</div>
<div style={{ fontSize: 13, color: '#98a2b3', marginTop: 10, lineHeight: 1.7}}>
下单规则：预售商品有营销（会员价、优惠券等）时自动推荐使用，定金预售在营销基础上计算尾款；
订单优惠信息将在尾款时计算。售后规则：全款预售支付后可正常售后；定金预售未付尾款到期也可付尾款，付尾款后可正常申请售后。
</div>
</section>
)}

{!giftCardMode && (
<section className="pc2-section">
<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
<div>
<h2 style={{ margin: 0}}>送礼物</h2>
<div style={{ fontSize: 13, color: '#98a2b3', marginTop: 4}}>不填收货地址，付款后分享链接给好友领取</div>
</div>
<label style={{ cursor: 'pointer', fontSize: 14}}>
<input type="checkbox" checked={giftMode} onChange={(e) => setGiftMode(e.target.checked)} /> 送礼物
</label>
</div>
{giftMode && (
<textarea className="pc2-input" style={{ marginTop: 12, height: 'auto', padding: '10px 14px'}} rows={2}
maxLength={200} value={giftMessage} placeholder="写一句赠言，好友领取时可见（选填）"
onChange={(e) => setGiftMessage(e.target.value.slice(0, 200))} />
)}
</section>
)}

<section className="pc2-section">
<h2>商品清单</h2>
{rows.length === 0? <div className="pc2-empty">暂无待结算商品</div>: (
<table className="pc2-table">
<tbody>
{rows.map((c: any, i: number) => (
<tr key={c.cartId?? i}>
<td>{c.picThumb && <img src={c.picThumb} alt="" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, verticalAlign: 'middle', marginRight: 12}} />}{c.productName}</td>
<td>¥{money(c.price?? c.productPrice)} × {c.quantity}</td>
<td>¥{money(Number(c.price?? c.productPrice?? 0) * Number(c.quantity || 1))}</td>
</tr>
))}
</tbody>
</table>
)}
<input className="pc2-input" style={{ marginTop: 16}} placeholder="买家留言（选填）" maxLength={50}
value={note} onChange={(e) => setNote(e.target.value.slice(0, 50))} />
</section>

{!giftCardMode && data?.couponList && (
<CouponSection
enableCoupons={data.couponList.enableCoupons || []}
disableCoupons={data.couponList.disableCoupons || []}
selectedUserCouponIds={userCouponIds}
busy={updating}
onToggle={toggleCoupon}
onAutoSelect={() => recalcCoupon(true)}
/>
)}

<DeductionSection
flowType={flowType.current}
busy={updating}
usePoint={usePoint}
availablePoints={availablePoints}
accountPoints={memberCenter.points}
pointsAmount={Number(total.pointsAmount || 0)}
onChangePoint={changePoint}
useBalance={useBalance}
availableBalance={memberCenter.balance}
onToggleBalance={toggleBalance}
creditInfo={data?.creditPaymentInfo || null}
useCredit={useCredit}
onChangeCredit={changeCredit}
giftCards={data?.availableGiftCards || []}
useGiftCardId={useGiftCardId}
giftCardMode={giftCardMode}
giftCardSn={giftCardSn.current}
giftCardAmount={Number(total.giftCardAmount || 0)}
onToggleGiftCard={toggleGiftCard}
/>

{!giftCardMode && (
<InvoiceSection
invoiceData={invoiceData}
qualified={invoiceQualified}
buildBase={buildInvoiceBase}
fetchLast={fetchLastInvoice}
onSave={setInvoiceData}
/>
)}

<TotalSection
total={total}
flowType={flowType.current}
useBalance={useBalance}
needShipping={needShipping}
updating={updating}
/>

<section className="pc2-section" style={{ textAlign: 'right'}}>
{recalcErr && (
<div style={{ color: '#ed6a0c', marginBottom: 12, fontSize: 14}}>
金额重算失败：{recalcErr}，当前金额可能已过期（提交时以后端为准）
<button type="button" className="pc2-btn pc2-btn-ghost"
style={{ marginLeft: 12, padding: '4px 16px', fontSize: 13}}
disabled={updating}
onClick={() => { if (lastFailed.current) void recalc(lastFailed.current.path, lastFailed.current.body);}}>
重试重算
</button>
</div>
)}
{err && <div style={{ color: '#e1251b', marginBottom: 12}}>{err}</div>}
<span className="pc2-price" style={{ fontSize: 26, marginRight: 24}}>
应付 ¥{money(payAmount)}
</span>
<button className="pc2-btn" disabled={busy || updating ||!data || rows.length === 0} onClick={submit}>
{busy? '提交中…': updating? '金额重算中…': isDepositPresale? '支付定金': '提交订单'}
</button>
</section>
</div>
);
}
