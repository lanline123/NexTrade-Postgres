'use client';

/**
* 居中通知卡对照 v6 chat/src/AiNoticeCard.vue：
* - 客服接入（1.5.11）：客服头像、粗体一句、小字「人工客服」
* - 没人在线（1.5.12）：留言 / 继续问 AI；pending 时按钮可点，
* 选过之后按钮区换成 stateText（老数据 continued 无 stateText 时
* 用 continuedText 兜底）
* 头像压在卡片上沿；客服接入用客服头像，没人在线用 AI 头像。
* 样式数值照 v6 scoped less，类名同名，落 app/chat-page.scss。
*/
import { useTranslation} from 'react-i18next';
import type { AiAgentJoinedCard, AiOfflineCard} from './aiChat';

export interface AiNoticeCardProps {
card: AiAgentJoinedCard | AiOfflineCard;
avatar: string;
busy?: boolean;
continuedText?: string;
onChoose?: (type: 'leaveMessage' | 'continueBot') => void;
}

export default function AiNoticeCard({ card, avatar, busy, continuedText, onChoose}: AiNoticeCardProps) {
const { t} = useTranslation();
const stateLine = card.kind!== 'offline' || card.state === 'pending'
? ''
: card.stateText || (card.state === 'continued'? continuedText || '': '');
return (
<div className={`ai-kfc${card.kind!== 'agentJoined'? ' ai-kfc--bot': ''}`}>
{avatar? (
// eslint-disable-next-line @next/next/no-img-element
<img className="ai-kfc-avatar" src={avatar} alt="" />
): (
<span className="ai-kfc-avatar is-empty" />
)}
{card.kind === 'agentJoined'? (
<>
<b>{card.text}</b>
<span>{t('人工客服')}</span>
</>
): (
<>
<b>{card.title}</b>
{card.desc? <span>{card.desc}</span>: null}
{stateLine? (
<div className="ai-kfc__state">{stateLine}</div>
): card.buttons.length? (
<div className="ai-kfc__btns">
{card.buttons.map((button) => (
<button
key={button.type}
type="button"
className={button.primary? 'primary': undefined}
disabled={card.state!== 'pending' || busy}
onClick={() => onChoose?.(button.type)}
>
{button.text}
</button>
))}
</div>
): null}
</>
)}
</div>
);
}
