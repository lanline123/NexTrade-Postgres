import { View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import type { AddressFilterResult } from "@/types/user/address";
import { isOverseas } from "@/utils";
import { t } from "@/utils/i18n";

import "./AddressInfo.scss";

interface Props {
    url?: string;
    data?: AddressFilterResult | any;
}

/**
 * 收货地址信息展示组件（自旧 pages/order/src/addressInfo.vue 移植，样式对齐海外版）
 * - 显示收货人姓名、手机号、详细地址
 * - 海外版展示 formattedAddress / 国际手机号格式，并支持无效地址标记
 * - 点击跳转地址列表选择或添加地址
 */
export default function AddressInfo({ data = {}, url = "/pages/address/list" }: Props) {
    const isOverseasMode = isOverseas();

    const displayMobile = (() => {
        if (isOverseasMode) return data.internationalMobile || `+${data.mobileAreaCode || ""}${data.mobile || ""}`;
        return data.mobile;
    })();

    const region = isOverseasMode && (data.formattedAddress || data.fullAddress) ? "" : data.regionName;
    const detail = isOverseasMode ? data.formattedAddress || data.fullAddress || data.address : data.address;

    return (
        <View className="checkout-address" onClick={() => Taro.navigateTo({
            url: `${url}${url.includes("?") ? "&" : "?"}from=checkout&selectedAddressId=${Number(data.addressId) || 0}`
        })}>
            <View className="checkout-address-body">
                {data.addressId || detail || region ? (
                    <>
                        <View className="checkout-region">
                            {region}
                            {Number(data.isDefault) === 1 && <View className="checkout-default">{t("默认")}</View>}
                            {!!data.isInvalid && <View className="checkout-invalid">{t("无效地址")}</View>}
                        </View>
                        {detail && <View className="checkout-street">{detail}</View>}
                        <View className="checkout-contact">{data.consignee} {displayMobile}</View>
                    </>
                ) : <View className="checkout-street">{t("请选择收货地址")}</View>}
            </View>
            <View className="iconfont-h5 icon-fanhui" />
        </View>
    );
}
