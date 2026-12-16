import { serverGetOrNull } from '@/lib/api';
import ProductDetail from '@/components/ProductDetail';

export const dynamic = 'force-dynamic';

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let data: any = await serverGetOrNull('product/product/detail', { id });
  if (!data?.item) data = await serverGetOrNull('product/product/detail', { sn: id });
  if (!data?.item) return <section className="pc2-section"><div className="pc2-empty">商品不存在或已下架</div></section>;
  return <ProductDetail data={data} />;
}
