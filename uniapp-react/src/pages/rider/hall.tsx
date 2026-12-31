import { convertInlineRpx } from "@/utils/inlineRpxH5";
import { useRef, useState } from "react";
import { Text, View } from "@tarojs/components";
import Taro, { useDidShow, usePullDownRefresh } from "@tarojs/taro";

import { riderGrab, riderGrabList, type DeliveryOrderRow } from "@/api/rider/rider";
import { t } from "@/utils/i18n";
import FormatPrice from "@/components/format-price/FormatPrice";

import { currentCoords, fmtTime } from "./location";

import "./hall.scss";

/**
 * 抢单大厅（我方新增）：仅显示本人所属店铺、同类型的待抢派送单
 * （作用域在后端按人员绑定强制过滤）；下线状态后端不下发可抢标记并拒绝抢单。
 */
export default function RiderHall() {
    const [rows, setRows] = useState<DeliveryOrderRow[]>([]);
    const [canTake, setCanTake] = useState(true);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [grabbing, setGrabbing] = useState(0);
    const [page, setPage] = useState(1);
    const [total, setTotal] = useState(0);
    const requestId = useRef(0);
    const size = 20;

    const load = async (target = 1) => {
        const id = ++requestId.current;
        setLoading(true);
        setError("");
        try {
            const res = await riderGrabList({ page: target, size });
            if (requestId.current !== id) return;
            const last = Math.max(1, Math.ceil(res.total / size));
            if (target > last) {
                await load(last);
                return;
            }
            setPage(target);
            setTotal(res.total);
            setRows(res.records || []);
            setCanTake(res.canTakeOrders !== false);
        } catch (e) {
            if (id !== requestId.current) return;
            setRows([]);
            setError(e instanceof Error ? e.message : t("加载失败"));
        } finally {
            if (requestId.current === id) setLoading(false);
        }
    };

    useDidShow(() => {
        void load();
    });
    usePullDownRefresh(() => {
        void load().finally(() => Taro.stopPullDownRefresh());
    });

    const grab = async (row: DeliveryOrderRow) => {
        if (grabbing || loading || !canTake) return;
        setGrabbing(row.deliveryOrderId);
        try {
            const coords = await currentCoords();
            await riderGrab({ deliveryOrderId: row.deliveryOrderId, ...coords });
            Taro.showToast({ title: t("抢单成功"), icon: "success" });
            Taro.navigateTo({ url: `/pages/rider/detail?id=${row.deliveryOrderId}` });
        } catch (e: any) {
            Taro.showToast({ title: e?.message || t("抢单失败"), icon: "none" });
            void load();
        } finally {
            setGrabbing(0);
        }
    };

    return (
        <View className="rider-page rider-grab">
            <View className="rider-row grab-toolbar">
                <Text className="rider-title">{t("抢单大厅")}{!error && !loading && canTake ? " · " + total : ""}</Text>
                <Text className="grab-link" onClick={() => !loading && !grabbing && void load()}>{loading ? t("加载中") : t("刷新")}</Text>
            </View>
            {!error && !loading && !canTake && (
                <View className="rider-card" style={{ borderColor: "#f0c1c1" }}>
                    <Text style={{ color: "#e93d3d", fontSize: convertInlineRpx("27rpx") }}>{t("当前已下线，上线后才能抢单")}</Text>
                </View>
            )}
            {error && <View className="rider-empty">{error}<View className="grab-link" onClick={() => void load()}>{t("重试")}</View></View>}
            {!loading && canTake && !error && rows.length === 0 && <View className="rider-empty">{t("暂无待抢订单")}</View>}
            {!loading && rows.map((row) => (
                <View key={row.deliveryOrderId} className="rider-card">
                    <View className="rider-row">
                        <Text className="rider-tag">{row.type === 2 ? t("上门服务") : t("同城配送")}</Text>
                        <Text className="rider-amount"><FormatPrice base showText={false} priceData={Number(row.orderAmount || 0)} /></Text>
                    </View>
                    <View className="rider-sub">{row.deliveryOrderSn} · {fmtTime(row.createTime)}</View>
                    <View style={{ marginTop: convertInlineRpx("18rpx") }}>
                        <View className="rider-addr-label">{row.type === 2 ? t("出发（店铺）") : t("取货（店铺）")}</View>
                        <View className="rider-addr">{(row.pickupRegionNames || "") + (row.pickupAddress || "")}</View>
                    </View>
                    <View style={{ marginTop: convertInlineRpx("14rpx") }}>
                        <View className="rider-addr-label">{row.type === 2 ? t("服务地址") : t("送货地址")}</View>
                        <View className="rider-addr">{(row.regionNames || "") + (row.address || "")}</View>
                        <View className="rider-sub">
                            {row.consignee} · {row.mobile}
                            {row.serviceTime ? ` · ${t("预约")} ${fmtTime(row.serviceTime)}` : ""}
                        </View>
                        {row.items?.map((item, index) => <View className="rider-sub" key={index}>{item.name} × {item.quantity}</View>)}
                        {row.buyerNote ? <View className="rider-sub">{t("备注")}：{row.buyerNote}</View> : null}
                    </View>
                    <View
                        className={canTake ? "rider-btn" : "rider-btn rider-btn--plain"}
                        style={{ marginTop: convertInlineRpx("20rpx") }}
                        onClick={() => canTake && void grab(row)}
                    >
                        {grabbing === row.deliveryOrderId ? t("抢单中…") : t("抢单")}
                    </View>
                </View>
            ))}
            {!loading && !error && total > size && (
                <View className="rider-row grab-pages">
                    <Text className="grab-link" onClick={() => page > 1 && !grabbing && void load(page - 1)}>{page > 1 ? t("上一页") : ""}</Text>
                    <Text>{page} / {Math.ceil(total / size)}</Text>
                    <Text className="grab-link" onClick={() => page * size < total && !grabbing && void load(page + 1)}>{page * size < total ? t("下一页") : ""}</Text>
                </View>
            )}
        </View>
    );
}
