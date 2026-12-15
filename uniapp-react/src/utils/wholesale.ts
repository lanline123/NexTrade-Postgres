/**
 * 批发工具（自 Java uniapp utils/wholesale.ts 节选：仅先落详情页当前所需纯函数）
 */

/**
 * 代表性起批量（阶梯表首档「N件起批」文案）：需已配置批发能力且 moq > 0，否则返回 0（回退档位门槛）
 */
export const getRepresentativeMoq = (rule: { configured?: boolean; moq?: number } | null | undefined): number => {
    return rule?.configured && Number(rule.moq) > 0 ? Number(rule.moq) : 0;
};
