import { useEffect, useState } from "react";
import { Image, Text, View } from "@tarojs/components";
import { RecommendationGrid } from "@/components/recommend";
import EmptyBox from "@/components/empty-box/EmptyBox";
import memberAvatar from "@/components/member-avatar/member.jpg";
import { useThemeStore, nutuiThemeVars } from "@/store/theme";
import { useConfigStore } from "@/store/config";
import { t } from "@/utils/i18n";
import "../member/index.scss";
import "./PersonalPreview.scss";

interface Preview {
    scene: "member" | "cart";
    title: string;
    avatar: string;
    products: Array<{ productId: number; productName: string; picUrl: string; productPrice: string | null }>;
}

const steps = [
    ["daifukuan", "待付款"], ["daifahuo", "待发货"], ["daishouhuo", "待收货"],
    ["daipingjia", "待评价"], ["tuikuan", "退换/售后"]
];

export default function PersonalPreview() {
    const [preview, setPreview] = useState<Preview>();
    const [failed, setFailed] = useState("");
    const theme = useThemeStore(s => s.themeStyle);
    const comments = useConfigStore(s => s.productCommentEnabled);
    useEffect(() => {
        if (window.parent === window) return;
        const receive = (event: MessageEvent) => {
            if (event.source !== window.parent || event.origin !== window.location.origin) return;
            const data = event.data;
            if (data?.type !== "personal-preview" || !Array.isArray(data.products)) return;
            setPreview(data);
        };
        window.addEventListener("message", receive);
        document.documentElement.classList.add("decorate-preview-embed");
        window.parent.postMessage({ type: "personal-ready" }, window.location.origin);
        return () => {
            window.removeEventListener("message", receive);
            document.documentElement.classList.remove("decorate-preview-embed");
        };
    }, []);
    useEffect(() => {
        if (preview) window.parent.postMessage({ type: "personal-rendered", scene: preview.scene }, window.location.origin);
    }, [preview]);
    if (!preview) return null;
    const cart = preview.scene === "cart";
    return <View className="personal-mobile" style={{ ...theme, ...nutuiThemeVars(theme) } as Record<string, string>}>
        {cart ? <EmptyBox variant="cart" /> : <View className="user">
            <View className="personal-identity">
                <Image src={preview.avatar && preview.avatar !== failed ? preview.avatar : memberAvatar}
                    mode="aspectFill" onError={() => setFailed(preview.avatar)} />
                {t("商城会员")}
            </View>
            <View className="user_wrapper">
                <View className="list-group my-order">
                    <View className="member-title acea-row row-between-wrapper">
                        <Text>{t("我的订单")}</Text><Text className="more">{t("全部订单")} ›</Text>
                    </View>
                    <View className="wrap">
                        {steps.map(([icon, label]) => icon === "daipingjia" && comments !== 1 ? null :
                            <View className="li" key={icon}>
                                <Text className={`iconfont-h5 icon-${icon}`} /><View className="txt">{t(label)}</View>
                            </View>)}
                    </View>
                </View>
            </View>
        </View>}
        {preview.products.length > 0 && <RecommendationGrid title={preview.title}
            defaultTitle={cart ? "精选好物" : undefined} commodityList={preview.products} />}
    </View>;
}
