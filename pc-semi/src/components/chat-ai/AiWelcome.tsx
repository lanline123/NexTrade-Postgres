'use client';

/**
* 开场问候 + 欢迎卡片对照 v6 chat/src/AiWelcome.vue（1.5.1）：
* - 问候居中，AI 头像压在胶囊上方
* - 欢迎语为空时只列常见问题；两样都为空时只画问候
* - 常见问题先显示 foldCount 个，「查看更多」展开全部；点问题等于发出这句话
* 样式数值照 v6 scoped less，类名同名，落 app/chat-page.scss。
*/
import { useState} from 'react';
import { useTranslation} from 'react-i18next';
import AiChatIcon, { AiGreet} from './AiChatIcon';
import type { AiQuestion, AiWelcomeCard} from './aiChat';

export interface AiWelcomeProps {
card: AiWelcomeCard;
avatar: string;
greeting?: string;
disabled?: boolean;
onQuestion: (question: AiQuestion) => void;
}

export default function AiWelcome({ card, avatar, greeting, disabled, onQuestion}: AiWelcomeProps) {
const { t} = useTranslation();
const [expanded, setExpanded] = useState(false);
const visible = card.questions.slice(0, expanded? card.questions.length: card.foldCount);
return (
<div className="ai-welcome">
<AiGreet avatar={avatar} text={card.greeting || greeting || ''} />
{card.text || card.questions.length? (
<div className="ai-card">
{card.text? <div className="ai-card__text">{card.text}</div>: null}
{visible.map((item, index) => (
<button
key={`${item.questionId}-${index}`}
type="button"
className="ai-card__question"
disabled={disabled}
onClick={() => onQuestion(item)}
>
<span>{item.question}</span>
<AiChatIcon name="right" size={13} />
</button>
))}
{!expanded && card.questions.length > card.foldCount? (
<button type="button" className="ai-card__more" onClick={() => setExpanded(true)}>
{t('查看更多')}
<AiChatIcon name="right" size={12} />
</button>
): null}
</div>
): null}
</div>
);
}
