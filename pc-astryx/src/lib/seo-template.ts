/**
 * pc-astryx 移植自 pc-semi 同名文件（口径不变，尾巴线F SEO/TDK）。
 *
 * TDK 模板消费层（原版有 · v6.0.1 枢纽口径）。
 *
 * 后端 `GET /api/sys/seo/templates` 下发 siteName / 默认分享图 /
 * 五类模板（product/category/article/shop/other）；本模块镜像后端
 * `render_seo_template` / `resolve_seo_tdk` 渲染规则，admin 改模板
 * 后 PC 全站即时消费（60s Data Cache），不再逐页写死站名后缀。
 * 接口失败回落默认模板 + 站点名，店面不因 SEO 接口挂掉。
 */

export type SeoTemplateType = 'product' | 'category' | 'article' | 'shop' | 'other';

export interface SeoTemplate {
  title: string;
  description: string;
}

export interface SeoTemplateSettings {
  siteName: string;
  shareImage: string;
  shopTitle: string;
  shopDesc: string;
  shopKeywords: string;
  templates: Record<SeoTemplateType, SeoTemplate>;
}

const SERVER_API_BASE = (process.env.PC_API_BASE || 'https://shop.recy.cc').replace(/\/$/, '');

const DEFAULT_TITLES: Record<SeoTemplateType, string> = {
  product: '{productName} - {siteName}',
  category: '{categoryName} - {siteName}',
  article: '{articleTitle} - {siteName}',
  shop: '{shopName} - {siteName}',
  other: '{pageName} - {siteName}',
};

const DEFAULT_DESCRIPTIONS: Record<SeoTemplateType, string> = {
  product: '{productDesc}',
  category: '{categoryDesc}',
  article: '{articleDesc}',
  shop: '{shopDesc}',
  other: '',
};

const CONNECTORS = /[-–—|_·•/\\,，、:：;；>»›~～+]/;

function emptyTemplates(): Record<SeoTemplateType, SeoTemplate> {
  return {
    product: { title: '', description: '' },
    category: { title: '', description: '' },
    article: { title: '', description: '' },
    shop: { title: '', description: '' },
    other: { title: '', description: '' },
  };
}

/** 取模板设置（60s 缓存；失败回落空设置走默认模板）。 */
export async function getSeoTemplateSettings(): Promise<SeoTemplateSettings> {
  const fallback: SeoTemplateSettings = {
    siteName: '',
    shareImage: '',
    shopTitle: '',
    shopDesc: '',
    shopKeywords: '',
    templates: emptyTemplates(),
  };
  try {
    const response = await fetch(`${SERVER_API_BASE}/api/sys/seo/templates`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return fallback;
    const json: any = await response.json().catch(() => null);
    const data = json?.data ?? json;
    if (!data || typeof data !== 'object') return fallback;
    return {
      siteName: String(data.siteName || ''),
      shareImage: String(data.shareImage || ''),
      shopTitle: String(data.shopTitle || ''),
      shopDesc: String(data.shopDesc || ''),
      shopKeywords: String(data.shopKeywords || ''),
      templates: { ...emptyTemplates(), ...(data.templates || {}) },
    };
  } catch {
    return fallback;
  }
}

/** 模板渲染（镜像后端 render_seo_template：缺失变量连同相邻连接符去掉）。 */
export function renderSeoTemplate(
  template: string,
  vars: Record<string, string | undefined>,
): string {
  type Seg = { text: string } | { value: string | null };
  const segs: Seg[] = [];
  let rest = template;
  for (;;) {
    const open = rest.indexOf('{');
    if (open < 0) {
      if (rest) segs.push({ text: rest });
      break;
    }
    const close = rest.indexOf('}', open);
    if (close < 0) {
      segs.push({ text: rest });
      break;
    }
    if (open > 0) segs.push({ text: rest.slice(0, open) });
    const raw = vars[rest.slice(open + 1, close)]?.trim();
    segs.push({ value: raw ? raw : null });
    rest = rest.slice(close + 1);
  }
  let out = '';
  segs.forEach((seg, i) => {
    if ('value' in seg) {
      if (seg.value) out += seg.value;
      return;
    }
    let text = seg.text;
    const prevMissing = i > 0 && 'value' in segs[i - 1] && !(segs[i - 1] as { value: string | null }).value;
    const nextMissing =
      i + 1 < segs.length && 'value' in segs[i + 1] && !(segs[i + 1] as { value: string | null }).value;
    // 纯连接符段夹缺失变量只保留一份（镜像后端 render_seo_template）
    const pureConnector =
      text.trim().length > 0 && [...text].every((c) => /\s/.test(c) || CONNECTORS.test(c));
    if (pureConnector && (prevMissing || nextMissing)) {
      const presentBefore = segs.slice(0, i).some((s) => 'value' in s && s.value);
      const presentAfter = segs.slice(i + 1).some((s) => 'value' in s && s.value);
      if (!(nextMissing && !prevMissing && presentBefore && presentAfter)) return;
    } else {
      if (prevMissing) {
        while (text && (/\s/.test(text[0]) || CONNECTORS.test(text[0]))) text = text.slice(1);
      }
      if (nextMissing) {
        while (text && (/\s/.test(text[text.length - 1]) || CONNECTORS.test(text[text.length - 1]))) {
          text = text.slice(0, -1);
        }
      }
    }
    out += text;
  });
  const collapsed = out.split(/\s+/).filter(Boolean).join(' ');
  let start = 0;
  let end = collapsed.length;
  while (start < end && (/\s/.test(collapsed[start]) || CONNECTORS.test(collapsed[start]))) start += 1;
  while (end > start && (/\s/.test(collapsed[end - 1]) || CONNECTORS.test(collapsed[end - 1]))) end -= 1;
  return collapsed.slice(start, end);
}

export interface SeoTdkResult {
  title: string;
  description: string;
  siteName: string;
  shareImage: string;
}

/**
 * 对象 TDK 解析（镜像后端 resolve_seo_tdk 取值顺序）：
 * 自填 → 模板 → 描述正文兜底 → 首页描述；标题空回落名称 → 网站名称。
 */
export function resolveSeoTdk(
  settings: SeoTemplateSettings,
  objectType: SeoTemplateType,
  vars: Record<string, string | undefined>,
  options: {
    customTitle?: string;
    customDescription?: string;
    bodyText?: string;
    fallbackSiteName?: string;
  } = {},
): SeoTdkResult {
  const siteName = settings.siteName || options.fallbackSiteName || '';
  const tpl = settings.templates[objectType] || { title: '', description: '' };
  const titleTpl = tpl.title?.trim() || DEFAULT_TITLES[objectType];
  const descTpl = tpl.description?.trim() || DEFAULT_DESCRIPTIONS[objectType];
  const allVars = { ...vars, siteName: vars.siteName || siteName };

  let title = options.customTitle?.trim() || renderSeoTemplate(titleTpl, allVars);
  if (!title) {
    title =
      [vars.productName, vars.categoryName, vars.articleTitle, vars.shopName, vars.pageName]
        .map((v) => v?.trim())
        .find(Boolean) || siteName;
  }
  let description =
    options.customDescription?.trim() || renderSeoTemplate(descTpl, allVars);
  if (!description && options.bodyText?.trim()) {
    description = Array.from(options.bodyText.trim()).slice(0, 160).join('');
  }
  if (!description) description = settings.shopDesc || '';
  return { title, description, siteName, shareImage: settings.shareImage || '' };
}
