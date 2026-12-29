import { useRef, useState } from "react";
import { Button, Image, Input, Text, View } from "@tarojs/components";
import Taro, { useDidShow, useDidHide } from "@tarojs/taro";
import TigLayout from "@/components/tig/tig-layout/TigLayout";
import FormatPrice from "@/components/format-price/FormatPrice";
import { guestGrant, saveGrant } from "@/utils/guest";
import request, { baseUrl } from "@/utils/request";
import { usePageGuards } from "@/utils/pageMixin";
import { DigitalPanel, type DigitalAccess } from "./src/DigitalGift";
import "./guestOrders.scss";

interface Row {
    digitalAccess?: DigitalAccess;
    orderId: number;
    rootId: number;
    orderSn: string;
    addTime: string;
    orderStatusName: string;
    payStatusName: string;
    totalAmount: string;
    trackingNo?: string;
    logisticsName?: string;
    toPay: boolean;
    items: Array<{
        productName: string;
        quantity: number;
        virtualSample?: string;
        upstream?: { contents: string[]; resultText: string; fulfillUrl: string };
        deliveryFiles?: { fileName: string; url?: string }[];
        eCard?: Array<{ linkUrl?: string; cardNumber?: string; cardPassword?: string; cardPwd?: string }>;
    }>;
}

const svg = (body: string, box = "0 0 24 24") =>
    "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" fill="none" stroke="#627873" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`);

const icons = {
    person: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a8 6 0 0 1 16 0v1"/>'),
    lock: svg('<rect x="4.5" y="10" width="15" height="11" rx="3"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2"/>'),
    eye: svg('<path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>'),
    hidden: svg('<path d="M3 3l18 18M5 8l-3 4q6 9 14 6m-7-12q7-3 13 6l-3 4M10 10a3 3 0 0 0 4 4"/>'),
    help: svg('<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 5 2.3Q12 12.5 12 14m0 3v.1"/>'),
    search: svg('<g stroke="white" stroke-width="2.2"><circle cx="10.5" cy="10.5" r="7"/><path d="M16 16l5 5"/></g>')
};

const illustration = svg(`
    <defs><linearGradient id="paper" x2=".3" y2="1"><stop stop-color="white"/><stop offset="1" stop-color="#d6fff1"/></linearGradient>
    <linearGradient id="glass" x2=".8" y2="1"><stop stop-color="#76dfbf"/><stop offset="1" stop-color="#07866f"/></linearGradient></defs>
    <g stroke="none">
    <ellipse cx="76" cy="103" rx="54" ry="7" fill="#2cb394" opacity=".13"/>
    <rect x="29" y="23" width="65" height="77" rx="10" transform="rotate(-13 61 61)" fill="#6ad6b4"/>
    <g transform="rotate(9 77 54)"><rect x="42" y="10" width="68" height="86" rx="10" fill="#9fe6d2"/>
    <rect x="40" y="7" width="68" height="86" rx="10" fill="url(#paper)"/>
    <path d="M54 26h24M54 40h39M54 52h30M54 64h15" stroke="#8bdbc6" stroke-width="5"/>
    <path d="M54 26h20" stroke="#29b794" stroke-width="6"/></g>
    <path d="M106 82l20 19" stroke="#086e61" stroke-width="12"/>
    <circle cx="93" cy="70" r="25" fill="url(#glass)"/><circle cx="93" cy="70" r="18" fill="#edfffb"/>
    <path d="M84 70l6 6 12-13" stroke="#17ad89" stroke-width="4"/>
    <path d="M17 12q1 10 10 11-9 1-10 11-1-10-10-11 9-1 10-11M129 29q1 7 8 8-7 1-8 8-1-7-8-8 7-1 8-8" fill="#37bf9d"/>
    <circle cx="13" cy="74" r="4" fill="#ffbf58"/></g>`, "0 0 144 116");

export default function GuestOrders() {
    usePageGuards();
    const [member, setMember] = useState(false);
    const [contact, setContact] = useState("");
    const [password, setPassword] = useState("");
    const [rows, setRows] = useState<Row[]>([]);
    const [more, setMore] = useState(false);
    const [pending, setPending] = useState("");
    const busy = !!pending;
    const [visible, setVisible] = useState(false);
    const [help, setHelp] = useState(false);
    const [error, setError] = useState("");
    const [focused, setFocused] = useState("");
    const [message, setMessage] = useState("");
    const [editing, setEditing] = useState(0);
    const [nextPassword, setNextPassword] = useState("");
    const [grant, setGrant] = useState("");
    const generation = useRef(0);
    useDidHide(() => {
        generation.current++;
        setPending("");
        setPassword(""); setVisible(false);
        clear();
    });
    useDidShow(() => {
        setMember(Boolean(Taro.getStorageSync("token")));
        if (grant && grant !== guestGrant()) clear();
    });

    function clear() {
        setError(""); setRows([]); setMore(false); setMessage(""); setEditing(0); setNextPassword(""); setGrant("");
    }

    async function run(action: "orders" | "claim" | "password", append = false) {
        if (busy) return;
        const current = generation.current;
        if (action === "orders" && !append) {
            clear();
            saveGrant("");
        }
        if (!contact.trim() || !password) {
            setError(!contact.trim() ? "contact" : "password");
            setMessage(!contact.trim() ? "请输入下单时的手机号或邮箱" : "请输入订单查询密码");
            return;
        }
        if (action === "password" && Array.from(nextPassword).length < 6) {
            setError("edit");
            setMessage("新密码至少需要 6 位");
            return;
        }
        setError("");
        setPending(append ? "more" : action);
        setMessage("");
        try {
            const data = await request<any>({
                method: "post", url: "guest/" + action,
                data: action === "claim" ? { token: grant } : action === "password"
                    ? { contact, password, orderId: rows.find(row => row.orderId === editing)?.rootId, newPassword: nextPassword }
                    : { contact, password, before: append ? rows[rows.length - 1]?.orderId : undefined }
            });
            if (current !== generation.current) return;
            if (action === "orders") {
                saveGrant(data.guestGrant);
                setGrant(data.guestGrant);
                setRows(append ? rows.concat(data.records) : data.records);
                setMore(data.more);
                if (!append && !data.records.length) setMessage("未找到匹配的订单，请核对联系方式和查询密码。");
            } else {
                clear(); saveGrant(""); setPassword(""); setVisible(false);
                setMessage(action === "claim" ? "关联成功，请在我的订单中查看" : "本单密码已更新，其他订单不受影响");
            }
        } catch (e: any) {
            if (current === generation.current) {
                setError(action === "password" ? "edit" : append ? "more" : "request");
                setMessage(e?.msg || e?.message || "操作失败，请稍后重试");
            }
        } finally { if (current === generation.current) setPending(""); }
    }

    const fieldClass = (name: string) =>
        `go-field${focused === name ? " is-focused" : ""}${error === name ? " is-invalid" : ""}`;
    const feedback = (name: string) => error === name && !!message &&
        <View className={error ? "go-error" : "go-note"}>{message}</View>;

    return <TigLayout title="游客查单" background="#e5f8f2">
        <View className="guest-orders">
            <View className="go-hero">
                <View>
                    <View className="go-title">查询购买记录</View>
                    <View className="go-sub">无需登录，查看订单与物流</View>
                </View>
                <Image className="go-art" src={illustration} mode="scaleToFill" />
            </View>
            <View className="go-panel">
                <View className="go-label">联系方式</View>
                <View className={fieldClass("contact")}>
                    <Image className="go-icon" src={icons.person} />
                    <Input disabled={busy} value={contact} maxlength={128} placeholder="下单时的手机号或邮箱"
                        onFocus={() => setFocused("contact")} onBlur={() => setFocused("")}
                        onInput={e => { clear(); setContact(e.detail.value); }} />
                </View>
                {feedback("contact")}
                <View className="go-label go-gap">订单查询密码</View>
                <View className={fieldClass("password")}>
                    <Image className="go-icon" src={icons.lock} />
                    <Input disabled={busy} value={password} password={!visible} maxlength={64} placeholder="下单时设置的查询密码"
                        onFocus={() => setFocused("password")} onBlur={() => setFocused("")}
                        onInput={e => { clear(); setPassword(e.detail.value); }} onConfirm={() => run("orders")} />
                    <Button className="go-eye" aria-label={visible ? "隐藏密码" : "显示密码"} onClick={() => setVisible(!visible)}>
                        <Image className="go-icon" src={visible ? icons.eye : icons.hidden} />
                    </Button>
                </View>
                {feedback("password")}
                <Button className="go-primary" disabled={busy} onClick={() => run("orders")}>
                    <Image className="go-icon" src={icons.search} />{pending === "orders" ? "查询中…" : "查询订单"}
                </Button>
                {feedback("request")}{feedback("")}
            </View>
            {!rows.length && <View className="go-help">
                <Button className="go-help-toggle" onClick={() => setHelp(!help)} aria-expanded={help}>
                    <Image className="go-icon" src={icons.help} />查不到订单怎么办？
                    <View className={help ? "go-chevron open" : "go-chevron"} />
                </Button>
                {help && <View className="go-answer">请确认手机号或邮箱与下单时一致，并输入该笔订单的查询密码。使用不同密码下单的订单，需要分别查询。</View>}
            </View>}
            {!!rows.length && <Button className="go-link" disabled={busy} onClick={() => member ? run("claim") :
                Taro.navigateTo({ url: "/pages/register/index" })}>
                {member ? (pending === "claim" ? "关联中…" : "将匹配的订单关联到已验证账号") : "用相同联系方式注册，自动关联订单 ›"}
            </Button>}
            {rows.map(row => <View key={row.orderId} className="go-panel go-order">
                <View className="go-line"><Text selectable>订单号 {row.orderSn}</Text><Text className="go-status">{row.orderStatusName}</Text></View>
                <View className="go-meta">{row.addTime} · {row.payStatusName}</View>
                {row.items.map((item, i) => <View key={i} className="go-goods">
                    <View className="go-line"><Text>{item.productName}</Text><Text>×{item.quantity}</Text></View>
                    {!!item.virtualSample && <Text selectable>{item.virtualSample}</Text>}
                    {item.upstream?.contents.map((value, j) => <View key={j}><Text selectable>{value}</Text></View>)}
                    {item.upstream?.resultText && <Text selectable>{item.upstream.resultText}</Text>}
                    {item.upstream?.fulfillUrl && <View className="dg-toggle" onClick={() => Taro.navigateTo({
                        url: "/pages/fulfill/index?token=" + encodeURIComponent(item.upstream!.fulfillUrl.split("/fulfill/").pop()!)
                    })}>填写履约信息</View>}
                    {item.deliveryFiles?.map(file => file.url && <View key={file.url} className="dg-toggle" onClick={() => {
                        if (process.env.TARO_ENV === "h5") window.location.assign(baseUrl + file.url);
                        else Taro.setClipboardData({ data: baseUrl + file.url });
                    }}>下载 {file.fileName}</View>)}
                    {item.eCard?.map((card, j) => <View key={j}><Text selectable>
                        {card.linkUrl || [card.cardNumber, card.cardPassword || card.cardPwd].filter(Boolean).join("  ")}
                    </Text></View>)}
                </View>)}
                <DigitalPanel access={row.digitalAccess} orderId={row.orderId} grant={grant} refresh={() => void run("orders")} />
                {!!row.trackingNo && <View className="go-meta"><Text selectable>{row.logisticsName} {row.trackingNo}</Text></View>}
                <View className="go-line go-total"><Text>订单金额</Text><FormatPrice priceData={row.totalAmount} /></View>
                <View className="go-actions">
                    <Button className="go-outline" disabled={busy} onClick={() => {
                        setEditing(editing === row.orderId ? 0 : row.orderId);
                        setNextPassword(""); setError(""); setMessage("");
                    }}>{editing === row.orderId ? "取消修改" : "修改本单密码"}</Button>
                    {!member && !!row.toPay && <Button className="go-pay" disabled={busy} onClick={() => {
                        saveGrant(grant);
                        Taro.navigateTo({ url: "/pages/order/pay?orderId=" + row.orderId });
                    }}>继续付款</Button>}
                </View>
                {editing === row.orderId && <View className="go-edit">
                    <View className="go-meta">同一次结算产生的拆单共用新密码</View>
                    <View className={fieldClass("edit")}>
                        <Input password disabled={busy} maxlength={64} value={nextPassword} placeholder="新查询密码（6 至 64 位）"
                            onFocus={() => setFocused("edit")} onBlur={() => setFocused("")}
                            onInput={e => { setNextPassword(e.detail.value); setError(""); setMessage(""); }}
                            onConfirm={() => run("password")} />
                    </View>
                    {feedback("edit")}
                    <Button className="go-primary" disabled={busy} onClick={() => run("password")}>
                        {pending === "password" ? "保存中…" : "保存新密码"}
                    </Button>
                </View>}
            </View>)}
            {feedback("more")}
            {more && <Button className="go-link" disabled={busy} onClick={() => run("orders", true)}>
                {pending === "more" ? "加载中…" : "加载更多"}
            </Button>}
        </View>
    </TigLayout>;
}
