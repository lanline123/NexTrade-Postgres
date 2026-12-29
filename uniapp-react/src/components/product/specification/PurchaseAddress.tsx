import { useEffect, useState } from "react";
import { Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { getAddressData, getAddressList } from "@/api/user/address";
import { useRegionStore } from "@/store/region";
import { useUserStore } from "@/store/user";
import { t } from "@/utils/i18n";

export default function PurchaseAddress({ delivery, shopId }: { delivery: number; shopId: number }) {
    const token = useUserStore(state => state.token);
    const id = useRegionStore(state => state.currentSelectedAddressId);
    const name = useRegionStore(state => state.currentSelectedName);
    const [address, setAddress] = useState("");
    useEffect(() => {
        let active = true;
        setAddress("");
        if (!token) return;
        const load = async () => {
            const loadAddress = async () => {
                if (id) return getAddressData({ id });
                const { records } = await getAddressList({ page: 1, size: 5 });
                const { latitude, longitude } = useRegionStore.getState().currentLocationInfo || {};
                return (latitude && longitude && records.find(row => Number(row.latitude) === Number(latitude) && Number(row.longitude) === Number(longitude)))
                    || records.find(row => row.address === name) || records[0];
            };
            const row = await loadAddress();
            if (!active || !row) return;
            setAddress([row.regionNames?.join(""), row.address].filter(Boolean).join(" "));
        };
        void load().catch(() => {});
        return () => { active = false; };
    }, [token, id, name]);

    const pickup = delivery === 2;
    const choose = () => {
        if (pickup || !token) return;
        const local = delivery === 3 && shopId > 0 ? `&deliveryType=3&shopIds=${shopId}` : "";
        Taro.navigateTo({ url: "/pages/address/list?from=checkout" + local });
    };
    return (
        <View className="purchase-notice purchase-address" onClick={choose}>
            <View className="purchase-pin" />
            <Text className="purchase-location">{pickup ? t("在结算页选择自提门店") : token ? address || name || t("选择收货地址") : t("在结算页填写收货地址")}</Text>
            {!pickup && token && <View className="purchase-arrow" />}
        </View>
    );
}
