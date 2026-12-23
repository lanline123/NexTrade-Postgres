'use client';

/**
 * pc-home-hero：left{backgroundColor,textColor,showCount,fontSize,lineGap}（类目取
 * common/pc/getCatFloor，配置 categories 不参与渲染）、center{banners,
 * modules[6]}（0-1 促销卡、2-5 频道卡；productSource=productGroup/category/tag/all
 * 按分组/分类/标签/全部拉 2 个商品替换卡位，未选分类不发请求）、right{user,userCardBackground,
 * userCardGradientColorA/B/Type,premiumMember,shortcuts,shops*}、style{...}。
 * 会员资产/头像回退链、价格门控回填、子类目 fixed 弹层同 pc-semi 口径。
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { getToken } from '@/lib/api';
import {
  FormatPrice,
  cardGateCopy,
  openLink,
  picSrc,
  productDetailHref,
  px,
  resolveCatNodeHref,
  resolveInquiryState,
  subCataFixedStyle,
  themeAwareColor,
  useAuthGate,
  useCarousel,
  useHeroCatItems,
  usePriceAccess,
  useSwipeDrag,
  useUserProfile,
  withInquiryParam,
  type HeroCatItem,
  type ModuleProps,
} from '../shared';

export const HERO_GRADIENT_DIR = { upDown: 'to bottom', leftRight: 'to right', diagonal: 'to bottom right' } as Record<string, string>;
const HERO_DEFAULT_SUBTITLE_A = 'var(--pc2-brand)';
const HERO_DEFAULT_SUBTITLE_B = '#2b44c4';
const DEFAULT_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#e8ebf5"/><circle cx="50" cy="38" r="16" fill="#b9c2e0"/><path d="M18 86c6-16 18-24 32-24s26 8 32 24z" fill="#b9c2e0"/></svg>');

const HERO_PRICE_OVERLAY_KEYS = ['productPrice', 'price', 'minPricedPrice', 'priceVisible', 'priceGate', 'isInquiry', 'inquiryState'] as const;

export function overlayHeroPriceFields(snapshot: any, fresh: any): any {
  const merged = { ...snapshot };
  HERO_PRICE_OVERLAY_KEYS.forEach((key) => {
    if (fresh?.[key] !== undefined) merged[key] = fresh[key];
    else delete merged[key];
  });
  return merged;
}

export function HomeHero({ module, initialData }: ModuleProps) {
  const priceAccess = usePriceAccess();
  const authGate = useAuthGate();
  const left = module.left || {};
  const center = module.center || {};
  const right = module.right || {};
  const style = module.style || {};
  const banners: any[] = Array.isArray(center.banners) ? center.banners : [];
  const rawModules: any[] = Array.isArray(center.modules) ? center.modules : [];
  const shortcuts: any[] = Array.isArray(right.shortcuts) ? right.shortcuts : [];
  const showCount = Math.max(0, px(left.showCount, 12));
  /* 左侧类目字号/上下行间距（装修 left.fontSize/lineGap，clamp 防脏数据撑爆通栏） */
  const leftFontSize = Math.min(28, Math.max(12, px(left.fontSize, 14) || 14));
  const leftLineGap = Math.min(24, Math.max(0, px(left.lineGap ?? 3, 3)));

  const cards = [...rawModules];
  while (cards.length < 6) cards.push({});
  const allCards = cards.slice(0, 6);

  const [groupProductsMap, setGroupProductsMap] = useState<Record<number, any[]>>(() => initialData?.groupProducts ?? {});
  const seededGroupIdxRef = useRef<Set<number>>(new Set(Object.keys(initialData?.groupProducts ?? {}).map((key) => Number(key))));
  const groupCardKeys = allCards.map((c) => `${c.productSource}-${c.productGroupId}-${c.productCategoryId}-${c.productTag}`).join('|');
  useEffect(() => {
    let cancelled = false;
    allCards.forEach((card, idx) => {
      if (seededGroupIdxRef.current.has(idx)) return;
      if (card.productSource === 'all' || card.productSource === 'tag'
        || (card.productSource === 'productGroup' && card.productGroupId)
        || (card.productSource === 'category' && Number(card.productCategoryId) > 0)) {
        const params = new URLSearchParams({ page: '1', size: '2' });
        if (card.productSource === 'productGroup') params.set('productGroupId', String(card.productGroupId));
        if (card.productSource === 'category') params.set('categoryId', String(card.productCategoryId));
        if (card.productSource === 'tag') params.set('introType', card.productTag || 'best');
        fetch(`/api/product/product/list?${params.toString()}`)
          .then((response) => response.json())
          .then((json) => {
            if (cancelled) return;
            const records = json?.data?.records || json?.records || [];
            setGroupProductsMap((current) => ({ ...current, [idx]: Array.isArray(records) ? records : [] }));
          })
          .catch(() => {
            if (!cancelled) setGroupProductsMap((current) => ({ ...current, [idx]: [] }));
          });
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupCardKeys]);

  const enhancedCards = allCards.map((card, idx) => {
    const fetched = groupProductsMap[idx];
    if ((card.productSource === 'productGroup' || card.productSource === 'category'
      || card.productSource === 'tag' || card.productSource === 'all') && Array.isArray(fetched) && fetched.length) {
      return {
        ...card,
        products: fetched.map((item: any) => ({
          ...item,
          pic: { picUrl: item.picUrl || '', picThumb: item.picThumb || '', picLarge: item.picLarge || '' },
        })),
      };
    }
    return card;
  });
  const promoCards = enhancedCards.slice(0, 2);
  const productCards = enhancedCards.slice(2, 6);

  /* 价格门控回填：装修快照价匿名脱敏，已登录时带 token 按 id 重拉只覆盖价格字段 */
  const [priceOverrides, setPriceOverrides] = useState<Record<number, any>>({});
  const priceFetchedIdsRef = useRef<Set<number>>(new Set());
  const heroPriceIds: number[] = [];
  enhancedCards.forEach((card) => {
    (Array.isArray(card.products) ? card.products : []).forEach((product: any) => {
      const id = Number(product?.productId);
      if (id && !heroPriceIds.includes(id)) heroPriceIds.push(id);
    });
  });
  const heroPriceIdsKey = heroPriceIds.join(',');
  useEffect(() => {
    if ((authGate.isIdentity !== 1 && authGate.isLogin !== 1) || !getToken()) return undefined;
    const missing = heroPriceIds.filter((id) => !priceFetchedIdsRef.current.has(id));
    if (!missing.length) return undefined;
    missing.forEach((id) => priceFetchedIdsRef.current.add(id));
    let cancelled = false;
    const params = new URLSearchParams({ page: '1', ids: missing.join(','), size: String(missing.length) });
    fetch(`/api/product/product/list?${params.toString()}`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
      .then((response) => response.json())
      .then((json) => {
        if (cancelled) return;
        const records = json?.data?.records || json?.data || json?.records || [];
        if (!Array.isArray(records) || !records.length) return;
        setPriceOverrides((current) => {
          const next = { ...current };
          records.forEach((record: any) => {
            const id = Number(record?.productId);
            if (id) next[id] = record;
          });
          return next;
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authGate.isIdentity, authGate.isLogin, heroPriceIdsKey]);

  const [shopRegClosed, setShopRegClosed] = useState<number>(0);
  const [siteName, setSiteName] = useState<string>('');
  const [configDefaultAvatar, setConfigDefaultAvatar] = useState<string>('');
  useEffect(() => {
    fetch('/api/common/config/base')
      .then((response) => response.json())
      .then((json) => {
        setShopRegClosed(Number(json?.data?.shopRegClosed ?? 0));
        setSiteName(String(json?.data?.shopName || ''));
        setConfigDefaultAvatar(String(json?.data?.defaultAvatar || ''));
      })
      .catch(() => undefined);
  }, []);

  const apiCatItems = useHeroCatItems(initialData?.catRaw);
  const displayCategories: HeroCatItem[] = apiCatItems.slice(0, showCount);

  const leftRef = useRef<HTMLDivElement | null>(null);
  const hideTimer = useRef<number | null>(null);
  const [activeSub, setActiveSub] = useState<number | null>(null);
  const [subStyle, setSubStyle] = useState<Record<string, string>>({});

  const clearHideTimer = () => {
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  };
  const syncSubPosition = () => {
    const el = leftRef.current;
    if (!el) return;
    setSubStyle(subCataFixedStyle(el.getBoundingClientRect()));
  };
  const showSubView = (index: number) => {
    clearHideTimer();
    setActiveSub(index);
    if (!displayCategories[index]?.catList?.length) {
      setSubStyle({});
      return;
    }
    syncSubPosition();
  };
  const scheduleHideSubView = () => {
    clearHideTimer();
    hideTimer.current = window.setTimeout(() => {
      setActiveSub(null);
      setSubStyle({});
    }, 100);
  };

  useEffect(() => {
    if (activeSub === null) return undefined;
    const onViewportChange = () => syncSubPosition();
    window.addEventListener('scroll', onViewportChange, { passive: true });
    window.addEventListener('resize', onViewportChange);
    return () => {
      window.removeEventListener('scroll', onViewportChange);
      window.removeEventListener('resize', onViewportChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSub]);

  useEffect(() => () => clearHideTimer(), []);

  const activeFloor = activeSub !== null ? displayCategories[activeSub] : undefined;

  const profile = useUserProfile();
  const authed = Boolean(profile);
  const profileName = String(profile?.nickname || profile?.dimUsername || profile?.username || '');
  const userDisplayName = authed ? profileName || '会员' : right.user?.nickname || (siteName ? `欢迎来${siteName}！` : '欢迎来商城！');
  const userAvatarSrc = (authed ? String(profile?.avatar || '') : picSrc(right.user?.avatar)) || configDefaultAvatar || DEFAULT_AVATAR;
  const assetNumber = (value: unknown): string => {
    const num = Number(value ?? 0);
    if (!Number.isFinite(num)) return '0';
    return num >= 10000 ? `${(num / 10000).toFixed(1)}万` : String(num);
  };
  const assetMoney = (value: unknown): string => {
    const num = Number(value ?? 0);
    return Number.isFinite(num) ? num.toFixed(2) : '0.00';
  };
  const splitWanSuffix = (value: string): { value: string; suffix: string } => {
    const match = value.match(/^(.*?)([万亿KMB])$/);
    return match ? { value: match[1], suffix: match[2] } : { value, suffix: '' };
  };
  const balanceDisplay = splitWanSuffix(assetMoney(profile?.balance));
  const pointsDisplay = splitWanSuffix(assetNumber(profile?.points));

  const { index: bannerIndex, setIndex: setBannerIndex, setPaused: setBannerPaused } = useCarousel(banners.length, 4500);
  const bannerSwipe = useSwipeDrag(bannerIndex, banners.length, setBannerIndex);

  const gradientDirection = HERO_GRADIENT_DIR[String(right.userCardGradientType || 'upDown')] || 'to bottom';
  const userCardGradient =
    right.userCardGradientColorA && right.userCardGradientColorB
      ? `linear-gradient(${gradientDirection}, ${right.userCardGradientColorA}, ${right.userCardGradientColorB})`
      : 'none';
  const premiumMember = right.premiumMember || {};
  const premiumShow = [true, 1, '1', 'true'].includes(premiumMember.show);
  const shops = {
    title: right.shopsTitle || '店铺街',
    subTitle: right.shopsSubTitle || '',
    subTitleBg: themeAwareColor(right.shopsSubTitleBg, 'var(--pc2-brand)'),
    moreText: right.shopsMoreText || '查看全部',
    moreLink: right.shopsMoreLink,
    textColor: right.shopsTextColor || '#a06a38',
  };
  const subTitleBg = (card: any): string => {
    const colorA = card.moduleSubTitleBgColorA;
    const colorB = card.moduleSubTitleBgColorB;
    if (colorA && colorB) {
      return `linear-gradient(${HERO_GRADIENT_DIR[card.moduleSubTitleBgType || 'leftRight'] || 'to right'}, ${themeAwareColor(colorA, HERO_DEFAULT_SUBTITLE_A)}, ${themeAwareColor(colorB, HERO_DEFAULT_SUBTITLE_B)})`;
    }
    if (card.moduleSubTitleBg) return card.moduleSubTitleBg;
    return `linear-gradient(to right, ${HERO_DEFAULT_SUBTITLE_A}, ${HERO_DEFAULT_SUBTITLE_B})`;
  };

  const cssVars: Record<string, any> = {
    '--dec-box-padding': `${px(module.frame?.boxPadding)}px`,
    '--dec-box-padding-top': `${px(module.frame?.boxPaddingTop)}px`,
    '--dec-box-padding-bottom': `${px(module.frame?.boxPaddingBottom)}px`,
    '--dec-box-radius': `${px(module.frame?.boxRadius)}px`,
    '--dec-bg-color': module.frame?.backgroundColor || 'transparent',
    '--dec-height': `${px(style.height, 336)}px`,
    '--dec-gap': `${px(style.gap, 16)}px`,
    '--dec-left-width': `${px(style.leftWidth, 220)}px`,
    '--dec-right-width': `${px(style.rightWidth, 260)}px`,
    '--dec-panel-bg': style.panelBackgroundColor || '#f5f6fa',
    '--dec-panel-radius': `${px(style.panelRadius, 8)}px`,
    '--dec-left-bg': left.backgroundColor ?? '#ffffff',
    '--dec-left-text-color': left.textColor ?? '#333333',
    '--dec-left-font-size': `${leftFontSize}px`,
    '--dec-left-line-gap': `${leftLineGap}px`,
    '--dec-left-icon-size': `${leftFontSize + 4}px`,
    '--dec-user-card-bg': right.userCardBackground || style.panelBackgroundColor || '#ffffff',
    '--dec-title-size': `${px(style.titleFontSize, 14)}px`,
    '--dec-title-color': style.titleColor ?? '#333333',
    '--dec-price-color': themeAwareColor(style.priceColor, 'var(--pc2-price)'),
    '--dec-banner-radius': `${px(style.bannerRadius, 12)}px`,
    '--dec-card-radius': `${px(style.cardRadius, 12)}px`,
  };

  const renderCardProducts = (card: any) => {
    const cardProducts = (Array.isArray(card.products) ? card.products : []).filter(
      (p: any) => p?.productId || p?.pic?.picUrl || p?.pic?.picThumb || p?.productName,
    );
    return (
      <div className="pc2dec-hero__card-products">
        {cardProducts.length
          ? cardProducts.slice(0, 2).map((rawProduct: any, index: number) => {
              const fresh = rawProduct?.productId ? priceOverrides[Number(rawProduct.productId)] : undefined;
              const product = fresh ? overlayHeroPriceFields(rawProduct, fresh) : rawProduct;
              const inqState = resolveInquiryState(product);
              const gateCopy = cardGateCopy(product, product.productPrice ?? product.price, priceAccess, inqState === 'all');
              const detailHref = productDetailHref(product);
              return (
                <div
                  key={index}
                  onClick={(event) => {
                    event.stopPropagation();
                    openLink(inqState === 'all' ? withInquiryParam(detailHref) : detailHref);
                  }}
                >
                  <div className="pc2dec-hero__card-img-box">
                    <img className="pc2dec-hero__card-img" src={picSrc(product.pic)} alt={product.productName || ''} loading="lazy" />
                    {product.label ? (
                      <div
                        className="pc2dec-hero__card-label"
                        style={{
                          background:
                            product.labelBgColorA && product.labelBgColorB
                              ? `linear-gradient(${HERO_GRADIENT_DIR[product.labelBgType || 'leftRight'] || 'to right'}, ${themeAwareColor(product.labelBgColorA, HERO_DEFAULT_SUBTITLE_A)}, ${themeAwareColor(product.labelBgColorB, HERO_DEFAULT_SUBTITLE_B)})`
                              : product.labelBg
                                ? product.labelBg
                                : `linear-gradient(to right, ${HERO_DEFAULT_SUBTITLE_A}, ${HERO_DEFAULT_SUBTITLE_B})`,
                          color: '#fff',
                        }}
                      >
                        {product.label}
                      </div>
                    ) : null}
                  </div>
                  {card.showPrice !== 0 ? (
                    <div className="pc2dec-hero__card-price">
                      {inqState === 'all' ? (
                        '询价'
                      ) : gateCopy ? (
                        gateCopy.text
                      ) : inqState === 'partial' ? (
                        /* 小数/后缀/「起」固定 14px/400；color inherit 保 style.priceColor 自定义价色 */
                        <FormatPrice value={product.minPricedPrice ?? product.productPrice ?? product.price} suffix=" 起" style={{ color: 'inherit' }} />
                      ) : (
                        <FormatPrice value={product.productPrice ?? product.price} style={{ color: 'inherit' }} />
                      )}
                      {/* 询价注与商品/分组同为价格行内注，不再独占一行破等高 */}
                      {inqState === 'partial' ? <span className="pc2dec-inquiry-note">部分型号询价</span> : null}
                    </div>
                  ) : null}
                </div>
              );
            })
          : null}
      </div>
    );
  };

  const renderCard = (card: any, index: number, className: string, fallbackTitle: string) => (
    <div className={className} key={index} onClick={() => openLink(card.link)}>
      <div className="pc2dec-hero__card-header">
        <div className="pc2dec-hero__card-title" title={card.moduleTitle || ''}>
          {card.moduleTitle || fallbackTitle}
        </div>
        {card.moduleSubTitle ? (
          <div className="pc2dec-hero__card-badge" style={{ background: subTitleBg(card) }}>
            {card.moduleSubTitle}
          </div>
        ) : null}
      </div>
      {renderCardProducts(card)}
    </div>
  );

  const renderSubCata = () => {
    if (!activeFloor || !activeFloor.catList.length || typeof document === 'undefined') return null;
    const nodes: Array<{ key: string; href: string; pic: string; name: string }> = [];
    activeFloor.catList.forEach((cat: any, catIndex: number) => {
      const children: any[] = Array.isArray(cat?.children) ? cat.children : [];
      if (children.length) {
        children.forEach((child: any, childIndex: number) => {
          nodes.push({
            key: `${catIndex}-${childIndex}`,
            href: resolveCatNodeHref(child, activeFloor.id),
            pic: String(child?.categoryPic || child?.pic || ''),
            name: String(child?.categoryName ?? child?.name ?? ''),
          });
        });
      } else if (cat?.categoryPic || cat?.pic || cat?.categoryName || cat?.name) {
        nodes.push({
          key: String(catIndex),
          href: resolveCatNodeHref(cat, activeFloor.id),
          pic: String(cat?.categoryPic || cat?.pic || ''),
          name: String(cat?.categoryName ?? cat?.name ?? ''),
        });
      }
    });
    return createPortal(
      <div className="pc2dec-hero__subcata" style={subStyle as Record<string, any>} onMouseEnter={clearHideTimer} onMouseLeave={scheduleHideSubView}>
        <div className="pc2dec-hero__sub-grid">
          {nodes.map((node) => (
            <a className="pc2dec-hero__sub-item" key={node.key} href={node.href} target="_blank" rel="noreferrer">
              <div className="pc2dec-hero__sub-pic">{node.pic ? <img src={node.pic} alt="" loading="lazy" /> : <div className="pc2dec-hero__sub-placeholder" />}</div>
              <div>{node.name}</div>
            </a>
          ))}
        </div>
      </div>,
      document.body,
    );
  };

  return (
    <div className="pc2dec-hero" style={cssVars}>
      <div className="pc2dec-hero__layout">
        <section className="pc2dec-hero__panel pc2dec-hero__left" ref={leftRef}>
          <div onMouseLeave={scheduleHideSubView}>
            {displayCategories.length ? (
              <div>
                {displayCategories.map((item, index) => (
                  <div className={`pc2dec-hero__cate-item${activeSub === index ? ' is-active' : ''}`} key={String(item.id || index)} onMouseEnter={() => showSubView(index)}>
                    <span className="pc2dec-hero__cate-icon" aria-hidden="true">
                      {item.useImage && item.imageUrl ? <img src={item.imageUrl} alt="" style={{ width: 'var(--dec-left-icon-size, 18px)', height: 'var(--dec-left-icon-size, 18px)', objectFit: 'contain' }} /> : null}
                    </span>
                    <div>
                      {item.catFloorNames.length ? (
                        item.catFloorNames.map((name, nameIndex) => (
                          <span key={`${name.categoryTitleName}-${nameIndex}`}>
                            <a href={name.link} target="_blank" rel="noreferrer">
                              {name.categoryTitleName}
                            </a>
                            {nameIndex < item.catFloorNames.length - 1 ? <span className="pc2dec-hero__cate-sep">/</span> : null}
                          </span>
                        ))
                      ) : (
                        <span onClick={() => openLink(item.entryLink)}>{item.title || '类目'}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </section>

        <section className="pc2dec-hero__center">
          <div className="pc2dec-hero__center-top">
            <div className="pc2dec-hero__banner" onMouseEnter={() => setBannerPaused(true)} onMouseLeave={() => setBannerPaused(false)}>
              {banners.length ? (
                <>
                  <div {...bannerSwipe.handlers} style={{ height: '100%' }}>
                    <div className={`pc2dec-hero__banner-track${bannerSwipe.dragging ? ' is-dragging' : ''}`} style={{ transform: `translateX(calc(-${bannerIndex * 100}% + ${bannerSwipe.offset}px))` }}>
                      {banners.map((banner, index) => (
                        <div className="pc2dec-hero__banner-slide" key={`${banner.picId || 'banner'}-${index}`}>
                          <img
                            className="pc2dec-hero__banner-img"
                            src={picSrc(banner)}
                            alt={banner.picTitle || ''}
                            loading={index === 0 ? 'eager' : 'lazy'}
                            fetchPriority={index === 0 ? 'high' : 'low'}
                            onClick={() => openLink(banner.picLink)}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                  {banners.length > 1 ? (
                    <div className="pc2dec-hero__banner-dots">
                      {banners.map((banner, index) => (
                        <span
                          key={`${banner.picId || 'banner'}-${index}`}
                          className={`pc2dec-hero__banner-dot${index === bannerIndex ? ' is-active' : ''}`}
                          onClick={() => setBannerIndex(index)}
                        />
                      ))}
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>
            <div className="pc2dec-hero__promo-group">{promoCards.map((card, index) => renderCard(card, index, 'pc2dec-hero__promo-card', '促销'))}</div>
          </div>
          <div>
            {productCards.length ? (
              <div className="pc2dec-hero__product-grid">{productCards.map((card, index) => renderCard(card, index, 'pc2dec-hero__channel-card', '推荐'))}</div>
            ) : null}
          </div>
        </section>

        <section className="pc2dec-hero__right">
          <div className="pc2dec-hero__panel pc2dec-hero__user-card" style={{ backgroundImage: userCardGradient !== 'none' ? userCardGradient : undefined }}>
            {premiumShow ? (
              <div
                className="pc2dec-hero__premium"
                title={premiumMember.description || premiumMember.title}
                onClick={() => openLink(premiumMember.link)}
              >
                <span className="pc2dec-hero__premium-title">{premiumMember.title || '会员'}</span>
                {premiumMember.description ? <span className="pc2dec-hero__premium-desc">{premiumMember.description}</span> : null}
              </div>
            ) : null}
            <div className="pc2dec-hero__user-top">
              <img className="pc2dec-hero__avatar" src={userAvatarSrc} alt="" />
              <div>
                <div className="pc2dec-hero__user-name" title={userDisplayName}>
                  {userDisplayName}
                </div>
                <div className="pc2dec-hero__user-links">
                  {authed ? (
                    <>
                      <Link href="/member/profile">账号设置</Link>
                      <span className="divider" />
                      <Link href="/member/address">收货地址</Link>
                    </>
                  ) : (
                    <>
                      {shopRegClosed === 0 ? (
                        <>
                          <Link href="/register">注册</Link>
                          <span className="divider" />
                        </>
                      ) : null}
                      <Link href="/login">登录</Link>
                    </>
                  )}
                </div>
              </div>
            </div>

            {authed ? (
              <div className="pc2dec-hero__assets">
                <Link href="/member/coupon" title={`优惠券 ${assetNumber(profile?.coupon)}`}>
                  <div className="pc2dec-hero__asset-num">{assetNumber(profile?.coupon)}</div>
                  <div className="pc2dec-hero__asset-label">优惠券</div>
                </Link>
                <Link href="/member/balance" title={`余额 ¥${assetMoney(profile?.balance)}`}>
                  <div className="pc2dec-hero__asset-num">
                    {balanceDisplay.value}
                    {balanceDisplay.suffix ? <span style={{ fontSize: 12 }}>{balanceDisplay.suffix}</span> : null}
                  </div>
                  <div className="pc2dec-hero__asset-label">余额</div>
                </Link>
                <Link href="/member/points" title={`积分 ${assetNumber(profile?.points)}`}>
                  <div className="pc2dec-hero__asset-num">
                    {pointsDisplay.value}
                    {pointsDisplay.suffix ? <span style={{ fontSize: 12 }}>{pointsDisplay.suffix}</span> : null}
                  </div>
                  <div className="pc2dec-hero__asset-label">积分</div>
                </Link>
              </div>
            ) : (
              <>
                <div className="pc2dec-hero__user-desc">
                  <div className="title">{right.user?.welcomeText || '登录后更多精彩'}</div>
                  <div className="subtitle">一键登录，福利好物全拥有</div>
                </div>
                <Link className="pc2dec-hero__login-btn" href="/login">
                  立即登录
                </Link>
              </>
            )}

            <div className="pc2dec-hero__actions">
              <Link className="pc2dec-hero__action-item" href="/member/order">
                <i className="pc2dec-hero__action-icon">🧾</i>
                <span>我的订单</span>
              </Link>
              <Link className="pc2dec-hero__action-item" href="/member/browsinghistory">
                <i className="pc2dec-hero__action-icon">🕘</i>
                <span>浏览记录</span>
              </Link>
              <Link className="pc2dec-hero__action-item" href="/member/favorite">
                <i className="pc2dec-hero__action-icon">♡</i>
                <span>心愿单</span>
              </Link>
              <Link className="pc2dec-hero__action-item" href="/member/collectshop">
                <i className="pc2dec-hero__action-icon">🏪</i>
                <span>关注店铺</span>
              </Link>
            </div>
          </div>

          <div className="pc2dec-hero__panel pc2dec-hero__shops">
            <div className="pc2dec-hero__shops-header">
              <div className="title">
                {shops.title}
                {shops.subTitle ? (
                  <span className="hot" style={{ background: shops.subTitleBg }}>
                    {shops.subTitle}
                  </span>
                ) : null}
              </div>
              <div className="more" onClick={() => openLink(shops.moreLink)}>
                {shops.moreText} ›
              </div>
            </div>
            {shortcuts.length ? (
              <div className="pc2dec-hero__shop-list">
                {shortcuts.map((shortcut, index) => (
                  <div className="pc2dec-hero__shop-item" key={String(shortcut.picId ?? index)} onClick={() => openLink(shortcut.picLink)}>
                    <img className="pc2dec-hero__shop-icon" src={picSrc(shortcut)} alt="" loading="lazy" />
                    <span className="pc2dec-hero__shop-enter" style={{ color: shops.textColor }}>
                      {shortcut.picTitle || '进入店铺'}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </section>
      </div>
      {renderSubCata()}
    </div>
  );
}
