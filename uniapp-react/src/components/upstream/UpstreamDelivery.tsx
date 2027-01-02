import { useEffect, useState } from "react";
import { View, Text } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { getUpstreamDelivery, upstreamStatusKind, type UpstreamDeliveryRow } from "@/api/upstream";
import { t } from "@/utils/i18n";
import "./UpstreamDelivery.scss";

/**
 * 订单详情「上游货源交付」区（我方新增）：调 order/upstream/delivery，
 * 该订单含上游行时逐行展示——处理中（服务处理中）/ 已完成（stock 型展示
 * items 交付内容带复制；buff 型展示 resultText）/ 采购失败（errorZh）。
 * link 模式行另展示履约链接入口（打开 + 复制，凭链接填单消耗额度）。
 * 无上游行时不渲染，与虚拟商品/电子卡交付区共存不冲突。
 */
export default function UpstreamDelivery({ orderId, deliveredItems = [] }: { orderId: number; deliveredItems?: number[] }) {
    const [rows, setRows] = useState<UpstreamDeliveryRow[]>([]);

    useEffect(() => {
        if (!orderId) return;
        let alive = true;
        getUpstreamDelivery(orderId)
            .then((result) => {
                if (alive && Array.isArray(result)) setRows(result);
            })
            .catch(() => {
                /* 无上游行/接口失败时整区不渲染 */
            });
        return () => {
            alive = false;
        };
    }, [orderId]);

    // 直接发卡的本地货源也有交付日志，略过没有额外内容的已完成记录。
    const visibleRows = rows.filter(row => !deliveredItems.includes(row.orderItemId) ||
        upstreamStatusKind(row.status, row) !== "done" || row.items?.length || row.resultText || row.fulfillUrl || row.errorZh);
    if (!visibleRows.length) return null;

    const copy = (text: string) => {
        Taro.setClipboardData({ data: text })
            .then(() => Taro.showToast({ title: t("已复制"), icon: "success" }))
            .catch(() => Taro.showToast({ title: t("复制失败，请长按复制"), icon: "none" }));
    };

    const openLink = (url: string) => {
        // 履约链接为站内页时走路由，外链走 webview 页
        const match = url.match(/\/fulfill\/([^/?#]+)/);
        if (match) {
            void Taro.navigateTo({ url: `/pages/fulfill/index?token=${match[1]}` }).catch(() => {});
            return;
        }
        void Taro.navigateTo({ url: `/pages/webviewPage/index?url=${encodeURIComponent(url)}` }).catch(() => {});
    };

    return (
        <View className="upstream-delivery user-order-info-card-space">
            <View className="upstream-delivery__title">{t("上游货源交付")}</View>
            {visibleRows.map((row, index) => {
                const kind = upstreamStatusKind(row.status, row);
                const statusText = row.status === "wait_stock" ? t("等待补货") : row.status === "wait_admin" ? t("等待商家确认发卡") : row.status === "wait_date" ? t("等待定时发卡") : kind === "done" ? t("已完成") : kind === "failed" ? t("采购失败") : t("服务处理中");
                return (
                    <View className="upstream-delivery__row" key={row.orderItemId || index}>
                        <View className="upstream-delivery__head">
                            <Text className={`upstream-delivery__badge is-${kind}`}>{statusText}</Text>
                            {kind === "processing" ? <Text className="upstream-delivery__hint">{t("服务处理中，请耐心等待")}</Text> : null}
                        </View>
                        {kind === "failed" && row.errorZh ? <Text className="upstream-delivery__error">{row.errorZh}</Text> : null}
                        {kind === "done" && (row.items || []).length
                            ? (row.items || []).map((content, itemIndex) => (
                                  <View className="upstream-delivery__item" key={itemIndex}>
                                      <Text className="upstream-delivery__item-text">{content}</Text>
                                      <Text className="upstream-delivery__copy" onClick={() => copy(content)}>
                                          {t("复制")}
                                      </Text>
                                  </View>
                              ))
                            : null}
                        {kind === "done" && row.resultText ? <Text className="upstream-delivery__result">{row.resultText}</Text> : null}
                        {row.afterPayment && row.fulfillUrl ? (
                            <Text className="upstream-delivery__copy" onClick={() => row.fulfillUrl && openLink(row.fulfillUrl)}>
                                {t("填写履约信息")}
                            </Text>
                        ) : row.fulfillUrl ? (
                            <View className="upstream-delivery__linkbox">
                                <View className="upstream-delivery__linkrow">
                                    <Text className="upstream-delivery__link">
                                        {t("履约链接")}：{row.fulfillUrl}
                                    </Text>
                                    <Text className="upstream-delivery__copy" onClick={() => row.fulfillUrl && openLink(row.fulfillUrl)}>
                                        {t("打开")}
                                    </Text>
                                    <Text className="upstream-delivery__copy" onClick={() => row.fulfillUrl && copy(row.fulfillUrl)}>
                                        {t("复制")}
                                    </Text>
                                </View>
                                <Text className="upstream-delivery__hint">{t("凭此链接打开页面填单即可消耗额度完成履约，无需再次下单。")}</Text>
                            </View>
                        ) : null}
                    </View>
                );
            })}
        </View>
    );
}
