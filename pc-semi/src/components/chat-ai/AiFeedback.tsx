'use client';

/**
* AI 回答下面的「有帮助 / 没帮助」
* 对照 v6 chat/src/AiFeedback.vue（1.5.16、9.6）：
* - 是否显示由父组件按 extend.canFeedback 决定；当前选择读 extend.feedback
* - 提交走 v6 同路径 `im/ai/feedback`（我方后端尚未实现该端点，
* 失败提示接口 message；端点补齐后零改动生效，见本线 REPORT 缺口清单）
* 样式数值照 v6 scoped less，类名同名，落 app/chat-page.scss。
*/
import { useState} from 'react';
import { Toast} from '@douyinfe/semi-ui';
import { useTranslation} from 'react-i18next';
import { apiPost} from '@/lib/client-api';
import AiChatIcon, { type AiChatIconName} from './AiChatIcon';
import { aiExtend, type AiFeedbackValue} from './aiChat';

export interface AiFeedbackProps {
message: { id?: number; extend?: unknown};
onChange?: (feedback: AiFeedbackValue) => void;
}

const OPTIONS: { value: AiFeedbackValue; label: string; icon: AiChatIconName}[] = [
{ value: 'up', label: '有帮助', icon: 'thumbUp'},
{ value: 'down', label: '没帮助', icon: 'thumbDown'},
];

export default function AiFeedback({ message, onChange}: AiFeedbackProps) {
const { t} = useTranslation();
const [submitting, setSubmitting] = useState(false);
const [local, setLocal] = useState<AiFeedbackValue | null>(null);
const feedback = local?? aiExtend(message).feedback?? null;

const rate = async (value: AiFeedbackValue) => {
if (submitting || feedback === value ||!message.id) return;
setSubmitting(true);
try {
const result = await apiPost<{ feedback: AiFeedbackValue}>('im/ai/feedback', {
messageId: message.id,
helpful: value === 'up',
});
const next = result?.feedback === 'down'? 'down': 'up';
setLocal(next);
onChange?.(next);
} catch (error) {
Toast.error({ content: error instanceof Error && error.message? error.message: t('操作失败，请重试')});
} finally {
setSubmitting(false);
}
};

return (
<div className="ai-feedback">
{OPTIONS.map((option) => (
<button
key={option.value}
type="button"
className={`ai-feedback-item${feedback === option.value? ' selected': ''}`}
disabled={submitting}
aria-pressed={feedback === option.value}
onClick={() => void rate(option.value)}
>
<AiChatIcon name={option.icon} size={13} />
{t(option.label)}
</button>
))}
</div>
);
}
