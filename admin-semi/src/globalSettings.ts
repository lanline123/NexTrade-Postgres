/**
 * 全局配置三层先行（2026-12-09 入口复刻条目 5，学原版 tigshop 的 config store）：
 *
 * 1. 内置默认配置对象 DEFAULT_GLOBAL_SETTINGS——出厂值，配置接口永远没回来，
 *    界面也能按默认值完整渲染；
 * 2. localStorage 同步重水合——上次接口/保存得到的整份真配置持久化在此，
 *    复访首帧同步读出即真值，不等任何请求；
 * 3. 接口异步合并回写——App 登录后拉 /setting/config/globalSettings，结果
 *    经 applyGlobalSettings → saveGlobalSettingsCache 合并覆盖并回写第 2 层，
 *    永远发生在渲染之后，不挡首帧。设置页保存成功同样走 applyGlobalSettings
 *    （onSaved），保存闭环在此闭合：新值同时进状态、进外观缓存、进本层，
 *    旧缓存不会在下次首帧把新设置盖回去。
 *
 * 渲染只依赖前两层。本模块不发任何请求。
 */

export const DEFAULT_GLOBAL_SETTINGS: Record<string, unknown> = {
  // 外观子集（与 theme.ts 的出厂默认保持一致）
  navTheme: 'light',
  primaryColor: 'blue',
  layout: 'default',
  adminLightLogo: '',
  adminBgTranslucent: 0,
  // 商城域名子集：空串与缺失等价（resolveMallUrl 对两者同走兜底）
  pcDomain: '',
  h5Domain: '',
};

const GLOBAL_SETTINGS_KEY = 'admin_global_settings_v1';

/** 只读 localStorage 层（第 2 层原始存档）；无存档/解析失败返回 null。 */
export function getStoredGlobalSettings(): Record<string, unknown> | null {
  try {
    const raw = localStorage.getItem(GLOBAL_SETTINGS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** 首帧同步快照：第 1 层默认值打底，第 2 层存档覆盖。 */
export function getGlobalSettingsSnapshot(): Record<string, unknown> {
  return { ...DEFAULT_GLOBAL_SETTINGS, ...(getStoredGlobalSettings() || {}) };
}

/**
 * 合并回写第 2 层：以当前快照为底、values 覆盖，整份落盘并返回合并结果。
 * 接口结果与设置页保存结果都经此入缓存（只合并、不整份替换，避免某个
 * 只回部分字段的响应把其他字段的存档冲掉）。
 */
export function saveGlobalSettingsCache(
  values: Record<string, unknown>,
): Record<string, unknown> {
  const merged = { ...getGlobalSettingsSnapshot(), ...(values || {}) };
  try {
    localStorage.setItem(GLOBAL_SETTINGS_KEY, JSON.stringify(merged));
  } catch {
    // 忽略隐私模式等存储异常
  }
  return merged;
}
