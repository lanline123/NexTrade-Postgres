import Link from 'next/link';
import { money } from '@/lib/api';
import { productHref } from '@/lib/seo-canonical';

export interface ProductLike {
  productId?: number; id?: number; productName?: string; name?: string;
  productPic?: string; pic?: string; img?: string; picUrl?: string; picThumb?: string; productPrice?: number; price?: number;
  marketPrice?: number; [k: string]: unknown;
}

export function productId(p: ProductLike): number {
  return Number(p.productId ?? p.id ?? 0);
}
export function productName(p: ProductLike): string {
  return String(p.productName ?? p.name ?? '');
}
export function productPic(p: ProductLike): string {
  return String(p.picUrl ?? p.picThumb ?? p.productPic ?? p.pic ?? p.img ?? '');
}
export function productPrice(p: ProductLike): number {
  return Number(p.productPrice ?? p.price ?? 0);
}

export default function ProductCard({ p }: { p: ProductLike }) {
  const pic = productPic(p);
  return (
    <Link href={productHref(p as any) || `/product/${productId(p)}`} className="pc2-card">
      {pic ? <img src={pic} alt={productName(p)} loading="lazy" /> : <div style={{ aspectRatio: '1', background: '#fafafa' }} />}
      <div className="pc2-card-body">
        <div className="pc2-card-name">{productName(p)}</div>
        <div className="pc2-price">
          ¥{money(productPrice(p))}
          {p.marketPrice ? <s>¥{money(p.marketPrice)}</s> : null}
        </div>
      </div>
    </Link>
  );
}
