import { useState } from "react";
import { Image, Input, ScrollView, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { Add, Clock, Close, Coupon, List, Order, Refresh, Service, Star } from "@nutui/icons-react-taro";
import { TigBottomSheet, TIG_POPUP_Z_INDEX } from "../tig-popup/TigPopup";
import { handleLogin } from "@/utils/handleLogin";
import { imageFormat } from "@/utils/format";
import { t } from "@/utils/i18n";
import "./AssistantSheet.scss";

const guide = "/pages/aiGuide/index";
const offers = [
    { label: "精选好券", title: "先领券再下单", path: "/pages/coupon/index", art: "tickets" },
    { label: "限时秒杀", title: "看看今日特惠", path: "/pages/seckill/list", art: "sale" }
];
const questions = [
    ["挑好物", "推荐几件每天都用得上的实用好物"],
    ["选礼物", "预算 200 元，送朋友什么礼物好？"],
    ["比一比", "帮我对比几款适合通勤的耳机"],
    ["查订单", "我最近的订单发货了吗？"]
];
const shortcuts = [
    { label: "商城客服", icon: Service, path: "/pages/im/index?shopId=0" },
    { label: "售后服务", icon: Refresh, path: "/pages/user/afterSale/list" },
    { label: "我的订单", icon: Order, path: "/pages/user/order/list" },
    { label: "我的优惠券", icon: Coupon, path: "/pages/coupon/index?type=2" }
];

interface Props {
    visible: boolean;
    avatar: string;
    onAvatarError: () => void;
    onClose: () => void;
}

export default function AssistantSheet({ visible, avatar, onAvatarError, onClose }: Props) {
    const [draft, setDraft] = useState("");
    const [more, setMore] = useState(false);
    const close = () => {
        setMore(false);
        onClose();
    };
    const visit = (url: string, login = false) => {
        if (login && !Taro.getStorageSync("token")) {
            close();
            return handleLogin();
        }
        void Taro.navigateTo({
            url,
            success: () => {
                if (url.startsWith(guide + "?q=")) setDraft("");
                close();
            },
            fail: () => Taro.showToast({ title: t("页面打开失败，请重试"), icon: "none" })
        });
    };
    const ask = (question: string) => {
        if (question.trim()) visit(guide + "?q=" + encodeURIComponent(question.trim()));
    };

    return (
        <TigBottomSheet visible={visible} onClose={close} closeable={false} round={false}
            zIndex={TIG_POPUP_Z_INDEX.base} overlayStyle={{ backgroundColor: "rgba(25,19,33,.32)" }}
            style={{ borderRadius: "16px 16px 0 0", maxHeight: "92vh", overflow: "hidden" }}>
            <View className="nt-assist">
                <View className="nt-assist__bar">
                    <View role="button" aria-label={t("继续最近的导购对话")} onClick={() => visit(guide)}><List size={23} /></View>
                    <View role="button" aria-label={t("关闭")} onClick={close}><Close size={21} /></View>
                </View>
                <ScrollView className="nt-assist__body" scrollY>
                    <View className="nt-assist__inner">
                        <View className="nt-assist__hello">
                            <View className="nt-assist__avatar">
                                {avatar ? <Image src={imageFormat(avatar)} mode="aspectFill" onError={onAvatarError} /> : <View className="nt-nav-avatar" />}
                            </View>
                            <Text>{t("想买点什么？我帮你挑！")}</Text>
                        </View>
                        <View className="nt-assist__offers">
                            {offers.map(({ label, title, path, art }) => (
                                <View key={path} className={`nt-assist__offer nt-assist__offer--${art}`} role="button" onClick={() => visit(path)}>
                                    <Text>{t(label)}</Text>
                                    <Text className="nt-assist__title">{t(title)}</Text>
                                    <View className="nt-assist__art" aria-hidden="true">
                                        <View><Text>{art === "tickets" ? "¥" : "⚡︎"}</Text></View>
                                        <View><Text>{art === "tickets" ? "%" : "SALE"}</Text></View>
                                    </View>
                                    <Text className="nt-assist__go">{t("去看看")} →</Text>
                                </View>
                            ))}
                        </View>
                        <Text className="nt-assist__hint">{t("可以这样问我哦～")}</Text>
                        {questions.map(([label, question]) => (
                            <View className="nt-assist__prompt" key={label} role="button" onClick={() => ask(t(question))}>
                                <Text>{t(label)}</Text>
                                <Text className="nt-assist__question">{t(question)}</Text>
                            </View>
                        ))}
                    </View>
                </ScrollView>
                <View className="nt-assist__footer">
                    <ScrollView scrollX className="nt-assist__shortcuts">
                        {shortcuts.map(({ label, icon: Icon, path }) => (
                            <View key={path} role="button" onClick={() => visit(path, true)}><Icon size={16} />{t(label)}</View>
                        ))}
                    </ScrollView>
                    <View className="nt-assist__compose">
                        <Input value={draft} placeholder={t("想找什么，告诉我吧")} maxlength={500} confirmType="send"
                            onInput={e => setDraft(e.detail.value)} onConfirm={e => ask(e.detail.value)} />
                        {draft.trim() ? (
                            <View role="button" className="nt-assist__send" onClick={() => ask(draft)}>{t("发送")}</View>
                        ) : (
                            <View role="button" aria-label={t("更多服务")} onClick={() => setMore(!more)}>{more ? <Close size={20} /> : <Add size={22} />}</View>
                        )}
                    </View>
                    {more && <View className="nt-assist__extra">
                        <View onClick={() => visit("/pages/user/collectProduct/index", true)}><Star size={19} />{t("我的收藏")}</View>
                        <View onClick={() => visit("/pages/user/historyProduct/index", true)}><Clock size={19} />{t("浏览足迹")}</View>
                    </View>}
                    <View className="nt-assist__note">{t("内容由 AI 生成")}</View>
                </View>
            </View>
        </TigBottomSheet>
    );
}
