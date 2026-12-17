import { Text, View } from "@tarojs/components";

import TigImage from "@/components/tig/tig-image/TigImage";
import { isB2B, isO2o, isOverseas, isPro, redirect } from "@/utils";
import { pickPic, productImage, urlFormat } from "@/utils/format";
import { useFrameVars, type ModuleDataWithFrame } from "@/utils/decorateFrame";
import { useUserStore } from "@/store/user";
import { useConfigStore } from "@/store/config";
import { t } from "@/utils/i18n";

import "./index.scss";

interface ServiceItem {
    picTitle?: string;
    picUrl?: string;
    picThumb?: string;
    picLink?: { link?: string; [key: string]: unknown } | string;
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

    const layoutStyle = data?.layoutStyle || 1;

    const moduleTitle = data?.moduleTitle ? safeT(data.moduleTitle) : t("我的服务");

    const iconStyle = {
        borderRadius: `${data?.iconRadius ?? 0}%`,
        overflow: "hidden"
    };

    // 分销员入口按标题或链接识别（原版口径：装修改名后仍按 /pages/salesman/index 链接过滤/拦截）
    const isSalesmanEntry = (item: ServiceItem) =>
        safeT(item.picTitle) === t("分销员中心") || (item.picLink && /\/pages\/salesman\/index(?:[?#]|$)/.test(urlFormat(item.picLink as any)));

    let serviceList: ServiceItem[] = data?.serviceList || [];
    // 发票管理以装修配置为准：后台删除后不再强制补回，仅在海外版或未开启发票时隐藏（原版口径）
    if (isOverseas() || canInvoice !== 1) {
        serviceList = serviceList.filter((item) => safeT(item.picTitle) !== t("发票管理"));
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
    // 我的买家秀入口（论坛 757744 个人买家秀列表，我方新增）：买家秀功能开启时程式化补入；
    // 装修数据里已配置同名入口时不重复添加。
    // 图标沿发票管理补入项口径留空（pickPic 为空时本组件不渲染图标位）。
    if (buyerShowEnabled === 1 && !serviceList.some((item) => safeT(item.picTitle) === t("我的买家秀"))) {
        serviceList = [
            ...serviceList,
            {
                picTitle: "我的买家秀",
                picUrl: "",
                picLink: "/pages/buyerShow/myList"
            }
        ];
    }

    // 我收到的礼物入口（送礼物订单流，我方新增）：程式化补入我的服务模块；
    // 装修数据里已配置同名入口时不重复添加。图标留空口径同我的买家秀补入项。
    if (!serviceList.some((item) => safeT(item.picTitle) === t("我收到的礼物"))) {
        serviceList = [
            ...serviceList,
            {
                picTitle: "我收到的礼物",
                picUrl: "",
                picLink: "/pages/user/giftReceived"
            }
        ];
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
            redirect({ url: urlFormat(item.picLink as any) });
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
                                {pickPic(item) ? <TigImage src={productImage(item)} /> : null}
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