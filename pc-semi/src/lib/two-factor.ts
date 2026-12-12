/**
 * 会员双因素认证 TOTP（原版有 · v6.0.1）PC 前端 API。
 * 对应后端 `/api/user/user/twoFactor/*` 与登录第二步
 * `/api/user/login/twoFactorVerify`。
 */
import { apiGet, apiPost } from '@/lib/client-api';

export type TwoFactorCodeType = 'totp' | 'backup';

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

const BASE = 'user/user/twoFactor';

export function getTwoFactorStatus(): Promise<TwoFactorStatus> {
  return apiGet<TwoFactorStatus>(`${BASE}/status`);
}

export function sendTwoFactorCode(channel: 'mobile' | 'email'): Promise<string> {
  return apiPost<string>(`${BASE}/sendCode`, { channel });
}

/** 绑定第一步：密码或已绑定渠道验证码确认身份后返回待确认密钥。 */
export function setupTwoFactor(body: {
  password?: string;
  channel?: 'mobile' | 'email';
  verifyCode?: string;
}): Promise<TwoFactorSetup> {
  return apiPost<TwoFactorSetup>(`${BASE}/setup`, body);
}

/** 确认绑定，返回 10 个一次性备用码明文（仅此一次）。 */
export function enableTwoFactor(setupToken: string, code: string): Promise<string[]> {
  return apiPost<string[]>(`${BASE}/enable`, { setupToken, code });
}

export function regenerateBackupCodes(code: string): Promise<string[]> {
  return apiPost<string[]>(`${BASE}/backupCodes/regenerate`, { code, codeType: 'totp' });
}

export function disableTwoFactor(code: string, codeType: TwoFactorCodeType): Promise<string> {
  return apiPost<string>(`${BASE}/disable`, { code, codeType });
}
