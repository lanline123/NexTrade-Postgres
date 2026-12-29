import { useState, type ReactNode } from "react";
import { Image, Input, Text, View } from "@tarojs/components";
import { t } from "@/utils/i18n";

interface Props {
    contact: string;
    password: string;
    gift: boolean;
    setContact: (value: string) => void;
    setPassword: (value: string) => void;
    children?: ReactNode;
}

const svg = (body: string, box = "0 0 24 24") => "data:image/svg+xml," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" fill="none" stroke="#777b83" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
);
const icons = {
    contact: svg('<circle cx="12" cy="8" r="4"/><path d="M4.5 21v-1a7.5 5.6 0 0 1 15 0v1"/>'),
    password: svg('<rect x="4.5" y="10" width="15" height="11" rx="2.8"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4.2v2.6"/>'),
    visible: svg('<path d="M2 12Q12-3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3.1"/>'),
    hidden: svg('<path d="M3 3l18 18M5 8l-3 4q6 9 14 6m-7-12q7-3 13 6l-3 4M10 10a3 3 0 0 0 4 4"/>'),
    clear: svg('<circle cx="12" cy="12" r="9" stroke="none" fill="#b7b9bd"/><path d="m9 9 6 6m-6 0 6-6" stroke="white"/>')
};

// 小票和锁对应本单的查询凭证。装饰不传递任何必填信息。
const receipt = svg(`<defs>
    <linearGradient id="paper" x2=".25" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#fff3e3"/></linearGradient>
    <linearGradient id="gold" x2=".3" y2="1"><stop stop-color="#ffc461"/><stop offset="1" stop-color="#f47a26"/></linearGradient>
    <linearGradient id="back" x2="1" y2="1"><stop stop-color="#ffd393"/><stop offset="1" stop-color="#ff9962"/></linearGradient>
    </defs><g stroke="none">
    <ellipse cx="63" cy="81" rx="43" ry="5" fill="#f4a164" opacity=".16"/>
    <rect x="22" y="15" width="50" height="61" rx="9" transform="rotate(-14 47 45)" fill="url(#back)"/>
    <g transform="rotate(10 60 44)">
    <rect x="30" y="7" width="55" height="68" rx="9" fill="#ffd7ae"/>
    <rect x="30" y="5" width="54" height="67" rx="9" fill="url(#paper)" stroke="#ffdfbd" stroke-width="1.4"/>
    <path d="M42 20h15M42 32h29M42 42h22M42 52h14" stroke="#f9d2ab" stroke-width="4.8"/>
    <path d="M42 20h15" stroke="#f49850" stroke-width="4.8"/></g>
    <rect x="72" y="41" width="19" height="23" rx="9.5" stroke="#ee963c" stroke-width="6"/>
    <rect x="63" y="51" width="38" height="30" rx="8" fill="url(#gold)"/>
    <path d="M82 64v6" stroke="white" stroke-width="4"/><circle cx="82" cy="63" r="4" fill="white"/>
    <path d="M12 22q0 8 8 9-8 1-8 9-1-8-9-9 8-1 9-9M100 12q0 6 6 7-6 1-6 7-1-6-7-7 6-1 7-7" fill="#ffad50"/>
    <circle cx="17" cy="61" r="3" fill="#ffcc88"/></g>`, "0 0 112 90");

export default function BuyerInfo({ contact, password, gift, setContact, setPassword, children }: Props) {
    const [visible, setVisible] = useState(false);
    const [active, setActive] = useState("");
    const [touched, setTouched] = useState({ contact: false, password: false });
    const errors = {
        contact: contact && !/^(?:\+?\d{7,15}|[^\s@]+@[^\s@]+\.[^\s@]+)$/.test(contact.trim()) ? t("请输入有效的手机号或邮箱") : "",
        password: password && (!password.trim() || Array.from(password).length < 6) ? t("查询密码至少需要 6 位") : ""
    };

    return (
        <View className="checkout-buyer">
            <View className="buyer-header">
                <View className="buyer-heading">{t("购买者信息")}</View>
                <View className="buyer-hint">{gift ? t("用你的联系方式查单，好友自行领取") : t("请记好以下信息，方便付款后查单")}</View>
                <Image className="buyer-art" src={receipt} />
            </View>
            <View className="buyer-fields">
                {(["contact", "password"] as const).map(key => {
                    const secret = key === "password";
                    const value = secret ? password : contact;
                    const label = secret ? t("查询密码") : t("联系方式");
                    const focused = active === key;
                    const error = touched[key] && !focused && errors[key];
                    return <View key={key} className="buyer-entry">
                        <View className={`buyer-row${focused ? " is-focused" : ""}${error ? " is-invalid" : ""}${value || focused ? " has-label" : ""}`}>
                            <Image className="buyer-icon" src={icons[key]} />
                            <View className="buyer-control">
                                <Text className="buyer-label">{label}</Text>
                                <Input className="buyer-input" aria-label={label} value={value} maxlength={secret ? 64 : 128}
                                    password={secret && !visible}
                                    placeholder={secret
                                        ? (focused ? t("6 至 64 位") : t("设置查询密码（6 至 64 位）"))
                                        : (focused ? t("手机号或邮箱") : t("请输入手机号或邮箱"))}
                                    placeholderStyle="color:#92959c" onInput={e => (secret ? setPassword : setContact)(e.detail.value)}
                                    onFocus={() => setActive(key)}
                                    onBlur={() => {
                                        setActive("");
                                        setTouched(prev => ({ ...prev, [key]: true }));
                                    }} />
                            </View>
                            {(secret || !!contact) && <View className="buyer-action" role="button"
                                aria-label={secret ? (visible ? t("隐藏密码") : t("显示密码")) : t("清空联系方式")}
                                onClick={() => secret ? setVisible(v => !v) : setContact("")}>
                                <Image className="buyer-icon" src={secret ? (visible ? icons.visible : icons.hidden) : icons.clear} />
                            </View>}
                        </View>
                        {error && <View className="buyer-error">{error}</View>}
                    </View>;
                })}
                {children}
            </View>
        </View>
    );
}
