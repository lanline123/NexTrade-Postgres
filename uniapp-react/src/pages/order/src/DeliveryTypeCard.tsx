import { View } from "@tarojs/components";

import type { AddressFilterResult } from "@/types/user/address";
import type { UserPickupListRecord } from "@/types/store/userPicekup";
import { useConfigStore } from "@/store/config";
import { t } from "@/utils/i18n";

import AddressInfo from "./AddressInfo";
import PickupUserCard from "./PickupUserCard";

import "./DeliveryTypeCard.scss";

interface Props {
    guestMode?: boolean;
    getAddressInfo?: AddressFilterResult | any;
    userPickupIfon?: UserPickupListRecord | any;
    hasStoreDelivery?: boolean;
    hasLocalDelivery?: boolean;
    hasPickupDelivery?: boolean;
    /** v-model:delivery-type → deliveryType + onDeliveryTypeChange */
    deliveryType?: number;
    /** 同城配送参与店铺 ID（结算页 cartList[].shopId），选址时透传地址列表判定 isAvailable */
    shopIds?: number[];
    onDeliveryTypeChange?: (val: number) => void;
    onChange?: (val: number) => void;
}

/**
 * 配送方式切换卡片（自旧 pages/order/src/deliveryTypeCard.vue 移植）
 * - 支持商家配送、到店自提、同城配送三种方式切换
 * - 根据配送方式显示对应的收货地址或自提联系人信息
 */
export default function DeliveryTypeCard({
    guestMode = false,
    getAddressInfo = {},
    userPickupIfon = {},
    hasStoreDelivery = false,
    hasLocalDelivery = false,
    hasPickupDelivery = false,
    deliveryType = 1,
    shopIds,
    onDeliveryTypeChange,
    onChange
}: Props) {
    const configDefaultLogisticsName = useConfigStore((s) => s.defaultLogisticsName);

    const menuList = (() => {
        const list: { id: number; name: string }[] = [];
        // 保持与三 tab 全开时一致的固定顺序：商家配送(1) → 到店自提(2) → 同城配送(3)
        if (hasStoreDelivery) {
            list.push({ id: 1, name: t(configDefaultLogisticsName || "商家配送") });
        }
        if (hasPickupDelivery) {
            list.push({ id: 2, name: t("到店自提") });
        }
        if (hasLocalDelivery) {
            list.push({ id: 3, name: t("同城配送") });
        }
        return list;
    })();

    const handleChange = (val: number) => {
        onDeliveryTypeChange?.(val);
        onChange?.(val);
    };

    return (
        <View className="delivery-type-box">
            <View className="checkout-delivery-menu">
                {menuList.map((item) => (
                    <View key={item.id} className={`checkout-delivery-option ${deliveryType === item.id ? "active" : ""}`}
                        onClick={() => handleChange(item.id)}>
                        {item.name}
                    </View>
                ))}
            </View>
            <View className="card-box">
                {deliveryType === 1 || deliveryType === 3 ? (
                    <AddressInfo
                        data={getAddressInfo}
                        url={deliveryType === 3 && shopIds?.length
                            ? `/pages/address/list?deliveryType=3&shopIds=${[...new Set(shopIds)].join(",")}`
                            : "/pages/address/list"}
                    />
                ) : (
                    deliveryType === 2 && !guestMode && <PickupUserCard userPickupIfon={userPickupIfon} />
                )}
            </View>
        </View>
    );
}
