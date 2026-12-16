import { Image, View} from "@tarojs/components";

import type { AiAgentJoinedCard, AiOfflineCard} from "@/types/im/aiKefu";
import { t} from "@/utils/i18n";

import "./AiHandoffCard.scss";

/** 居中卡片：客服接入 / 没人在线（留言、继续问智能客服） */
export default function AiHandoffCard({
        card,
        avatar,
        botName,
        busy = false,
        onChoose
    }: {
        card: AiAgentJoinedCard | AiOfflineCard;
        avatar: string;
        botName?: string;
        busy?: boolean;
        onChoose?: (type: "leaveMessage" | "continueBot") => void;
    }) {
    const stateLine =
    card.kind!== "offline" || card.state === "pending"
    ? ""
    : card.stateText || (card.state === "continued" && botName? t("已选择继续问{0}", { 0: botName}): "");
    const disabled = card.kind!== "offline" || card.state!== "pending" || busy;
    return (
        <View className={`ai-kfc${im-page-card.kind === "agentJoined"? " ai-kfc--joined": ""}`}>
            {avatar? <Image className="ai-kfc-avatar" mode="aspectFit" src={avatar} />: <View className="ai-kfc-avatar is-empty" />}
            {card.kind === "agentJoined"? (
                    <>
                    <View className="ai-kfc-title">{card.text}</View>
                    <View className="ai-kfc-desc">{t("人工客服")}</View>
                </>
            ): (
                <>
                <View className="ai-kfc-title">{card.title}</View>
                {!!card.desc && <View className="ai-kfc-desc">{card.desc}</View>}
                {!!stateLine? (
                        <View className="ai-kfc-state">{stateLine}</View>
                    ): (
                        card.buttons.length > 0 && (
                            <View className="ai-kfc-btns">
                                {card.buttons.map((button) => (
                                            <View
                                            className={`ai-kfc-btn${button.primary? " is-primary": ""}${disabled? " is-disabled": ""}`}
                                            key={button.type}
                                            onClick={() =>!disabled && onChoose?.(button.type)}
                                            >
                                            {button.text}
                                        </View>
                                    ))}
                        </View>
                    )
                )}
        </>
    )}
</View>
);
}
