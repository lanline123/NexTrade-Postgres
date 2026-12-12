import { Image, Text, View} from "@tarojs/components";

import { useConfigStore} from "@/store/config";
import type { AiGuessCard, AiWelcomeQuestion} from "@/types/im/aiKefu";
import { imageFormat} from "@/utils/format";
import { t} from "@/utils/i18n";

import ChatIcon from "./ChatIcon";

import "./AiGuess.scss";

/** 猜你想问：正在看的商品/这一单 + 最多 3 个问题，点问题等于发出这句话 */
export default function AiGuess({
        card,
        greeting = "",
        avatar = "",
        inline = false,
        onAsk
    }: {
        card: AiGuessCard;
        greeting?: string;
        avatar?: string;
        inline?: boolean;
        onAsk: (question: AiWelcomeQuestion) => void;
    }) {
    const dollarSign = useConfigStore((s) => s.dollarSign);
    const context = card.context;
    const pic = context?.type === "product"? context.product.picUrl: context?.type === "order"? context.order.picUrl: "";
    const contextPic = pic? imageFormat(pic): "";
    const contextName = context?.type === "product"? context.product.productName: context?.type === "order"? context.order.productName: "";
    const contextSub =
    context?.type === "product"
    ? context.product.tag
    : context?.type === "order"
    ? [context.order.orderSnTail? t("订单尾号 {0}", { 0: context.order.orderSnTail}): "", context.order.orderStatusName]
    .filter(Boolean)
    .join(" ")
    : "";
    const contextPrice = context?.type === "product" && context.product.priceText? `${dollarSign || "¥"}${context.product.priceText}`: "";
    return (
        <View className={`ai-guess${inline? " is-inline": ""}`}>
            {!!greeting && (
                    <View className="ai-greet">
                        {avatar? <Image className="ai-greet-avatar" mode="aspectFit" src={avatar} />: <View className="ai-greet-avatar is-empty" />}
                        <Text className="ai-greet-text">{greeting}</Text>
                    </View>
                )}
            <View className={`ai-guess-card${greeting? " has-greet": ""}`}>
                {!!context && (
                        <View className="ai-guess-ctx">
                            {contextPic? <Image className="ai-guess-pic" mode="aspectFit" src={contextPic} />: <View className="ai-guess-pic" />}
                            <View className="ai-guess-ctx-text">
                                <View className="ai-guess-ctx-name">{contextName}</View>
                                <View className="ai-guess-ctx-sub">
                                    <Text>{contextSub}</Text>
                                    {!!contextPrice && <Text className={`ai-guess-price${contextSub? " has-sub": ""}`}>{contextPrice}</Text>}
                                </View>
                            </View>
                        </View>
                    )}
                <View className="ai-guess-title">{t("猜你想问")}</View>
                {card.questions.map((item) => (
                            <View className="ai-guess-question" key={item.question} onClick={() => onAsk(item)}>
                                <ChatIcon name="sparkle" size={15} color="var(--general)" />
                                <Text className="ai-guess-question-text">{item.question}</Text>
                                <ChatIcon name="right" size={15} color="#999" />
                            </View>
                        ))}
            </View>
        </View>
    );
}
