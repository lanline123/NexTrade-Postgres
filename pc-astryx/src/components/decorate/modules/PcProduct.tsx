'use client';

/**
 * pc-product：products{productSelectType 1指定/2分类/3标签/4全部,productIds,
 * productCategoryId,productTag,productNumber}、style（3=6列，2=5列，否则 4列）、
 * goodsPadding、frame、showName/showBrief/showPrice（!==false/0 显示）、buyBtnStyle。
 * 询价 all 换「询价」入口、partial 最低价起；价格门控文案优先于价格。
 */
import { useState } from 'react';
import Link from 'next/link';
import { apiPost } from '@/lib/api';
import { decorateProductListExpectedSize } from '../contract';
import {
  BuyButtonVisual,
  Container,
  ShopTitle,
  cardGateCopy,
  errorText,
  formatDisplayPrice,
  splitDisplayPrice,
  normalizeBuyBtnStyle,
  px,
  resolveInquiryState,
  showToast,
  useDecorateProductList,
  usePriceAccess,
  withInquiryParam,
  type ModuleProps,
  type ProductItem,
} from '../shared';

export function PcProduct({ module, initialData }: ModuleProps) {
  const config = module.products || {};
  const style = Number(module.style);
  const columns = style === 3 ? 6 : style === 2 ? 5 : 4;
  const { products, loading } = useDecorateProductList(config, columns, module.shopId, initialData);
  const priceAccess = usePriceAccess();
  const [addingId, setAddingId] = useState<number | null>(null);

  const frame = module.frame || {};
  const containerModule = {
    boxPadding: frame.boxPadding ?? module.boxPadding ?? 10,
    boxPaddingTop: frame.boxPaddingTop ?? module.boxPaddingTop ?? 5,
    boxPaddingBottom: frame.boxPaddingBottom ?? module.boxPaddingBottom ?? 5,
    boxRadius: frame.boxRadius ?? module.boxRadius ?? 0,
    backgroundColor: frame.backgroundColor || module.backgroundColor || '#ffffff',
    innerPadding: frame.innerPadding ?? module.innerPadding ?? 0,
  };
  const xPadding = frame.leftAndRightPadding ?? frame.innerPadding ?? module.innerPadding ?? 0;
  const goodsPadding = Number(module.goodsPadding ?? 5);
  // 商品信息（与商品分组共用字段集）：新键优先，存量旧键 showName/showPrice 回退
  const showName = (module.showProductName ?? module.showName) !== false && (module.showProductName ?? module.showName) !== 0;
  const showBrief = module.showBrief !== false && module.showBrief !== 0;
  const showPrice = (module.showProductPrice ?? module.showPrice) !== false && (module.showProductPrice ?? module.showPrice) !== 0;
  const buyBtnConfig = normalizeBuyBtnStyle(module.buyBtnStyle);
  const priceParts = (value: unknown) => {
    const p = splitDisplayPrice(value ?? 0);
    return (
      <>
        <span style={{ fontSize: `${module.productPriceCurrencySize ?? 14}px`, marginRight: `${module.productPriceCurrencyGap ?? 0}px` }}>{p.symbol || '￥'}</span>
        {p.integer}
        {/* 价格小数 .XX 与万等后缀对齐商品分组：固定 14px/400 */}
        {p.decimals ? <span className="pc2dec-product__price-dec">{p.decimals}</span> : null}
        {p.suffix ? <span className="pc2dec-product__price-dec">{p.suffix}</span> : null}
      </>
    );
  };

  const needsDetail = (item: ProductItem) => Number(item.productType ?? 1) !== 1;
  const addToCart = async (item: ProductItem) => {
    if (addingId || !item.productId) return;
    setAddingId(Number(item.productId));
    try {
      await apiPost('cart/cart/addToCart', { id: Number(item.productId), number: 1 });
      showToast('success', '已加入购物车');
    } catch (error) {
      showToast('error', errorText(error));
    } finally {
      setAddingId(null);
    }
  };

  if (!loading && !products.length) return null;
  const skeletonCount = Math.min(decorateProductListExpectedSize(config, columns), columns * 4);

  return (
    <div
      style={
        {
          '--dec-columns': String(columns),
          '--dec-goods-padding': `${Number.isFinite(goodsPadding) ? goodsPadding : 5}px`,
        } as Record<string, any>
      }
    >
      <Container module={containerModule}>
        <div style={{ paddingLeft: px(xPadding), paddingRight: px(xPadding) }}>
          <ShopTitle title={module.title} />
          {loading ? (
            skeletonCount > 0 ? (
              <div className="pc2dec-product__list" aria-hidden>
                {Array.from({ length: skeletonCount }).map((_, index) => (
                  <div className="pc2dec-product__card" key={`skeleton-${index}`}>
                    <div className="pc2dec-product__photo" />
                    <div className="pc2dec-product__info">
                      <span className="pc2dec-skeleton-line" />
                      <span className="pc2dec-skeleton-line" />
                    </div>
                  </div>
                ))}
              </div>
            ) : null
          ) : (
            <div className="pc2dec-product__list">
              {products.map((item, index) => {
                const href = item.seoLink || `/product/${item.productSn || item.productId || ''}`;
                const inqState = resolveInquiryState(item);
                const gateCopy = cardGateCopy(item, item.productPrice, priceAccess, inqState === 'all');
                return (
                  <Link target="_blank" href={href} className="pc2dec-product__card" key={item.productId ?? item.productSn ?? index}>
                    <div className="pc2dec-product__photo">
                      <img src={item.picUrl || item.picThumb || ''} alt={item.productName || ''} loading="lazy" />
                    </div>
                    <div className="pc2dec-product__info">
                      {showName ? <div className="pc2dec-product__name" style={{
                              fontSize: `${module.productNameSize ?? 13}px`,
                              fontWeight: module.productNameWeight ?? 400,
                              /* 标题占位对齐商品分组：一行定高 22px，两行 1.5 倍行距 + min-height 3em，短标题也占满 */
                              whiteSpace: 'normal' as const, display: '-webkit-box', WebkitBoxOrient: 'vertical' as const, overflow: 'hidden',
                              WebkitLineClamp: Number(module.productNameRow ?? 1) === 2 ? 2 : 1,
                              lineHeight: Number(module.productNameRow ?? 1) === 2 ? 1.5 : '22px',
                              minHeight: Number(module.productNameRow ?? 1) === 2 ? '3em' : '22px',
                            }}>{item.productName}</div> : null}
                      {Number(module.showSales ?? 0) === 1 ? <div className="pc2dec-product__sales">已售 {(item as any).virtualSales ?? (item as any).sales ?? 0}</div> : null}
                      {showBrief ? <div className="pc2dec-product__brief" aria-hidden={!(item.productBrief || item.brief) ? true : undefined}>{item.productBrief || item.brief || ''}</div> : null}
                      <div className="pc2dec-product__bottom">
                        {showPrice ? (
                          <div style={{ color: 'var(--price, var(--pc2-price))', fontSize: `${module.productPriceSize ?? 14}px`, fontWeight: 600 }}>
                            {inqState === 'all' ? (
                              '询价'
                            ) : gateCopy ? (
                              gateCopy.text
                            ) : inqState === 'partial' ? (
                              <>
                                {priceParts(item.minPricedPrice ?? item.productPrice)}<span className="pc2dec-product__price-dec"> 起</span>
                                <span className="pc2dec-inquiry-note">部分型号询价</span>
                              </>
                            ) : (
                              <>
                                {priceParts(item.productPrice)}
                                {Number(module.crossedOutPrice ?? 0) === 1 && Number((item as any).marketPrice) > Number(item.productPrice) ? (
                                  <span style={{ marginLeft: 6, fontSize: 12, fontWeight: 400, color: '#999', textDecoration: 'line-through' }}>
                                    {formatDisplayPrice((item as any).marketPrice)}
                                  </span>
                                ) : null}
                              </>
                            )}
                          </div>
                        ) : null}
                        {item.priceVisible === false && inqState !== 'all' ? null : inqState === 'all' ? (
                          <span
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                            }}
                          >
                            <Link target="_blank" href={withInquiryParam(href)} className="pc2dec-buy-btn pc2dec-buy-btn--6">
                              <span className="pc2dec-buy-btn__text">询价</span>
                            </Link>
                          </span>
                        ) : buyBtnConfig.show ? (
                          <span
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                            }}
                          >
                            {needsDetail(item) ? (
                              <Link target="_blank" href={href} className={`pc2dec-buy-btn pc2dec-buy-btn--${buyBtnConfig.style}`}>
                                <BuyButtonVisual style={buyBtnConfig.style} customIcon={buyBtnConfig.customIcon} />
                              </Link>
                            ) : (
                              <button
                                type="button"
                                className={`pc2dec-buy-btn pc2dec-buy-btn--${buyBtnConfig.style}`}
                                onClick={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  void addToCart(item);
                                }}
                                disabled={addingId === Number(item.productId)}
                              >
                                <BuyButtonVisual style={buyBtnConfig.style} customIcon={buyBtnConfig.customIcon} />
                              </button>
                            )}
                          </span>
                        ) : null}
                      </div>
                      {Number(module.showShopTag ?? 0) === 1 ? <div className="pc2dec-product__shop">{(item as any).shopTitle || (item as any).shop?.shopTitle || '官方自营'}</div> : null}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </Container>
    </div>
  );
}
