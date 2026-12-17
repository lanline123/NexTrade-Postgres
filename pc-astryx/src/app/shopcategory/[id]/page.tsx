import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { serverGetOrNull } from '@/lib/api';
import ShopListing from '@/components/storefront/ShopListing';
import { readParam, type SearchParams } from '@/components/storefront/SearchListing';

export const dynamic = 'force-dynamic';

/**
 * 店铺分类 /shopcategory/{shopId}?categoryId=（原版有 · 对照 pc-semi app/shopcategory/[id]/page.tsx）：
 * 左侧店铺分类树（shop/category/tree）+ 店内商品（product/product/list 带 categoryId），
 * 排序/价格/分页与店内搜索共用 ShopListing 座位。
 */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const shop: any = await serverGetOrNull('shop/shop/detail', { shopId: id });
  return {
    title: shop?.shopTitle ? `${shop.shopTitle} · 店铺分类` : '店铺分类',
    description: shop?.shopTitle ? `浏览${shop.shopTitle}的店铺分类商品。` : '浏览店铺分类商品。',
  };
}

export default async function ShopCategoryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const { id } = await params;
  const sp = await searchParams;
  const shopId = Number(id) || 0;
  if (!shopId) notFound();
  return (
    <ShopListing
      basePath={`/shopcategory/${shopId}`}
      shopId={shopId}
      heading="店铺分类商品"
      keyword={readParam(sp, 'keyword')}
      categoryId={readParam(sp, 'categoryId') || readParam(sp, 'shopCategoryId') || readParam(sp, 'cat')}
      sort={readParam(sp, 'sort')}
      order={readParam(sp, 'order')}
      minPrice={readParam(sp, 'minPrice')}
      maxPrice={readParam(sp, 'maxPrice')}
      attrs={readParam(sp, 'attrs')}
      page={Math.max(1, Number(readParam(sp, 'page')) || 1)}
      size={24}
      showSearchBox
    />
  );
}
