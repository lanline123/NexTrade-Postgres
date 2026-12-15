import Taro from "@tarojs/taro";
import request, { baseUrl, getSecret } from "@/utils/request";
import { parseAiImageUpload } from "@/utils/aiImage";
import type {
    AiAgentConfirmCard,
    AiAgentConfirmParams,
    AiCardOrder,
    AiFeedback,
    AiHandoffParams,
    AiOfflineChoiceParams,
    AiReception,
    AiSession,
    AiSessionParams,
    ImMessage,
    ImSendParams
} from "@/types/im/aiKefu";

/**
 * @description 获取IM会话列表
 * @param params 筛选条件
 * @returns 会话列表
 */
export const getConversation = (params: {}) => {
    return request<any>({
        prefix: "/im/",
        url: "conversation/conversation/list",
        method: "get",
        params
    });
};

/**
 * @description 获取会话消息记录
 * @param params 包含会话ID、分页
 * @returns 消息列表
 */
export const getConversationMessage = (params: {}) => {
    return request<any>({
        prefix: "/im/",
        url: "conversation/message/list",
        method: "get",
        params
    });
};

/**
 * @description 获取会员信息
 * @param params 会员筛选条件
 * @returns 会员信息
 */
export const getUserInfo = (params: {}) => {
    return request({
        prefix: "/im/",
        url: "conversation/message/list",
        method: "get",
        params
    });
};

/**
 * @description 发送消息
 * @param data 消息内容
 * @returns 发送结果
 */
export const sendMessage = (data: ImSendParams | Record<string, any>) => {
    return request<any>({
        prefix: "/im/",
        url: "conversation/message/send",
        method: "post",
        data
    });
};

/**
 * @description 设置消息为已读
 * @param data 包含消息ID
 * @returns 操作结果
 */
export const setRead = (data: {}) => {
    return request({
        prefix: "/im/",
        url: "conversation/message/setRead",
        method: "post",
        data
    });
};

/* ---------- AI 客服（v6 接口口径；路径按我方后端适配：/im/ai/* → /api/ai/*） ---------- */

/** 进店信息（接口约定 3.1）：返回原样交给 normalizeAiSession 兜底 */
export const getAiSession = (params: AiSessionParams) =>
    request<any>({ url: "ai/session", method: "get", params }) as Promise<AiSession>;

/** 选择订单弹层：当前买家本店近 90 天订单（我方返回 { list }，这里归一为数组） */
export const getAiOrders = async (params: { shopId: number; orderStatus?: number; limit?: number }): Promise<AiCardOrder[]> => {
    const result: any = await request<any>({ url: "ai/orders", method: "get", params: { limit: 10, ...params } });
    return Array.isArray(result) ? result : Array.isArray(result?.list) ? result.list : [];
};

/** 转人工（接口约定 9.3）：我方走 /ai/kefu/handoff（返回 { reception, servantId, conversationId }），归一为 AiReception */
export const handoffAi = async (data: AiHandoffParams): Promise<AiReception> => {
    const result: any = await request<any>({ url: "ai/kefu/handoff", method: "post", data: { shopId: data.shopId } });
    const state = result?.reception === "human" || result?.reception === "queue" || result?.reception === "offline" ? result.reception : "none";
    const servantId = Number(result?.servantId) || 0;
    return {
        state,
        queueAhead: 0,
        servant: servantId > 0 ? { adminId: servantId, name: "", avatar: "" } : null
    };
};

/** 留言（接口约定 9.4，没人在线卡片）：返回 waiting；卡片已不是待选时 409 */
export const leaveMessageAi = (data: AiOfflineChoiceParams) =>
    request<any>({ url: "ai/leaveMessage", method: "post", data }) as Promise<AiReception>;

/** 继续问小T（接口约定 9.5）：返回 bot；AI 不可用时 400 */
export const continueBotAi = (data: AiOfflineChoiceParams) =>
    request<any>({ url: "ai/continueBot", method: "post", data }) as Promise<AiReception>;

/** 有帮助 / 没帮助（接口约定 9.6）：返回 { feedback } */
export const feedbackAi = (data: { messageId: number; helpful: boolean }) =>
    request<any>({ url: "ai/feedback", method: "post", data }) as Promise<{ feedback: AiFeedback }>;

/**
 * 代办确认或再想想（J01 11.2）：我方后端按取消/退款分两条路由（返回 { card }），
 * 这里按卡片 action 分派并取出 card（原样交给 orderCardOf 兜底）。
 */
export const agentConfirmAi = (data: AiAgentConfirmParams & { action?: "cancelOrder" | "refund" }) =>
    request<any>({
        url: data.action === "cancelOrder" ? "ai/kefu/cancel/decide" : "ai/kefu/refund/decide",
        method: "post",
        data: { confirmId: data.confirmId, decision: data.decision }
    }).then((result: any) => (result?.card ?? null) as AiAgentConfirmCard | null);

/**
 * 买家上传图片（J01 10.1 走现有图片上传 POST /api/user/user/uploadImg），只取 picUrl、picThumb。
 * 失败时 reject { message }。
 */
export const uploadAiImage = (filePath: string) =>
    new Promise<{ picUrl: string; picThumb: string }>((resolve, reject) => {
        Taro.uploadFile({
            url: baseUrl + (process.env.TARO_APP_API_PREFIX || "/api/") + "user/user/uploadImg",
            filePath,
            name: "file",
            header: {
                Authorization: Taro.getStorageSync("token"),
                Secret: getSecret()
            },
            success: (res: any) => {
                const result = parseAiImageUpload(res);
                if (result.ok) resolve({ picUrl: result.picUrl, picThumb: result.picThumb });
                else reject({ message: result.message });
            },
            fail: () => reject({ message: "" })
        } as any);
    });

export type { ImMessage };
