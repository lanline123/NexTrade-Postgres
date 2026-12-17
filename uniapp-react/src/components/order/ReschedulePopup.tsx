import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { ScrollView, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import TigPopup from "@/components/tig/tig-popup/TigPopup";

import {
    getPickupRescheduleTimes,
    getReservationRescheduleTimes,
    reschedulePickup,
    rescheduleReservation
} from "@/api/user/order";
import { t } from "@/utils/i18n";
import { convertInlineRpx } from "@/utils/inlineRpxH5";

import "./ReschedulePopup.scss";

export type RescheduleKind = "reservation" | "pickup";

export interface ReschedulePopupRef {
    /** 打开弹层：kind=reservation 预约改约 / pickup 自提改约 */
    open: (orderId: number, kind: RescheduleKind) => void;
}

interface Props {
    /** 改约成功后回调（刷新订单详情） */
    onSuccess?: () => void;
}

interface SlotOption {
    key: string;
    date: string;
    startTime: string;
    endTime: string;
    /** 预约时段ID（自提为空） */
    productReservationTimeId?: number;
    enable: boolean;
    isCurrent: boolean;
    /** 余量文案（预约） */
    stockText?: string;
}

interface DateOption {
    date: string;
    slots: SlotOption[];
}

/**
 * 预约/自提改约弹层（原版有·v5.8.67；v6 为双弹层，我方合一组件双模式）
 * - 预约：可选时段走订单级 rescheduleTimes（余量/当前时段服务端标记）
 * - 自提：可选时间走 orderPickup/rescheduleTimes（买家端只下发可选档）
 * - 先发后到的旧订单响应不覆盖新订单；提交中不能关闭或切换订单
 *   （对齐 v6 弹层测试口径）
 */
const ReschedulePopup = forwardRef<ReschedulePopupRef, Props>(function ReschedulePopup({ onSuccess }, ref) {
    const [show, setShow] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [loading, setLoading] = useState(false);
    const [kind, setKind] = useState<RescheduleKind>("reservation");
    const [currentText, setCurrentText] = useState("");
    const [dates, setDates] = useState<DateOption[]>([]);
    const [activeDate, setActiveDate] = useState("");
    const [selected, setSelected] = useState<SlotOption | null>(null);
    const orderIdRef = useRef(0);
    const seqRef = useRef(0);
    const submittingRef = useRef(false);

    const showError = (error: any) => {
        Taro.showToast({ title: error?.message || t("操作失败"), icon: "none" });
    };

    const open = async (orderId: number, nextKind: RescheduleKind) => {
        if (submittingRef.current) return;
        const seq = ++seqRef.current;
        orderIdRef.current = orderId;
        setKind(nextKind);
        setSelected(null);
        setDates([]);
        setActiveDate("");
        setCurrentText("");
        setShow(true);
        setLoading(true);
        try {
            let nextDates: DateOption[] = [];
            let nextCurrent = "";
            if (nextKind === "reservation") {
                const result = await getReservationRescheduleTimes(orderId);
                nextCurrent = `${result.currentDate} ${result.currentStartTime}-${result.currentEndTime}`;
                nextDates = (result.dateStockList || []).map((day) => ({
                    date: day.stockDate,
                    slots: (day.timeSlotStockList || []).map((slot) => ({
                        key: `${day.stockDate}-${slot.productReservationTimeId}`,
                        date: day.stockDate,
                        startTime: slot.startTime,
                        endTime: slot.endTime,
                        productReservationTimeId: slot.productReservationTimeId,
                        enable: !!slot.enable && !slot.isCurrent,
                        isCurrent: !!slot.isCurrent,
                        stockText: slot.isCurrent ? t("当前时段") : `${t("剩余")} ${slot.availableStock}`
                    }))
                }));
            } else {
                const result = await getPickupRescheduleTimes(orderId);
                nextCurrent = [result.shopName, result.expectPickupTime].filter(Boolean).join(" ");
                nextDates = (result.dateList || []).map((day) => ({
                    date: day.date,
                    slots: (day.timeList || []).map((slot) => {
                        const isCurrent =
                            day.date === result.currentDate &&
                            slot.startTime === result.currentStartTime &&
                            slot.endTime === result.currentEndTime;
                        return {
                            key: `${day.date}-${slot.startTime}-${slot.endTime}`,
                            date: day.date,
                            startTime: slot.startTime,
                            endTime: slot.endTime,
                            enable: !!slot.enable && !isCurrent,
                            isCurrent,
                            stockText: isCurrent ? t("当前时段") : undefined
                        };
                    })
                }));
            }
            // 先发后到的旧响应不覆盖新订单
            if (seq !== seqRef.current) return;
            setCurrentText(nextCurrent);
            setDates(nextDates);
            const firstWithSlot = nextDates.find((day) => day.slots.some((slot) => slot.enable));
            setActiveDate(firstWithSlot?.date || nextDates[0]?.date || "");
        } catch (error: any) {
            if (seq === seqRef.current) {
                showError(error);
                setShow(false);
            }
        } finally {
            if (seq === seqRef.current) setLoading(false);
        }
    };

    useImperativeHandle(ref, () => ({ open }));

    const submit = async () => {
        if (!selected || submittingRef.current) return;
        const orderId = orderIdRef.current;
        const slot = selected;
        submittingRef.current = true;
        setSubmitting(true);
        try {
            if (kind === "reservation") {
                await rescheduleReservation({
                    orderId,
                    reservationDate: slot.date,
                    productReservationTimeId: Number(slot.productReservationTimeId || 0)
                });
            } else {
                await reschedulePickup({
                    orderId,
                    pickupDate: slot.date,
                    startTime: slot.startTime,
                    endTime: slot.endTime
                });
            }
            Taro.showToast({ title: t("改约成功"), icon: "none" });
            setShow(false);
            onSuccess?.();
        } catch (error: any) {
            showError(error);
        } finally {
            submittingRef.current = false;
            setSubmitting(false);
        }
    };

    const activeSlots = dates.find((day) => day.date === activeDate)?.slots || [];

    return (
        <TigPopup
            visible={show}
            position="bottom"
            round
            closeable={false}
            onClose={() => {
                if (!submittingRef.current) setShow(false);
            }}
            style={{ backgroundColor: "#fff", borderRadius: convertInlineRpx("12rpx 12rpx 0 0") }}
        >
            <View className="reschedule-popup">
                <View className="order-cancel-order-reason-popup-popup-title">{kind === "reservation" ? t("修改预约时间") : t("修改自提时间")}</View>
                {currentText ? (
                    <View className="reschedule-current-text">
                        {t("当前时间")}：{currentText}
                    </View>
                ) : null}
                {loading ? (
                    <View className="order-reschedule-popup-empty-text">{t("加载中")}</View>
                ) : dates.length === 0 ? (
                    <View className="order-reschedule-popup-empty-text">{t("暂无可改约时段")}</View>
                ) : (
                    <>
                        <ScrollView scrollX className="reschedule-date-row">
                            {dates.map((day) => (
                                <View
                                    key={day.date}
                                    className={`reschedule-date-item${day.date === activeDate ? " reschedule-date-item--active" : ""}`}
                                    onClick={() => {
                                        setActiveDate(day.date);
                                        setSelected(null);
                                    }}
                                >
                                    <Text>{day.date.slice(5)}</Text>
                                </View>
                            ))}
                        </ScrollView>
                        <View className="reschedule-slot-grid">
                            {activeSlots.map((slot) => (
                                <View
                                    key={slot.key}
                                    className={`reschedule-slot-item${selected?.key === slot.key ? " reschedule-slot-item--selected" : ""}${
                                        !slot.enable ? " reschedule-slot-item--disabled" : ""
                                    }`}
                                    onClick={() => {
                                        if (slot.enable) setSelected(slot);
                                    }}
                                >
                                    <Text className="reschedule-slot-time">
                                        {slot.startTime}-{slot.endTime}
                                    </Text>
                                    {slot.stockText ? <Text className="reschedule-slot-stock">{slot.stockText}</Text> : null}
                                </View>
                            ))}
                        </View>
                    </>
                )}
                <View className="order-popup-actions">
                    <View
                        className="order-cancel-order-reason-popup-action-button order-popup-secondary"
                        onClick={() => {
                            if (!submittingRef.current) setShow(false);
                        }}
                    >
                        {t("取消")}
                    </View>
                    <View
                        className={`order-cancel-order-reason-popup-action-button order-popup-primary${!selected || submitting ? " order-popup-action-button--disabled" : ""}`}
                        onClick={() => void submit()}
                    >
                        {t("确定")}
                    </View>
                </View>
            </View>
        </TigPopup>
    );
});

export default ReschedulePopup;
