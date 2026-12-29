import { View } from "@tarojs/components";

import TigImage from "@/components/tig/tig-image/TigImage";
import { isB2B, isO2o, isPro, redirect, staticResource } from "@/utils";
import { useUserStore } from "@/store/user";
import { useConfigStore } from "@/store/config";
import { t } from "@/utils/i18n";
import { memberLinkUrl } from "@/pages/member/decorateConfig";

import { memberServices, serviceVisible, serviceMatches, type MemberService as ServiceItem } from "../../../../../../../shared/memberServices";
import ServiceGlyph from "../ServiceGlyph";
import "./index.scss";

/** 历史菜单兜底（menus）（自旧 pages/member/components/decorate/myService/index.vue 移植） */
export default function MyService({ data = [], menuType = 1 }: { data: ServiceItem[]; menuType?: number | string }) {
    const userInfo = useUserStore((s) => s.userInfo) || {};
    const closeAuth = useConfigStore((s) => s.closeAuth);
    const canInvoice = useConfigStore((s) => s.canInvoice);

    let list = memberServices(data, [], { legacy: true }).filter(serviceVisible);
    if (canInvoice !== 1) {
        list = list.filter((item) => !serviceMatches(item, "发票管理", "/pages/user/invoiceManagement/index"));
    }
    if (!isPro() || Object.keys(userInfo).length === 0 || !userInfo.salesman) {
        list = list.filter((item) => !serviceMatches(item, "分销员中心", "/pages/salesman/index"));
    }
    if (!isB2B() || closeAuth === 0) {
        list = list.filter((item) => item.picTitle !== "实名认证");
    }
    if (!isO2o()) {
        list = list.filter((item) => item.picTitle !== "联系人管理");
    }

    const handleClick = (item: ServiceItem) => {
        const url = memberLinkUrl(item.picLink);
        if (url) redirect({ url });
    };

    if (!list.length) return null;

    return (
        <View className="service-box">
            <View className="service-title">{t("我的服务")}</View>
            <View className="service-content">
                <View className={`service-list${menuType == 2 ? " grid" : ""}${menuType == 1 ? " column" : ""}`}>
                    {list.map((item, index) => (
                        <View className="service-item" key={index} onClick={() => handleClick(item)}>
                            <View className="service-icon">
                                {item.picUrl || item.picThumb ? (
                                    <TigImage src={staticResource(item.picUrl || item.picThumb || "")} />
                                ) : <ServiceGlyph item={item} />}
                            </View>
                            <View className="service-label">
                                {t(item.picTitle ?? "")}
                                {menuType === 1 ? <View className="service-arrow iconfont-h5 icon-youjiantou" /> : null}
                            </View>
                        </View>
                    ))}
                </View>
            </View>
        </View>
    );
}
