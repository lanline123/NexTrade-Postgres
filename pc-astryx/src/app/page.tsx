import { serverGetOrNull } from '@/lib/api';
import ProductCard, { type ProductLike } from '@/components/ProductCard';

export const revalidate = 60;

function recordsOf(data: any): ProductLike[] {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  return data.records || data.list || data.products || [];
}

export default async function HomePage() {
  const data: any = await serverGetOrNull('product/product/list', { page: 1, size: 20 });
  const products = recordsOf(data);
  return (
    <section className="pc2-section">
      <h2>推荐商品</h2>
      {products.length ? (
        <div className="pc2-grid">
          {products.map((p, i) => <ProductCard key={i} p={p} />)}
        </div>
      ) : (
        <div className="pc2-empty">暂无商品</div>
      )}
    </section>
  );
}
