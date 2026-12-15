/**
 * 批发工具（自 Java uniapp utils/wholesale.ts 节选：仅先落详情页当前所需纯函数）
 */

/**
 * 代表性起批量（阶梯表首档「N件起批」文案）：需已配置批发能力且 moq > 0，否则返回 0（回退档位门槛）
 */
export const getRepresentativeMoq = (rule: { configured?: boolean; moq?: number } | null | undefined): number => {
    return rule?.configured && Number(rule.moq) > 0 ? Number(rule.moq) : 0;
};

export const WHOLESALE_MOQ_NOT_MET_HINT = "未达到起批量";

export const WholesaleErrorCode = {
    DISABLED: 5300,
    MOQ_NOT_MET: 5320,
    MULTIPLE_NOT_MET: 5321,
    PRICE_EXPIRED: 5322,
    MIXED_TIER_NOT_MET: 5323
} as const;

/** 批发业务错误码区间（5300–5399，前缀提示不加「[错误]」） */
export const isWholesaleBusinessError = (code: number | undefined): boolean => {
    return typeof code === "number" && code >= 5300 && code < 5400;
};
