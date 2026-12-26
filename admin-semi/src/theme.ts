export interface AppearanceSettings {
  navTheme?: string;
  primaryColor?: string;
  layout?: string;
  adminLightLogo?: string;
  /**
   * 背景图半透明可选外观（2026-12-12 用户拍板，参照 v6 admin 形态）：
   * 1=开启（整页 CSS 渐变背景层+顶栏透明+侧栏半透明白渐变，内容卡纯白），
   * 0/缺失=现行淡蓝灰渐变（默认，逐字不变）。服务端 globalSettings 同名字段。
   */
  adminBgTranslucent?: number | string;
}

// 主题键沿用全局设置与本地缓存，色板、按钮和导航共用这一份配置。
export const PRIMARY_COLOR_HEX = '#315ed4';

/**
 * 当前主题主色的色值字符串：供地图/图表等必须传色值、不能用 CSS var()
 * 的 API 在创建时读取（跟随主题色切换，读不到时回落蓝主题值）。
 */
export function resolvePrimaryColor(): string {
  try {
    const value = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim();
    return value || PRIMARY_COLOR_HEX;
  } catch {
    return PRIMARY_COLOR_HEX;
  }
}

export const primaryColors: Record<string, { label: string; primary: string; soft: string }> = {
  blue: { label: '靛海蓝', primary: PRIMARY_COLOR_HEX, soft: '#edf2ff' },
  green: { label: '松石绿', primary: '#08796c', soft: '#e7f6f2' },
  purple: { label: '鸢尾紫', primary: '#7047c7', soft: '#f2edff' },
  orange: { label: '琥珀橙', primary: '#b45309', soft: '#fff3e4' },
  red: { label: '莓果红', primary: '#b33160', soft: '#fcebf2' },
  graphite: { label: '石墨灰', primary: '#46576f', soft: '#edf1f6' },
};

export function getPalette(key?: string) {
  return key && Object.prototype.hasOwnProperty.call(primaryColors, key)
    ? primaryColors[key]
    : primaryColors.blue;
}

const APPEARANCE_KEY = 'admin_appearance_v1';

/**
 * 布局档位收敛（2026-12-12）：'side'（侧边菜单）从无任何 CSS、与 default
 * 同形，属假选项，已从设置页摘除；存量服务端/本地缓存里的 'side' 与其它
 * 未知值一律归一为 'default'（渲染本就同形，无感知）。有效档位只剩
 * default / top / mix 三档。
 */
export function normalizeLayout(layout?: string): string {
  return layout === 'top' || layout === 'mix' ? layout : 'default';
}

/** 登录页在拿到登录态之前无法请求 globalSettings，用上次保存的外观做主题色兜底。 */
export function saveAppearance(settings: AppearanceSettings) {
  try {
    localStorage.setItem(
      APPEARANCE_KEY,
      JSON.stringify({
        navTheme: settings.navTheme || 'light',
        primaryColor: settings.primaryColor || 'blue',
        layout: normalizeLayout(settings.layout),
        // 2026-12-09：logo 一并落盘，配合 globalSettings 三层先行——首帧的
        // AdminLayout logo 不再等接口回来才换上真值（此前只存三项，logo 恒空）。
        adminLightLogo: settings.adminLightLogo || '',
        adminBgTranslucent: Number(settings.adminBgTranslucent) === 1 ? 1 : 0,
      }),
    );
  } catch {
    // 忽略隐私模式等存储异常
  }
}

export function getStoredAppearance(): AppearanceSettings | null {
  try {
    const raw = localStorage.getItem(APPEARANCE_KEY);
    return raw ? (JSON.parse(raw) as AppearanceSettings) : null;
  } catch {
    return null;
  }
}

export function applyAppearance(settings: AppearanceSettings) {
  const theme = settings.navTheme === 'dark' ? 'dark' : 'light';
  if (theme === 'dark') {
    document.body.setAttribute('theme-mode', 'dark');
  } else {
    document.body.removeAttribute('theme-mode');
  }

  const color = getPalette(settings.primaryColor);
  document.documentElement.style.setProperty('--primary', color.primary);
  document.documentElement.style.setProperty('--primary-soft', color.soft);
  document.documentElement.dataset.layout = normalizeLayout(settings.layout);

  // 背景图半透明：只在浅色下生效，深色自动回落现行深色（不叠背景层）。
  // 开关状态落 html[data-bg-translucent]，样式段在 styles.css 末尾独立一节，
  // 与现行渐变段同为 body:not([theme-mode='dark']) 限定，双保险。
  if (theme !== 'dark' && Number(settings.adminBgTranslucent) === 1) {
    document.documentElement.dataset.bgTranslucent = 'on';
  } else {
    delete document.documentElement.dataset.bgTranslucent;
  }
}
