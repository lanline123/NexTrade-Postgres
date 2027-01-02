import { useState } from "react";
import { View, Text, Input } from "@tarojs/components";
import Taro, { useDidHide } from "@tarojs/taro";
import { Checked, Eye, Gift, ShieldCheck, Refresh } from "@nutui/icons-react-taro";
import TigQrcode from "@/components/tig/tig-qrcode/TigQrcode";
import { t } from "@/utils/i18n";
import type { OrderInfoResponseItem, EcardItem } from "@/types/user/order";
import type { DigitalAccess, useDigitalDecision } from "@/pages/order/src/DigitalGift";
import { cardTicket } from "./cardTicket";
import "./CardDelivery.scss";

type Decision = ReturnType<typeof useDigitalDecision>;
type Order = OrderInfoResponseItem & { digitalAccess?: DigitalAccess; giftInfo?: { claimTime?: string } };

export function cardState(order: Order, link: string) {
    const access = order.digitalAccess;
    if (link || access?.mode === "gift") {
        if (access?.mode === "sealed" || access?.giftStatus === 1) return "sent";
        return access?.giftStatus === 2 ? "claimed" : "closed";
    }
    if (access?.mode === "sealed") return access.ready ? "sealed" : "waiting";
    if (order.items.some(item => item.eCard?.length)) return "opened";
    return order.shippingTime || [2, 5].includes(order.orderStatus) ? "delivered" : "waiting";
}

type State = ReturnType<typeof cardState>;

function label(state: State) {
    return {
        sealed: t("卡密已发放"), opened: t("卡密已领取"), sent: t("等待好友领取"),
        claimed: t("好友已领取"), closed: t("赠礼已结束"), waiting: t("等待发放"), delivered: t("订单已发货")
    }[state];
}

function copy(value: string) {
    if (value) void Taro.setClipboardData({ data: value });
}

function password(card: EcardItem & { cardPassword?: string }) {
    return card.cardPwd || card.cardPassword;
}

function mask(value: string) {
    return value.length > 5 ? "•••• •••• " + value.slice(-4) : "••••••";
}

function Codes({ order, payment }: { order: Order; payment: boolean }) {
    const [selected, setSelected] = useState(0);
    const [revealed, setRevealed] = useState<Record<string, boolean>>({});
    useDidHide(() => setRevealed({}));
    const cards = order.items.flatMap(item => (item.eCard || []).map(card => ({ item, card })));
    const tabs = payment && cards.length > 1;
    const active = Math.min(selected, cards.length - 1);
    const displayed = tabs ? [cards[active]] : cards;
    const all = displayed.map(({ card }) => {
        if (payment) return [card.linkUrl, card.cardNumber, password(card)].filter(Boolean).join("\n");
        return card.linkUrl || [card.cardNumber, password(card)].filter(Boolean).join(" ");
    }).join("\n");
    return <View className="cd-codes">
        {tabs && <View className="cd-tabs">
            {cards.map((_, index) => <View key={index} className={"cd-tab" + (active === index ? " active" : "")}
                onClick={() => { setSelected(index); setRevealed({}); }}>
                {t("第{0}张", { 0: index + 1 })}
            </View>)}
        </View>}
        {displayed.map(({ item, card }, i) => {
            const key = item.itemId + "-" + (card.cardId || i);
            const show = revealed[key] || (!payment && !!card.linkUrl);
            const rows = [[t("发放内容"), card.linkUrl]];
            if (payment || !card.linkUrl) rows.push([t("卡号"), card.cardNumber], [t("卡密"), password(card)]);
            let heading = card.linkUrl ? t("交付信息") : t("券码信息");
            if (tabs && order.items.length > 1) heading = item.productName;
            if (!tabs && cards.length > 1) heading = item.productName + " · " + (i + 1) + "/" + cards.length;
            return <View className="cd-code" key={key}>
                <View className="cd-tools">
                    <Text>{heading}</Text>
                    {(payment || !card.linkUrl) && <View className="cd-text-btn" onClick={() => setRevealed(prev => ({ ...prev, [key]: !prev[key] }))}>
                        <Eye size={15} />{show ? t("隐藏券码") : t("查看券码")}
                    </View>}
                </View>
                {rows.map(([name, value]) => value ? <View key={name} className="cd-field">
                    <Text>{name}</Text><Text selectable={!!show} className="cd-value">{show ? value : mask(value)}</Text>
                    <View className="cd-text-btn" aria-label={t("复制") + name} onClick={() => copy(value)}>{t("复制")}</View>
                </View> : null)}
            </View>;
        })}
        {all && <View className="cd-button cd-all" onClick={() => copy(all)}>{tabs ? t("复制本张") : t("复制全部")}</View>}
    </View>;
}

export function CardDelivery({ order, state, decision, refresh, payment = false }: {
    order: Order; state: State; payment?: boolean; decision: Decision; refresh: () => void;
}) {
    const { link, busy, message, setMessage, decide } = decision;
    const [writing, setWriting] = useState(false);
    const count = order.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    const sealed = state === "sealed";
    const gifting = state === "sent";
    const descriptions = {
        sealed: t("共{0}张，可自用或赠送好友。", { 0: count }),
        opened: payment ? t("共{0}张，随时可查看。", { 0: count }) : t("请妥善保管下方的交付内容。"), waiting: t("支付成功，正在准备卡密。"),
        delivered: t("请查看下方交付信息。"), sent: t("请将专属链接发给好友。"),
        claimed: t("这份礼物已送达。"), closed: t("赠礼链接已失效。")
    };
    return <View className="cd-hero user-order-info-card-space">
        <View className="cd-top">
            <View className="cd-art" style={{ backgroundImage: `url("${cardTicket}")` }} />
            {!payment && <View className="cd-status"><Checked size={15} />{t("支付成功")} · {t("自动发货")}</View>}
            <View className="cd-title">{label(state)}</View>
            <View className="cd-desc">{descriptions[state]}</View>
            {writing && sealed && <Input className="cd-wish" maxlength={200} value={message}
                placeholder={t("送礼时可附一句祝福（选填）")} onInput={e => setMessage(e.detail.value)} />}
            {sealed && <View className="cd-actions">
                {writing ? <View className="cd-button" onClick={() => !busy && setWriting(false)}>{t("返回")}</View> :
                    <View className="cd-button cd-primary" onClick={() => decide(false)}><Eye size={17} />{t("查看卡密")}</View>}
                <View className={"cd-button" + (writing ? " cd-primary" : "")} onClick={() => writing ? decide(true) : setWriting(true)}>
                    <Gift size={17} />{busy ? t("处理中…") : writing ? t("生成赠礼链接") : t("赠送好友")}
                </View>
            </View>}
            {state === "waiting" && <View className="cd-actions">
                <View className="cd-button" onClick={refresh}><Refresh size={16} />{t("刷新发放状态")}</View>
            </View>}
            {gifting && !link && <View className="cd-actions"><View className="cd-button cd-primary" onClick={() => decide(true)}>{t("重新生成链接和二维码")}</View></View>}
        </View>
        {state === "opened" && <Codes order={order} payment={payment} />}
        {link && gifting && <View className="cd-share">
            <TigQrcode value={link} size={158} /><Text selectable>{link}</Text>
            <View className="cd-button cd-primary" onClick={() => copy(link)}>{t("复制赠礼链接")}</View>
        </View>}
        <View className="cd-notice"><ShieldCheck size={15} />
            <Text>{sealed ? t("查看卡密后，整笔订单将无法再转赠。") : state === "waiting" ? t("发放后可在本页查看，无需等待物流配送。") :
                gifting ? t("仅收礼人可查看卡密，请勿公开分享链接。") :
                state === "claimed" || state === "closed" ? t("卡密仅领取人可见。") : t("请妥善保管卡密，不要向他人泄露。")}</Text>
        </View>
    </View>;
}

export function CardProgress({ order, state }: { order: Order; state: State }) {
    const steps: [string, string | undefined][] = [[t("支付成功"), order.payTime], [t("提交订单"), order.addTime]];
    if (order.shippingTime || state === "sealed" || state === "opened" || state === "delivered") steps.unshift([t("卡密已发放"), order.shippingTime]);
    if (state !== "sealed" && state !== "delivered") steps.unshift([label(state), state === "claimed" ? order.giftInfo?.claimTime : undefined]);
    if (order.orderStatus === 5) steps.unshift([t("已完成"), order.receivedTime]);
    return <View className="cd-progress user-order-info-card-space">
        <View className="cd-heading">{t("订单进度")}</View>
        {steps.map(([title, time], i) => <View key={title} className={"cd-step" + (i === 0 ? " cd-current" : "")}>
            <View className="cd-node">{i === 0 ? <View className="cd-dot" /> : <Checked size={15} />}</View>
            <Text>{title}</Text><Text className="cd-time">{time?.replace(/^\d{4}-/, "")}</Text>
        </View>)}
    </View>;
}
