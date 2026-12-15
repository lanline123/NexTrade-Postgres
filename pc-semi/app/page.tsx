import { ApiUnavailableError, getHomeDecorate, getProducts, probeApiHealth } from '@/lib/api';
import ApiUnavailablePage from '@/components/ApiUnavailablePage';
import { formatDisplayPrice } from '@/lib/currency';
import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import PcHeader from '@/components/PcHeaderWithData';
import { DecorateRenderer } from '@/decorate/components/modules';
import { prefetchDecorateModules } from '@/decorate/server-prefetch';
import type { DecorateModule, HomeDecorateResponse } from '@/decorate/types';
import { getServerTiming, SERVER_TIMING_SCRIPT_ID } from '@/lib/server-timing';
import PcFooter from '@/components/PcFooter';

import { getServerT, resolveRequestLocale, serverDecorateLocaleCode } from '@/i18n/server';
import { buildLocaleAlternates } from '@/i18n/locale';
import { withMobileAlternate } from '@/lib/seo-mobile';
export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  // 自带 alternates 会覆盖布局，补 media alternate 指 H5 首页
  const siteUrl = (process.env.PC_SITE_URL || 'https://shop.recy.cc').replace(/\/$/, '');
  return {
    alternates: await withMobileAlternate(buildLocaleAlternates('/', resolveRequestLocale()), '/', '', siteUrl),
  };
}

/** 后台装修页面背景映射（对齐旧版 pages/index.vue pageBgStyle 全量 repeat/size 表） */
const BACKGROUND_REPEAT: Record<number, string> = { 1: 'no-repeat', 2: 'repeat', 3: 'repeat-y', 4: 'repeat-x', 5: 'no-repeat' };
const BACKGROUND_SIZE: Record<number, string> = { 1: '100% auto', 2: 'auto 100%', 3: '100% 100%', 4: '100% auto' };

function pageBackground(pageModule: HomeDecorateResponse['pageModule']): React.CSSProperties {
  const style: React.CSSProperties = { background: '#f2f3f5' };
  if (!pageModule) return style;
  if (pageModule.backgroundColor) style.background = pageModule.backgroundColor;
  const image = pageModule.backgroundImage?.picUrl;
  if (image) {
    style.backgroundImage = `url(${image})`;
    style.backgroundPosition = 'top center';
    style.backgroundRepeat = BACKGROUND_REPEAT[Number(pageModule.backgroundRepeat)] || 'no-repeat';
    style.backgroundSize = BACKGROUND_SIZE[Number(pageModule.backgroundSize)] || '100% auto';
  }
  return style;
}

/**
 * 原版 pages/index.vue 的 homeStyleVersion=old 分支：硬编码模块链
 * HomeBanner / HomeBannerNew / HomeCatWide / HomeCategoryNew / HomeCoupon /
 * HomeCatProductNormal / HomeCatProductWide / HomeCatProductSimple /
 * HomeCustomAd1 / HomeCustomAd2 / HomeImageAd / HomeRecommendProduct。
 * 新版 DecorateRenderer 只覆盖 new，这里提供结构等价的旧版首页作为回退，
 * 装修数据为空或接口失败时不再显示「还没有可渲染的新版装修」错误页。
 */
async function LegacyHome() {
    const t = getServerT();
  const result = await getProducts({ page: 1, size: 8 }).catch(() => null);
  const products = (result?.records || []) as Array<Record<string, any>>;
  const card = (row: Record<string, any>, index: number) => (
    <Link className="legacy-home__card" key={`${row.productId || row.productSn || index}`} href={`/product/${row.productId || row.productSn || ''}`}>
      <img src={String(row.picThumb || row.picUrl || '')} alt={String(row.productName || '')} loading="lazy" />
      <strong>{String(row.productName || '')}</strong>
      {/* 价格走全站展示口径（万级缩略）：此前裸 toFixed(2)，大额商品会显示 ¥35000000.00（2026-11-22 体检修复） */}
      <b>¥ {formatDisplayPrice(row.productPrice || 0)}</b>
    </Link>
  );
  return (
    <div className="legacy-home">
      <section className="legacy-home__banner">
        <div>
          <h1>{t('退役动力电池循环利用产业服务平台')}</h1>
          <p>{t('破碎分选整线 · 精细化拆解 · 黑粉回收装备')}</p>
        </div>
      </section>
      <nav className="legacy-home__nav">
        <Link href="/search">{t('全部商品')}</Link>
        <Link href="/shop">{t('店铺街')}</Link>
        <Link href="/coupon/list">{t('领券中心')}</Link>
        <Link href="/seckill/list">{t('限时秒杀')}</Link>
        <Link href="/article/news/list">{t('资讯中心')}</Link>
        <Link href="/join">{t('招商入驻')}</Link>
      </nav>
      <section className="legacy-home__floor">
        <h2 className="com-pc-title">{t('推荐商品')}</h2>
        <div className="legacy-home__grid">{products.slice(0, 4).map(card)}</div>
      </section>
      {/* 猜你喜欢只在有第 5 件起商品时出现：此前 ≤4 件时整段与「推荐商品」重复渲染（2026-11-22 体检修复） */}
      {products.length > 4 ? (
        <section className="legacy-home__floor">
          <h2 className="com-pc-title">{t('猜你喜欢')}</h2>
          <div className="legacy-home__grid">{products.slice(4, 8).map(card)}</div>
        </section>
      ) : null}
      {!products.length ? <div className="pc-list-empty">{t('商品数据加载失败，请稍后刷新')}</div> : null}
    </div>
  );
}

export default async function HomePage({
  searchParams,
}: {
  searchParams?: { [key: string]: string | string[] | undefined };
}) {
    const t = getServerT();
  const raw = searchParams?.previewId;
  const previewId = Number(Array.isArray(raw) ? raw[0] : raw) || 0;

  // 服务端分段计时（HP-10）：decorate 段 = 装修取数；layout 段已由根布局记入同一收集器
  const timing = getServerTiming();

  // 渲染前 no-store 健康探活：装修 fetch 的 Data Cache 在后端挂时会供旧
  // 缓存而不抛错，提示页永不触发；先探 /api/health，不通整页出提示页。
  // 预览模式不探（保持原降级便于编辑排查）。
  if (previewId <= 0 && !(await probeApiHealth())) {
    return <ApiUnavailablePage />;
  }

  const decorateStartedAt = performance.now();
  let data: HomeDecorateResponse | null = null;
  let error = '';
  let apiUnavailable = false;
  try {
    data = await getHomeDecorate({ previewId, localeCode: serverDecorateLocaleCode() });
  } catch (reason) {
    if (reason instanceof ApiUnavailableError) {
      apiUnavailable = true;
    } else {
      error = reason instanceof Error ? reason.message : '装修数据加载失败';
    }
  }
  timing.mark('decorate', performance.now() - decorateStartedAt);

  // 接口不可达（网络失败/超时/502·503·504）：整页独立提示页，不切默认首页
  // 冒充正常、不带页头页脚、不依赖接口数据；预览模式保持原降级便于编辑排查。
  if (apiUnavailable && previewId <= 0) {
    return <ApiUnavailablePage />;
  }

  // 「模板不存在」跳 404；其余错误吞掉保持页面可用（对齐旧版 handleDecorateLoadError）
  if (error === '模板不存在') {
    notFound();
  }

  // 原版 decorate/isNewHome.ts 判定（构建产物逐字）：homeStyleVersion==='new' → 新版；
  // ==='old' → 旧版；字段缺失时才看模块 type 是否含 kebab。
  //
  // HP-07 修正：此前 declaredStyle 被读出后从未使用（死变量），分流只看模块形态，
  // 与原版「版本优先」口径不一致。现按原版逐字恢复为版本优先、形态兜底：
  // 本仓新版（kebab 注册表）与旧版（16 个 camelCase type：pcBanner / pcCatWide /
  // pcSeckill / pcGroupon / pcCategoryNav / pcCategoryNav3 / pcGroupBanner / pcCoupon /
  // pcCatProductNormal / pcCatProductWide / pcCatProductSimple / pcCustomAd1 /
  // pcCustomAd2 / pcImageAd / pcRecommendProduct / pcBanner2）都由 DecorateRenderer
  // 渲染（旧链经 contract.ts 适配器），故版本字段一旦显式声明（new/old），
  // 即以版本为准走模块渲染——版本与形态矛盾时不再回退静态页；仅版本缺失时
  // 才按形态判定（有 kebab 或 camel 模块 → 渲染，两者皆无 → 回退）。
  // LegacyHome 只保留为「接口报错 / 模块为空 / 版本缺失且形态全不认识」时
  // 的兜底（与原版 old 链兜底不等价，差异登记在阶段一审计报告第三节）。
  const declaredStyle = data?.pageModule?.homeStyleVersion;
  const moduleList = data?.moduleList || [];
  const hasKebabModule = moduleList.some((item) => String(item?.type || '').includes('-'));
  const hasCamelModule = moduleList.some((item) => String(item?.type || '').startsWith('pc'));
  const hasDeclaredStyle = declaredStyle === 'new' || declaredStyle === 'old';
  const useLegacy =
    Boolean(error) || !moduleList.length || (!hasDeclaredStyle && !hasKebabModule && !hasCamelModule);

  /**
   * 旧版 pages/index.vue 的布局分区：
   * - pcBanner / pcBanner2 渲染在容器外（通栏区），bannerStyle==1 时额外套 .container
   * - 其余模块渲染在 .container 内的 .home-warp
   */
  const FLUX_TYPES = new Set(['pcBanner', 'pcBanner2']);
  // 服务端首屏预取：给客户端取数型模块注水 __initialData，避免「先出标题、后出卡片」
  // 的两段加载与高度塌陷；只取匿名口径，失败自动回落客户端取数（decorate/server-prefetch.ts）。
  // 静态回退首页（useLegacy）是本地常量数据，不预取。
  //
  // HP-01 分层：只有首屏关键模块的预取无条件阻塞 SSR——关键界取保守口径 =
  // 全部通栏模块（pcBanner/pcBanner2）+ 首个可见的内容模块；其余模块预取
  // 走宽限等待（HP-CLS 修正：宽限内就绪即注水，只有慢到超宽限/失败才回落
  // 客户端取数；后台结果进跨请求缓存，后续请求命中即注水）。
  let firstInnerSeen = false;
  const isCriticalModule = (item: DecorateModule): boolean => {
    if (!item || item.isShow === false) return false;
    if (FLUX_TYPES.has(String(item?.type || ''))) return true;
    if (!firstInnerSeen) {
      firstInnerSeen = true;
      return true;
    }
    return false;
  };
  const prefetchStartedAt = performance.now();
  const renderModules = useLegacy
    ? moduleList
    : await prefetchDecorateModules(moduleList, { isCritical: isCriticalModule });
  if (!useLegacy) timing.mark('prefetch', performance.now() - prefetchStartedAt);
  // 分段计时结构化日志（HP-10）：layout / decorate / prefetch 三段同行输出，便于阶段六同法对比
  console.info(`[pc-server-timing] ${timing.serialize()}`);
  const fluxModules = renderModules.filter((item) => FLUX_TYPES.has(String(item?.type || '')));
  const innerModules = renderModules.filter((item) => !FLUX_TYPES.has(String(item?.type || '')));

  return (
    <>
      {previewId > 0 ? (
        <div className="home-preview-banner">
          <div className="pc-container">预览：&emsp;<span>{t('PC端')}</span></div>
        </div>
      ) : null}
      <PcHeader config={data?.pageModule?.pcHeader} />
      <main className="pc-home" style={pageBackground(data?.pageModule)}>
        {useLegacy ? (
          <div className="pc-container">
            <LegacyHome />
          </div>
        ) : (
          <>
            {/* 通栏区（容器外） */}
            {fluxModules.length ? (
              <div className="home-flux">
                <DecorateRenderer modules={fluxModules as any} criticalCount={fluxModules.length} />
              </div>
            ) : null}
            {/* 容器内 */}
            <div className="pc-container">
              <div className="home-warp">
                <DecorateRenderer modules={innerModules as any} criticalCount={1} />
              </div>
            </div>
          </>
        )}
      </main>
      <PcFooter showFriendly />
      {/* 服务端分段计时内联注水（HP-10）：Next 14 无 RSC 设置响应头的 API，
          Server-Timing 改走与头部预取数据相同的内联 JSON 通道，curl 即可采集 */}
      <script
        id={SERVER_TIMING_SCRIPT_ID}
        type="application/json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(timing.list()) }}
      />
    </>
  );
}
