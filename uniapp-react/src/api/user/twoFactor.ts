/**
 * 会员双因素认证 TOTP（原版有 · v6.0.1）H5 API。
 * 对应后端 `/api/user/user/twoFactor/*` 与登录第二步
 * `/api/user/login/twoFactorVerify`。
 */
import request from "@/utils/request";
import type { TwoFactorCodeType } from "@/utils/twoFactorStepUp";

export interface TwoFactorStatus {
    featureEnabled: boolean;
    bound: boolean;
    bindTime?: number | null;
    backupCodeRemaining: number;
    identityMethods?: string[];
}

export interface TwoFactorSetup {
    setupToken: string;
    secret: string;
    otpauthUri: string;
    /** 服务端本地生成的二维码 PNG data URL（不经第三方）。 */
    qrCode: string;
    expiresIn: number;
}

export const getTwoFactorStatus = (): Promise<TwoFactorStatus> =>
    request({ url: "user/user/twoFactor/status", method: "get" });

export const sendTwoFactorCode = (channel: "mobile" | "email") =>
    request({ url: "user/user/twoFactor/sendCode", method: "post", data: { channel } });

export const setupTwoFactor = (data: {
    password?: string;
    channel?: "mobile" | "email";
    verifyCode?: string;
}): Promise<TwoFactorSetup> =>
    request({ url: "user/user/twoFactor/setup", method: "post", data });

/** 确认绑定，返回 10 个一次性备用码明文（仅此一次）。 */
export const enableTwoFactor = (setupToken: string, code: string): Promise<string[]> =>
    request({ url: "user/user/twoFactor/enable", method: "post", data: { setupToken, code } });

export const regenerateBackupCodes = (code: string): Promise<string[]> =>
    request({
        url: "user/user/twoFactor/backupCodes/regenerate",
        method: "post",
        data: { code, codeType: "totp" }
    });

export const disableTwoFactor = (code: string, codeType: TwoFactorCodeType) =>
    request({ url: "user/user/twoFactor/disable", method: "post", data: { code, codeType } });

/** 登录第二步验证，成功返回正式登录结果（含 token）。 */
export const twoFactorVerify = (ticket: string, code: string, codeType: TwoFactorCodeType, header = {}) =>
    request({
        url: "user/login/twoFactorVerify",
        method: "post",
        data: { ticket, code, codeType },
        header
    });
