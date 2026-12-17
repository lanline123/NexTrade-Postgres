import type { MetadataRoute } from 'next';
import { SEO_NOINDEX, SITE_BASE_PATH, SITE_URL, absoluteUrl } from '@/lib/seo-site';

/**
 * robots（口径对齐 pc-semi app/robots.ts，按 pc-astryx 现有路由裁剪）：
 * 私有/交易/账户页与站内搜索结果不参与抓取，/search 落地页本身允许。
 * Disallow 路径按域名根绝对书写：并行子路径部署（PC2_BASE_PATH=/pc2）时
 * 自动带前缀。注意爬虫只读域名根 /robots.txt——/pc2/robots.txt 不生效，
 * 并行期防重复收录须靠根站 robots 屏蔽 /pc2 或 PC2_SEO_NOINDEX=1
 * （见 lib/seo-site），本文件在切根域正式部署后即为根 robots。
 */
const DISALLOW_PATHS = [
  '/api/',
  '/adminapi/',
  '/member',
  '/order',
  '/cart',
  '/login',
  '/search?',
];

export default function robots(): MetadataRoute.Robots {
  let host = 'shop.recy.cc';
  try {
    host = new URL(SITE_URL).host;
  } catch {
    /* SITE_URL 已规整，理论不可达；保留兜底 */
  }
  if (SEO_NOINDEX) {
    return {
      rules: [{ userAgent: '*', disallow: `${SITE_BASE_PATH}/` }],
      host,
    };
  }
  return {
    rules: [
      {
        userAgent: '*',
        allow: `${SITE_BASE_PATH}/`,
        disallow: DISALLOW_PATHS.map((path) => `${SITE_BASE_PATH}${path}`),
      },
    ],
    sitemap: absoluteUrl('/sitemap.xml'),
    host,
  };
}
