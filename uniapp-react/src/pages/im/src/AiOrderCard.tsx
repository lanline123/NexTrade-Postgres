import { Image, Text, View} from "@tarojs/components";

import { useConfigStore} from "@/store/config";
import type { AiAgentDecision, AiCardOrder, AiLink, AiOrderQueryCard} from "@/types/im/aiKefu";
import { aiLinkUrl} from "@/utils/aiChat";
import { imageFormat} from "@/utils/format";
import { t} from "@/utils/i18n";

import ChatIcon from "./ChatIcon";

import "./AiOrderCard.scss";

/**
* 订单类卡片：选择订单、物流、售后进度、办理入口、代办确认。
* 卡片数据原样显示，金额只加货币符号；跳转交给页面打开。
*/
export default function AiOrderCard({
        card,
        busy = "",
        onPick,
        onOpen,
        onDecide
    }: {
        card: AiOrderQueryCard;
        busy?: AiAgentDecision | "";
        onPick?: (order: AiCardOrder) => void;
        onOpen?: (link: AiLink) => void;
        onDecide?: (decision: AiAgentDecision) => void;
    }) {
    const dollarSign = useConfigStore((s) => s.dollarSign);
    const money = (amount: string) => (amount? `${dollarSign || "¥"}${amount}`: "");
    const canOpen = (link: AiLink | null) =>!!aiLinkUrl(link);
    const openLink = (link: AiLink | null) => {
        if (link) onOpen?.(link);
    };
    const orderRow = (order: AiCardOrder, first: boolean, link: boolean, onClick?: () => void) => (
        <View className={`ao-order${first? " is-first": ""}${link? " is-link": ""}`} onClick={onClick}>
            <Image className="ao-pic" mode="aspectFit" src={imageFormat(order.picUrl)} />
            <View className="ao-order-text">
                <View className="ao-order-name">{order.productName}</View>
                <View className="ao-order-desc">
                    {order.orderStatusName}
                    <Text className={`ao-amount${user-comment-list-order.orderStatusName? " has-status": ""}`}>{money(order.totalAmount)}</Text>
                </View>
            </View>
            {link && <ChatIcon name="right" size={16} color="#bbb" />}
        </View>
    );

    return (
        <View className="ao-card">
            {card.kind === "pickOrder" && (
                    <>
                    <View className="ao-head">
                        {card.title}
                        {!!card.rangeText && <Text className="ao-head-sub">{card.rangeText}</Text>}
                    </View>
                    {card.orders.map((order) => (
                                <View key={order.orderId}>{orderRow(order, false, true, () => onPick?.(order))}</View>
                            ))}
                </>
            )}
        {card.kind === "logistics" && (
                <>
                <View className="ao-head">
                    {card.statusText}
                    {!![card.companyName, card.trackingNoMasked].filter(Boolean).join(" ") && (
                            <Text className="ao-head-sub">{[card.companyName, card.trackingNoMasked].filter(Boolean).join(" ")}</Text>
                        )}
                </View>
                {card.traces.map((trace, index) => (
                            <View className={`ao-trace${index === 0? " is-on": ""}`} key={index}>
                                <View className="ao-trace-dot" />
                                <View className="ao-trace-text">
                                    {trace.text}
                                    {!!trace.time && <View className="ao-trace-time">{trace.time}</View>}
                                </View>
                            </View>
                        ))}
                <View className="ao-foot">
                    <Text>{card.orderSnTail? t("尾号 {0}", { 0: card.orderSnTail}): ""}</Text>
                    {canOpen(card.link) && (
                            <View className="ao-foot-link" onClick={() => openLink(card.link)}>
                                <Text className="ao-foot-text">{t("查看物流详情")}</Text>
                                <ChatIcon name="right" size={12} />
                            </View>
                        )}
                </View>
            </>
        )}
    {card.kind === "afterSales" && (
            <>
            <View className="ao-head">
                {card.typeText}
                {!!card.refundAmount && <Text className="ao-head-sub">{t("退款 {0}", { 0: money(card.refundAmount)})}</Text>}
            </View>
            <View className="ao-order">
                <Image className="ao-pic" mode="aspectFit" src={imageFormat(card.product.picUrl)} />
                <View className="ao-order-text">
                    <View className="ao-order-name">{card.product.productName}</View>
                    {!!card.product.reasonText && <View className="ao-order-desc">{card.product.reasonText}</View>}
                </View>
            </View>
            {card.steps.length > 0 && (
                    <View className="ao-steps">
                        <View
                        className="ao-steps-line"
                        style={{ left: `${50 / card.steps.length}%`, right: `${50 / card.steps.length}%`}}
                        />
                        {card.steps.map((step, index) => (
                                    <View className={`ao-step${step.done? " is-done": ""}`} key={index}>
                                        <View className="ao-step-dot" />
                                        {step.text}
                                    </View>
                                ))}
                    </View>
                )}
            <View className="ao-foot">
                <Text>
                    {card.returnShipping
                        ? [card.returnShipping.companyName, card.returnShipping.trackingNoMasked].filter(Boolean).join(" ")
                        : ""}
                </Text>
                {canOpen(card.link) && (
                        <View className="ao-foot-link" onClick={() => openLink(card.link)}>
                            <Text className="ao-foot-text">{t("查看售后详情")}</Text>
                            <ChatIcon name="right" size={12} />
                        </View>
                    )}
            </View>
        </>
    )}
{card.kind === "actionEntry" && (
        <>
        {orderRow(card.order, true, false)}
        {card.buttons.filter((button) => canOpen(button.link)).length > 0 && (
                <View className="ao-acts">
                    {card.buttons
                        .filter((button) => canOpen(button.link))
                        .map((button, index) => (
                                <View className={`ao-btn${button.primary? "": " is-plain"}`} key={index} onClick={() => onOpen?.(button.link)}>
                                    {button.text}
                                </View>
                            ))}
                </View>
            )}
    </>
)}
{card.kind === "agentConfirm" && (
        <>
        {orderRow(card.order, true, false)}
        {card.status === "pending"? (
                <View className="ao-acts">
                    <View className={`ao-btn is-gray${busy? " is-busy": ""}`} onClick={() =>!busy && onDecide?.("dismiss")}>
                        {busy === "dismiss" && <View className="ao-spin" />}
                        {card.dismissText}
                    </View>
                    <View className={`ao-btn${busy? " is-busy": ""}`} onClick={() =>!busy && onDecide?.("confirm")}>
                        {busy === "confirm" && <View className="ao-spin" />}
                        {card.confirmText}
                    </View>
                </View>
            ): card.status === "fallback"? (
                <View className="ao-acts">
                    {card.fallbackButtons
                        .filter((button) => canOpen(button.link))
                        .map((button, index) => (
                                <View className={`ao-btn${button.primary? "": " is-plain"}`} key={index} onClick={() => onOpen?.(button.link)}>
                                    {button.text}
                                </View>
                            ))}
                </View>
            ): (
                !!card.resultText && (
                    <View className="ao-acts">
                        <View className="ao-btn is-gray is-result">
                            {card.status === "done" && <ChatIcon name="info" size={14} />}
                            <Text>{card.resultText}</Text>
                        </View>
                    </View>
                )
            )}
    </>
)}
</View>
);
}
