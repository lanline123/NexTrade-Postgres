import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { Navigator, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";

import EmptyBox from "@/components/empty-box/EmptyBox";
import FormatPrice from "@/components/format-price/FormatPrice";
import TigButton2 from "@/components/tig/tig-button2/TigButton2";
import TigImage from "@/components/tig/tig-image/TigImage";
import { getOrderList } from "@/api/user/order";
import type { OrderListFilterResult, OrderListInvoiceData } from "@/types/user/order";
import useList from "@/hooks/useList";
import { useConfigStore } from "@/store/config";
import { pickPic } from "@/utils/format";
import { t } from "@/utils/i18n";
import { usePageGuards } from "@/utils/pageMixin";

import "./invoiceList.scss";

export interface InvoiceListRef {
    getPage: () => number;
    getTotal: () => number;
    getSize: () => number;
    loadMore: () => void;
}

/** 旧 defineExpose({ __getOrderList, filterParams, total }) → 命令式句柄 */
const InvoiceList = forwardRef<InvoiceListRef>(function InvoiceList(_props, ref) {
    usePageGuards();

    const canInvoice = useConfigStore((s) => s.canInvoice);

    const paramsRef = useRef<any>({
        page: 1,
        size: 10,
        orderStatus: 5
    });

    const { data: invoiceList, getList, total, isLoading } = useList<OrderListFilterResult>(getOrderList as any, {
        params: paramsRef.current,
        path: {
            dataKey: "records"
        },
        immediate: true
    });

    const totalRef = useRef(total);
    totalRef.current = total;

    useImperativeHandle(
        ref,
        () => ({
            getPage: () => paramsRef.current.page,
            getTotal: () => totalRef.current,
            getSize: () => paramsRef.current.size,
            loadMore: () => {
                paramsRef.current.page++;
                void getList();
            }
        }),
        [getList]
    );

    const formatText = (status: number) => {
        switch (status) {
            case 0:
                return t("待审核");
            case 1:
                return t("通过");
            default:
                return t("失败/作废");
        }
    };

    /** 合并开票多选（v5.8.65）：仅无发票记录订单可勾选，同店前端先行校验、后端为准 */
    const [selected, setSelected] = useState<any[]>([]);

    const toggleSelected = (item: any) => {
        setSelected((current) => {
            if (current.some((o) => o.orderId === item.orderId)) {
                return current.filter((o) => o.orderId !== item.orderId);
            }
            if (current.length > 0 && Number(current[0].shopId ?? 0) !== Number(item.shopId ?? 0)) {
                Taro.showToast({ title: t("合并开票的订单须属于同一店铺"), icon: "none" });
                return current;
            }
            return [...current, item];
        });
    };

    const handleMergedApply = () => {
        if (selected.length < 2) {
            Taro.showToast({ title: t("合并开票请至少选择 2 个订单"), icon: "none" });
            return;
        }
        const ids = selected.map((o) => o.orderId).join(",");
        Taro.navigateTo({
            url: `/pages/user/invoiceManagement/applyInvoice?orderIds=${ids}`
        });
    };

    const handleApply = (id: number) => {
        Taro.navigateTo({
            url: `/pages/user/invoiceManagement/applyInvoice?orderId=${id}`
        });
    };

    const handleShowInfo = (data: OrderListInvoiceData, orderSn: string) => {
        data.orderSn = orderSn;
        const invoiceData = encodeURIComponent(JSON.stringify(data));
        Taro.navigateTo({
            url: "/pages/user/invoiceManagement/invoiceInfo?invoiceData=" + invoiceData
        });
    };

    return (
        <View className="invoice-list-page">
            {canInvoice === 1 ? (
                <View
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "16rpx",
                        padding: "20rpx 25rpx",
                        backgroundColor: "#fff",
                        marginBottom: "20rpx"
                    }}
                >
                    <TigButton2
                        plain
                        style={{ width: "220rpx", height: "64rpx", opacity: selected.length < 2 ? 0.5 : 1 }}
                        onClick={handleMergedApply}
                    >
                        {t("合并开票")}
                        {selected.length ? `（${t("已选")} ${selected.length} ${t("单")}）` : ""}
                    </TigButton2>
                    <Text style={{ fontSize: "22rpx", color: "#969799", flex: 1 }}>
                        {t("勾选同一店铺的多个可申请订单合并开具一张发票，金额以提交时后端逐单核定为准")}
                    </Text>
                </View>
            ) : null}
            <View className="invoice-list">
                {invoiceList.map((item) => (
                    <View className="invoice-list-item" key={item.orderId}>
                        <View className="invoice-list-item-header">
                            {!item.invoiceData && canInvoice === 1 ? (
                                <View
                                    onClick={() => toggleSelected(item)}
                                    style={{
                                        width: "36rpx",
                                        height: "36rpx",
                                        borderRadius: "8rpx",
                                        border: "2rpx solid #c8c9cc",
                                        marginRight: "16rpx",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        backgroundColor: selected.some((o) => o.orderId === item.orderId)
                                            ? "var(--general)"
                                            : "#fff",
                                        color: "#fff",
                                        fontSize: "24rpx",
                                        flexShrink: 0
                                    }}
                                >
                                    {selected.some((o) => o.orderId === item.orderId) ? "✓" : ""}
                                </View>
                            ) : null}
                            <Text className="special-text">
                                {t("订单编号")}：<Text className="special-color">{item.orderSn}</Text>
                            </Text>
                            {item.invoiceData ? (
                                <Text>{formatText(item.invoiceData.status)}</Text>
                            ) : (
                                <Text>{canInvoice === 1 ? t("可申请") : t("不可申请")}</Text>
                            )}
                        </View>
                        <View className="invoice-list-item-content">
                            <View className="item-content-product">
                                {item.items.map((subItem) => (
                                    <Navigator key={subItem.itemId} url={"/pages/product/index?id=" + subItem.productId} hoverClass="navigator-hover">
                                        <View className="item-content-product-item">
                                            <View className="item-content-product-img">
                                                <TigImage src={pickPic(subItem)} />
                                            </View>
                                            <View className="item-content-product-info">
                                                <View className="product-item-title">{subItem.productName}</View>
                                                <View className="product-item-price">
                                                    <View className="product-item-pricenum">
                                                        <FormatPrice
                                                            showText={false}
                                                            decimalsStyle={{
                                                                fontSize: "25rpx"
                                                            }}
                                                            currencyStyle={{
                                                                fontSize: "23rpx"
                                                            }}
                                                            priceData={subItem.price}
                                                        />
                                                    </View>
                                                    <View className="product-item-quantity">x {subItem.quantity}</View>
                                                </View>
                                            </View>
                                        </View>
                                    </Navigator>
                                ))}
                            </View>
                            <View className="item-content-pay">
                                <View className="item-content-pay-box">
                                    <View className="pay-item total-money">
                                        {t("总额")}：<FormatPrice showText={false} isBottom={false} priceData={item.totalAmount} />
                                    </View>
                                </View>
                            </View>
                        </View>
                        <View className="invoice-list-item-btn">
                            <View className="item-btn-box">
                                {item.invoiceData ? (
                                    <TigButton2 className="item-btn" plain style={{ width: "150rpx", height: "60rpx" }} onClick={() => handleShowInfo(item.invoiceData, item.orderSn)}>
                                        {t("查看")}
                                    </TigButton2>
                                ) : canInvoice === 1 ? (
                                    <TigButton2 className="item-btn" plain style={{ width: "150rpx", height: "60rpx" }} onClick={() => handleApply(item.orderId)}>
                                        {t("申请")}
                                    </TigButton2>
                                ) : null}
                            </View>
                        </View>
                    </View>
                ))}
                {!isLoading && invoiceList.length === 0 ? (
                    <View className="invoice-empty">
                        <EmptyBox centerContent height="100%" mode="list" background="#f5f5f5" text={t("暂无申请")} />
                    </View>
                ) : null}
            </View>
        </View>
    );
});

export default InvoiceList;