import { useState} from "react";
import { Image, Text, View} from "@tarojs/components";

import type { AiWelcomeCard, AiWelcomeQuestion} from "@/types/im/aiKefu";
import { t} from "@/utils/i18n";

import ChatIcon from "./ChatIcon";

import "./AiWelcome.scss";

/** 欢迎卡片：开场问候 + 欢迎语与常见问题，先显示 foldCount 个 */
export default function AiWelcome({
        card,
        greeting,
        avatar,
        onAsk
    }: {
        card: AiWelcomeCard;
        greeting: string;
        avatar: string;
        onAsk: (question: AiWelcomeQuestion) => void;
    }) {
    const [expanded, setExpanded] = useState(false);
    const visibleQuestions = expanded? card.questions: card.questions.slice(0, card.foldCount);
    return (
        <View className="ai-welcome">
            {!!greeting && (
                    <View className="ai-greet">
                        {avatar? <Image className="ai-greet-avatar" mode="aspectFit" src={avatar} />: <View className="ai-greet-avatar is-empty" />}
                        <Text className="ai-greet-text">{greeting}</Text>
                    </View>
                )}
            {(!!card.text || card.questions.length > 0) && (
                    <View className="ai-welcome-card">
                        {!!card.text && <View className="ai-welcome-text">{card.text}</View>}
                        {visibleQuestions.map((item) => (
                                    <View className="ai-welcome-question" key={item.question} onClick={() => onAsk(item)}>
                                        <Text className="ai-welcome-question-text">{item.question}</Text>
                                        <ChatIcon name="right" size={14} color="#bbb" />
                                    </View>
                                ))}
                        {!expanded && card.questions.length > card.foldCount && (
                                <View className="ai-welcome-more" onClick={() => setExpanded(true)}>
                                    <Text>{t("查看更多")}</Text>
                                    <ChatIcon name="right" size={12} />
                                </View>
                            )}
                    </View>
                )}
        </View>
    );
}
