import { useEffect, useRef, useState} from "react";
import { ScrollView, Text, View} from "@tarojs/components";

import TigImage from "@/components/tig/tig-image/TigImage";
import FormatPrice from "@/components/format-price/FormatPrice";
import TigPopup from "@/components/tig/tig-popup/TigPopup";
import { getAiOrders } from "@/api/im/im";
import type { AiCardOrder} from "@/types/im/aiKefu";
import { ORDER_TABS} from "@/utils/aiChat";
import { t} from "@/utils/i18n";

import "./OrderPicker.scss";

/**
* 聊天页「选择订单」底部弹层：
* 只列当前买家最近 10 笔订单，按状态页签筛选，点击发送订单卡。
*/
export default function OrderPicker({
        show,
        shopId,
        status,
        onUpdateShow,
        onSend
    }: {
        show: boolean;
        shopId: number;
        status?: number;
        onUpdateShow: (show: boolean) => void;
        onSend: (order: AiCardOrder) => void;
    }) {
    const [current, setCurrent] = useState<number | undefined>(undefined);
    const [orders, setOrders] = useState<AiCardOrder[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(false);
    const sequenceRef = useRef(0);

    const load = async (tabValue: number | undefined) => {
        const request = ++sequenceRef.current;
        setLoading(true);
        setError(false);
        setOrders([]);
        try {
            const result = await getAiOrders({ shopId, orderStatus: tabValue});
            if (request === sequenceRef.current) setOrders(Array.isArray(result)? result: []);
        } catch {
            if (request === sequenceRef.current) setError(true);
        } finally {
            if (request === sequenceRef.current) setLoading(false);
        }
    };
    const switchTab = (value?: number) => {
        if (value === current &&!error) return;
        setCurrent(value);
        void load(value);
    };
    useEffect(() => {
            if (!show) return;
            const initial = ORDER_TABS.some((tab) => tab.value === status)? status: undefined;
            setCurrent(initial);
            void load(initial);
            // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [show]);

    return (
        <TigPopup show={show} position="bottom" showClose={false} round={20} onUpdateShow={onUpdateShow}>
            <View className="order-picker">
                <View className="op-head">
                    <Text className="op-title">{t("选择订单")}</Text>
                    <Text className="op-close" onClick={() => onUpdateShow(false)}>
                        ×
                    </Text>
                </View>
                <View className="op-tabs">
                    {ORDER_TABS.map((tab) => (
                                <View className={`op-tab${tab.value === current? " on": ""}`} key={tab.label} onClick={() => switchTab(tab.value)}>
                                    {t(tab.label)}
                                </View>
                            ))}
                </View>
                <ScrollView scrollY className="op-list">
                    {orders.map((order) => (
                                <View className="op-row" key={order.orderId}>
                                    <TigImage className="op-img" mode="aspectFit" src={order.picUrl || ""} />
                                    <View className="op-info">
                                        <View className="op-top">
                                            <Text>
                                                {t("订单号")} {order.orderSn}
                                            </Text>
                                            <Text className="op-status">{order.orderStatusName}</Text>
                                        </View>
                                        <View className="op-name">{order.productName}</View>
                                        <View className="op-sum">
                                            {t("共")} {order.productNum} {t("件")}
                                            <Text className="op-sum-amount">
                                                {t("订单金额")} <FormatPrice base showText={false} priceData={Number(order.totalAmount || 0)} />
                                            </Text>
                                        </View>
                                    </View>
                                    <View className="op-send" onClick={() => onSend(order)}>
                                        {t("发送")}
                                    </View>
                                </View>
                            ))}
                    {loading? (
                            <View className="op-empty">{t("加载中...")}</View>
                        ): (
                            orders.length === 0 && <View className="op-empty">{error? t("订单加载失败，请重试"): t("暂无相关订单")}</View>
                        )}
                    {error &&!loading && (
                            <View className="op-retry" onClick={() => void load(current)}>
                                {t("重新加载")}
                            </View>
                        )}
                    {!loading &&!error && orders.length > 0 && <View className="op-foot">{t("仅显示您在本店最近 10 笔订单")}</View>}
                </ScrollView>
            </View>
        </TigPopup>
    );
}
