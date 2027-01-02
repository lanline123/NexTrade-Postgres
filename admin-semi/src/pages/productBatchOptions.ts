import { apiGet } from '../api';

type Category = { categoryId: number; categoryName: string; children?: Category[] };
type Brand = { brandId: number; brandName: string };
export type Option = { label: string; value: number };

export async function loadOptions(scope: number) {
  if (scope === 1) {
    const data = await apiGet<Category[] | { records: Category[] }>('/product/category/getAllCategory');
    const options: Option[] = [];
    function walk(nodes: Category[], prefix = '') {
      for (const node of nodes) {
        const label = prefix + node.categoryName;
        options.push({ label, value: node.categoryId });
        if (node.children?.length) walk(node.children, label + ' / ');
      }
    }
    walk(Array.isArray(data) ? data : data.records);
    return options;
  }
  const data = await apiGet<{ records?: Brand[]; list?: Brand[] }>('/product/brand/list', { page: 1, size: 200 });
  return (data.records || data.list || []).map(({ brandId, brandName }) => ({ label: brandName, value: brandId }));
}
