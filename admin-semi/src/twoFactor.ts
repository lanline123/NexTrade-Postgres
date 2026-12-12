/**
 * 管理员双因素认证 TOTP（原版有 · v6.0.1）前端 API。
 * 对应后端 `/adminapi/authority/adminUser/twoFactor/*`。
 */
import { apiGet, apiPost } from './api';

export type TwoFactorCodeType = 'totp' | 'backup';

export interface TwoFactorStatus {
  featureEnabled: boolean;
  bound: boolean;
  bindTime?: number | null;
  backupCodeRemaining: number;
}

export interface TwoFactorSetup {
  setupToken: string;
  secret: string;
  otpauthUri: string;
  /** 服务端本地生成的二维码 PNG data URL（不经第三方）。 */
  qrCode: string;
  expiresIn: number;
}

export interface TwoFactorSwitches {
  adminTwoFactorEnabled: number;
  userTwoFactorEnabled: number;
}

const BASE = '/authority/adminUser/twoFactor';

export function getTwoFactorStatus(): Promise<TwoFactorStatus> {
  return apiGet<TwoFactorStatus>(`${BASE}/status`);
}

/** 绑定第一步：验登录密码后返回待确认密钥与二维码（仅内存保存）。 */
export function setupTwoFactor(password: string): Promise<TwoFactorSetup> {
  return apiPost<TwoFactorSetup>(`${BASE}/setup`, { password });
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

/** 敏感操作二次验证：换取单次 step-up 凭证（请求头 X-Two-Factor-Token）。 */
export async function stepUpTwoFactor(
  code: string,
  codeType: TwoFactorCodeType,
): Promise<string> {
  const result = await apiPost<{ stepUpToken: string }>(`${BASE}/stepUp`, { code, codeType });
  return result.stepUpToken;
}

export function getTwoFactorSwitches(): Promise<TwoFactorSwitches> {
  return apiGet<TwoFactorSwitches>(`${BASE}/switches`);
}

/**
 * 保存双开关。关闭任一开关时后端要求验证操作人：
 * 已绑定传 code/codeType，未绑定传 password。
 */
export function saveTwoFactorSwitches(body: {
  adminTwoFactorEnabled?: number;
  userTwoFactorEnabled?: number;
  twoFactorCode?: string;
  twoFactorCodeType?: TwoFactorCodeType;
  password?: string;
}): Promise<TwoFactorSwitches> {
  return apiPost<TwoFactorSwitches>(`${BASE}/switches`, body);
}

/** 重置其他管理员绑定（敏感操作，apiPost 自动走 step-up 弹窗重试）。 */
export function resetAdminTwoFactor(adminId: number): Promise<string> {
  return apiPost<string>(`${BASE}/reset`, { adminId });
}

/** 重置会员绑定（敏感操作，apiPost 自动走 step-up 弹窗重试）。 */
export function resetUserTwoFactor(userId: number): Promise<string> {
  return apiPost<string>('/user/user/twoFactor/reset', { userId });
}
