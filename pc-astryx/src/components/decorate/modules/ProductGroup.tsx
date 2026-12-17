'use client';

/**
 * pc-product-group：productGroups[]{title,titlePic,sourceType,productGroupId,
 * productList}、groupTitle{showTitle + tab 样式十项}、showProductName/showSales/
 * showProductPrice/crossedOutPrice/showShopTag（!==0 显示）、listStyle（1~4 列 /
 * 5 瀑布 / 6=5列 / 7=6列，取数 size=列数*3）、cardPadding/cardRadius、
 * productColor{...}、moduleStyle/contentStyle、buyBtnStyle（对象型/数字归一）。
 * 活动标签 POST product/product/promotion；ids 型取数失败降级装修快照。
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  BuyButtonVisual,
  activityTagsOf,
  buyProduct,
  cardGateCopy,
  picSrc,
  productSoldOut,
  px,
  resolveBuyBtnStyle,
  resolveInquiryState,
  splitDisplayPrice,
  themeAwareColor,
  usePriceAccess,
  withInquiryParam,
  type ModuleProps,
  type ProductItem,
} from '../shared';

export function ProductGroup({ module, initialData }: ModuleProps) {
  const priceAccess = usePriceAccess();
  const groups: Array<Record<string, any>> = Array.isArray(module.productGroups) ? module.productGroups : [];
  const [active, setActive] = useState(0);
  const [products, setProducts] = useState<ProductItem[]>(() => initialData?.products ?? []);
  const [loading, setLoading] = useState(() => initialData === undefined);
  const seededProductsRef = useRef<ProductItem[] | undefined>(initialData?.products);
  const productsBoxRef = useRef<HTMLDivElement | null>(null);
  const [lockedHeight, setLockedHeight] = useState<number | null>(null);
  const [promotions, setPromotions] = useState<Record<string, { activityInfo?: Array<{ type?: number; typeText?: string }> }>>({});
  const productColor = module.productColor || {};
  const groupTitle = module.groupTitle || {};
  const moduleStyle = module.moduleStyle || {};
  const contentStyle = module.contentStyle || {};
  const listStyle = Number(module.listStyle ?? 4);
  const cardRadius = px(module.cardRadius, 4);
  const columns = listStyle === 6 ? 5 : listStyle === 7 ? 6 : 4;
  const gridColumns = listStyle === 5 ? 2 : listStyle >= 1 && listStyle <= 4 ? listStyle : columns;
  const showGroupTitle = Number(groupTitle.showTitle ?? 1) === 1;
  const showName = Number(module.showProductName ?? 1) !== 0;
  const showPrice = Number(module.showProductPrice ?? 1) !== 0;
  const showCrossed = Number(module.crossedOutPrice ?? 1) !== 0;
  const showSales = Number(module.showSales ?? 1) !== 0;
  const buyBtn = resolveBuyBtnStyle(module.buyBtnStyle, { moduleIcon: module.buyBtnIcon });
  const showBuy = buyBtn.show;
  const showShopTag = Number(module.showShopTag ?? 1) !== 0;

  const tabsRef = useRef<HTMLDivElement | null>(null);
  const [showLeftArrow, setShowLeftArrow] = useState(false);
  const [showRightArrow, setShowRightArrow] = useState(false);

  const updateArrows = () => {
    const el = tabsRef.current;
    if (!el) {
      setShowLeftArrow(false);
      setShowRightArrow(false);
      return;
    }
    setShowLeftArrow(el.scrollLeft > 0);
    setShowRightArrow(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  };

  useEffect(() => {
    updateArrows();
    window.addEventListener('resize', updateArrows);
    return () => window.removeEventListener('resize', updateArrows);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups.length, showGroupTitle]);

  const scrollTabs = (direction: 'left' | 'right') => {
    const el = tabsRef.current;
    if (!el) return;
    el.scrollBy({ left: direction === 'left' ? -el.clientWidth * 0.6 : el.clientWidth * 0.6, behavior: 'smooth' });
  };

  const handleTabClick = (index: number) => {
    setActive(index);
    requestAnimationFrame(() => {
      const container = tabsRef.current;
      if (!container) return;
      const tabEl = container.children[index] as HTMLElement | undefined;
      if (!tabEl) return;
      const containerRect = container.getBoundingClientRect();
      const tabRect = tabEl.getBoundingClientRect();
      const tabCenter = (tabRect.left + tabRect.right) / 2 - containerRect.left;
      container.scrollBy({ left: tabCenter - container.clientWidth / 2, behavior: 'smooth' });
    });
  };

  const requestPromotions = (list: any[], isCancelled: () => boolean) => {
    const promotionItems = list
      .map((p: any) => ({ productId: p.productId ?? p.id }))
      .filter((p: any) => p.productId != null && String(p.productId) !== '');
    if (!promotionItems.length) {
      if (!isCancelled()) setPromotions({});
      return;
    }
    const rawShopId = list.find((item: any) => item.shopId)?.shopId;
    fetch('/api/product/product/promotion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ products: promotionItems, ...(rawShopId ? { shopId: String(rawShopId) } : {}), from: 'list' }),
    })
      .then((r) => r.json())
      .then((j) => {
        if (!isCancelled()) setPromotions(j?.data && typeof j.data === 'object' ? j.data : {});
      })
      .catch(() => {
        if (!isCancelled()) setPromotions({});
      });
  };

  useEffect(() => {
    let cancelled = false;
    const group = groups[active];
    if (!group) {
      setProducts([]);
      setLoading(false);
      setLockedHeight(null);
      return undefined;
    }
    if (seededProductsRef.current !== undefined && active === 0) {
      const seeded = seededProductsRef.current;
      seededProductsRef.current = undefined;
      setPromotions({});
      setLoading(false);
      requestPromotions(seeded, () => cancelled);
      return () => {
        cancelled = true;
      };
    }
    setPromotions({});
    if (products.length > 0 && productsBoxRef.current) {
      setLockedHeight(productsBoxRef.current.offsetHeight);
    } else {
      setLockedHeight(null);
    }
    setLoading(true);
    if (group.sourceType === 'all' || (group.sourceType === 'productGroup' && group.productGroupId)) {
      const params = new URLSearchParams({ page: '1', size: String(columns * 3) });
      if (group.sourceType === 'productGroup') params.set('productGroupId', String(group.productGroupId));
      fetch(`/api/product/product/list?${params.toString()}`)
        .then((response) => response.json())
        .then((json) => {
          if (cancelled) return;
          const records = json?.data?.records || json?.data || json?.records || [];
          const list = Array.isArray(records) ? records : [];
          setProducts(list);
          requestPromotions(list, () => cancelled);
        })
        .catch(() => {
          if (!cancelled) setProducts([]);
        })
        .finally(() => {
          if (!cancelled) {
            setLoading(false);
            setLockedHeight(null);
          }
        });
    } else {
      const fromList = Array.isArray(group.productList) ? group.productList : [];
      const ids = fromList.map((item: any) => item.productId ?? item.id).filter((id: any) => Boolean(id) && String(id) !== '0');
      if (!ids.length) {
        setProducts([]);
        setLoading(false);
        setLockedHeight(null);
        return undefined;
      }
      const params = new URLSearchParams({ ids: ids.join(','), size: String(ids.length) });
      fetch(`/api/product/product/list?${params.toString()}`)
        .then((response) => response.json())
        .then((json) => {
          if (cancelled) return;
          const records = json?.data?.records || json?.data || json?.records || [];
          const list = Array.isArray(records) ? records : [];
          setProducts(list);
          requestPromotions(list, () => cancelled);
        })
        .catch(() => {
          if (!cancelled) {
            setProducts(fromList);
            requestPromotions(fromList, () => cancelled);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setLoading(false);
            setLockedHeight(null);
          }
        });
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(groups), active]);

  if (!groups.length) return null;
  const cssVars: Record<string, any> = {
    '--dec-box-padding': `${px(moduleStyle.boxPadding, 10)}px`,
    '--dec-box-padding-top': `${px(moduleStyle.boxPaddingTop, 5)}px`,
    '--dec-box-padding-bottom': `${px(moduleStyle.boxPaddingBottom, 5)}px`,
    '--dec-module-bg': moduleStyle.backgroundColor ?? 'transparent',
    '--dec-content-padding-top': `${px(contentStyle.paddingTop)}px`,
    '--dec-content-padding-bottom': `${px(contentStyle.paddingBottom)}px`,
    '--dec-content-padding-lr': `${px(contentStyle.paddingLeftRight)}px`,
    '--dec-content-radius': `${px(contentStyle.boxRadius)}px`,
    '--dec-content-bg': contentStyle.backgroundColor ?? 'transparent',
    '--dec-card-padding': `${px(module.cardPadding)}px`,
    '--dec-card-radius': `${cardRadius}px`,
    '--dec-card-bg': productColor.backgroundColor ?? '#ffffff',
    '--dec-info-padding-lr': `${px(productColor.infoLeftRightPadding, 3)}px`,
    '--dec-title-color': productColor.titleColor ?? '#19191b',
    '--dec-title-weight': String(module.productNameWeight ?? 400),
    '--dec-title-size': `${px(module.productNameSize, 16)}px`,
    '--dec-title-rows': String(module.productNameRow ?? 1),
    '--dec-price-color': themeAwareColor(productColor.priceColor, 'var(--pc2-price)'),
    '--dec-item-gap': `${Math.max(0, px(productColor.infoLeftRightPadding, 3))}px`,
    '--dec-origin-price-color': productColor.crossedOutPriceColor ?? '#999999',
    '--dec-tab-margin-lr': `${px(groupTitle.marginLeftRight)}px`,
    '--dec-tab-title-size': `${px(groupTitle.bigTitleFontSize, 14)}px`,
    '--dec-tab-title-color': groupTitle.titleColor ?? '#444444',
    '--dec-tab-title-active-color': groupTitle.activeTitleColor ?? '#FF0F23',
    '--dec-tab-active-bg': groupTitle.activeTitleBgColor ?? '#ffebf1',
    '--dec-tab-title-min-width': `${px(groupTitle.titleMinWidth, 80)}px`,
    '--dec-tab-title-padding-tb': `${px(groupTitle.titlePaddingTopBottom, 8)}px`,
    '--dec-tab-title-padding-lr': `${px(groupTitle.titlePaddingLeftRight, 12)}px`,
    '--dec-tab-title-radius': `${px(groupTitle.titleRadius, 4)}px`,
    '--dec-tab-line-color': groupTitle.splitLineColor ?? '#DADADA',
    '--dec-tab-active-margin-l': `${px(groupTitle.activeBgMarginLeft, 0)}px`,
    '--dec-tab-active-margin-r': `${px(groupTitle.activeBgMarginRight, 0)}px`,
  };
  const activeGroup = groups[active];
  const activeGroupIdsCount =
    activeGroup && activeGroup.sourceType !== 'all' && !(activeGroup.sourceType === 'productGroup' && activeGroup.productGroupId)
      ? (Array.isArray(activeGroup.productList) ? activeGroup.productList : [])
          .map((item: any) => item.productId ?? item.id)
          .filter((id: any) => Boolean(id) && String(id) !== '0').length
      : 0;
  const skeletonCount = products.length > 0 ? products.length : activeGroupIdsCount > 0 ? activeGroupIdsCount : columns * 3;

  return (
    <div className={`pc2dec-group pc2dec-group--card-style-${module.productCardStyle ?? 1} pc2dec-group--list-style-${listStyle}`} style={cssVars}>
      <div className="pc2dec-group__container">
        {showGroupTitle ? (
          <div className="pc2dec-group__tabs-wrap">
            {showLeftArrow ? (
              <div className="pc2dec-group__arrow" onClick={() => scrollTabs('left')}>
                ‹
              </div>
            ) : null}
            <div className="pc2dec-group__tabs" ref={tabsRef} onScroll={updateArrows}>
              {groups.map((group, index) => (
                <div className={`pc2dec-group__tab${index === active ? ' pc2dec-group__tab--active' : ''}`} key={index} onClick={() => handleTabClick(index)}>
                  {index > 0 ? <div className="pc2dec-group__tab-line" /> : null}
                  <div className="pc2dec-group__tab-content">
                    {picSrc(group.titlePic) ? <img className="pc2dec-group__tab-icon" src={picSrc(group.titlePic)} alt="" /> : null}
                    <div>{group.title || `分组 ${index + 1}`}</div>
                  </div>
                </div>
              ))}
            </div>
            {showRightArrow ? (
              <div className="pc2dec-group__arrow" onClick={() => scrollTabs('right')}>
                ›
              </div>
            ) : null}
          </div>
        ) : null}
        <div ref={productsBoxRef} style={lockedHeight != null ? { minHeight: `${lockedHeight}px` } : undefined}>
          <div className="pc2dec-group__list" style={{ gridTemplateColumns: `repeat(${gridColumns}, minmax(0, 1fr))` }}>
            {loading ? (
              Array.from({ length: skeletonCount }).map((_, index) => (
                <div className="pc2dec-group__card" key={`skeleton-${index}`}>
                  <div className="pc2dec-group__image">
                    <div style={{ aspectRatio: '1', background: '#fafafa' }} />
                  </div>
                  <div className="pc2dec-group__info">
                    <span className="pc2dec-skeleton-line" />
                    <span className="pc2dec-skeleton-line" />
                    <span className="pc2dec-skeleton-line" />
                  </div>
                </div>
              ))
            ) : products.length ? (
              products.map((product, index) => {
                const tags = activityTagsOf(promotions, product.productId);
                const inqState = resolveInquiryState(product);
                const detailHref = product.seoLink || `/product/${product.productSn || product.productId || ''}`;
                const inquiryHref = withInquiryParam(detailHref);
                const price = splitDisplayPrice(inqState === 'partial' ? product.minPricedPrice ?? product.productPrice ?? 0 : product.productPrice ?? 0);
                const gateCopy = cardGateCopy(product, product.productPrice, priceAccess, inqState === 'all');
                const marketPrice = splitDisplayPrice(product.marketPrice ?? 0);
                return (
                  <div key={product.productSn || product.productId || index} style={listStyle === 5 && index % 3 === 0 ? { gridColumn: '1 / -1' } : undefined}>
                    <Link className="pc2dec-group__card" href={detailHref} target="_blank">
                      <div className="pc2dec-group__image">
                        <img src={product.picUrl || product.picThumb || ''} alt={product.productName || ''} loading="lazy" />
                      </div>
                      <div className="pc2dec-group__info">
                        {showName ? <div className="pc2dec-group__name">{product.productName}</div> : null}
                        {showSales ? <div className="pc2dec-group__sales">已售 {product.virtualSales ?? 0}</div> : null}
                        {tags.length ? (
                          <div className="pc2dec-group__tags">
                            {tags.map((tag) => (
                              <span className="pc2dec-group__tag" key={tag}>
                                {tag}
                              </span>
                            ))}
                          </div>
                        ) : null}
                        <div className="pc2dec-group__price-row">
                          <div>
                            {showPrice ? (
                              inqState === 'all' ? (
                                <span className="pc2dec-group__price">
                                  <span className="pc2dec-group__price-int">询价</span>
                                </span>
                              ) : gateCopy ? (
                                <span className="pc2dec-group__price">
                                  <span className="pc2dec-group__price-int">{gateCopy.text}</span>
                                </span>
                              ) : (
                                <span className="pc2dec-group__price">
                                  <span>{price.symbol || '￥'}</span>
                                  <span className="pc2dec-group__price-int">{price.integer}</span>
                                  <span>{price.decimals}</span>
                                  {price.suffix ? <span>{price.suffix}</span> : null}
                                  {inqState === 'partial' ? <span>起</span> : null}
                                </span>
                              )
                            ) : null}
                            {inqState === 'partial' && showPrice ? <span className="pc2dec-inquiry-note">部分型号询价</span> : null}
                            {showCrossed && inqState !== 'all' && Number(product.marketPrice) > 0 ? (
                              <span className="pc2dec-group__price-origin">
                                <s>
                                  {marketPrice.symbol || '￥'}
                                  {marketPrice.integer}
                                  {marketPrice.decimals}
                                  {marketPrice.suffix}
                                </s>
                              </span>
                            ) : null}
                          </div>
                          {showBuy ? (
                            inqState === 'all' ? (
                              <button
                                type="button"
                                className="pc2dec-buy-btn pc2dec-buy-btn--8"
                                onClick={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  window.open(inquiryHref, '_blank');
                                }}
                              >
                                <span className="pc2dec-buy-btn__text">询价</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                className={`pc2dec-buy-btn pc2dec-buy-btn--${buyBtn.style}${productSoldOut(product) ? ' is-disabled' : ''}`}
                                style={buyBtn.iconColor ? { color: buyBtn.iconColor } : undefined}
                                onClick={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  void buyProduct(product);
                                }}
                              >
                                <BuyButtonVisual style={buyBtn.style} customIcon={buyBtn.customIcon} />
                              </button>
                            )
                          ) : null}
                        </div>
                        {showShopTag ? <div className="pc2dec-group__shop">{product.shop?.shopTitle || '官方自营'}</div> : null}
                      </div>
                    </Link>
                  </div>
                );
              })
            ) : (
              <div className="pc2dec-empty">该分组暂无商品</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
