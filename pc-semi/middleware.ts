import { NextRequest, NextResponse } from 'next/server';
import { LOCALE_COOKIE, localizedPath, splitLocalePrefix } from './src/i18n/locale';
import {
  buildH5Url,
  fetchSeoBaseConfig,
  isCrawlerUserAgent,
  isMobileUserAgent,
  mapPcPathToH5,
} from './src/lib/seo-mobile';

/**
 * 中间件做两件事（顺序很重要）：
 *
 * 1) 旧驼峰 URL → 全小写 URL（308）。
 *    背景：2026-11-07 起 PC 路由目录统一为全小写，旧站（vue-router 大小写不敏感）对外暴露的
 *    驼峰链接需要 301/308 到新路径。**这一步必须放在中间件里**，不能写成 next.config 的
 *    redirects：Next 的 redirects 规则匹配是大小写不敏感的，`/member/coupon/List` 这条规则
 *    会连 `/member/coupon/list` 一起命中，于是把页面 308 到它自己，浏览器报
 *    ERR_TOO_MANY_REDIRECTS（实测过：/member/coupon/list、/article/news/list 等都打不开）。
 *    这里用 JS 比较 pathname 与 pathname.toLowerCase()，只有真的含大写字母才跳，不会自指。
 *
 * 2) 会员中心服务端登录守卫（对应旧版 Nuxt middleware: auth）。
 *    token 登录后同时写入 localStorage 与 accessToken cookie（LoginClient / oauth callback）。
 *    无 token 或 JWT 已过期 → 307 到 /login?redirect=<原路径+query>；有效 → 直接 SSR。
 *    注意：cookie 缺失但 localStorage 仍有 token 的窗口（例如登录超过 7 天）会被要求重新登录，
 *    由客户端 MemberAuthGuard 负责把 cookie 同步回 localStorage，尽量减少该窗口。
 */

function isExpiredToken(token: string): boolean {
  try {
    const payloadPart = token.split('.')[1] ?? '';
    const normalized = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(normalized)) as { exp?: number };
    if (typeof payload.exp === 'number') return payload.exp * 1000 < Date.now();
    return false;
  } catch {
    // 非标准 JWT（如后端下发的非三段式 token）：不在此判断，放行由接口层兜底
    return false;
  }
}

/**
 * 构造对外的绝对 URL。
 *
 * Next 14 的 `request.nextUrl` 用的是**进程自身监听地址**（生产由
 * `next start -H 127.0.0.1 -p 3005` 启动，见 next-server.js 的 initURL），
 * 不是反向代理转发来的请求 Host；直接 `nextUrl.clone()` 会把 308/307
 * 指到 `localhost:3005`，浏览器打不开。因此重定向必须按请求头取对外地址：
 * 优先 `x-forwarded-host/proto`（nginx 设置），回退到 `host`。
 */
function externalUrl(request: NextRequest, pathname: string, search = ''): URL {
  const proto =
    request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(/:$/, '');
  const host =
    request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? request.nextUrl.host;
  return new URL(`${pathname}${search}`, `${proto}://${host}`);
}

/** 放行并注入内部请求头：x-pathname=内部（剥前缀后）路径，供 layout 生成 canonical/hreflang。 */
function passThrough(request: NextRequest, internalPath: string, prefixLocale: string | null) {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-pathname', internalPath);
  // x-search 供 layout 推导 H5 alternate（文章/分类靠 query 定位对象）
  requestHeaders.set('x-search', request.nextUrl.search);
  if (prefixLocale) requestHeaders.set('x-locale', prefixLocale);
  return NextResponse.next({ request: { headers: requestHeaders } });
}

/**
 * Server-Timing 响应头透传（会员中心性能专项阶段 0）：middleware 可观测段
 * （自身耗时）+ 路由类（member/public）写标准响应头，curl/浏览器均可采集；
 * 渲染分段走内联 pc-server-timing（见 server-timing.ts）。只含段名/毫秒/
 * 路由类，不含用户与业务数据。
 */
function withServerTiming(response: NextResponse, startedAt: number, internalPath: string): NextResponse {
  const dur = Math.round((performance.now() - startedAt) * 10) / 10;
  const routeClass = internalPath === '/member' || internalPath.startsWith('/member/') ? 'member' : 'public';
  response.headers.set('Server-Timing', `middleware;dur=${dur}, route;desc="${routeClass}"`);
  return response;
}

/**
 * 站长验证文件托管（后台「运营代码与验证」配置，论坛帖 477914 批次）：
 * 站长平台要求把验证文件放在域名根目录（如 /baidu_verify_xxx.html），
 * 根路径被 [...slug] 兜底页占用、无法放静态文件，故在中间件按配置的
 * 文件名精确拦截：请求路径是根级单个 .html/.txt 文件名且与配置的
 * verifyFileName 逐字相等时，直接返回 verifyFileContent。
 *
 * 安全边界：只响应配置的**单个**文件名精确匹配，不做任何目录映射/
 * 路径拼接（后端保存时已校验文件名格式），无路径穿越面；未配置时
 * 恒不响应。配置经公开端点读取，进程内缓存 60s（与 theme-server
 * 同量级），站长平台抓取频率极低，不给正常页面请求加任何开销——
 * 只有根级 .html/.txt 路径才会走到这里。
 */
const VERIFY_FILE_PATH_RE = /^\/[^/]+\.(?:html|txt)$/;
let verifyFileMemo: { at: number; name: string; content: string } | null = null;

async function serveVerifyFile(pathname: string): Promise<NextResponse | null> {
  if (!VERIFY_FILE_PATH_RE.test(pathname)) return null;
  try {
    if (!verifyFileMemo || Date.now() - verifyFileMemo.at > 60_000) {
      const base = (process.env.PC_API_BASE || 'https://shop.recy.cc').replace(/\/$/, '');
      const response = await fetch(`${base}/api/common/config/opsCode`, {
        signal: AbortSignal.timeout(2000),
      });
      const json: any = response.ok ? await response.json().catch(() => null) : null;
      const data = json?.data ?? json ?? {};
      verifyFileMemo = {
        at: Date.now(),
        name: String(data?.verifyFileName || ''),
        content: String(data?.verifyFileContent || ''),
      };
    }
    if (verifyFileMemo.name && verifyFileMemo.content && pathname === `/${verifyFileMemo.name}`) {
      const type = verifyFileMemo.name.toLowerCase().endsWith('.txt')
        ? 'text/plain; charset=utf-8'
        : 'text/html; charset=utf-8';
      return new NextResponse(verifyFileMemo.content, {
        headers: { 'content-type': type, 'cache-control': 'public, max-age=300' },
      });
    }
  } catch {
    // 后端不可用时不拦截，落回正常页面流程（[...slug] 404）
  }
  return null;
}

/**
 * 大小写归一化目标路径：/product/、/item/、/category/ 之后的 slug 段
 * 大小写敏感（productSn 如 SN0000007 小写化后后端查不到、详情 500；
 * seoIdentification 亦按原样解析），该段及其后一律保留原样，
 * 只小写化语言前缀与路由前缀本身（/EN/Product/SN0000007 → /en/product/SN0000007）。
 * 非 slug 路由保持全路径小写化（旧驼峰链接归一）。
 */
const SLUG_ROUTE_PREFIXES = new Set(['product', 'item', 'category']);

function lowerCasePathPreservingSlug(pathname: string): string {
  const segments = pathname.split('/');
  // segments[0] 恒为 ''（前导斜杠）；slug 路由段位置：无语言前缀时为 1，
  // 带已登记语言前缀（/en/...）时为 2。
  let slugRouteIndex = 1;
  if (!SLUG_ROUTE_PREFIXES.has((segments[1] || '').toLowerCase())) {
    const { locale } = splitLocalePrefix(pathname);
    if (locale && SLUG_ROUTE_PREFIXES.has((segments[2] || '').toLowerCase())) {
      slugRouteIndex = 2;
    } else {
      return pathname.toLowerCase();
    }
  }
  const prefix = segments.slice(0, slugRouteIndex + 1).join('/').toLowerCase();
  const rest = segments.slice(slugRouteIndex + 1).join('/');
  return rest ? `${prefix}/${rest}` : prefix;
}


/**
 * 商品 canonical 归一（SEO slug 全链）：/product/{id}、/product/{sn}、
 * /product/{错slug}.{sn}、/item/{sn} 一律 308 到带名规范形态
 * /product/{seoIdentification}.{productSn}（无标识时 /product/{sn}）。
 * 必须在 middleware 做：详情页流式渲染先 flush shell，组件内
 * permanentRedirect 只剩客户端导航、HTTP 状态仍 200（实测）。
 * 详情接口结果进程内缓存 60s；接口不可用时放行不拦截。
 */
const productCanonicalMemo = new Map<string, { at: number; path: string }>();

async function productCanonicalPath(internalPath: string): Promise<string | null> {
  const m = internalPath.match(/^\/(?:product|item)\/([^/]+)$/);
  if (!m) return null;
  const seg = decodeURIComponent(m[1]);
  const dot = seg.lastIndexOf('.');
  const key = dot > 0 && dot < seg.length - 1 ? seg.slice(dot + 1) : seg;
  if (!key) return null;
  const hit = productCanonicalMemo.get(key);
  if (hit && Date.now() - hit.at < 60_000) {
    return hit.path && hit.path !== internalPath ? hit.path : null;
  }
  try {
    const base = (process.env.PC_API_BASE || 'https://shop.recy.cc').replace(/\/$/, '');
    const numeric = /^\d+$/.test(key);
    const url = numeric
      ? `${base}/api/product/product/detail?id=${key}`
      : `${base}/api/product/product/detail?sn=${encodeURIComponent(key)}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
    const json: any = response.ok ? await response.json().catch(() => null) : null;
    const item = json?.data?.item;
    const sn = String(item?.productSn || '').trim();
    const slug = String(item?.seoIdentification || '').trim().toLowerCase();
    const path = sn ? (slug ? `/product/${slug}.${sn}` : `/product/${sn}`) : '';
    productCanonicalMemo.set(key, { at: Date.now(), path });
    return path && path !== internalPath ? path : null;
  } catch {
    return null;
  }
}

export async function middleware(request: NextRequest) {
  const middlewareStartedAt = performance.now();
  const { pathname, search } = request.nextUrl;

  // 1) 大小写归一化：只在实际存在大写字母时跳，目标就是小写路径本身，绝不会自指。
  //    slug 路由（/product//item//category/）的 slug 段保大小写，见上。
  const lowerPath = lowerCasePathPreservingSlug(pathname);
  if (pathname !== lowerPath) {
    return NextResponse.redirect(externalUrl(request, lowerPath, search), 308);
  }

  // 1.5) 站长验证文件：根级文件名与后台配置精确匹配时直接返回文件
  // 内容（放在语言前缀处理之前——验证文件只在域名根、不带语言前缀）。
  const verifyResponse = await serveVerifyFile(pathname);
  if (verifyResponse) return verifyResponse;

  // 2) 语言前缀（SEO hreflang）：/en/... 剥离前缀 rewrite 到内部路径，
  //    并注入 x-locale 请求头（服务端语言判定最高优先级），同时种 locale cookie，
  //    让后续无前缀导航与客户端 i18n 保持该语言。无前缀路径行为与此前完全一致。
  const { locale: prefixLocale, path: internalPath } = splitLocalePrefix(pathname);

  // 2.5) 手机 UA 服务端跳转 H5 对应页（SEO 缺口 6，原版有 · v6 SSR 中间件
  // 302 口径；此前只有客户端 MobileRedirect，收录检查判「靠浏览器脚本」）。
  // 条件全满足才跳：GET/HEAD + 手机 UA + 非爬虫 UA + 可映射的公开页 +
  // 后台 autoRedirect=1（读不到配置默认关）。/mobile、/pcmobile 不进
  // middleware（matcher 已排除）；/activity 自定义页与装修预览不跳
  // （与客户端 MobileRedirect 同口径）；桌面与爬虫永不跳。
  if (request.method === 'GET' || request.method === 'HEAD') {
    const ua = request.headers.get('user-agent') || '';
    if (
      isMobileUserAgent(ua) &&
      !isCrawlerUserAgent(ua) &&
      internalPath !== '/activity' &&
      !internalPath.startsWith('/activity/') &&
      !request.nextUrl.searchParams.get('previewId')
    ) {
      const suffix = mapPcPathToH5(internalPath, request.nextUrl.searchParams);
      if (suffix !== null) {
        const seoConfig = await fetchSeoBaseConfig();
        if (seoConfig?.autoRedirect) {
          const target = buildH5Url(
            seoConfig.h5Domain,
            suffix,
            externalUrl(request, '/').origin,
          );
          // 防循环：目标与当前地址相同（h5Domain 误配回 PC 页）时不跳
          if (target !== externalUrl(request, pathname, search).toString()) {
            const response = NextResponse.redirect(target, 302);
            response.headers.set('Vary', 'User-Agent');
            response.headers.set('Cache-Control', 'private, no-store');
            return withServerTiming(response, middlewareStartedAt, internalPath);
          }
        }
      }
    }
  }

  // 2.6) 商品 canonical 归一（编号/错 slug/item 形态 308 到带名形态）
  if (request.method === 'GET' || request.method === 'HEAD') {
    const canonical = await productCanonicalPath(internalPath);
    if (canonical) {
      const target = localizedPath(canonical, prefixLocale ?? undefined);
      return withServerTiming(
        NextResponse.redirect(externalUrl(request, target, search), 308),
        middlewareStartedAt,
        internalPath,
      );
    }
  }

  // 3) 会员中心登录守卫（按内部路径判断；/login、/register 及其历史别名直接放行）
  if (internalPath === '/member' || internalPath.startsWith('/member/')) {
    // reset（找回密码）与 bindmobilephone（微信首登绑手机）同样是未登录可达页：
    // 二者都没有 token 即可进入，纳入守卫会把找回密码跳回登录页成死循环、
    // 把微信首登绑手机流程拦断（体检 A 组 2026-11-22 修复）。
    if (/^\/member\/(login|register|reset|bindmobilephone)\/?$/.test(internalPath)) {
      return withServerTiming(passThrough(request, internalPath, prefixLocale), middlewareStartedAt, internalPath);
    }
    const token = request.cookies.get('accessToken')?.value;
    if (!token || isExpiredToken(token)) {
      const url = externalUrl(request, localizedPath('/login', prefixLocale ?? undefined));
      url.searchParams.set('redirect', `${pathname}${search}`);
      return withServerTiming(NextResponse.redirect(url), middlewareStartedAt, internalPath);
    }
  }

  if (prefixLocale) {
    const url = request.nextUrl.clone();
    url.pathname = internalPath;
    // rewrite 目标是**内部**地址，协议必须用进程自身的：next start 只提供明文 HTTP
    // （TLS 由 nginx 终结），而 clone 出的 protocol 取自 x-forwarded-proto，是对外协议。
    // 带着 https 目标时 Next 会把 rewrite 当外部地址走代理、对明文监听端口讲 TLS，
    // 生产 /en 因此报 EPROTO 500（v46 回滚根因，journal 实证 "Failed to proxy
    // https://localhost:3005/"）。与 externalUrl 同理：nextUrl 的分量不能照单全收，
    // 对外地址按请求头拼、内部地址则把协议改回进程自身的 http。
    url.protocol = 'http:';
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-locale', prefixLocale);
    requestHeaders.set('x-pathname', internalPath);
    requestHeaders.set('x-search', search);
    const response = NextResponse.rewrite(url, { request: { headers: requestHeaders } });
    response.cookies.set(LOCALE_COOKIE, prefixLocale, {
      path: '/',
      maxAge: 31536000,
      sameSite: 'lax',
    });
    return withServerTiming(response, middlewareStartedAt, internalPath);
  }

  return withServerTiming(passThrough(request, pathname, null), middlewareStartedAt, pathname);
}

export const config = {
  /**
   * 除了静态资源与接口转发，其余路径都要过一遍大小写归一化与语言前缀处理。
   * /api、/adminapi 由 next.config 的 rewrites 转发，/static 由 Next 直供 public/，都不能在这里改写大小写。
   * /mobile、/pcmobile 是 H5 静态 SPA 与其回归壳，绝不能被语言前缀改写。
   */
  matcher: [
    '/((?!api|adminapi|static|assets|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|mobile|pcmobile|manifest.webmanifest|icon.png|apple-icon.png).*)',
  ],
};
