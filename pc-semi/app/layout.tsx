import type { Metadata, Viewport } from 'next';
import './semi.css';
import './pc-global-utils.scss';
import './globals.scss';
import GlobalSideTools from '@/components/GlobalSideTools';
import PrivacyConsent from '@/components/PrivacyConsent';
import MobileRedirect from '@/components/MobileRedirect';
import VisitLogger from '@/components/VisitLogger';
import I18nProvider from '@/i18n/I18nProvider';
import PcGeoLocaleInit from '@/components/PcGeoLocaleInit';
import { getHeaderBootstrap, getPcNavSeed, getRegionSeed } from '@/lib/api';
import PcNavSeedProvider from '@/components/PcNavSeedProvider';
import RegionSeedProvider from '@/components/RegionSeedProvider';
import type { RegionSeed } from '@/lib/region-seed';
import { PC_HEADER_BOOTSTRAP_ID } from '@/lib/header-bootstrap';
import { loadTheme } from '@/lib/theme-server';
import { getOpsCodeSettings, opsVerification } from '@/lib/ops-code';
import { getSeoTemplateSettings } from '@/lib/seo-template';
import OpsCodeSnippet from '@/components/OpsCodeSnippet';
import { currencyCodeFrom, setPriceDisplayConfig, setServerCurrency } from '@/lib/currency';
import { setBuyStyleConfig } from '@/lib/buy-style';
import { setSystemModeConfig } from '@/lib/system-mode';
import { buildMemberNavSeed } from '@/lib/member-nav-seed';
import MemberNavSeedProvider from '@/components/MemberNavSeedProvider';
import { resolveFontForLocale } from '@/lib/font-settings';
import { buildLocaleAlternates } from '@/i18n/locale';
import { mobileAlternateMedia } from '@/lib/seo-mobile';
import { loadServerLocale, resolveRequestLocale } from '@/i18n/server';
import { getServerTiming, SERVER_TIMING_SCRIPT_ID } from '@/lib/server-timing';
import { headers } from 'next/headers';
import { setStorageUrl } from '@/lib/image';

const SITE_URL = (process.env.PC_SITE_URL || 'https://battery.recy.cc').replace(/\/$/, '');
const SITE_NAME = '万物新生';
const SITE_TITLE = '万物新生 · 退役动力电池循环利用产业服务平台';
const SITE_DESCRIPTION = '万物新生，退役动力电池循环利用产业服务平台，安全合规、高效协同、绿色循环。';
/** 站点默认社交分享图（当前仅 500×500 应用图标可作为可靠兜底；见 docs/seo-responsive-audit.md 残留项）。 */
const SITE_OG_IMAGE = '/icon.png';
const SITE_OG_IMAGE_WIDTH = 500;
const SITE_OG_IMAGE_HEIGHT = 500;

/**
 * 站点级 SEO 元数据：接后台 base 配置（对齐旧版 app.vue useHead）。
 * - title = shopTitle（poweredByStatus != 1 时拼 "-powered by nextrade"，与旧版一致）
 * - description/keywords = shopDesc/shopKeywords；favicon = icoImg
 * 子页面 generateMetadata 仍可覆盖 title。
 */
export async function generateMetadata(): Promise<Metadata> {
  const [base, ops, seo] = await Promise.all([
    getHeaderBootstrap(),
    getOpsCodeSettings(),
    getSeoTemplateSettings(),
  ]);
  const config = base?.base || null;
  const shopTitle = String(config?.shopTitle || SITE_NAME);
  // 网站名称/默认分享图（原版有 · v6.0.1）：admin SEO 模板页配置，
  // 空回落商城名称/标题后缀/站点名；分享图空回落站点图标
  const siteName =
    seo.siteName || String(config?.shopName || config?.shopTitleSuffix || SITE_NAME);
  const shareImage = seo.shareImage || SITE_OG_IMAGE;
  const poweredByStatus = Number(config?.poweredByStatus ?? 0);
  const title = poweredByStatus !== 1 ? `${shopTitle}-powered by nextrade` : shopTitle;
  const description = String(config?.shopDesc || SITE_DESCRIPTION);
  const keywordsRaw = String(config?.shopKeywords || '');
  const icoImg = String(config?.icoImg || '');
  // 当前请求语言（URL 前缀 > cookie）与内部路径（middleware 注入 x-pathname）：
  // 全站默认 canonical/hreflang 按当前页自指，页面级 generateMetadata 可覆盖。
  const locale = resolveRequestLocale();
  const currentPath = headers().get('x-pathname') || '/';
  // PC↔H5 alternate（SEO 缺口 6）：Next metadata alternates.media 原生
  // 输出 <link rel="alternate" media="only screen and (max-width: 640px)">，
  // 按 x-pathname/x-search 推导 H5 对应页，无法映射不输出。自带
  // alternates 的页面会整段覆盖此处，须各自 withMobileAlternate 补齐。
  const mobileMedia = mobileAlternateMedia(
    currentPath,
    headers().get('x-search') || '',
    String(config?.h5Domain || ''),
    SITE_URL,
  );
  const alternates = {
    ...buildLocaleAlternates(currentPath, locale),
    ...(mobileMedia ? { media: mobileMedia } : {}),
  };
  // 站长验证 meta（后台「运营代码与验证」，平台管理员配置）：六平台
  // 验证码 SSR 直出 <head>，站长平台抓取首页 HTML 即可校验；未配置
  // 时 verification 为 undefined、不输出任何验证 meta。
  const verification = opsVerification(ops);
  return {
    metadataBase: new URL(SITE_URL),
    // 子页面只写页名，站名后缀由模板统一拼（摘逐页写死后缀）；
    // 对象页模板渲染标题用 title.absolute 绕过本模板
    title: { default: title, template: `%s · ${siteName}` },
    description,
    alternates,
    keywords: keywordsRaw ? keywordsRaw.split(',').map((item) => item.trim()).filter(Boolean) : undefined,
    ...(icoImg ? { icons: { icon: icoImg } } : {}),
    applicationName: siteName,
    manifest: '/manifest.webmanifest',
    ...(verification ? { verification } : {}),
    // iOS Safari 会把疑似电话/邮箱/地址的文本自动转成链接，PC 商城不需要该行为
    formatDetection: { telephone: false, email: false, address: false },
    appleWebApp: { capable: true, title: shopTitle || SITE_NAME, statusBarStyle: 'default' },
    openGraph: {
      type: 'website',
      locale: locale.replace('-', '_'),
      siteName,
      title,
      description,
      url: `${SITE_URL}${alternates.canonical === '/' ? '' : alternates.canonical}`,
      images: [
        {
          url: shareImage,
          ...(shareImage === SITE_OG_IMAGE
            ? { width: SITE_OG_IMAGE_WIDTH, height: SITE_OG_IMAGE_HEIGHT }
            : {}),
          alt: siteName,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [shareImage],
    },
    // 说明：此处不再声明 robots.index/follow。Next 会为 404 自动注入
    // `<meta name="robots" content="noindex"/>`，若根布局再输出 index,follow 会形成冲突指令。
    // 普通页面不输出 robots meta 即等价 index,follow；Googlebot 的增强抓取指令用 other 单独声明。
    other: {
      googlebot: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    },
  };
}

/**
 * 显式 viewport：保证移动端按设备宽度渲染，并补充主题色 / 刘海屏安全区。
 * - 不设置 maximumScale / userScalable:false，避免禁用缩放（可访问性要求）；
 * - themeColor 取后台「装修 → 主题风格」的 --general，与 manifest.theme_color、
 *   页面主色同一来源；后台改色后移动端浏览器 UI（地址栏 / 状态栏）同步变化。
 */
export async function generateViewport(): Promise<Viewport> {
  const { primary } = await loadTheme();
  return {
    width: 'device-width',
    initialScale: 1,
    viewportFit: 'cover',
    colorScheme: 'light',
    themeColor: primary,
  };
}

const organizationJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: SITE_NAME,
  url: SITE_URL,
  logo: `${SITE_URL}${SITE_OG_IMAGE}`,
  description: SITE_DESCRIPTION,
  areaServed: 'CN',
};

function websiteJsonLd(lang: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    url: SITE_URL,
    inLanguage: lang,
    description: SITE_DESCRIPTION,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${SITE_URL}/search?keyword={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

/** 转义 `<` 与行分隔符，避免 JSON 提前结束内联 script */
function serializeHeaderBootstrap(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // 布局链分段计时（HP-10）：本函数的数据段整体记为 layout 段。
  const timing = getServerTiming();
  const layoutStartedAt = performance.now();

  // 头部公共数据（Logo / 语言 / 货币）在服务端并发预取，随首屏 HTML 一起下发，
  // 避免客户端各子模块逐个请求导致 «我的/购物车已出现、语言与 Logo 后出现» 的观感。
  // 主题风格同批预取：后台可自定义主题色，服务端直接渲染成 :root 变量，首屏即生效无闪烁。
  //
  // HP-05 并发化：地区种子与语言包此前排在这批之后串行等待，但二者只依赖
  // headers/cookies 与语言判定、与第一批互无数据依赖。现改为五路同批启动
  // （先建 promise、后统一 await），关键路径由「第一批 + 尾巴 A + 尾巴 B」
  // 压回单批并发的量级；主题/语言/地区仍全部在 SSR 内定稿，无闪烁、无串味。
  const headerBootstrapPromise = getHeaderBootstrap();
  const themePromise = loadTheme();
  const opsPromise = getOpsCodeSettings();
  // 头部导航种子（性能专项阶段 1）：与第一批同批启动，300s 缓存；
  // 经 context 注入三处头部，客户端挂载不再 fetch getNav。
  const navSeedPromise = getPcNavSeed();

  let serverRate: string | number | null = null;
  let serverSymbol: string | null = null;
  let serverCurrencyName: string | null = null;
  let serverLang = 'zh-CN';
  let regionSeed: RegionSeed | null = null;
  let regionSeedPromise: Promise<RegionSeed | null> | null = null;
  let currentPath = '/';
  let localePromise: Promise<void> | null = null;
  try {
    const { cookies, headers } = await import('next/headers');
    // html lang SSR 输出（对齐旧版 app.vue htmlAttrs.lang = XLocaleCode）；
    // 语言判定优先级：URL 前缀（x-locale）> locale cookie > 默认 zh-CN
    serverLang = resolveRequestLocale();
    // 非 zh/en 的翻译不在构建产物里，按当前语言拉取并注册（内置语言在
    // loadServerLocale 内直接跳过）；在此处启动、渲染前 await，保证 SSR
    // 文案即为所选语言。
    localePromise = loadServerLocale(serverLang);
    // 顶栏地区：加载前先解析（手动选择 Cookie 优先，否则按来访 IP 定位），
    // SSR 首屏直出真实地区，不再闪装修配置里的默认文案。此处只启动不等待，
    // 与第一批并发推进。
    const headerList = headers();
    currentPath = headerList.get('x-pathname') || '/';
    // 访客 IP 信任链（与后端 client_ip 同口径）：nginx 覆写的 x-real-ip
    // 优先（外部伪造会被覆盖）；x-forwarded-for 是追加语义，只认末段
    // （首段可由客户端伪造，曾实证伪造 XFF 改定位）。
    const visitorIp =
      headerList.get('x-real-ip')?.trim() ||
      headerList.get('x-forwarded-for')?.split(',').at(-1)?.trim() ||
      null;
    // 性能专项阶段 1：手动选择 Cookie 路径 SSR 首帧定稿不变；无有效 Cookie
    // 时 IP 定位拆出硬等待（deferIpLocate），顶栏先显「全国」、挂载后补定位。
    // XFF 信任链/无效 Cookie 自愈口径不变（地区修复批）。
    regionSeedPromise = getRegionSeed(visitorIp, cookies().get('userProvinceId')?.value || null, {
      deferIpLocate: true,
    });
    const raw = cookies().get('currentCurrencyData')?.value;
    if (raw) {
      const parsed = JSON.parse(decodeURIComponent(raw));
      serverRate = parsed?.rate ?? null;
      // 换币后的符号也要用于 SSR，否则首屏先渲染默认 ¥、hydration 后才变成所选币种
      serverSymbol = parsed?.symbol ?? null;
      serverCurrencyName = parsed?.name ?? null;
    }
  } catch {
    /* cookie 缺失时按默认汇率 1 处理 */
  }

  const [headerBootstrap, theme, ops, navSeed] = await Promise.all([
    headerBootstrapPromise,
    themePromise,
    opsPromise,
    navSeedPromise,
  ]);
  const themeCss = theme.css;

  // 后台 base 配置注入：storageUrl（图片相对路径拼接）+ 默认货币符号。
  // 换币 cookie（currentCurrencyData）在服务端读取快照注入，保证 SSR 与客户端 hydration 价格一致。
  const base = headerBootstrap?.base;
  setStorageUrl(base?.storageUrl);
  if (regionSeedPromise) {
    const regionStartedAt = performance.now();
    try {
      regionSeed = await regionSeedPromise;
    } catch {
      regionSeed = null;
    }
    timing.mark('region', performance.now() - regionStartedAt);
  }
  setServerCurrency(
    serverSymbol || base?.dollarSign,
    serverRate,
    currencyCodeFrom(serverCurrencyName, serverSymbol || base?.dollarSign),
  );
  // 后台「价格显示设置」：SSR 价格缩写（万/K/M…）与客户端共用同一份配置
  setPriceDisplayConfig(headerBootstrap?.priceDisplay);
  // 后台「购买按钮样式设置」：SSR 与客户端共用同一份全局购买样式配置
  setBuyStyleConfig(headerBootstrap?.buyStyle);
  // 后台「系统模式」（我方新增）：SSR 与客户端共用同一份模式配置，入口级门控首屏即生效
  setSystemModeConfig(headerBootstrap?.systemMode);
  // 会员中心左栏配置种子：base（发票开关）+ authGate（实名开关）+ 系统模式
  // 服务端注水，经 context prop 传给左栏（模块状态跨不过 RSC/client 两图），
  // 3 个开关项首屏直出、不再挂载后补（对齐原版 app.vue await 配置后渲染）
  const memberNavSeed = buildMemberNavSeed(
    headerBootstrap?.base,
    headerBootstrap?.authGate,
    headerBootstrap?.systemMode,
  );
  // 后台「网站字体设置」：按当前语言解析生效字体，SSR 直出 CSS 链接与
  // --font-family-base 变量（globals.scss 的 body 字体栈消费），首屏即生效。
  const font = resolveFontForLocale(headerBootstrap?.fontSettings, serverLang);
  const fontCss = `:root{--font-family-base:${font.stack}}`;
  // 字体切片 CSS 异步注入脚本：普惠体 font.css 压缩后仍约 155KB（500 个
  // @font-face 分片声明），作阻塞 stylesheet 会拖住首屏渲染。改由 body
  // 顶部内联脚本在 HTML 解析期即发起非阻塞加载，文字先以系统字体呈现、
  // font-display: swap 加载完再替换；加载失败静默保留系统字体。
  const fontLoadScript = font.fontCssUrls.length
    ? font.fontCssUrls
        .map(
          (href) =>
            `(function(){var l=document.createElement('link');l.rel='stylesheet';l.href=${JSON.stringify(href)};document.head.appendChild(l);})();`,
        )
        .join('')
    : '';

  // 语言包已与第一批同批启动（见上方），这里只做渲染前的完成等待，
  // 保证子页面 getServerT 读到的是已注册的所选语言资源。
  if (localePromise) await localePromise;

  timing.mark('layout', performance.now() - layoutStartedAt);

  return (
    <html lang={serverLang}>
      <body>
        {/* 运营头部代码（后台「运营代码与验证」headCode）：页面最前部
            执行的代码位，SSR 直出；未配置时渲染为 null 零影响。 */}
        <OpsCodeSnippet code={ops?.headCode} />
        {/* 后台主题风格 → :root CSS 变量。必须排在所有样式表之前，才能被
            globals.scss / cart-modern.scss 里的 var(--general, …) 兜底链正确消费。 */}
        {themeCss ? <style id="pc-theme-vars" dangerouslySetInnerHTML={{ __html: themeCss }} /> : null}
        {/* 网站字体（后台「网站字体设置」）：仅当前语言明确配置的网络字体
            切片 CSS，异步注入不阻塞首屏（见上方 fontLoadScript）；系统
            字体时零字体请求。不做 preload——分片命中不可预知，预加载会
            绕过按需选择并与首屏资源抢带宽。 */}
        {fontLoadScript ? (
          <script id="pc-font-loader" dangerouslySetInnerHTML={{ __html: fontLoadScript }} />
        ) : null}
        <style id="pc-font-vars" dangerouslySetInnerHTML={{ __html: fontCss }} />
        {/* 平台图标字体 iconfont-pc：对齐旧版 view/pc/assets/css/global.css 顶部 @import。
            各模块标题箭头、客服/收藏等 iconfont-pc 类仍在用，依赖这份字体样式。
            App Router 的 head 由框架管理，这里放在 body 顶部同样会被浏览器加载。
            2026-11-15：分类楼层图标（营销通栏左栏 / 全部分类下拉）已全面切换 IconPark
            （内嵌 SVG），原 iconfont-tig 字体链接随之删除；iconfont-pc 换到与后台
            index.html 一致的现行构建 font_4389188_6kr776u0szi（逐类核对为旧构建超集）。 */}
        <link rel="stylesheet" href="https://at.alicdn.com/t/c/font_4389188_6kr776u0szi.css" />
        {/* 会员页单独打点（阶段 0）：layout/region 分段内联 JSON，与首页
            pc-server-timing 同 id 同口径；只含段名与毫秒。 */}
        {currentPath === '/member' || currentPath.startsWith('/member/') ? (
          <script
            id={SERVER_TIMING_SCRIPT_ID}
            type="application/json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(timing.list()) }}
          />
        ) : null}
        <script
          id={PC_HEADER_BOOTSTRAP_ID}
          type="application/json"
          dangerouslySetInnerHTML={{ __html: serializeHeaderBootstrap(headerBootstrap) }}
        />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify([organizationJsonLd, websiteJsonLd(serverLang)]) }} />
        <I18nProvider>
          {/* 首访 IP 定位 → 自动匹配语言/货币（仅首次、无偏好 Cookie 时） */}
          <PcGeoLocaleInit />
          <RegionSeedProvider seed={regionSeed}>
            <PcNavSeedProvider seed={navSeed}>
              <MemberNavSeedProvider seed={memberNavSeed}>{children}</MemberNavSeedProvider>
              {/* 全站右下角悬浮工具栏：AI 导购（第一位）+ 购物车 + 后台侧边导航 + 客服 + 回到顶部。
                  对齐旧版 view/pc 首页 ElevatorList（贴边形态）与 GlobalSideTools（浮动形态）。
                  放在 PcNavSeedProvider 内读 sidebarNav 种子，不再客户端重取 getNav。 */}
              <GlobalSideTools />
            </PcNavSeedProvider>
          </RegionSeedProvider>
          {/* 移动端浏览器自动跳 H5（autoRedirect=1 时，对齐旧版 app.vue handlerToMobile） */}
          <MobileRedirect />
          {/* 访问统计埋点（对齐旧版 StatisticLog：/api/common/log，isNew/click 跨天判断） */}
          <VisitLogger />
          {/* Cookie 隐私偏好（对齐旧版 PrivacyConsent：仅跨境演示站 NEXT_PUBLIC_PC_DEMO=1 渲染） */}
          {process.env.NEXT_PUBLIC_PC_DEMO === '1' ? <PrivacyConsent /> : null}
        </I18nProvider>
        {/* 运营底部代码（bodyCode，统计代码位）与 PC 端客服 JS 代码
            （kefuJavascript，原版客服设置字段）：页面底部执行，SSR
            直出不阻塞渲染；未配置时均为 null。与内置客服浮窗并行
            生效、互不排斥（原版口径）。 */}
        <OpsCodeSnippet code={ops?.bodyCode} />
        <OpsCodeSnippet code={ops?.kefuJavascript} />
      </body>
    </html>
  );
}
