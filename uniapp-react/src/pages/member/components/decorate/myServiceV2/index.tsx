import { Image, Text, View } from "@tarojs/components";

import TigImage from "@/components/tig/tig-image/TigImage";
import { isB2B, isO2o, isOverseas, isPro, redirect } from "@/utils";
import { pickPic, productImage } from "@/utils/format";
import { useFrameVars, type ModuleDataWithFrame } from "@/utils/decorateFrame";
import { useUserStore } from "@/store/user";
import { useConfigStore } from "@/store/config";
import { t } from "@/utils/i18n";
import { memberLinkUrl } from "@/pages/member/decorateConfig";

import { memberServices, serviceMatches, serviceVisible, type MemberService as ServiceItem } from "../../../../../../../shared/memberServices";
import "./index.scss";

function serviceGlyph(item: ServiceItem) {
    const path = serviceMatches(item, "我收到的礼物", "/pages/user/giftReceived")
        ? "M3 8h18v4H3z M5 12v9h14v-9 M12 8v13 M12 8C2 8 6-3 12 8C18-3 22 8 12 8"
        : serviceMatches(item, "我的买家秀", "/pages/buyerShow/myList")
            ? "M3 7h5l2-3h4l2 3h5v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0"
            : "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z";
    return "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#3475db" stroke-width="1.7" stroke-linejoin="round"><path d="${path}"/></svg>`);
}

interface MyServiceData extends ModuleDataWithFrame {
    moduleTitle?: string;
    layoutStyle?: number;
    iconRadius?: number;
    serviceList?: ServiceItem[];
}

const safeT = (val: unknown, fallback = "") => {
    if (typeof val === "string") {
        const key = val.trim();
        if (!key) return fallback;
        return t(key);
    }
    return fallback;
};

/** 我的服务（layoutStyle + serviceList）（自旧 pages/member/components/decorate/myServiceV2/index.vue 移植） */
export default function MyServiceV2({ data = {} }: { data: MyServiceData }) {
    const userInfo = useUserStore((s) => s.userInfo) || {};
    const canInvoice = useConfigStore((s) => s.canInvoice);
    const closeAuth = useConfigStore((s) => s.closeAuth);
    const buyerShowEnabled = useConfigStore((s) => s.buyerShowEnabled);

    const layoutStyle = Number(data?.layoutStyle) === 2 ? 2 : 1;
    const rawIconRadius = data?.iconRadius as unknown;
    const iconRadius = rawIconRadius !== undefined && rawIconRadius !== null && rawIconRadius !== "" && Number.isFinite(Number(rawIconRadius))
        ? Number(rawIconRadius)
        : 0;

    const moduleTitle = data?.moduleTitle ? safeT(data.moduleTitle) : t("我的服务");

    const iconStyle = {
        borderRadius: `${iconRadius}%`,
        overflow: "hidden"
    };

    // 分销员入口按标题或链接识别（原版口径：装修改名后仍按 /pages/salesman/index 链接过滤/拦截）
    const isSalesmanEntry = (item: ServiceItem) =>
        serviceMatches(item, "分销员中心", "/pages/salesman/index") || (item.picLink && /\/pages\/salesman\/index(?:[?#]|$)/.test(memberLinkUrl(item.picLink)));

    let serviceList = memberServices(data.serviceList).filter(serviceVisible);
    if (buyerShowEnabled !== 1) {
        serviceList = serviceList.filter(item => !serviceMatches(item, "我的买家秀", "/pages/buyerShow/myList"));
    }
    if (isOverseas() || canInvoice !== 1) {
        serviceList = serviceList.filter((item) => !serviceMatches(item, "发票管理", "/pages/user/invoiceManagement/index"));
    }
    if (!isPro() || Object.keys(userInfo).length === 0 || !userInfo.salesman) {
        serviceList = serviceList.filter((item) => !isSalesmanEntry(item));
    }
    if (!isB2B() || closeAuth === 0) {
        serviceList = serviceList.filter((item) => safeT(item.picTitle) !== t("实名认证"));
    }
    if (!isO2o()) {
        serviceList = serviceList.filter((item) => safeT(item.picTitle) !== t("联系人管理"));
    }
    const cssVars = useFrameVars(data, {
        backgroundColor: "#ffffff",
        boxRadius: 10,
        innerPadding: 15,
        boxPadding: 10,
        boxPaddingTop: 10,
        boxPaddingBottom: 0
    });

    const handleClick = (item: ServiceItem) => {
        if (isSalesmanEntry(item) && (!isPro() || !userInfo.salesman)) return;
        if (item.picLink) {
            const url = memberLinkUrl(item.picLink);
            if (url) redirect({ url });
        }
    };

    if (serviceList.length === 0) return null;

    return (
        <View className="dec-my-service" style={cssVars}>
            <View className="dec-my-service__container">
                <View className="dec-my-service__title">{moduleTitle}</View>
                <View className={`dec-my-service__list${layoutStyle == 2 ? " is-grid" : ""}${layoutStyle == 1 ? " is-column" : ""}`}>
                    {serviceList.map((item, index) => (
                        <View className="dec-my-service__item" key={index} onClick={() => handleClick(item)}>
                            <View className="dec-my-service__icon" style={iconStyle}>
                                {pickPic(item) ? <TigImage src={productImage(item)} /> : (
                                    <Image src={serviceGlyph(item)} mode="aspectFit" style={{ width: "100%", height: "100%" }} />
                                )}
                            </View>
                            <View className="dec-my-service__label">
                                <Text>{safeT(item.picTitle)}</Text>
                                {layoutStyle == 1 ? <View className="dec-my-service__arrow iconfont icon-xiangyou" /> : null}
                            </View>
                        </View>
                    ))}
                </View>
            </View>
        </View>
    );
}
