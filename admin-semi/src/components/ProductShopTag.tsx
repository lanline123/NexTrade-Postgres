import Shop from '@icon-park/react/es/icons/Shop';
import { useI18n } from '../i18n';
import './ProductShopTag.css';

type ShopInfo = {
  shopId?: number | string;
  shopTitle?: string;
  shopName?: string;
};

export type ProductShop = ShopInfo & { shop?: ShopInfo | null };

export function productShopId(row?: ProductShop) {
  return Number(row?.shopId ?? row?.shop?.shopId);
}

export function productShopTitle(row?: ProductShop) {
  // 平台商品不使用 shop 表中 ID 为 0 的名称。
  if (productShopId(row) <= 0) return '';
  return row?.shop?.shopTitle?.trim() || row?.shopTitle?.trim()
    || row?.shop?.shopName?.trim() || row?.shopName?.trim() || '';
}

export function productShopLabel(row: ProductShop | undefined, t: ReturnType<typeof useI18n>['t']) {
  const id = productShopId(row);
  return productShopTitle(row) || (id > 0 ? t('店铺 #{id}', { id }) : '');
}

export default function ProductShopTag({ product }: { product?: ProductShop }) {
  const { t } = useI18n();
  const label = productShopLabel(product, t);
  if (!label) return null;
  return (
    <span className="dec-product-shop-tag" title={label}>
      <Shop size={12} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
