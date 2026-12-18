'use client';

import { urlFormat } from '@/lib/link';
import FormatPrice from '@/components/FormatPrice';
import { useTranslation } from 'react-i18next';
import { ShopProductCard, useProductStyleMap } from '@/components/product/ShopProductCard';
import { RecommendProduct } from './RecommendProduct';
import { CardPriceText, navHref, picSrc, useDecorateProductList } from './shared';
import { catProductSimpleConfig } from '../../prefetch-shared';
import type { ModuleProps } from './shared';

/**
 * pc-cat-product-simple（原版独有简约分类楼层，旧 pcCatProductSimple 迁新链）：
 * module.products 为取数配置（productSelectType/productCategoryId/productNumber/
 * productIds/productTag），经 catProductSimpleConfig 归一（与预取同口径）；
 * baseStyle=2 为左大图 + 右侧商品网格。
 */
export function ContractCatProductSimple({ module, initialData }: ModuleProps) {
  const { t } = useTranslation();
  const config = catProductSimpleConfig(module);
  const { products } = useDecorateProductList(config, 4, module.shopId, initialData);
  const styleMap = useProductStyleMap(products as any) as Record<string, { borderImage?: string }>;
  const titleRaw = module.title;
  const titleText =
    typeof titleRaw === 'string'
      ? titleRaw
      : Number((titleRaw as Record<string, any>)?.showTitle ?? 1) === 0
        ? ''
        : ((titleRaw as Record<string, any>)?.titleText as string) ||
          ((titleRaw as Record<string, any>)?.title as string) ||
          '';
  const baseStyle = Number(module.baseStyle);
  const pics: any[] = (module.picList as any[]) || [];
  const firstPic = pics[0];

  if (!products.length) return null;

  return (
    <div className="simple-goodsbox">
      <div className="head-title">
        <div className="tit">{titleText}</div>
        <a className="more" href={navHref(module.moreLink) || '#'} target="_blank" rel="noreferrer">
          {t('更多')}
          <svg width="15" height="17" viewBox="0 0 1024 1024">
            <path
              d="M329.354 820.029c-6.006 6.002-9.38 14.144-9.38 22.635s3.374 16.633 9.38 22.635c12.508 12.483 32.761 12.483 45.269 0l341.333-340.821c6.003-5.994 9.376-14.13 9.376-22.613s-3.373-16.619-9.376-22.613l-341.333-341.888c-12.508-12.483-32.761-12.483-45.269 0-6.006 6.002-9.38 14.144-9.38 22.635s3.374 16.633 9.38 22.635l318.72 319.232-318.72 318.165z"
              fill="#000000"
              fillOpacity="0.2"
            />
          </svg>
        </a>
      </div>
      <div className={`contnt${baseStyle === 2 ? ' product-small__wrap' : ''}`}>
        {baseStyle === 2 ? (
          <div className="left">
            {firstPic ? (
              <a className="imgs" href={navHref(firstPic.picLink) || '#'} target="_blank" rel="noreferrer">
                <img src={picSrc(firstPic)} alt={titleText} />
              </a>
            ) : null}
          </div>
        ) : null}
        <div className="right">
          <div className="goods-wrap">
            {products.map((item: any) => {
              const border = styleMap?.[item.productId]?.borderImage;
              return (
                <a
                  className="item"
                  key={item.productId}
                  href={urlFormat({ path: 'product', seoLink: item.seoLink, seoIdentification: item.seoIdentification, sn: item.productSn })}
                  target="_blank"
                  rel="noreferrer"
                >
                  <div className="pic">
                    <img src={picSrc(item)} alt={item.productName || ''} />
                    {border ? <img className="product-style-border" src={border} alt={item.productName || ''} /> : null}
                  </div>
                  <div className="info">
                    <div className="name">{item.productName}</div>
                    <div className="desc">{t(item.productBrief ?? '')}</div>
                    <div className="price-box">
                      <div className="newprice">
                        {/* 价格对齐商品分组：整数随 16px/700，小数/万等后缀固定 14px/400 */}
                        <CardPriceText value={item.productPrice} symbolClassName="util" />
                      </div>
                      {item.marketPrice && Number(item.marketPrice) > 0 ? (
                        <div className="oldprice">
                          <FormatPrice value={item.marketPrice} displayPrice />
                        </div>
                      ) : null}
                    </div>
                  </div>
                </a>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

