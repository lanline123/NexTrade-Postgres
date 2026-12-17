import type { Metadata } from 'next';
import Link from 'next/link';
import { serverGetOrNull } from '@/lib/api';
import { readParam, type SearchParams } from '@/components/storefront/SearchListing';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '网店经营者营业执照信息', robots: { index: false, follow: false } };

/**
 * 店铺证照公示 /shop/license?shopId=（原版有 · 对照 pc-semi app/shop/license/page.tsx）：
 * GET shop/shop/detail?shopId= 取 businessLicensePic + shopTitle，
 * 斜铺水印「{shop}营业执照信息公示专用」+ 证照图/空态 + 法规注脚。
 */
export default async function ShopLicensePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const shopId = Number(readParam(sp, 'shopId')) || 0;
  const shop: any = shopId ? await serverGetOrNull('shop/shop/detail', { shopId }) : null;
  const licenseUrl = String(shop?.businessLicensePic || '').trim();
  const watermark = `${shop?.shopTitle || ''}营业执照信息公示专用`;
  return (
    <section className="pc2-section" style={{ position: 'relative', overflow: 'hidden', maxWidth: 860, margin: '0 auto' }}>
      <div aria-hidden="true" style={{
        position: 'absolute', inset: -60, display: 'grid', gridTemplateColumns: 'repeat(4,1fr)',
        transform: 'rotate(-24deg)', pointerEvents: 'none', color: 'rgba(0,0,0,0.05)', fontSize: 15, gap: 28,
      }}>
        {Array.from({ length: 48 }).map((_, i) => <span key={i} style={{ whiteSpace: 'nowrap' }}>{watermark}</span>)}
      </div>
      <div style={{ position: 'relative' }}>
        <nav style={{ marginBottom: 12, fontSize: 14 }}>
          <Link href="/">首页</Link>
          {shopId ? <> / <Link href={`/shop/${shopId}`}>{shop?.shopTitle || '店铺'}</Link></> : null}
          {' / '}<span>营业执照</span>
        </nav>
        <h2 style={{ textAlign: 'center', fontSize: 24 }}>网店经营者营业执照信息</h2>
        <p style={{ color: '#666', textAlign: 'center' }}>
          <span style={{ display: 'inline-block', width: 18, height: 18, lineHeight: '18px', borderRadius: '50%', background: 'var(--pc2-brand)', color: '#fff', fontSize: 12, marginRight: 8 }}>i</span>
          根据相关法律法规要求，网店经营相关资质信息公示如下：
        </p>
        <h3 style={{ fontSize: 17, borderBottom: '1px solid #eee', paddingBottom: 10 }}>证照</h3>
        {licenseUrl ? (
          <div style={{ textAlign: 'center', padding: '12px 0' }}>
            <img src={licenseUrl} alt="营业执照" style={{ maxWidth: '100%', border: '1px solid #eee', borderRadius: 8 }} />
          </div>
        ) : (
          <div className="pc2-empty">{shopId ? '暂无营业执照' : '缺少店铺参数（shopId）'}</div>
        )}
        <div style={{ color: '#999', fontSize: 13, lineHeight: 1.9, marginTop: 12 }}>
          <p>注：以上营业执照信息来源于卖家自行申报或市监部门系统数据，具体以市监部门登记为准。</p>
          <p>经营者需确保信息真实有效，平台也将定期核查，如与实际不符，为避免违规，请联系当地市监部门或平台客服更新。</p>
        </div>
      </div>
    </section>
  );
}
