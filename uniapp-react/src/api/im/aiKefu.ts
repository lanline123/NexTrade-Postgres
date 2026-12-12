/**
* IM AI 客服买家端接口。
* 我方后端已备：GET ai/kefu/status、POST ai/kefu/handoff、
* refund/cancel prepare+decide、POST ai/kefu/asr（整段转写）。
* 复用 api/guide.ts 既有封装，不另造一套；本文件补取消代办与
* 选择订单（走既有订单列表映射）。
* 后端缺口（见 REPORT）：ai/session（欢迎/快捷入口/服务时间/形象下发）、
* ai/feedback、ai/leaveMessage、ai/continueBot、ai/orders（本店过滤）。
*/
import request from "@/utils/request";
import { getOrderList} from "@/api/user/order";
import type { AiCardOrder} from "@/types/im/aiKefu";

export { getKefuStatus, kefuHandoff, kefuRefundPrepare, kefuRefundDecide, transcribeVoiceFile} from "@/api/guide";
export type { KefuStatus, KefuHandoff, KefuAgentCard} from "@/api/guide";

/** 取消订单代办确认（后端 ai/kefu/cancel/decide，guide.ts 未封装） */
export const kefuCancelDecide = (confirmId: string, decision: "confirm" | "dismiss") =>
request<any>({
        url: "ai/kefu/cancel/decide",
        method: "post",
        data: { confirmId, decision}
    });

/**
* 选择订单弹层数据：v6 走 ai/orders（本店近 90 天）。
* 我方后端无此端点，暂用买家订单列表映射同形状并按 shopId 过滤；
* 列表接口不带店铺过滤时结果为全店最近订单，口径差异见 REPORT。
*/
export async function getAiOrders(params: { shopId: number; orderStatus?: number}): Promise<AiCardOrder[]> {
    const result: any = await getOrderList({
            page: 1,
            size: 30,
            ...(params.orderStatus!== undefined? { orderStatus: params.orderStatus}: {})
        });
    const records: any[] = result?.records || result?.list || [];
    return records
    .filter((item) =>!params.shopId || Number(item.shopId?? params.shopId) === params.shopId)
    .slice(0, 10)
    .map((item) => {
            const first = item.items?.[0] || {};
            const orderSn = String(item.orderSn || "");
            return {
                orderId: Number(item.orderId),
                orderSn,
                orderSnTail: orderSn.slice(-4),
                picUrl: first.picUrl || first.picThumb || "",
                productName: first.productName || "",
                productNum: item.items?.length || item.productNum || 1,
                totalAmount: Number(item.totalAmount || 0).toFixed(2),
                orderStatus: Number(item.orderStatus?? 0),
                orderStatusName: item.orderStatusName || "",
                addTimeText: item.addTimeText || ""
            };
        });
}
