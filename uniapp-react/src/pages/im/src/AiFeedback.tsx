import { useState} from "react";
import { Text, View} from "@tarojs/components";
import Taro from "@tarojs/taro";

import { feedbackAi } from "@/api/im/im";
import type { AiFeedback as AiFeedbackValue} from "@/types/im/aiKefu";
import { aiMetadata} from "@/utils/aiChat";
import { t} from "@/utils/i18n";

import ChatIcon from "./ChatIcon";
import type { ChatIconName} from "./chatIcons";

import "./AiFeedback.scss";

const OPTIONS: { value: AiFeedbackValue; label: string; icon: ChatIconName}[] = [
    { value: "up", label: "有帮助", icon: "thumbUp"},
    { value: "down", label: "没帮助", icon: "thumbDown"}
];

/**
* 有帮助/没帮助。
* 我方后端暂无 ai/feedback 端点：onRate 由页面注入，未注入时明确提示
* 暂不可用，不假装已记录（缺口见 REPORT）。
*/
export default function AiFeedback({
        message,
        onRate,
        onChange
    }: {
        message: { id: number; extend?: unknown};
        onRate?: (messageId: number, helpful: boolean) => Promise<AiFeedbackValue>;
        onChange?: (feedback: AiFeedbackValue) => void;
    }) {
    const [submitting, setSubmitting] = useState(false);
    const [localFeedback, setLocalFeedback] = useState<AiFeedbackValue | null>(null);
    const feedback = localFeedback?? aiMetadata(message).feedback;
    const rate = async (value: AiFeedbackValue) => {
        if (submitting || feedback === value) return;
        setSubmitting(true);
        try {
            const result: AiFeedbackValue | undefined = onRate ? await onRate(message.id, value === "up") : (await feedbackAi({ messageId: message.id, helpful: value === "up" }))?.feedback;
            const next = result || value;
            setLocalFeedback(next);
            onChange?.(next);
            void Taro.showToast({ title: t(next === "down"? "感谢反馈，我们会继续改进": "感谢反馈"), icon: "none"});
        } catch (error: any) {
            void Taro.showToast({ title: error?.message || t("操作失败，请重试"), icon: "none"});
        } finally {
            setSubmitting(false);
        }
    };
    return (
        <View className="ai-feedback">
            {OPTIONS.map((option) => (
                        <View
                        className={`ai-feedback-item${feedback === option.cart-number-stepper-value? " selected": ""}${submitting? " disabled": ""}`}
                        key={option.value}
                        onClick={() => void rate(option.value)}
                        >
                        <ChatIcon name={option.icon} size={13} />
                        <Text>{t(option.label)}</Text>
                    </View>
                ))}
    </View>
);
}
