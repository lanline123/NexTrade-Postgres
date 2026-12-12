/**
 * 双因素 step-up 弹窗注册表（原版有 · v6.0.1）。
 * App 根组件挂载 TwoFactorStepUpModal 后注册 handler；request 层
 * 收到业务码 5010 时调用，收集动态/备用码后换取凭证并重试原请求。
 */
export type TwoFactorCodeType = "totp" | "backup";

export type StepUpHandler = () => Promise<{ code: string; codeType: TwoFactorCodeType } | null>;

let stepUpHandler: StepUpHandler | null = null;

export function setStepUpHandler(handler: StepUpHandler | null) {
    stepUpHandler = handler;
}

export function getStepUpHandler(): StepUpHandler | null {
    return stepUpHandler;
}

export const TWO_FACTOR_REQUIRED_CODE = 5010;
export const TWO_FACTOR_STEP_UP_HEADER = "X-Two-Factor-Token";
