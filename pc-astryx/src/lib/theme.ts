/**
 * 后台「主题风格」→ CSS 变量（口径对齐 pc-semi src/lib/theme-style.ts）。
 *
 * 现 PC 由根布局服务端读 GET common/config/themeSettings，把 themeStyle
 * （字符串化 JSON，如 {"--general":"#65c4aa",...}）注入 :root，后台改色
 * 即全站换肤。pc-astryx 此前写死品牌蓝 #3d5efe 且不读主题，与现网
 * 青绿 #65c4aa 完全两色——这是 pc2「差好多」的第一色差来源。
 * 这里只做解析 + 派生 pc2 自有别名，不引 Semi 别名（Astryx 无对应变量面）。
 */

export type ThemeVars = Record<string, string>;

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
/** 后台值含这些字符说明不是普通色值/长度，丢弃防 CSS 注入（同 pc-semi）。 */
const UNSAFE_RE = /[;{}<>\\]/;

export function parseThemeStyle(raw: unknown): ThemeVars {
  if (typeof raw !== 'string' || !raw.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== 'object') return {};
  const vars: ThemeVars = {};
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (!key.startsWith('--')) continue;
    if (typeof value !== 'string' && typeof value !== 'number') continue;
    const text = String(value).trim();
    if (!text || UNSAFE_RE.test(text)) continue;
    vars[key] = text;
  }
  return vars;
}

export function hexToRgb(hex: string): [number, number, number] | null {
  const matched = HEX_RE.exec((hex || '').trim());
  if (!matched) return null;
  let body = matched[1];
  if (body.length === 3) body = body.split('').map((c) => c + c).join('');
  const num = Number.parseInt(body, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * 生成注入 CSS：后台变量原样下发 + 派生
 * - --general-rgb（rgba 叠加用）
 * - --pc2-brand / --pc2-brand-dark / --pc2-brand-soft / --pc2-price
 *   （pc2 自有类与装修样式统一消费这组别名，单一出处）
 * 无有效变量返回空串，页面回落 globals.css 默认皮肤（与 pc-semi 默认
 * --general:#1456f0 同值，不再用 Astryx 中性蓝冒充品牌色）。
 */
export function themeVarsToCss(vars: ThemeVars): string {
  const entries = Object.entries(vars);
  if (!entries.length) return '';
  const declarations = entries.map(([key, value]) => `${key}:${value};`);
  const general = vars['--general'] || vars['--main-bg'] || '';
  const rgb = general ? hexToRgb(general) : null;
  if (rgb) declarations.push(`--general-rgb:${rgb.join(',')};`);
  if (general) declarations.push(`--pc2-brand:${general};`);
  const dark = vars['--primary-dark-2'] || general;
  if (dark) declarations.push(`--pc2-brand-dark:${dark};`);
  const soft = vars['--primary-light-9'] || vars['--vice-bg'] || '';
  if (soft) declarations.push(`--pc2-brand-soft:${soft};`);
  const price = vars['--price'] || dark;
  if (price) declarations.push(`--pc2-price:${price};`);
  return `:root{${declarations.join('')}}`;
}
