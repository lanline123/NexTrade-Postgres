/**
 * 网站字体注册表（前端副本，与后端 services/system/font_settings.rs 的
 * 白名单、pc-semi/src/lib/font-settings.ts 三方同表）。
 *
 * 配置（config code `fontSettings`）只存 fontId 引用；每款字体的
 * font-family 名与切片 CSS 地址在本表登记。字体文件自托管于主站
 * 静态目录（battery.recy.cc/fonts/<fontId>/font.css，unicode-range
 * 分片，浏览器按实际用字下载）。
 *
 * 性能口径（2026-12-11 字体专项）：未明确配置的槽位 = 系统字体，
 * 零字体网络请求；后台 UI 与前台字体完全隔离，装修画布按编辑页面
 * locale 单独注入前台字体（见 resolveFontForLocale + PcDecorateEditor）。
 */

export interface FontDef {
  id: string;
  /** 设置页显示名 */
  name: string;
  /** CSS font-family 名（system 为空，表示不引外部字体、用系统栈） */
  family: string;
  /** 切片 CSS 地址（system 为空） */
  cssUrl: string;
}

const FONT_BASE = 'https://battery.recy.cc/fonts';

export const FONT_REGISTRY: FontDef[] = [
  { id: 'alibaba-puhuiti', name: '阿里巴巴普惠体 3.0', family: 'Alibaba PuHuiTi 3', cssUrl: `${FONT_BASE}/alibaba-puhuiti/font.css` },
  { id: 'noto-sans-sc', name: '思源黑体（简体）', family: 'Noto Sans SC', cssUrl: `${FONT_BASE}/noto-sans-sc/font.css` },
  { id: 'noto-sans-tc', name: '思源黑体（繁体）', family: 'Noto Sans TC', cssUrl: `${FONT_BASE}/noto-sans-tc/font.css` },
  { id: 'noto-sans-jp', name: '思源黑体（日文）', family: 'Noto Sans JP', cssUrl: `${FONT_BASE}/noto-sans-jp/font.css` },
  { id: 'noto-sans-kr', name: '思源黑体（韩文）', family: 'Noto Sans KR', cssUrl: `${FONT_BASE}/noto-sans-kr/font.css` },
  { id: 'inter', name: 'Inter（拉丁）', family: 'Inter', cssUrl: `${FONT_BASE}/inter/font.css` },
  { id: 'roboto', name: 'Roboto（拉丁/西里尔）', family: 'Roboto', cssUrl: `${FONT_BASE}/roboto/font.css` },
  { id: 'system', name: '系统默认', family: '', cssUrl: '' },
];

export const FONT_MAP: Record<string, FontDef> = Object.fromEntries(
  FONT_REGISTRY.map((f) => [f.id, f]),
);

/** 系统字体 id：未配置槽位的落点，不产生任何字体请求。 */
export const SYSTEM_FONT_ID = 'system';

/** 兼容旧导出名：生效默认已改为系统字体（见文件头性能口径）。 */
export const DEFAULT_FONT_ID = SYSTEM_FONT_ID;

/** 系统字体栈（与 admin styles.css 原 body 字体栈一致，作所有字体栈的最终兜底）。 */
export const SYSTEM_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

/** 前台系统字体栈（与 pc-semi font-settings.ts 同值，装修画布还原前台用）。 */
export const STOREFRONT_SYSTEM_FONT_STACK =
  'PingFang SC, Microsoft Yahei, Avenir, Segoe UI, Hiragino Sans GB, STHeiti, "Microsoft Sans Serif", WenQuanYi Micro Hei, sans-serif';

export interface CustomFont {
  id: string;
  name: string;
  family: string;
  cssUrl: string;
}

export interface FontSettingsConfig {
  version: number;
  storefront: {
    default: { fontId: string };
    locales: Record<string, { fontId: string }>;
  };
  admin: { fontId: string };
  customFonts: CustomFont[];
}

/**
 * 内置默认（与后端 v2 默认同口径）：全槽位系统字体、locales 空表
 * （缺槽位 = 继承 storefront.default）。
 */
export const DEFAULT_FONT_SETTINGS: FontSettingsConfig = {
  version: 2,
  storefront: {
    default: { fontId: SYSTEM_FONT_ID },
    locales: {},
  },
  admin: { fontId: SYSTEM_FONT_ID },
  customFonts: [],
};

/** fontId → FontDef（含 customFonts 逃生舱）。未知 id 回落系统字体。 */
export function resolveFont(
  fontId: string,
  customFonts: CustomFont[] = [],
): FontDef {
  const custom = customFonts.find((f) => f.id === fontId);
  if (custom) {
    return { id: custom.id, name: custom.name, family: custom.family, cssUrl: custom.cssUrl };
  }
  return FONT_MAP[fontId] || FONT_MAP[SYSTEM_FONT_ID];
}

/**
 * 拼装生效字体栈：所选字体 → 系统栈。不再恒带全站默认字体陪跑——
 * 所选字体缺的字形直接落系统栈（与前台 resolveFontForLocale 同口径）。
 */
export function buildFontStack(
  fontId: string,
  customFonts: CustomFont[] = [],
  systemStack: string = SYSTEM_FONT_STACK,
): string {
  const def = resolveFont(fontId, customFonts);
  return def.family ? `"${def.family}", ${systemStack}` : systemStack;
}

/** 需要加载的字体 CSS（仅所选字体一份；系统字体为空）。 */
export function fontCssUrls(
  fontId: string,
  customFonts: CustomFont[] = [],
): string[] {
  const def = resolveFont(fontId, customFonts);
  return def.cssUrl ? [def.cssUrl] : [];
}

export interface ResolvedFont {
  fontId: string;
  fontFamily: string;
  /** 完整字体栈（所选字体 → 前台系统栈），画布 --font-family-base 用。 */
  stack: string;
  fontCssUrls: string[];
  isSystemFont: boolean;
  /** 恒空：unicode-range 分片不做 preload（理由同 pc-semi）。 */
  preloadUrls: string[];
}

/**
 * 后台语言短码 → 前台 BCP47 locale（字体配置 locales 的键形态）。
 * 与 pc-semi/src/i18n/locale.ts 的归一口径一致；未知形态原样返回，
 * 解析时查不到槽位自然继承 storefront.default。
 */
export function normalizeFontLocale(code: string): string {
  const lower = (code || '').trim().toLowerCase();
  if (!lower) return 'zh-CN';
  if (lower.startsWith('en')) return 'en-US';
  if (lower === 'zh-hant' || lower === 'zh-tw' || lower === 'zh-hk') return 'zh-Hant';
  if (lower.startsWith('zh')) return 'zh-CN';
  return lower;
}

/**
 * 按 locale 解析前台生效字体（纯函数，与 pc-semi resolveFontForLocale
 * 同口径）：locales[locale] → storefront.default → 系统字体。
 * 装修编辑器画布用它还原对应语言的真实前台字体。
 */
export function resolveFontForLocale(
  cfg: FontSettingsConfig | null | undefined,
  locale: string,
): ResolvedFont {
  const conf = cfg && typeof cfg === 'object' ? cfg : DEFAULT_FONT_SETTINGS;
  const fontId =
    conf.storefront?.locales?.[normalizeFontLocale(locale)]?.fontId ||
    conf.storefront?.default?.fontId ||
    SYSTEM_FONT_ID;
  const def = resolveFont(fontId, conf.customFonts || []);
  return {
    fontId: def.id,
    fontFamily: def.family,
    stack: buildFontStack(def.id, conf.customFonts || [], STOREFRONT_SYSTEM_FONT_STACK),
    fontCssUrls: def.cssUrl ? [def.cssUrl] : [],
    isSystemFont: !def.cssUrl,
    preloadUrls: [],
  };
}

const loadedCss = new Set<string>();

/** 动态插入字体 CSS（已加载过的地址不重复插入；失败静默保留系统字体）。 */
export function ensureFontCss(urls: string[]): void {
  for (const url of urls) {
    if (!url || loadedCss.has(url)) continue;
    loadedCss.add(url);
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = url;
    link.dataset.fontCss = '1';
    document.head.appendChild(link);
  }
}

const ADMIN_FONT_CACHE_KEY = 'admin-font-settings-cache';

/** 把字体栈写到 --font-family-base（admin styles.css 的 body 已改走该变量）。 */
export function applyAdminFont(cfg: FontSettingsConfig): void {
  const fontId = cfg?.admin?.fontId || SYSTEM_FONT_ID;
  ensureFontCss(fontCssUrls(fontId, cfg?.customFonts || []));
  document.documentElement.style.setProperty(
    '--font-family-base',
    buildFontStack(fontId, cfg?.customFonts || []),
  );
  // 缓存整份配置：下次打开后台首帧即可应用（main.tsx），避免登录后
  // 才拉配置造成的字体切换闪动；服务端真值随后覆盖。
  try {
    localStorage.setItem(ADMIN_FONT_CACHE_KEY, JSON.stringify(cfg));
  } catch {
    /* 隐私模式等写失败不影响功能 */
  }
}

/** 首帧应用本地缓存的后台字体（无缓存 = 系统字体，零请求）。 */
export function applyCachedAdminFont(): void {
  try {
    const raw = localStorage.getItem(ADMIN_FONT_CACHE_KEY);
    if (!raw) return;
    const cfg = JSON.parse(raw) as FontSettingsConfig;
    if (cfg && typeof cfg === 'object') applyAdminFont(cfg);
  } catch {
    /* 缓存损坏忽略，保持系统字体 */
  }
}
