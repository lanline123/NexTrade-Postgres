import { useEffect, useState, type ReactNode } from "react";
import { View, Text, Input, Image, RichText } from "@tarojs/components";
import Taro, { useDidHide } from "@tarojs/taro";
import request, { baseUrl } from "@/utils/request";
import { guestCart } from "@/utils/guest";
import { giftClaimUrl } from "./checkoutDelivery";
import TigQrcode from "@/components/tig/tig-qrcode/TigQrcode";
import "./DigitalGift.scss";

const art = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 124"><defs><linearGradient id="r" x2=".4" y2="1"><stop stop-color="#ff9977"/><stop offset="1" stop-color="#cd443d"/></linearGradient><linearGradient id="g" x2="1" y2="1"><stop stop-color="#fff5b5"/><stop offset="1" stop-color="#f5af48"/></linearGradient></defs><ellipse cx="76" cy="108" rx="47" ry="8" fill="#da7144" opacity=".16"/><g transform="rotate(9 72 67)"><path fill="none" stroke="#ec6549" stroke-width="10" d="M70 42C8 37 46-14 70 42c17-57 61-9 0 0"/><rect x="34" y="46" width="76" height="59" rx="9" fill="url(#r)"/><path d="M34 61h76v7H34z" fill="#af3838" opacity=".35"/><rect x="28" y="39" width="88" height="24" rx="6" fill="url(#r)"/><path fill="url(#g)" d="M63 39h17v66H63z"/><circle cx="71" cy="37" r="9" fill="url(#g)"/></g><path d="M18 20q0 11 11 12-11 1-11 12-1-11-12-12 11-1 12-12M122 62q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9" fill="#ed9e37"/><circle cx="112" cy="18" r="4" fill="#ff9676"/></svg>');

export function GiftCover({ title, subtitle, children }: { title: string; subtitle: string; children?: ReactNode }) {
    return <View className="dg-cover">
        <View className="dg-head">
            <View className="dg-copy"><View className="dg-title">{title}</View><View>{subtitle}</View></View>
            <Image className="dg-art" src={art} mode="aspectFit" />
        </View>
        {children}
    </View>;
}

interface Fields {
    contact: string; password: string; gift?: boolean; recipient?: boolean; repeat?: boolean;
    setContact: (s: string) => void; setPassword: (s: string) => void; children?: ReactNode;
}
export function IdentityFields({ contact, password, setContact, setPassword, gift, recipient, repeat, children }: Fields) {
    const [visible, show] = useState(false);
    return <View className="dg-identity">
        <View className="dg-heading">{recipient ? "收礼人信息" : "购买者信息"}<Text className="dg-badge">{recipient ? "游客领取" : "游客购买"}</Text></View>
        <View className="dg-caption">{recipient ? "请保留礼物链接，之后凭以下信息再次提取。" : gift ? "用于查询订单和分享礼物，无需填写好友信息。" : "请保存以下信息，付款后可在「游客查单」查看订单。"}</View>
        <View className="dg-label">手机号或邮箱</View>
        <View className="dg-field"><Input value={contact} maxlength={128} placeholder={repeat ? "领取时填写的手机号或邮箱" : "请输入你的手机号或邮箱"} onInput={e => setContact(e.detail.value)} /></View>
        <View className="dg-label">{recipient ? "礼物提取密码" : "订单查询密码"}</View>
        <View className="dg-field"><Input value={password} password={!visible} maxlength={64} placeholder={repeat ? "请输入领取时设置的密码" : "请设置 6 至 64 位密码"} onInput={e => setPassword(e.detail.value)} />
            <Text className="dg-toggle" onClick={() => show(!visible)}>{visible ? "隐藏" : "显示"}</Text>
        </View>
        {children}
    </View>;
}

export interface DigitalAccess {
    rootId: number; mode: "sealed" | "opened" | "gift"; paid: boolean; ready: boolean; giftStatus?: number;
}
export function useDigitalDecision({ access, orderId, grant, refresh }: {
    access?: DigitalAccess; orderId: number; grant?: string; refresh: () => void;
}) {
    const [link, setLink] = useState("");
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    useEffect(() => {
        setLink("");
        setMessage("");
    }, [orderId]);
    useEffect(() => {
        if (access?.mode === "opened" || (access?.mode === "gift" && access.giftStatus !== 1)) setLink("");
    }, [access?.mode, access?.giftStatus]);
    const sealed = access?.mode === "sealed" && !link;
    const pending = access?.giftStatus === 1 || (access?.mode === "sealed" && link);
    async function decide(share: boolean) {
        if (busy || !access?.paid || (share ? !sealed && !pending : !sealed || !access.ready)) return;
        setBusy(true);
        try {
            const confirm = await Taro.showModal({
                title: share ? sealed ? "确认送给好友？" : "生成新的领取链接？" : "确认自己查看？",
                content: share ? sealed ? "整单将转为礼物，你将无法查看交付内容。" : "之前生成的链接和二维码将立即失效。" : "查看后，整单将不能再送给好友。",
                confirmText: share ? "生成链接" : "确认查看", cancelText: "再想想"
            });
            if (!confirm.confirm) return;
            const data = await request<any>({ url: "order/gift/decision", method: "post",
                header: grant ? { Authorization: "Guest " + grant } : undefined, data: { orderId, share, message } });
            if (share) {
                setLink(giftClaimUrl(process.env.TARO_ENV === "h5" ? window.location.origin : baseUrl, data.token));
            } else refresh();
        } catch (e: any) { Taro.showToast({ title: e?.message || e?.msg || "操作失败，请刷新重试", icon: "none" }); }
        finally { setBusy(false); }
    }
    return { link, busy, message, setMessage, sealed, pending, decide };
}

export function DigitalPanel({ access, orderId, grant, refresh }: {
    access?: DigitalAccess; orderId: number; grant?: string; refresh: () => void;
}) {
    const { link, busy, message, setMessage, sealed, pending, decide } = useDigitalDecision({ access, orderId, grant, refresh });
    if (!access?.paid || access.mode === "opened") return null;
    return <GiftCover title={sealed ? "这份心意，留给谁？" : pending ? "把礼物分享给好友" : access.giftStatus === 2 ? "好友已领取" : "礼物暂不可领取"}
        subtitle={sealed ? "确认查看后，整单将不能再转赠。" : "仅收礼人可以提取内容，请勿公开分享。"}>
        {sealed && <Input className="dg-note" maxlength={200} value={message} placeholder="送礼时可附一句祝福（选填）" onInput={e => setMessage(e.detail.value)} />}
        {link && pending ? <>
            <View className="dg-qr"><TigQrcode value={link} size={158} /></View>
            <Text selectable className="dg-url">{link}</Text>
            <View className="dg-action" onClick={() => Taro.setClipboardData({ data: link })}>复制专属链接</View>
        </> : <View className="dg-actions">
            {sealed && <View className="dg-action light" onClick={() => access.ready && decide(false)}>{access.ready ? "自己查看" : "待交付"}</View>}
            {(sealed || pending) && <View className="dg-action" onClick={() => decide(true)}>{busy ? "处理中…" : sealed ? "送给好友" : "生成链接和二维码"}</View>}
        </View>}
    </GiftCover>;
}

type Content = { contents?: string[]; fulfillUrl?: string; resultText?: string; productName: string; virtualSample?: string; eCard?: {cardNumber: string; cardPwd: string; linkUrl?: string}[]; files: {fileName: string; url: string}[] };
type ReceiptProps = {
    token?: string; orderId?: number; claimed: boolean; loggedIn: boolean; onLogin?: () => void; onReceived?: () => void;
};

export function useGiftReceipt({ token, orderId, loggedIn, onReceived }: ReceiptProps) {
    const [contact, setContact] = useState("");
    const [password, setPassword] = useState("");
    const [items, setItems] = useState<Content[]>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    useDidHide(() => { setItems(undefined); setPassword(""); });
    async function receive() {
        if (busy) return;
        if (!loggedIn && (!contact.trim() || !password.trim() || Array.from(password).length < 6)) {
            setError("请填写手机号或邮箱和至少 6 位的提取密码"); return;
        }
        setBusy(true); setError("");
        try {
            setItems(await request<{ message: string; data: Content[] }>({ url: "order/gift/receipt", method: "post",
                data: { token, orderId, cartSession: guestCart(), guest: loggedIn ? undefined : { contact, password } } }));
            onReceived?.();
        } catch (e: any) { setError(e?.message || e?.msg || "暂时无法领取，请稍后重试"); }
        finally { setBusy(false); }
    }
    return { contact, password, setContact, setPassword, items, busy, error, receive, setError };
}

export type GiftCard = NonNullable<Content["eCard"]>[number] & { cardPassword?: string };

export function ReceiptContents({ items, renderCard }: {
    items: Content[]; renderCard?: (card: GiftCard, index: number) => ReactNode;
}) {
    return <>{items.map((item, i) => <View className="dg-content" key={i}>
                {(!renderCard || items.length > 1) && <View className="dg-label">{item.productName}</View>}
                {item.virtualSample && <RichText nodes={item.virtualSample} />}
                {renderCard ? item.eCard?.map(renderCard) : item.eCard?.map((card, j) => {
                    const value = card.linkUrl || [card.cardNumber, card.cardPwd].filter(Boolean).join("  ");
                    return <View key={j}><Text selectable>{value}</Text><Text className="dg-toggle" onClick={() => Taro.setClipboardData({ data: value })}>复制</Text></View>;
                })}
                {item.files?.map(file => <View key={file.url} className="dg-toggle" onClick={() => {
                    if (process.env.TARO_ENV === "h5") window.location.assign(baseUrl + file.url);
                    else Taro.setClipboardData({ data: baseUrl + file.url });
                }}>下载 {file.fileName}</View>)}
                {item.contents?.map((content,j) => <View key={j}><Text selectable>{content}</Text><Text className="dg-toggle" onClick={() => Taro.setClipboardData({ data: content })}>复制</Text></View>)}
                {item.resultText && <Text selectable>{item.resultText}</Text>}
                {item.fulfillUrl && <View className="dg-action" onClick={() => {
                    const key = item.fulfillUrl?.match(/\/fulfill\/([^/?#]+)/)?.[1];
                    if (key) Taro.navigateTo({ url: "/pages/fulfill/index?token=" + encodeURIComponent(key) });
                }}>填写领取信息</View>}
                {!item.contents?.length && !item.resultText && !item.fulfillUrl && !item.virtualSample && !item.eCard?.length && !item.files?.length && <View>等待商家交付，请稍后再次提取。</View>}
            </View>)}
    </>;
}

export function DigitalReceipt(props: ReceiptProps) {
    const { loggedIn, claimed, onLogin } = props;
    const { contact, password, setContact, setPassword, items, busy, error, receive } = useGiftReceipt(props);
    return <View className="dg-receipt">
        {!loggedIn && !items && <>
            <View className="dg-action" onClick={onLogin}>登录后{claimed ? "提取" : "领取"}</View>
            <IdentityFields recipient repeat={claimed} contact={contact} password={password} setContact={setContact} setPassword={setPassword} />
        </>}
        {items && <>
            <View className="dg-heading">已领取</View>
            {!items.length && <View>暂时没有可提取的内容</View>}
            <ReceiptContents items={items} />
        </>}
        {error && <View className="dg-error">{error}</View>}
        <View className="dg-action" onClick={receive}>{busy ? "处理中…" : items ? "刷新交付内容" : (loggedIn ? "" : "游客") + (claimed ? "提取礼物" : "确认领取")}</View>
    </View>;
}
