'use client';

import { urlFormat } from '@/lib/link';
import FormatPrice from '@/components/FormatPrice';
import { useTranslation } from 'react-i18next';
import { ShopProductCard, useProductStyleMap } from '@/components/product/ShopProductCard';
import { RecommendProduct } from './RecommendProduct';
import { navHref, picSrc, useDecorateProductList } from './shared';
import type { ModuleProps } from './shared';

export function ContractCatProductSimple({ module, initialData }: ModuleProps) {
  const { t } = useTranslation();
  const config = (module.product as Record<string, any>) || {};
  const { products } = useDecorateProductList(config, 4, module.shopId, initialData);
  const styleMap = useProductStyleMap(products as any) as Record<string, { borderImage?: string }>;
  const titleRaw = module.title;
  const titleText =
    typeof titleRaw === 'string' ? titleRaw : ((titleRaw as Record<string, any>)?.titleText as string) || '';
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
                  href={urlFormat({ path: 'product', seoLink: item.seoLink, sn: item.productSn })}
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
                        <FormatPrice value={item.productPrice} fontSize="16px" />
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

/**
 * pcRecommendProduct —— 旧版 components/home/RecommendProduct.vue 的逐条复刻（「猜你喜欢」）。
 *
 * DOM（类名与层级照抄旧版；CSS 由 scripts/gen-decorate-scss.mjs 的 HOME_FILE_PREFIX
 * 登记 RecommendProduct.vue → mod_you_like，逐条顶层规则加 `.pc-home .mod_you_like` 前缀）：
 *   .mod_you_like
 *     > h3.com-pc-title                     （titleName 有值才渲染）
 *     > .you_like_list > ul > li > .item
 *         > .flip_wrap
 *             > .pro_pic > a.pro_pic_link > img + img.product-style-border
 *             > .pro_name > a > (span.cycleBuyTag…)＋商品名
 *             > FormatPrice.pro_price
 *         > .operate_area                    （CSS 里默认 display:none，`.item:hover` 才 display:flex）
 *             > a.not_interest.left-span > a 查看详情
 *             > 有 SKU：a > div.view_detail ／ 无 SKU：购买按钮 > span.view_detail
 *     > div（滚动监听锚点）> .loading-con > .gif-loading ／ .load-end-con
 *
 * 取数：`product/product/list`，参数与旧版一致（selectType 1→ids，2→categoryId，3→introType），
 * 每页 size = min(20, maxNum - 20*(page-1))，滚到锚点再取下一页。
 */
