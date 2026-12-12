'use client';

/**
* 猜你想问对照 v6 chat/src/AiGuess.vue（1.5.2）：
* - 从商品、订单进来时是开场（opening）：问候居中 + 卡片
* - 对话中发商品、订单卡片后的回复不画问候，只画卡片
* - 卡片上行是正在看的商品或这一单，下面「猜你想问」+ 最多 3 个问题；
* 点问题等于发出这句话
* 样式数值照 v6 scoped less，类名同名，落 app/chat-page.scss。
*/
import { useTranslation} from 'react-i18next';
import AiChatIcon, { AiGreet} from './AiChatIcon';
import type { AiGuessCard, AiQuestion} from './aiChat';

export interface AiGuessProps {
card: AiGuessCard;
avatar: string;
greeting?: string;
opening?: boolean;
disabled?: boolean;
onQuestion: (question: AiQuestion) => void;
}

export default function AiGuess({ card, avatar, greeting, opening, disabled, onQuestion}: AiGuessProps) {
const { t} = useTranslation();
const ctx = card.context;
const orderLine = ctx?.type === 'order'
? [ctx.order.orderSnTail? t('订单尾号 {{tail}}', { tail: ctx.order.orderSnTail}): '', ctx.order.orderStatusName]
.filter(Boolean)
.join(' ')
: '';
return (
<div className={`ai-guess${opening? ' ai-guess--opening': ''}`}>
{opening? <AiGreet avatar={avatar} text={card.greeting || greeting || ''} />: null}
<div className="ai-gc">
{ctx? (
<div className="ai-gc__ctx">
{ctx.type === 'product'? (
<>
{ctx.product.picUrl? (
// eslint-disable-next-line @next/next/no-img-element
<img src={ctx.product.picUrl} className="ai-gc__img" alt="" />
): (
<i className="ai-gc__img" />
)}
<div className="ai-gc__t">
<b>{ctx.product.productName}</b>
<span className="ai-gc__meta">
{ctx.product.tag? <span>{ctx.product.tag}</span>: null}
{ctx.product.priceText? <em>¥{ctx.product.priceText}</em>: null}
</span>
</div>
</>
): (
<>
{ctx.order.picUrl? (
// eslint-disable-next-line @next/next/no-img-element
<img src={ctx.order.picUrl} className="ai-gc__img" alt="" />
): (
<i className="ai-gc__img" />
)}
<div className="ai-gc__t">
<b>{ctx.order.productName}</b>
<span>{orderLine}</span>
</div>
</>
)}
</div>
): null}
<div className="ai-gc__h">{t('猜你想问')}</div>
{card.questions.map((item, index) => (
<button
key={`${item.questionId}-${index}`}
type="button"
className="ai-gc__q"
disabled={disabled}
onClick={() => onQuestion(item)}
>
<span>{item.question}</span>
<AiChatIcon name="right" size={13} />
</button>
))}
</div>
</div>
);
}
