'use client';

import { productHref } from '@/lib/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Toast } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '@/lib/client-api';
import { formatDisplayPrice, splitDisplayPrice } from '@/lib/currency';
import { resolveInquiryState, withInquiryParam } from '@/lib/inquiry';
import { cardGateCopy, hasAccessToken, usePriceAccess } from '@/lib/price-gate';
import { BuyButtonVisual, buyBtnClassName, resolveBuyBtnStyle } from '../BuyButton';
import { Container, ShopTitle, normalizeBuyBtnStyle, px, useDecorateProductList } from './shared';
import { decorateProductListExpectedSize } from '../../prefetch-shared';
import type { ModuleProps, ProductItem } from './shared';

export function PcProduct({ module, initialData }: ModuleProps) {
  const config = module.products || {};
  const style = Number(module.style);
  const columns = style === 3 ? 6 : style === 2 ? 5 : 4;
  const { products, loading } = useDecorateProductList(config, columns, module.shopId, initialData);
  const priceAccess = usePriceAccess();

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
  const cssVars: Record<string, any> = {
    '--dec-columns': String(columns),
    '--dec-goods-padding': `${Number.isFinite(goodsPadding) ? goodsPadding : 5}px`,
    // 价格色跟随主题（旧版写死 #e60012 与主题不一致）：模块无 priceColor 配置，统一取主题 --price
    '--dec-price-color': 'var(--price)',
  };

  // 旧版：Settings 未暴露开关时，运行态默认展示名称/描述/价格
  // 商品信息（与商品分组共用字段集）：新键优先，存量旧键 showName/showPrice 回退
  const showName = (module.showProductName ?? module.showName) !== false && (module.showProductName ?? module.showName) !== 0;
  const showBrief = module.showBrief !== false && module.showBrief !== 0;
  const showPrice = (module.showProductPrice ?? module.showPrice) !== false && (module.showProductPrice ?? module.showPrice) !== 0;
  const buyBtnConfig = normalizeBuyBtnStyle(module.buyBtnStyle);
  const priceFontStyle: Record<string, any> = {
    color: 'var(--dec-price-color, #e60012)',
    fontSize: `${module.productPriceSize ?? 14}px`,
    fontWeight: 600,
  };
  const currencyStyle: Record<string, any> = {
    fontSize: `${module.productPriceCurrencySize ?? 14}px`,
    marginRight: `${module.productPriceCurrencyGap ?? 0}px`,
  };
  const priceParts = (value: unknown) => {
    const p = splitDisplayPrice(value ?? 0);
    return (
      <>
        <span style={currencyStyle}>{p.symbol || '￥'}</span>
        {p.integer}
        {/* 价格小数 .XX 与万等后缀对齐商品分组：固定 14px/400 */}
        {p.decimals ? <span className="dec-pc-product__price-dec">{p.decimals}</span> : null}
        {p.suffix ? <span className="dec-pc-product__price-dec">{p.suffix}</span> : null}
      </>
    );
  };

  // 旧版 ProductBuy 的替代：多规格/预约型跳详情页，其余直接加购（isQuick）
  const needsDetail = (item: ProductItem) => Number((item as any).productType ?? 1) !== 1;
  const [addingId, setAddingId] = useState<number | null>(null);
  const addToCart = async (item: ProductItem) => {
    if (addingId || !item.productId) return;
    setAddingId(Number(item.productId));
    try {
      await apiPost('cart/cart/addToCart', { id: Number(item.productId), number: 1 });
      Toast.success({ content: '已加入购物车' });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : '加入购物车失败' });
    } finally {
      setAddingId(null);
    }
  };

  // 旧版首屏无数据时整块不渲染（TotalContainer v-if productList.length）
  if (!loading && !products.length) return null;

  /* HP-CLS：未注水走客户端取数时，此前 loading 只渲染标题（约 62px），与数据态
     （每行约 344px）高度差在数据到达时整段跳变。按配置预期商品数（与取数 size
     同口径）渲染同构骨架卡（图 aspect-ratio 1:1 + 两行信息占位，实测卡高与
     真实卡仅差约 4px），高度贴近数据态；上限 4 行防病态配置。 */
  const skeletonCount = Math.min(
    decorateProductListExpectedSize(config, columns),
    columns * 4,
  );

  return (
    <div className="dec-pc-product" style={cssVars}>
      <Container module={containerModule}>
        {/* 内容容器：左右内边距同时作用于标题与商品列表（旧版 innerWrapStyle） */}
        <div className="dec-pc-product__content" style={{ paddingLeft: px(xPadding), paddingRight: px(xPadding) }}>
          <ShopTitle title={module.title} />
          {loading ? (
            skeletonCount > 0 ? (
              <div className="dec-pc-product__wrapper" aria-hidden>
                <div className="dec-pc-product__list">
                  {Array.from({ length: skeletonCount }).map((_, index) => (
                    <div className="dec-pc-product__item" key={`skeleton-${index}`}>
                      <div className="dec-pc-product__card">
                        <div className="dec-pc-product__photo" />
                        <div className="dec-pc-product__info">
                          <span className="dec-skeleton-line" />
                          <span className="dec-skeleton-line" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null
          ) : (
            <div className="dec-pc-product__wrapper">
              <div className="dec-pc-product__list">
                {products.map((item, index) => {
                  const href = productHref(item);
                  /* 询价口径：all 价格位「询价」+ 按钮换询价入口；partial 最低价起 + 弱标记；none 零变化 */
                  const inqState = resolveInquiryState(item);
                  const gateCopy = cardGateCopy(item as any, item.productPrice, priceAccess, inqState === 'all');
                  const inquiryHref = withInquiryParam(href);
                  return (
                    <div className="dec-pc-product__item" key={item.productId ?? item.productSn ?? index}>
                      <Link target="_blank" href={href} className="dec-pc-product__card">
                        <div className="dec-pc-product__photo">
                          <img
                            className="dec-pc-product__img"
                            src={item.picUrl || item.picThumb || ''}
                            alt={item.productName || ''}
                            loading="lazy"
                          />
                        </div>
                        <div className="dec-pc-product__info">
                          {showName ? <div className="dec-pc-product__name" style={{
                              fontSize: `${module.productNameSize ?? 13}px`,
                              fontWeight: module.productNameWeight ?? 400,
                              /* 标题占位对齐商品分组：一行定高 22px，两行 1.5 倍行距 + min-height 3em，短标题也占满 */
                              whiteSpace: 'normal' as const, display: '-webkit-box', WebkitBoxOrient: 'vertical' as const, overflow: 'hidden',
                              WebkitLineClamp: Number(module.productNameRow ?? 1) === 2 ? 2 : 1,
                              lineHeight: Number(module.productNameRow ?? 1) === 2 ? 1.5 : '22px',
                              minHeight: Number(module.productNameRow ?? 1) === 2 ? '3em' : '22px',
                            }}>{item.productName}</div> : null}
                          {Number(module.showSales ?? 0) === 1 ? <div className="dec-pc-product__sales">已售 {(item as any).virtualSales ?? (item as any).sales ?? 0}</div> : null}
                          {showBrief ? <div className="dec-pc-product__brief" aria-hidden={!(item.productBrief || item.brief) ? true : undefined}>{item.productBrief || item.brief || ''}</div> : null}
                          <div className="dec-pc-product__bottom">
                            {showPrice ? (
                              <div className="dec-pc-product__price" style={priceFontStyle}>
                                {inqState === 'all'
                                  ? '询价'
                                  : gateCopy
                                    ? gateCopy.text
                                    : inqState === 'partial'
                                      ? (
                                        <>
                                          {priceParts(item.minPricedPrice ?? item.productPrice)}
                                          <span className="dec-pc-product__price-dec"> 起</span>
                                          <span className="dec-pc-product__inquiry-note">部分型号询价</span>
                                        </>
                                      )
                                      : <>
                                          {priceParts(item.productPrice)}
                                          {Number(module.crossedOutPrice ?? 0) === 1 && Number((item as any).marketPrice) > Number(item.productPrice) ? (
                                            <span style={{ marginLeft: 6, fontSize: 12, fontWeight: 400, color: '#999', textDecoration: 'line-through' }}>
                                              {formatDisplayPrice((item as any).marketPrice)}
                                            </span>
                                          ) : null}
                                        </>}
                              </div>
                            ) : null}
                            {(item as any).priceVisible === false && inqState !== 'all' ? null : inqState === 'all' ? (
                              /* 全询价：购买按钮换「询价」，跳详情页自动打开留资表单 */
                              <div
                                className="dec-pc-product__buy"
                                onClick={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                }}
                              >
                                <Link target="_blank" href={inquiryHref} className="dec-buy-btn dec-buy-btn--6">
                                  <span className="dec-buy-btn__text">询价</span>
                                </Link>
                              </div>
                            ) : buyBtnConfig.show ? (
                              <div
                                className="dec-pc-product__buy"
                                onClick={(event) => {
                                  // 整卡是链接：按钮区拦截跳转（旧版 @click.prevent.stop）
                                  event.preventDefault();
                                  event.stopPropagation();
                                }}
                              >
                                {needsDetail(item) ? (
                                  <Link target="_blank" href={href} className={`dec-buy-btn dec-buy-btn--${buyBtnConfig.style}`}>
                                    <BuyButtonVisual style={buyBtnConfig.style} customIcon={buyBtnConfig.customIcon} />
                                  </Link>
                                ) : (
                                  <button
                                    type="button"
                                    className={`dec-buy-btn dec-buy-btn--${buyBtnConfig.style}`}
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
                              </div>
                            ) : null}
                          </div>
                          {Number(module.showShopTag ?? 0) === 1 ? <div className="dec-pc-product__shop">{(item as any).shopTitle || (item as any).shop?.shopTitle || '官方自营'}</div> : null}
                        </div>
                      </Link>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </Container>
    </div>
  );
}

/** 购买按钮视觉已统一到共享组件 ./BuyButton 的 BuyButtonVisual（原本地 BuyIcon 删除）。 */

/** 旧版 CountDown 默认插槽的 days/hours/minutes/seconds：把剩余毫秒拆成四段。 */
