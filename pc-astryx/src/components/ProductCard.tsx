import Link from 'next/link';
import { money } from '@/lib/api';
import { productHref } from '@/lib/seo-canonical';
import { splitDisplayPrice } from './decorate/contract';

export interface ProductLike {
  productId?: number; id?: number; productName?: string; name?: string;
  productPic?: string; pic?: string; img?: string; picUrl?: string; picThumb?: string; productPrice?: number; price?: number;
  marketPrice?: number; productBrief?: string; brief?: string;
  virtualSales?: number; sales?: number; [k: string]: unknown;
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

/**
 * 商品卡视觉（线1 差距补齐）：形态对齐现 PC ProductCard
 * （product-card.scss：圆角 4 / 1px 透明描边 hover 主题色 / 图 contain /
 * 名 16px 两行 / 简介 12px 灰 / 销量 14px / 价格主题深色三段字号
 * 符号 14 + 整数 22/600 + 小数 14 / 划线价 13px 灰）。
 * 此前 pc2 卡为圆角 12、名 14px、价格零售红 18px 一段式。
 * 万/亿缩略与装修卡共用 contract.splitDisplayPrice 单一口径。
 */
export default function ProductCard({ p, placeholderBrief = false }: { p: ProductLike; placeholderBrief?: boolean }) {
  const pic = productPic(p);
  const brief = String(p.productBrief ?? p.brief ?? '');
  const sales = Number(p.virtualSales ?? p.sales ?? 0);
  const price = splitDisplayPrice(productPrice(p));
  return (
    <Link href={productHref(p as any) || `/product/${productId(p)}`} className="pc2-card">
      <div className="pc2-card-pic">
        {pic ? <img src={pic} alt={productName(p)} loading="lazy" /> : null}
      </div>
      <div className="pc2-card-body">
        <div className="pc2-card-name">{productName(p)}</div>
        {/* 描述占位对齐商品分组：搜索网格开启即定高留空行，卡片等高 */}
        {brief || placeholderBrief ? <div className="pc2-card-brief" aria-hidden={!brief ? true : undefined}>{brief}</div> : null}
        {sales > 0 ? <div className="pc2-card-sales">已售 {sales}</div> : null}
        <div className="pc2-price-row">
          <span className="pc2-price">
            <span className="pc2-price-symbol">{price.symbol}</span>
            <span className="pc2-price-num">{price.integer}</span>
            <span className="pc2-price-dec">{price.decimals}{price.suffix}</span>
            {p.marketPrice && Number(p.marketPrice) > productPrice(p) ? <s>¥{money(p.marketPrice)}</s> : null}
          </span>
        </div>
      </div>
    </Link>
  );
}
