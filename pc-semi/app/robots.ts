import type { MetadataRoute } from 'next';
import { fetchSeoBaseConfig, normalizeOrigin } from '@/lib/seo-mobile';

const ENV_BASE = (process.env.PC_SITE_URL || 'https://battery.recy.cc').replace(/\/$/, '');

/**
 * 不参与索引的路径：
 * - `/api`、`/adminapi`：Next rewrite 到后端的代理路径，绝不能被抓取；
 * - `/member`、`/order`、`/cart`、`/chat`、`/login`、`/register`：私有/交易/账户操作页；
 * - `/install`、`/preview`、`/oauth`、`/pcmobile`（含 v6 驼峰形态 `/pcMobile`）：
 *   安装向导、装修内部预览、OAuth 回调、移动端回归页；
 * - `/giftcard`、`/giftCard`、`/gift`、`/verify-code`：v6 Disallow 全集差项
 *   （礼品卡选择/转赠、礼品领取、验证码页；本站路由为小写，驼峰形态保留防旧链接）；
 * - `/join/intro`、`/joining/groupbyinvited`：邀请/内部流程页（旧版即已屏蔽，保留）；
 * - `/search?*`：站内搜索结果页（低价值、易重复）；`/search` 落地页本身仍允许抓取；
 * - `/mobile/pages/<私有页>`：H5 与 PC 同域，私有子路径禁抓；但**不整段
 *   屏蔽 `/mobile`**——PC 页的 media alternate 指向 H5 公开页（商品/文章/
 *   店铺等），全屏蔽会让 alternate 目标不可抓取、移动适配信号失效。
 *   H5 公开页靠 PC canonical/alternate 归并，不靠 robots 处置。
 */
const DISALLOW_PATHS = [
  '/api/',
  '/adminapi/',
  '/member',
  '/order',
  '/cart',
  '/chat',
  '/login',
  '/register',
  '/install',
  '/preview',
  '/oauth',
  '/pcmobile',
  '/pcMobile',
  '/giftcard',
  '/giftCard',
  '/gift',
  '/verify-code',
  '/join/intro',
  '/joining/groupbyinvited',
  '/search?',
  // H5 私有子路径（见上：不整段屏蔽 /mobile）
  '/mobile/pages/member/',
  '/mobile/pages/user/',
  '/mobile/pages/order/',
  '/mobile/pages/cart/',
  '/mobile/pages/login/',
  '/mobile/pages/register/',
  '/mobile/pages/address/',
  '/mobile/pages/im/',
  '/mobile/pages/oauth/',
  '/mobile/pages/reset/',
  '/mobile/pages/giftCard/',
  '/mobile/pages/salesman/',
  '/mobile/pages/rider/',
];

export default async function robots(): Promise<MetadataRoute.Robots> {
  // 域名基准读后台 pcDomain 配置（与 canonical/sitemap/收录检查同源，
  // v6 口径）；配置缺失或读取失败回落 env PC_SITE_URL。
  const config = await fetchSeoBaseConfig();
  const base = normalizeOrigin(config?.pcDomain) || ENV_BASE;
  let host = 'battery.recy.cc';
  try {
    // `Host:`（Yandex 等使用）只接受 host[:port]，不接受协议前缀。
    host = new URL(base).host;
  } catch {
    /* base 已规整，理论不可达；保留兜底 */
  }
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: DISALLOW_PATHS,
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host,
  };
}
