'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { formatDisplayPrice, splitDisplayPrice } from '@/lib/currency';
import { resolveInquiryState, withInquiryParam } from '@/lib/inquiry';
import { cardGateCopy, hasAccessToken, usePriceAccess } from '@/lib/price-gate';
import FormatPrice from '@/components/FormatPrice';
import { useTranslation } from 'react-i18next';
import { BuyButtonVisual, buyBtnClassName, resolveBuyBtnStyle } from '../BuyButton';
import { activityTagsOf, buyProduct, picSrc, productSoldOut, px, themeAwareColor } from './shared';
import type { ModuleProps, ProductItem } from './shared';

export function ProductGroup({ module, initialData }: ModuleProps) {
    const { t } = useTranslation();
  const priceAccess = usePriceAccess();
  const groups: Array<Record<string, any>> = Array.isArray(module.productGroups) ? module.productGroups : [];
  const [active, setActive] = useState(0);
  const [products, setProducts] = useState<ProductItem[]>(() => initialData?.products ?? []);
  const [loading, setLoading] = useState(() => initialData === undefined);
  // 服务端注水的首个分组商品（只消费一次：首个 effect 跳过商品取数、只补拉活动标签）
  const seededProductsRef = useRef<ProductItem[] | undefined>(initialData?.products);
  /* 切换分组取数期间锁定商品区高度：列表换成骨架时模块高度不塌陷、数据回来不回弹 */
  const productsBoxRef = useRef<HTMLDivElement | null>(null);
  const [lockedHeight, setLockedHeight] = useState<number | null>(null);
  /** 活动数据（原版 usePromotionActivity：POST product/product/promotion → {[productId]: {activityInfo}}） */
  const [promotions, setPromotions] = useState<Record<string, { activityInfo?: Array<{ type?: number; typeText?: string }> }>>({});
  const productColor = module.productColor || {};
  const groupTitle = module.groupTitle || {};
  const moduleStyle = module.moduleStyle || {};
  const contentStyle = module.contentStyle || {};
  const listStyle = Number(module.listStyle ?? 4);
  const cardRadius = px(module.cardRadius, 4);
  /* 旧版 getColumnsCount（取数 size=cols*3 用）：{4:4, 6:5, 7:6}，其余兜底 4 */
  const columns = listStyle === 6 ? 5 : listStyle === 7 ? 6 : 4;
  /* 渲染列数（旧 itemWidthStyle 语义）：1~4=listStyle 列，5=瀑布（2列+每3项跨全行），6=5列，7=6列 */
  const gridColumns = listStyle === 5 ? 2 : listStyle >= 1 && listStyle <= 4 ? listStyle : columns;
  const showGroupTitle = Number(groupTitle.showTitle ?? 1) === 1;
  const showName = Number(module.showProductName ?? 1) !== 0;
  const showPrice = Number(module.showProductPrice ?? 1) !== 0;
  const showCrossed = Number(module.crossedOutPrice ?? 1) !== 0;
  const showSales = Number(module.showSales ?? 1) !== 0;
  /* 购买按钮（全站统一共享组件）：存量对象型 {showBtn, btnType} 由 resolveBuyBtnStyle
     读时归一化（btnType 1→3、2→1、3→9），新版编辑器写数字枚举（-1 跟随全局 / 0 隐藏 / 10 自定义图片）。 */
  const buyBtn = resolveBuyBtnStyle(module.buyBtnStyle, { moduleIcon: module.buyBtnIcon });
  const showBuy = buyBtn.show;
  const showShopTag = Number(module.showShopTag ?? 1) !== 0;

  /* 旧版 tab 左右箭头：溢出时显示，滚动/切换后更新位置 */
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
    const onResize = () => updateArrows();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups.length, showGroupTitle]);

  const scrollTabs = (direction: 'left' | 'right') => {
    const el = tabsRef.current;
    if (!el) return;
    const step = el.clientWidth * 0.6;
    el.scrollBy({ left: direction === 'left' ? -step : step, behavior: 'smooth' });
  };

  // 旧版 handleTabClick：切换分组并让点击的 tab 滚动到居中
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
      const containerCenter = container.clientWidth / 2;
      container.scrollBy({ left: tabCenter - containerCenter, behavior: 'smooth' });
    });
  };

  // 旧 usePromotionActivity.fetchPromotionList：自动携带首个商品的 shopId，失败即清空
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
    // 服务端注水首屏（首个分组）：商品已在 state 中，只补拉活动标签，不再重复取数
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
    // 旧 fetchProductList 开头 clearPromotionList：切换分组先清空上一组活动标签
    setPromotions({});
    // 取数开始前：当前已有商品在渲染时先量取商品区高度，loading 期间锁住（首屏注水分支已在上方 return，不走这里）
    if (products.length > 0 && productsBoxRef.current) {
      setLockedHeight(productsBoxRef.current.offsetHeight);
    } else {
      setLockedHeight(null);
    }
    setLoading(true);
    if (group.sourceType === 'all' || (group.sourceType === 'productGroup' && group.productGroupId)) {
      // sourceType=all（全部商品，我方新增）：与分组同 size 口径、无 productGroupId 过滤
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
      const ids = fromList
        .map((item: any) => item.productId ?? item.id)
        .filter((id: any) => Boolean(id) && String(id) !== '0');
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
          // 旧版：接口异常时降级使用装修数据中已有的商品信息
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
    '--dec-price-color': themeAwareColor(productColor.priceColor, 'var(--price)'),
    // 旧版 itemGap = productColor.infoLeftRightPadding（默认 3），同时是商品间距
    '--dec-item-gap': `${Math.max(0, px(productColor.infoLeftRightPadding, 3))}px`,
    // 划线价颜色（旧 pc.crossedOutPriceColor，默认 #999999）
    '--dec-origin-price-color': productColor.crossedOutPriceColor ?? '#999999',
    // 分组标题样式体系（旧 gt.* 十项，缺省值对齐旧版）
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
  /* HP-CLS：首次加载骨架数量——ids 型分组（productList 指定商品）的最终个数
     在配置里已知，此前一律按取数上限 columns*3（如 18 张、约 1311px）渲染，
     与数据态（如 5 件、约 510px）高度差在数据到达时整段跳变。ids 型改用清单
     有效个数；productGroup/all 型个数未知，维持取数上限口径。 */
  const activeGroup = groups[active];
  const activeGroupIdsCount =
    activeGroup &&
    activeGroup.sourceType !== 'all' &&
    !(activeGroup.sourceType === 'productGroup' && activeGroup.productGroupId)
      ? (Array.isArray(activeGroup.productList) ? activeGroup.productList : [])
          .map((item: any) => item.productId ?? item.id)
          .filter((id: any) => Boolean(id) && String(id) !== '0').length
      : 0;
  const skeletonCount =
    products.length > 0 ? products.length : activeGroupIdsCount > 0 ? activeGroupIdsCount : columns * 3;
  return (
    <div
      className={`dec-product-group dec-product-group--card-style-${module.productCardStyle ?? 1} dec-product-group--list-style-${listStyle}`}
      style={cssVars}
    >
      {/* 旧版 __container 背景来自 contentStyle.backgroundColor（--dec-content-bg），勿再叠画 moduleStyle 背景 */}
      <div className="dec-product-group__container">
        {showGroupTitle ? (
          <div className="dec-product-group__tabs-wrapper">
            {showLeftArrow ? (
              <div className="dec-product-group__arrow dec-product-group__arrow--left" onClick={() => scrollTabs('left')}>
                <span className="dec-product-group__arrow-btn">
                  <svg className="dec-product-group__arrow-icon dec-product-group__arrow-icon--flip" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m9 5 7 7-7 7" />
                  </svg>
                </span>
              </div>
            ) : null}
            <div className="dec-product-group__tabs" ref={tabsRef} onScroll={updateArrows}>
              {groups.map((group, index) => (
                <div
                  className={`dec-product-group__tab${index === active ? ' dec-product-group__tab--active' : ''}`}
                  key={index}
                  onClick={() => handleTabClick(index)}
                >
                  {index > 0 ? <div className="dec-product-group__tab-line" /> : null}
                  <div className="dec-product-group__tab-content">
                    {picSrc(group.titlePic) ? <img className="dec-product-group__tab-icon" src={picSrc(group.titlePic)} alt="" /> : null}
                    <div className="dec-product-group__tab-title">{group.title || t('分组 {n}', { n: index + 1 })}</div>
                  </div>
                </div>
              ))}
            </div>
            {showRightArrow ? (
              <div className="dec-product-group__arrow dec-product-group__arrow--right" onClick={() => scrollTabs('right')}>
                <span className="dec-product-group__arrow-btn">
                  <svg className="dec-product-group__arrow-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m9 5 7 7-7 7" />
                  </svg>
                </span>
              </div>
            ) : null}
          </div>
        ) : null}
        <div
          className="dec-product-group__products"
          ref={productsBoxRef}
          style={lockedHeight != null ? { minHeight: `${lockedHeight}px` } : undefined}
        >
          <div className="dec-product-group__list">
            {loading ? (
              /* 骨架与真实卡同结构（图 aspect-ratio:1 + info min-height:156px），数量：切换时用上一组商品数、首次加载 ids 型用清单个数、其余用取数上限 columns*3（HP-CLS） */
              Array.from({ length: skeletonCount }).map((_, index) => (
                <div className="dec-product-group__item" key={`skeleton-${index}`}>
                  <div className="dec-product-group__card dec-product-group__skel-card">
                    <div className="dec-product-group__image dec-product-group__skel-image" />
                    <div className="dec-product-group__info dec-product-group__skel-info">
                      <span className="dec-skeleton-line dec-product-group__skel-line dec-product-group__skel-line--name" />
                      <span className="dec-skeleton-line dec-product-group__skel-line dec-product-group__skel-line--meta" />
                      <span className="dec-skeleton-line dec-product-group__skel-line dec-product-group__skel-line--price" />
                    </div>
                  </div>
                </div>
              ))
            ) : products.length ? (
              products.map((product, index) => {
                const tags = activityTagsOf(promotions, product.productId);
                /* 询价口径：all 价格位「询价」且不露划线价、按钮换询价入口；partial 用有价型号最低价 + 「起」+ 弱标记 */
                const inqState = resolveInquiryState(product);
                const detailHref = product.seoLink || `/product/${product.productSn || product.productId || ''}`;
                const inquiryHref = withInquiryParam(detailHref);
                /* 价格走全站展示口径 splitDisplayPrice：达门槛按币种阶梯缩写（¥670万 / $1.5M），未达门槛小数固定两位 */
                const price = splitDisplayPrice(inqState === 'partial' ? (product.minPricedPrice ?? product.productPrice ?? 0) : (product.productPrice ?? 0));
                const gateCopy = cardGateCopy(product as any, product.productPrice, priceAccess, inqState === 'all');
                const marketPrice = splitDisplayPrice((product as any).marketPrice ?? 0);
                return (
                // 旧 listStyle=5 瀑布：index%3===0 的项占满整行，其余两项各占一半
                <div
                  className="dec-product-group__item"
                  key={product.productSn || product.productId || index}
                  style={listStyle === 5 && index % 3 === 0 ? { gridColumn: '1 / -1' } : undefined}
                >
                  <Link className="dec-product-group__card" href={detailHref} target="_blank">
                    <div className="dec-product-group__image">
                      <img className="dec-product-group__image-inner" src={product.picUrl || product.picThumb || ''} alt={product.productName || ''} loading="lazy" />
                    </div>
                    <div className="dec-product-group__info">
                      {showName ? <div className="dec-product-group__name">{product.productName}</div> : null}
                      {showSales ? (
                        <div className="dec-product-group__status-wrap">
                          <div className="dec-product-group__sales">已售 {product.virtualSales ?? 0}</div>
                        </div>
                      ) : null}
                      {tags.length ? (
                        <div className="dec-product-group__tag-wrap">
                          {tags.map((tag) => (
                            <span className="dec-product-group__tag" key={tag}>{tag}</span>
                          ))}
                        </div>
                      ) : null}
                      <div className="dec-product-group__price-box">
                        <div className="dec-product-group__price-row">
                          {/* 旧 FormatPrice 三段式：￥16px + 整数 28px/600 + 小数 16px，色 var(--primary-dark-2)；
                              询价 all 时整个三段式换成「询价」二字（沿用 __price-int 字号），partial 在后缀后加「起」 */}
                          {showPrice ? (
                            inqState === 'all' ? (
                              <span className="dec-product-group__price">
                                <span className="dec-product-group__price-int">询价</span>
                              </span>
                            ) : gateCopy ? (
                              <span className="dec-product-group__price">
                                <span className="dec-product-group__price-int">{gateCopy.text}</span>
                              </span>
                            ) : (
                              <span className="dec-product-group__price">
                                <span className="dec-product-group__price-currency">{price.symbol || '￥'}</span>
                                <span className="dec-product-group__price-int">{price.integer}</span>
                                <span className="dec-product-group__price-dec">{price.decimals}</span>
                                {price.suffix ? <span className="dec-product-group__price-dec">{price.suffix}</span> : null}
                                {inqState === 'partial' ? <span className="dec-product-group__price-dec">起</span> : null}
                              </span>
                            )
                          ) : null}
                          {inqState === 'partial' && showPrice ? <span className="dec-product-group__inquiry-note">部分型号询价</span> : null}
                          {showCrossed && inqState !== 'all' && Number((product as any).marketPrice) > 0 ? (
                            <span className="dec-product-group__price-origin">
                              <s>
                                <span className="dec-product-group__price-origin-currency">{marketPrice.symbol || '￥'}</span>
                                {marketPrice.integer}
                                {marketPrice.decimals}
                                {marketPrice.suffix}
                              </s>
                            </span>
                          ) : null}
                        </div>
                        {showBuy ? (
                          inqState === 'all' ? (
                            /* 全询价：购物车按钮换「询价」，跳详情页自动打开留资表单（整卡本身是详情链接，故用 window.open 带参） */
                            <button
                              type="button"
                              className="dec-product-group__cart-btn dec-product-group__cart-btn--text-solid"
                              onClick={(event) => {
                                event.preventDefault();
                                event.stopPropagation();
                                window.open(inquiryHref, '_blank');
                              }}
                            >
                              <span className="dec-product-group__cart-inner">询价</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={`dec-product-group__cart-btn${buyBtn.style >= 5 && buyBtn.style <= 8 ? ` dec-product-group__cart-btn--text-${buyBtn.style <= 6 ? 'outline' : 'solid'}` : ''}${productSoldOut(product) ? ' is-disabled' : ''}`}
                              style={buyBtn.iconColor ? { color: buyBtn.iconColor } : undefined}
                              onClick={(event) => {
                                event.preventDefault();
                                event.stopPropagation();
                                void buyProduct(product);
                              }}
                            >
                              <span className="dec-product-group__cart-inner">
                                <BuyButtonVisual style={buyBtn.style} customIcon={buyBtn.customIcon} />
                              </span>
                            </button>
                          )
                        ) : null}
                      </div>
                      {/* 原版 __shop：多商户显示 shop.shopTitle，否则「官方自营」 */}
                      {showShopTag ? (
                        <div className="dec-product-group__shop">{(product as any).shop?.shopTitle || t('官方自营')}</div>
                      ) : null}
                    </div>
                  </Link>
                </div>
                );
              })
            ) : (
              <div className="dec-empty">{t('该分组暂无商品')}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ======================= 9.5 ProductGroup 购买按钮图标已统一到共享组件 ./BuyButton（原 BuyIconPlus/Cart/CartCircle 删除） ======================= */

/**
 * pcCatProductNormal —— 逐字照抄 components/home/CatProductNormal.vue:1-54。
 *
 * 旧版 DOM（精确到层级与文本节点）：
 *   .mod_columns_wrap
 *     .mod_columns_floor
 *       .floor_tit.acea-row.row-between-wrapper[style=linear-gradient(30deg,color,color2)]
 *         h4.acea-row.row-middle
 *           a[title=module.title][href=list?seoLink&id=categoryId] → {{module.title}}
 *           span.iconfont-pc.icon-yuanjiaojiantouyou.f10.ml10
 *         .keywords
 *           ul.acea-row.row-middle
 *             li × childCategoryList.slice(0,6)          → a[title=categoryName] → {{categoryName}} + 文本 "|"
 *       .acea-row
 *         .left_slider → swiper(picList, fade, delay 5000, 圆点 activeBulletStyle=color)
 *           li → a[title=picTitle][href=picLink]
 *                  p.caption[style=color] → {{picTitle}}
 *                  p.sub_tit            → {{$t(picDesc)}}
 *                  span.pic-img-box > img[alt=picTitle][src=picUrl]
 *         .pro_con_warp
 *           .pro_con.acea-row
 *             .pro_wrap × picList2 全部（index<4 才有 <a>，其余留空壳 —— 旧版 v-if 位置）
 *               a[title=picTitle][href=picLink]
 *                 p.pro_tit     → {{picTitle}}
 *                 p.pro_sub_tit[style=color] → {{$t(picDesc)}}
 *                 span.pic-img-box.pic-img-box--small > img[alt=picTitle][src=picUrl]
 *
 * 注意：旧版 Normal **不渲染商品列表**（productList 只在 interface 里声明，模板无消费点），
 * 所以这里也不拉商品接口。左右两块宽度由样式决定（左 218 / 右 372，楼层 590~608×430）。
 * 轮播用自研轻量实现（Next 栈未引入 Swiper），但保留 `.swiper / .swiper-slide /
 * .swiper-pagination-bullet` 类名，旧版样式就挂在这些选择器上。
 */
