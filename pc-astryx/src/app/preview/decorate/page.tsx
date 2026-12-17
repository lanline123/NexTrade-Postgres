import type { Metadata } from 'next';
import Link from 'next/link';
import { serverGet } from '@/lib/api';
import DecorateModule, { DECORATE_MODULE_TYPES } from '@/components/Decorate';
import { readParam, type SearchParams } from '@/components/storefront/SearchListing';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '装修预览', robots: { index: false, follow: false } };

/**
 * 装修预览 /preview/decorate（原版有 · 对照 pc-semi app/preview/decorate/page.tsx）：
 * - 带 ?previewId=（或 ?id= 活动页）：GET home/home/pcIndex?previewId=&id= 直连不缓存，
 *   moduleList 交现有 Decorate 渲染器——admin 装修预览打开即见未发布草稿；
 * - 无参数：装修模块视觉回归样张（同 pc-semi DecoratePreview 口径），
 *   逐型渲染 astryx 渲染器支持的全部模块类型并标注 type，未知/空数据降级隐藏可见。
 */
const IMG = 'https://nlatstore.cn-qingdao.oss.aliyuncs.com/img/gallery/202511/1763604611KwC30o8HhzqJ3jOLfI.jpeg';

const SAMPLES: Record<string, any> = {
  'pc-notice': { noticeTitle: '平台公告', noticeList: [{ picTitle: '新版 PC 商城装修模块视觉回归' }, { picTitle: '退役动力电池循环利用产业服务平台' }] },
  'pc-image-nav': { items: Array.from({ length: 8 }).map((_, i) => ({ picUrl: IMG, picTitle: `导航 ${i + 1}`, picLink: '/search' })) },
  'pc-home-quick-nav': { items: Array.from({ length: 6 }).map((_, i) => ({ picThumb: IMG, picTitle: `快捷入口 ${i + 1}`, picLink: '/search' })) },
  'pc-image-ad': { picType: 1, picList: [{ picUrl: IMG, picLink: '/search', picTitle: '广告位' }] },
  'pc-group-banner': { banners: [{ picUrl: IMG, picLink: '/search' }, { picUrl: IMG, picLink: '/search' }] },
  'pc-product-group': {
    groupTitle: { showTitle: 1 },
    productGroups: [
      { title: '破碎分选', sourceType: 'productGroup', productGroupId: 23 },
      { title: '湿法冶金', sourceType: 'productGroup', productGroupId: 25 },
    ],
  },
  'pc-home-coupon': { title: '领券中心', desc: '先领券再下单', showTitle: 1 },
  'pc-home-seckill': { title: { titleText: '限时秒杀', descText: '每日限时低价' } },
  'pc-home-groupon': { title: { titleText: '拼团活动', descText: '邀请好友一起拼' } },
  'pc-banner-hero': {
    bannerStyle: 1,
    picList: [{ picUrl: IMG, picLink: '/search', picTitle: '主 Banner' }],
    picList2: [{ picUrl: IMG, picLink: '/search', picTitle: '小图' }],
    picList3: [{ picUrl: IMG, picLink: '/search', picTitle: '图标' }],
  },
  'pc-banner2': { picList: [{ picUrl: IMG, picLink: '/search' }, { picUrl: IMG, picLink: '/search' }] },
  'pc-title-ad': { title: '标题广告', desc: '装修模块样张' },
  'pc-divider': {},
  'pc-spacer': { height: 24 },
};

export default async function DecoratePreviewPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const previewId = Number(readParam(sp, 'previewId')) || 0;
  const id = Number(readParam(sp, 'id')) || 0;

  if (previewId || id) {
    let modules: any[] = [];
    let failed = false;
    try {
      const data: any = await serverGet('home/home/pcIndex', {
        ...(id ? { id } : {}),
        ...(previewId ? { previewId } : {}),
      }, { noStore: true });
      modules = (data?.moduleList || []).filter((m: any) => m?.isShow !== false);
    } catch {
      failed = true;
    }
    return (
      <div>
        <section className="pc2-section" style={{ padding: '14px 20px' }}>
          <strong>装修预览</strong>
          <span style={{ color: '#888', fontSize: 13, marginLeft: 12 }}>
            {previewId ? `previewId=${previewId}` : `id=${id}`} · 未发布内容仅预览可见 · 共 {modules.length} 个模块
          </span>
          <Link href="/preview/decorate" style={{ float: 'right', fontSize: 14, color: 'var(--pc2-brand)' }}>模块样张</Link>
        </section>
        {failed ? (
          <section className="pc2-section"><div className="pc2-empty">预览数据加载失败，请确认 previewId 有效后重试</div></section>
        ) : modules.length ? (
          modules.map((item, i) => <DecorateModule key={i} item={item} />)
        ) : (
          <section className="pc2-section"><div className="pc2-empty">该预览暂无装修模块</div></section>
        )}
      </div>
    );
  }

  return (
    <div>
      <section className="pc2-section">
        <h2 style={{ marginBottom: 4 }}>装修模块视觉回归</h2>
        <p style={{ color: '#888', fontSize: 14, margin: 0 }}>
          astryx 渲染器支持 {DECORATE_MODULE_TYPES.length} 型逐个样张；带 ?previewId= 打开 admin 装修草稿预览。
        </p>
      </section>
      {DECORATE_MODULE_TYPES.map((type, i) => (
        <div key={type}>
          <div style={{ fontSize: 13, color: '#999', margin: '14px 2px 6px' }}>{i + 1}. {type}</div>
          <DecorateModule item={{ type, isShow: true, moduleIndex: i + 1, module: SAMPLES[type] || {} }} />
        </div>
      ))}
    </div>
  );
}
