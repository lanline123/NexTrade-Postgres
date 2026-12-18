'use client';

import { urlFormat } from '@/lib/link';
import { useTranslation } from 'react-i18next';
import { ShopProductCard, useProductStyleMap } from '@/components/product/ShopProductCard';
import { ContractSpecialSwiper } from './ContractSpecialSwiper';
import { CardPriceText, picSrc, useDecorateProductList } from './shared';
import { catProductWideConfig } from '../../prefetch-shared';
import type { ModuleProps } from './shared';

/**
 * pc-cat-product-wide（原版独有宽屏分类楼层，旧 pcCatProductWide 迁新链）：
 * {categoryId(可数组), title, productIds, linkList, picList, picList2, color, color2, enTitle}。
 * 取数配置由 catProductWideConfig 归一（productIds 优先，否则 categoryId），
 * 与服务端预取共用同一份。
 */
export function ContractCatProductWide({ module, initialData }: ModuleProps) {
  const { t } = useTranslation();
  const titleRaw = module.title;
  const titleText =
    typeof titleRaw === 'string'
      ? titleRaw
      : Number(titleRaw?.showTitle ?? 1) === 0
        ? ''
        : ((titleRaw?.titleText as string) || (titleRaw?.title as string) || '');
  const categoryId = Array.isArray(module.categoryId) ? module.categoryId[0] : module.categoryId;
  const color = typeof module.color === 'string' ? module.color : '';
  const color2 = typeof module.color2 === 'string' ? module.color2 : '';
  const enTitle = typeof module.enTitle === 'string' ? module.enTitle : '';
  const picList: any[] = module.banner?.picList || (Array.isArray(module.picList) ? module.picList : []);
  const picList2: any[] = Array.isArray(module.picList2) ? module.picList2 : [];
  const linkList: any[] = Array.isArray(module.linkList) ? module.linkList : [];
  const childCategoryList: any[] = Array.isArray(module.childCategoryList) ? module.childCategoryList : [];

  // 旧版 useComProParams({ productSelectType: 1, productIds }) + computed list 取前 5 个；
  // 无 productIds 时按 categoryId 取数（catProductWideConfig，与预取同口径）。
  const { products } = useDecorateProductList(catProductWideConfig(module), 5, module.shopId, initialData);
  const styleMap = useProductStyleMap(products as any) as Record<string, { borderImage?: string }>;
  const list: any[] = products.length > 5 ? products.slice(0, 5) : products;

  const leftConStyle = { background: `linear-gradient(30deg, ${color} 0%, ${color2} 100%)` };
  const textColorStyle = color ? { color } : undefined;

  return (
    <div className="floor-wide__box">
      <div className="mod_index_floor">
        <div className="left_con" style={leftConStyle}>
          <h4>
            <a
              className="acea-row row-center-wrapper"
              title={titleText}
              href={urlFormat({ path: 'list', seoLink: module.seoLink, seoIdentification: module.seoIdentification, id: categoryId })}
              target="_blank"
              rel="noreferrer"
            >
              <div className="">{titleText}</div>
              <i className="iconfont-pc icon-yuanjiaojiantouyou f10 ml10" />
            </a>
          </h4>
          <p className="en_tit">{enTitle ? t(enTitle) : ''}</p>
          <ContractSpecialSwiper slides={picList} activeColor={color} />
          <div className="comment acea-row row-middle">
            <div className="comment_left" style={color ? { borderColor: color } : undefined}>
              <i className="iconfont-pc icon-pinlun" />
            </div>
            <div className="comment_list">
              <ul>
                {linkList.map((item: any, index: number) => (
                  <li className="ellipsis" key={index}>
                    <a
                      target="_blank"
                      rel="noreferrer"
                      title={item?.linkTitle ? t(item.linkTitle) : ''}
                      href={urlFormat(item?.link) || '#'}
                    >
                      {item?.linkTitle ? t(item.linkTitle) : ''}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        <div className="center_con">
          <div className="keywords">
            <ul className="acea-row row-middle">
              {childCategoryList.map((item: any, index: number) => (
                <li key={index}>
                  {index < 8 ? (
                    <>
                      {index !== 0 && index < 8 ? '|' : ''}
                      <a
                        className="a-hot"
                        title={item?.categoryName}
                        href={urlFormat({ path: 'list', seoLink: item?.seoLink, seoIdentification: item?.seoIdentification, id: item?.categoryId })}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {item?.categoryName}
                      </a>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
          <div className="center_goods">
            <div className="acea-row">
              {picList2.map((item: any, index: number) => (
                <div className="pro_wrap" key={index}>
                  {index < 6 ? (
                    <a title={item?.picTitle} target="_blank" rel="noreferrer" href={urlFormat(item?.picLink) || '#'}>
                      <p className="pro_tit">{item?.picTitle}</p>
                      <p className="pro_sub_tit" style={textColorStyle}>{item?.picDesc ? t(item.picDesc) : ''}</p>
                      <span className="pic-img-box--small">
                        <img
                          className="pro_image"
                          loading="lazy"
                          src={picSrc(item)}
                          alt={item?.productName || ''}
                        />
                      </span>
                    </a>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="hot_con">
          <p className="hot_tit">{t('热门商品')}</p>
          <div className="rank_list">
            <ul>
              {list.map((item: any) => {
                const border = styleMap?.[item.productId]?.borderImage;
                return (
                  <li key={item.productId}>
                    <a
                      className="pro_img acea-row row-between"
                      title={item.productName}
                      target="_blank"
                      rel="noreferrer"
                      href={urlFormat({ path: 'product', seoLink: item.seoLink, seoIdentification: item.seoIdentification, sn: item.productSn })}
                    >
                      <span className="pro_image_wrap">
                        <img
                          className="pro_image"
                          loading="lazy"
                          alt={item.productName}
                          src={picSrc(item)}
                          height={60}
                          width={60}
                        />
                        {item.productId && border ? (
                          <img className="product-style-border" src={border} alt="" />
                        ) : null}
                      </span>
                      <div className="rank_detail">
                        <p className="pro_name line2">
                          {item.saleMode || item.productSaleMode ? (
                            <span className="presale-text">{t('预售')}</span>
                          ) : null}
                          {item.saleMode || item.productSaleMode ? <span>|</span> : null}
                          {item.productName}
                        </p>
                        {/* 排行异形小卡价格本身 12px：小数/后缀同 12px/400，不大于整数 */}
                        <span className="pro_price">
                          <CardPriceText value={item.productPrice} decSize={12} />
                        </span>
                      </div>
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

