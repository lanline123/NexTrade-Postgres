import { permanentRedirect } from 'next/navigation';
import { canonicalCategoryPath } from '@/lib/seo-canonical';
import { getCategorySeoChain } from '@/lib/seo-data';

interface CategoryPageProps {
  searchParams?: { [key: string]: string | string[] | undefined };
}

/** /category?categoryId= 旧形态 301 归一到分类落地页规范形态（SEO-2）。 */
export default async function CategoryPage({ searchParams }: CategoryPageProps) {
  const raw = searchParams?.categoryId ?? searchParams?.cat;
  const categoryId = Number(Array.isArray(raw) ? raw[0] : raw);
  if (Number.isInteger(categoryId) && categoryId > 0) {
    const chain = await getCategorySeoChain(categoryId).catch(() => null);
    const self = chain?.[chain.length - 1];
    permanentRedirect(canonicalCategoryPath(categoryId, self?.seoIdentification));
  }
  permanentRedirect('/search');
}
