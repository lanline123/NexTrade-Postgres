import { useEffect, useState } from "react";
import Taro, { useDidHide } from "@tarojs/taro";
import { View, Text } from "@tarojs/components";
import { Ask, Clock, Eye, Gift, ShieldCheck, ArrowRight } from "@nutui/icons-react-taro";
import type { GiftClaimPreviewVO } from "@/api/order/gift";
import TigImage from "@/components/tig/tig-image/TigImage";
import TigPopup from "@/components/tig/tig-popup/TigPopup";
import { t } from "@/utils/i18n";
import { IdentityFields, ReceiptContents, useGiftReceipt, type GiftCard } from "./DigitalGift";
import { giftArt } from "./giftArt";
import "./GiftLanding.scss";

export function GiftHelp() {
    return <View className="gl-help" aria-label={t("领取帮助")} onClick={() => Taro.showModal({
        title: t("如何领取礼物？"), showCancel: false,
        content: t("登录后可领取到当前账号。游客可使用手机号或邮箱并设置提取密码。再次查看时，请打开原链接，使用领取时的账号或游客信息提取。")
    })}><Ask size={20} /></View>;
}

function GiftCode({ card }: { card: GiftCard }) {
    const [shown, setShown] = useState(false);
    useEffect(() => {
        if (!shown) return;
        const timer = setTimeout(() => setShown(false), 30000);
        return () => clearTimeout(timer);
    }, [shown]);
    const fields = [
        { name: t("发放内容"), value: card.linkUrl },
        { name: t("卡号"), value: card.cardNumber },
        { name: t("卡密"), value: card.cardPwd || card.cardPassword }
    ].filter(field => field.value);
    if (!fields.length) return null;
    const copy = (data: string) => Taro.setClipboardData({ data });
    return <View className="gl-code">
        <View className="gl-row">
            <Text>{t("卡密信息")}</Text>
            <View className="gl-link" onClick={() => setShown(!shown)}><Eye size={16} />{shown ? t("隐藏") : t("查看")}</View>
        </View>
        {fields.map(({ name, value = "" }) => <View className="gl-field" key={name}>
            <Text>{name}</Text>
            <Text className="gl-value" selectable={shown}>{shown ? value : "•••• ••••" + (value.length > 6 ? " " + value.slice(-4) : "")}</Text>
            <View className="gl-link" aria-label={t("复制") + name} onClick={() => copy(value)}>{t("复制")}</View>
        </View>)}
        {fields.length > 1 && <View className="gl-primary" onClick={() => copy(fields.map(f => f.value).join("\n"))}>
            {card.linkUrl ? t("复制本张") : t("复制卡号和卡密")}
        </View>}
        <View className="gl-hint">{shown ? t("30 秒后自动隐藏") : t("请保留链接，以便再次提取")}</View>
    </View>;
}

export function GiftLanding({ preview, token, loggedIn, onLogin, onReceived }: {
    preview: GiftClaimPreviewVO; token: string; loggedIn: boolean; onLogin: () => void; onReceived: () => void;
}) {
    const [guest, setGuest] = useState(false);
    const claimed = preview.giftStatus === 2;
    const canClaim = preview.giftStatus === 1 && preview.canClaim && !preview.expired;
    const { items, contact, password, setContact, setPassword, receive, busy, error, setError } = useGiftReceipt({
        token, loggedIn, claimed, onReceived: () => { setGuest(false); onReceived(); }
    });
    useDidHide(() => setGuest(false));
    const submit = async () => {
        if (busy || (!claimed && !canClaim)) return;
        if (loggedIn && !claimed) {
            const result = await Taro.showModal({ title: t("确认领取礼物？"),
                content: t("礼物将领取到当前登录账号，请确认账号无误。"), confirmText: t("确认领取") });
            if (!result.confirm) return;
        }
        await receive();
    };
    const headline = items ? t("礼物已收到") : claimed ? t("这份礼物已领取") :
        preview.expired ? t("领取时间已过") : canClaim ? t("有一份惊喜等你查收") : preview.giftStatusName;
    const action = busy ? t("处理中…") : claimed ? t("提取礼物") : t("领取礼物");
    return <View className={"gl-page" + (items ? " gl-done" : "")}>
        <View className="gl-from">{t("来自 {0} 的礼物", { 0: preview.buyerNameMasked || t("好友") })}</View>
        <View className="gl-title">{headline}</View>
        <View className="gl-art" style={{ backgroundImage: `url("${giftArt}")` }} />
        <View className="gl-paper">
            {!items && <>
                <View className="gl-quote">{preview.giftMessage || t("愿这份小小的心意，给你带来惊喜。")}</View>
                <View className="gl-cut" />
            </>}
            {preview.items.map(item => <View key={item.itemId} className="gl-product">
                <View className="gl-thumb"><TigImage src={item.picThumb} mode="aspectFill" /></View>
                <View className="gl-name">{item.productName}<View className="gl-sub">{t("电子礼物")}</View></View>
                <Text className="gl-count">× {item.quantity}</Text>
            </View>)}
            {items ? <>
                {!items.length && <View className="gl-hint">{t("暂时没有可提取的内容")}</View>}
                <ReceiptContents items={items} renderCard={(card, i) => <GiftCode key={i} card={card} />} />
                <View className="gl-secondary" onClick={submit}>{busy ? t("处理中…") : t("刷新交付内容")}</View>
            </> : canClaim || claimed ? <>
                <View className="gl-primary" onClick={loggedIn ? submit : onLogin}>
                    <Gift size={20} />{loggedIn ? action : claimed ? t("登录后提取") : t("登录后领取")}
                </View>
                {loggedIn ? <View className="gl-hint">{claimed ? t("请使用领取时的账号提取") : t("领取到当前登录账号")}</View> :
                    <View className="gl-secondary" onClick={() => setGuest(true)}>
                        {claimed ? t("使用游客信息提取") : t("以游客身份领取")}<ArrowRight size={14} />
                    </View>}
            </> : <View className="gl-hint">{preview.expired ? t("这份礼物已过期，请联系赠送人。") :
                preview.giftStatus === 0 ? t("好友还没完成付款，付款后即可领取") : t("这份礼物暂不可领取")}</View>}
            {error && !guest && <View className="dg-error">{error}</View>}
        </View>
        {canClaim && !items && preview.expireTime && <View className="gl-time"><Clock size={14} />{t("请在 {0} 前领取", { 0: preview.expireTime })}</View>}
        <View className="gl-time"><ShieldCheck size={14} />{t("请妥善保管礼物链接，勿转发给他人")}</View>
        {!loggedIn && !items && (canClaim || claimed) && <TigPopup visible={guest} round closeable position="bottom" zIndex={9999}
            onClose={() => { setGuest(false); setPassword(""); setError(""); }} destroyOnClose>
            <View className="gl-sheet">
                <IdentityFields recipient repeat={claimed} contact={contact} password={password} setContact={setContact} setPassword={setPassword} />
                {error && <View className="dg-error">{error}</View>}
                <View className="gl-primary" onClick={submit}>{busy ? action : claimed ? t("提取礼物") : t("确认领取")}</View>
            </View>
        </TigPopup>}
    </View>;
}
