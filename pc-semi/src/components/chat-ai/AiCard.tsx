'use client';

/**
* AI 气泡下面的卡片对照 v6 chat/src/AiCard.vue：
* 1.5.3 选择订单、1.5.4 物流、1.5.5 售后进度、1.5.6 我的资产、
* 1.5.7 商品推荐、1.5.8 办理入口、1.5.9 代办确认。
* - 卡片数据原样显示；跳转按 aiLinkUrl 映射我方 PC 路由，
* 本端打不开的不显示入口
* - 代办确认的决定回调由父组件接既有 `ai/kefu/refund|cancel/decide`
* 样式数值照 v6 scoped less，类名同名，落 app/chat-page.scss。
*/
import { useTranslation} from 'react-i18next';
import AiChatIcon from './AiChatIcon';
import {
aiLinkUrl,
type AiActionEntryCard,
type AiAgentConfirmCard,
type AiAgentDecision,
type AiAssetsCard,
type AiLogisticsCard,
type AiOrder,
type AiPickOrderCard,
type AiAfterSalesCard,
type AiProductItem,
type AiProductsCard,
} from './aiChat';

export type AiCardKindData =
| AiPickOrderCard
| AiLogisticsCard
| AiAfterSalesCard
| AiActionEntryCard
| AiAgentConfirmCard
| AiAssetsCard
| AiProductsCard;

export interface AiCardProps {
card: AiCardKindData;
/** 选择订单的行不可点（不是 AI 接待时） */
disabled?: boolean;
/** 代办确认：这张卡片正在提交的按钮（显示加载） */
busy?: AiAgentDecision | null;
/** 代办确认：有卡片在提交，按钮都置灰 */
locked?: boolean;
onPick?: (order: AiOrder) => void;
onAgent?: (decision: AiAgentDecision) => void;
}

const shippingText = (row: { companyName: string; trackingNoMasked: string}) =>
[row.companyName, row.trackingNoMasked].filter(Boolean).join(' ');

function OrderRow({ order, first}: { order: AiOrder; first?: boolean}) {
return (
<div className={`ai-oi ai-oi--static${first? ' ai-oi--first': ''}`}>
{order.picUrl? (
// eslint-disable-next-line @next/next/no-img-element
<img src={order.picUrl} className="ai-oi__img" alt="" />
): (
<i className="ai-oi__img" />
)}
<span className="ai-oi__t">
<b>{order.productName}</b>
<span>
{order.orderStatusName}
<em>¥{order.totalAmount}</em>
</span>
</span>
</div>
);
}

function EntryButtons({ buttons}: { buttons: AiActionEntryCard['buttons']}) {
const visible = buttons
.map((b) => ({ text: b.text, primary: b.primary, url: aiLinkUrl(b.link)}))
.filter((b) => b.url);
if (!visible.length) return null;
return (
<div className="ai-oc__acts">
{visible.map((button, index) => (
<a key={index} className={button.primary? undefined: 'ghost'} href={button.url} target="_blank" rel="noopener noreferrer">
{button.text}
</a>
))}
</div>
);
}

export default function AiCard({ card, disabled, busy, locked, onPick, onAgent}: AiCardProps) {
const { t} = useTranslation();

if (card.kind === 'pickOrder') {
return (
<div className="ai-oc">
<div className="ai-oc__h">
{card.title}
{card.rangeText? <small>{card.rangeText}</small>: null}
</div>
{card.orders.map((order) => (
<button
key={order.orderId}
type="button"
className="ai-oi"
disabled={disabled}
onClick={() => onPick?.(order)}
>
{order.picUrl? (
// eslint-disable-next-line @next/next/no-img-element
<img src={order.picUrl} className="ai-oi__img" alt="" />
): (
<i className="ai-oi__img" />
)}
<span className="ai-oi__t">
<b>{order.productName}</b>
<span>
{order.orderStatusName}
<em>¥{order.totalAmount}</em>
</span>
</span>
<span className="ai-oi__arrow">
<AiChatIcon name="right" size={13} />
</span>
</button>
))}
</div>
);
}

if (card.kind === 'logistics') {
const url = aiLinkUrl(card.link);
return (
<div className="ai-oc ai-oc--lg">
<div className="ai-oc__h">
{card.statusText}
<small>{shippingText(card)}</small>
</div>
{card.traces.map((trace, index) => (
<div key={index} className={`ai-ln${index === 0? ' on': ''}`}>
<i />
<div>
{trace.text}
<small>{trace.time}</small>
</div>
</div>
))}
{url? (
<a className="ai-oc__more" href={url} target="_blank" rel="noopener noreferrer">
{t('查看物流详情')}
</a>
): null}
</div>
);
}

if (card.kind === 'afterSales') {
const url = aiLinkUrl(card.link);
return (
<div className="ai-oc">
<div className="ai-oc__h">
{card.typeText}
{card.refundAmount? (
<small>
{t('退款')} ¥{card.refundAmount}
</small>
): null}
</div>
<div className="ai-oi ai-oi--static">
{card.product.picUrl? (
// eslint-disable-next-line @next/next/no-img-element
<img src={card.product.picUrl} className="ai-oi__img" alt="" />
): (
<i className="ai-oi__img" />
)}
<span className="ai-oi__t">
<b>{card.product.productName}</b>
<span>{card.product.reasonText}</span>
</span>
</div>
{card.steps.length? (
<div className="ai-steps">
{card.steps.map((step, index) => (
<span key={index} className={step.done? 'on': undefined}>
{step.text}
</span>
))}
</div>
): null}
<div className="ai-oc__ft">
<span>{card.returnShipping? shippingText(card.returnShipping): ''}</span>
{url? (
<a href={url} target="_blank" rel="noopener noreferrer">
{t('查看售后详情')}
<AiChatIcon name="right" size={12} />
</a>
): null}
</div>
</div>
);
}

if (card.kind === 'actionEntry') {
return (
<div className="ai-oc">
<OrderRow order={card.order} first />
<EntryButtons buttons={card.buttons} />
</div>
);
}

if (card.kind === 'agentConfirm') {
const fallbackVisible = card.fallbackButtons.some((b) => aiLinkUrl(b.link));
const showActs = card.status === 'pending'
|| (card.status === 'fallback'? fallbackVisible:!!card.resultText);
return (
<div className="ai-oc">
<OrderRow order={card.order} first />
{showActs? (
card.status === 'pending'? (
<div className="ai-oc__acts">
<button
type="button"
className="ai-ac-btn"
disabled={locked}
onClick={() => onAgent?.('dismiss')}
>
{busy === 'dismiss'? <i className="ai-ac-spin" />: null}
{card.dismissText}
</button>
<button
type="button"
className="ai-ac-btn primary"
disabled={locked}
onClick={() => onAgent?.('confirm')}
>
{busy === 'confirm'? <i className="ai-ac-spin" />: null}
{card.confirmText}
</button>
</div>
): card.status === 'fallback'? (
<EntryButtons buttons={card.fallbackButtons} />
): (
<div className="ai-oc__acts">
<span className="ai-ac-res">
{card.status === 'done'? <AiChatIcon name="info" size={14} />: null}
{card.resultText}
</span>
</div>
)
): null}
</div>
);
}

if (card.kind === 'assets') {
const cells: { label: string; value: string}[] = [];
if (card.points!== null) cells.push({ label: '积分', value: card.points.toLocaleString('en-US')});
if (card.balance!== null) cells.push({ label: '余额', value: `¥${card.balance}`});
if (card.rankName!== null) cells.push({ label: '会员等级', value: card.rankName});
return (
<div className="ai-oc">
<div className="ai-oc__h">{t('我的资产')}</div>
{(card.coupons || []).map((coupon) => {
const url = aiLinkUrl(coupon.link);
return (
<div key={coupon.couponId} className="ai-cp">
<div className="ai-cp__v">
{coupon.valueType === 'amount'? (
<>
<small>¥</small>
<b>{coupon.value}</b>
</>
): (
<>
<b>{coupon.value}</b>
<small>{t('折')}</small>
</>
)}
</div>
<div className="ai-cp__t">
<b>{coupon.name}</b>
{coupon.expireText? <span>{coupon.expireText}</span>: null}
</div>
{url? (
<a className="ai-cp__go" href={url} target="_blank" rel="noopener noreferrer">
{t('去使用')}
</a>
): null}
</div>
);
})}
{cells.length? (
<div className="ai-kv">
{cells.map((cell) => (
<div key={cell.label}>
<b>{cell.value}</b>
<span>{t(cell.label)}</span>
</div>
))}
</div>
): null}
</div>
);
}

// products
const productUrl = (item: AiProductItem) =>
aiLinkUrl(item.link) || aiLinkUrl({ type: 'product', productId: item.productId});
const priceParts = (price: string): [string, string] => {
const index = price.indexOf('.');
return index < 0? [price, '']: [price.slice(0, index), price.slice(index)];
};
return (
<div className="ai-oc">
{card.title? <div className="ai-oc__h ai-oc__h--plain">{card.title}</div>: null}
{card.items.map((item) => (
<a key={item.productId} className="ai-pi" href={productUrl(item)} target="_blank" rel="noopener noreferrer">
<span className="ai-pi__img">
{item.picUrl? (
// eslint-disable-next-line @next/next/no-img-element
<img src={item.picUrl} alt="" />
): null}
{item.badge? <em>{item.badge}</em>: null}
</span>
<span className="ai-pi__t">
<b>{item.productName}</b>
{item.brief? <span>{item.brief}</span>: null}
{item.priceText? (
<i>
<small>¥</small>
{priceParts(item.priceText)[0]}
<small>{priceParts(item.priceText)[1]}</small>
</i>
): null}
</span>
</a>
))}
</div>
);
}
