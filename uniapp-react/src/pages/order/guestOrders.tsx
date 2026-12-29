import { useRef, useState } from "react";
import { Input, Text, View } from "@tarojs/components";
import Taro, { useDidShow, useDidHide } from "@tarojs/taro";
import TigLayout from "@/components/tig/tig-layout/TigLayout";
import FormatPrice from "@/components/format-price/FormatPrice";
import { guestGrant, saveGrant } from "@/utils/guest";
import request from "@/utils/request";
import { usePageGuards } from "@/utils/pageMixin";
import "./guestOrders.scss";

interface Row {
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
        eCard?: Array<{ linkUrl?: string; cardNumber?: string; cardPassword?: string; cardPwd?: string }>;
    }>;
}

export default function GuestOrders() {
    usePageGuards();
    const [member, setMember] = useState(false);
    const [contact, setContact] = useState("");
    const [password, setPassword] = useState("");
    const [rows, setRows] = useState<Row[]>([]);
    const [more, setMore] = useState(false);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const [editing, setEditing] = useState(0);
    const [nextPassword, setNextPassword] = useState("");
    const [grant, setGrant] = useState("");
    const generation = useRef(0);
    useDidHide(() => {
        generation.current++;
        setBusy(false);
        setPassword("");
        clear();
    });
    useDidShow(() => {
        setMember(Boolean(Taro.getStorageSync("token")));
        if (grant && grant !== guestGrant()) clear();
    });

    function clear() {
        setRows([]); setMore(false); setMessage(""); setEditing(0); setNextPassword(""); setGrant("");
    }

    async function run(action: "orders" | "claim" | "password", append = false) {
        if (busy) return;
        const current = generation.current;
        if (action === "orders" && !append) {
            clear();
            saveGrant("");
        }
        if (!contact.trim() || !password) {
            setMessage("请填写手机号或邮箱和订单查询密码");
            return;
        }
        setBusy(true);
        setMessage("");
        try {
            const data = await request<any>({
                method: "post", url: "guest/" + action,
                data: action === "claim" ? { token: grant } : action === "password"
                    ? { contact, password, orderId: editing, newPassword: nextPassword }
                    : { contact, password, before: append ? rows[rows.length - 1]?.orderId : undefined }
            });
            if (current !== generation.current) return;
            if (action === "orders") {
                saveGrant(data.guestGrant);
                setGrant(data.guestGrant);
                setRows(append ? rows.concat(data.records) : data.records);
                setMore(data.more);
                if (!data.records.length) setMessage("没有匹配的订单");
            } else {
                clear(); saveGrant(""); setPassword("");
                setMessage(action === "claim" ? "关联成功，请在我的订单中查看" : "本单密码已更新，其他订单不受影响");
            }
        } catch (e: any) {
            if (current === generation.current) setMessage(e?.msg || e?.message || "操作失败，请稍后重试");
        } finally { if (current === generation.current) setBusy(false); }
    }

    return <TigLayout title="游客查单">
        <View className="guest-orders">
            <View className="guest-block">
                <View className="guest-title">查询购买记录</View>
                <View className="hint">仅显示联系方式和查询密码都相同的订单。</View>
                <Input disabled={busy} value={contact} maxlength={128} placeholder="下单手机号或邮箱"
                    onInput={e => { clear(); setContact(e.detail.value); }} />
                <Input disabled={busy} value={password} password maxlength={64} placeholder="订单查询密码"
                    onInput={e => { clear(); setPassword(e.detail.value); }} onConfirm={() => run("orders")} />
                <View className="primary" onClick={() => run("orders")}>{busy ? "处理中…" : "查询订单"}</View>
                {!!message && <View className="hint">{message}</View>}
            </View>
            {!!rows.length && <View className="action" onClick={() => member ? run("claim") :
                Taro.navigateTo({ url: "/pages/register/index" })}>
                {member ? "将全部匹配订单关联到已验证账号" : "使用相同联系方式注册，自动关联本次查询的订单"}
            </View>}
            {rows.map(row => <View key={row.orderId} className="guest-block">
                <View className="line"><Text selectable>{row.orderSn}</Text><Text>{row.orderStatusName}</Text></View>
                <View className="hint">{row.addTime} · {row.payStatusName}</View>
                {row.items.map((item, i) => <View key={i} className="goods">
                    <View className="line"><Text>{item.productName}</Text><Text>×{item.quantity}</Text></View>
                    {!!item.virtualSample && <Text selectable>{item.virtualSample}</Text>}
                    {item.eCard?.map((card, j) => <View key={j}><Text selectable>
                        {card.linkUrl || [card.cardNumber, card.cardPassword || card.cardPwd].filter(Boolean).join("  ")}
                    </Text></View>)}
                </View>)}
                {!!row.trackingNo && <Text selectable>{row.logisticsName} {row.trackingNo}</Text>}
                <View className="line">
                    <FormatPrice priceData={row.totalAmount} />
                    <Text onClick={() => { setEditing(row.rootId); setNextPassword(""); }}>修改本单密码</Text>
                    {!member && !!row.toPay && <Text className="action" onClick={() => {
                        saveGrant(grant);
                        Taro.navigateTo({ url: "/pages/order/pay?orderId=" + row.orderId });
                    }}>继续付款</Text>}
                </View>
                {editing === row.rootId && <View>
                    <View className="hint">同一次结算产生的拆单共用新密码</View>
                    <Input password maxlength={64} value={nextPassword} placeholder="新查询密码（6 至 64 位）"
                        onInput={e => setNextPassword(e.detail.value)} />
                    <View className="primary" onClick={() => run("password")}>保存新密码</View>
                </View>}
            </View>)}
            {more && <View className="action" onClick={() => run("orders", true)}>加载更多</View>}
        </View>
    </TigLayout>;
}
