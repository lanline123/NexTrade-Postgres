import { serverGetOrNull } from '@/lib/api';
import DecorateModule from '@/components/Decorate';
import ProductCard, { type ProductLike } from '@/components/ProductCard';

export const revalidate = 60;

export default async function HomePage() {
  const decorate: any = await serverGetOrNull('home/home/pcIndex');
  const modules: any[] = decorate?.moduleList || [];
  if (modules.length) {
    return (
      <div>
        {modules.map((item, i) => <DecorateModule key={i} item={item} />)}
      </div>
    );
  }
  const data: any = await serverGetOrNull('product/product/list', { page: 1, size: 20 });
  const products: ProductLike[] = data?.records || data?.list || [];
  return (
    <section className="pc2-section">
      <h2>推荐商品</h2>
      {products.length ? (
        <div className="pc2-grid">{products.map((p, i) => <ProductCard key={i} p={p} />)}</div>
      ) : (
        <div className="pc2-empty">暂无商品</div>
      )}
    </section>
  );
}
