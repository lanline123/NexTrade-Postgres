import type { Metadata } from 'next';
import ProductDetailView, { buildProductMetadata } from '../../product/product-view';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: { id: string };
  searchParams?: { [key: string]: string | string[] | undefined };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  return buildProductMetadata(params.id);
}

/** /item/{sn} 旧形态：渲染前由 ProductDetailView 301 归一到 /product 规范形态（SEO-2）。 */
export default async function ItemPage({ params, searchParams }: PageProps) {
  const raw = searchParams?.uiStyle;
  const uiStyleParam = Array.isArray(raw) ? raw[0] : raw;
  return (
    <ProductDetailView slug={params.id} uiStyleParam={uiStyleParam} routePrefix="/item" searchParams={searchParams} />
  );
}
