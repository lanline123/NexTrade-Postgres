'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { resolveInquiryState, withInquiryParam } from '@/lib/inquiry';
import { cardGateCopy, hasAccessToken, usePriceAccess } from '@/lib/price-gate';
import { useAuthGate } from '@/lib/auth-gate';
import FloorIcon from '@/components/FloorIcon';
import { useTranslation } from 'react-i18next';
import { PREMIUM_MEMBER_ENTRY_DATA_URI } from '@/decorate/assets/premiumMemberEntry';
import { DEFAULT_AVATAR_DATA_URI } from '@/decorate/assets/defaultAvatar';
import { Coupon } from './Coupon';
import { CardPriceText, openLink, picSrc, productDetailHref, px, resolveCatNodeHref, subCataFixedStyle, useCarousel, useDecorateProductList, useHeroCatItems, useSwipeDrag, useUserProfile, themeAwareColor, themeAwareBadgeColor } from './shared';
import type { HeroCatItem, ModuleProps } from './shared';

export const HERO_GRADIENT_DIR = { upDown: 'to bottom', leftRight: 'to right', diagonal: 'to bottom right' } as Record<string, string>;
// 原为 #FF4E4E / #E1251B 硬编码红色渐变，改为跟随后台主题色与其深色阶

export const HERO_DEFAULT_SUBTITLE_A = 'var(--pc-primary)';

export const HERO_DEFAULT_SUBTITLE_B = 'var(--primary-dark-2)';

/**
 * 后台装修数据里的「旧默认红」兼容层。
 *
 * 旧版前端把品牌红 #FF4E4E / #E1251B 写死成各类颜色项的默认值；后台装修保存时，
 * 这份默认值被一并持久化进 decorate JSON。线上 pcIndex 实测命中：
 *   快捷导航.style.hoverColor、营销通栏.style.priceColor、
 *   营销通栏.center.modules[].moduleSubTitleBgColorA/B、products[].labelBgColorA/B、
 *   营销通栏.right.shopsSubTitleBg。
 * 结果就是后台把主题色改成青绿后，角标 / HOT 标签 / 价格 / hover 仍然是红的。
 *
 * 这里把「恰好等于旧默认红」视为「从未自定义」，改用主题变量；
 * 后台若确实要红色，选一个不等于这些值的红即可正常生效。
 * 注意：不含 #ff4d4f —— 那是 Semi/Ant 的 error 红，属有意使用，不能改写。
 */


export const HERO_PRICE_OVERLAY_KEYS = ['productPrice', 'price', 'minPricedPrice', 'priceVisible', 'priceGate', 'isInquiry', 'inquiryState'] as const;

export function overlayHeroPriceFields(snapshot: any, fresh: any): any {
  const merged = { ...snapshot };
  HERO_PRICE_OVERLAY_KEYS.forEach((key) => {
    if (fresh?.[key] !== undefined) merged[key] = fresh[key];
    else delete merged[key];
  });
  return merged;
}

/** PcHomeHero.vue：left{backgroundColor,textColor,showCount,fontSize,lineGap,categories}
 * （fontSize/lineGap 为我方新增：左侧类目字号 12–28 默认 14、上下行间距 0–24 默认 3；
 * 前台实际取 allCate API，
 * 本栈用配置分类兜底）、center{banners,modules[6]}（modal 0-1 推荐位、2-5 频道卡）、
 * right{user,userCardBackground,userCardGradientColorA/B/Type,premiumMember,shortcuts,
 * shopsTitle,shopsSubTitle,shopsSubTitleBg,shopsMoreText,shopsMoreLink,shopsTextColor}、style{...}。 */

export function HomeHero({ module, initialData }: ModuleProps) {
    const { t } = useTranslation();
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
  /* 左侧类目字号/行间距（我方新增）：clamp 后经 CSS 变量下发，图标尺寸随字号 +4 */
  const leftFontSize = Math.min(28, Math.max(12, px(left.fontSize ?? 14, 14)));
  const leftLineGap = Math.min(24, Math.max(0, px(left.lineGap ?? 3, 3)));
  const leftIconSize = leftFontSize + 4;

  const cards = [...rawModules];
  while (cards.length < 6) cards.push({});
  const allCards = cards.slice(0, 6);

  /* 旧版 fetchGroupProducts：卡位配置 productSource=productGroup 时按分组拉商品（size=2），
     拉到结果后替换该卡位的 products（admin PcHomeHeroPreview 支持该配置）。
     productSource=all（全部商品，我方新增）同 size 口径、无分组过滤拉全站前 2 个；
     category（按分类，categoryId）/ tag（按标签，introType）同口径各拉前 2 个，
     未选分类不发请求。
     服务端注水（initialData.groupProducts）覆盖的卡位不再重复拉取。 */
  const [groupProductsMap, setGroupProductsMap] = useState<Record<number, any[]>>(
    () => initialData?.groupProducts ?? {},
  );
  const seededGroupIdxRef = useRef<Set<number>>(
    new Set(Object.keys(initialData?.groupProducts ?? {}).map((key) => Number(key))),
  );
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

  // 旧版 enhancedModules：商品分组卡位使用拉取到的商品数据（pic 包装成 {picUrl,picThumb,picLarge}）；
  // 全部商品卡位（productSource=all）同口径使用拉取结果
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

  /* ---- 价格门控回填（我方新增）：中心卡商品是装修内嵌快照，pcIndex 由服务端
     以匿名身份取回（lib/api getHomeDecorate 不带登录态、且走 Data Cache 跨访客
     共享），后端按匿名口径递归脱敏，快照价格恒为 null 且无 priceVisible 标记。
     已认证用户本地态为 visible、落不进 cardGateCopy 的门控分支，价格位只剩
     空白。这里在「门控开启 + 已登录」时按商品 id 带 token 重拉 product/list
     （与 useDecorateProductList 同一接口、同一带 token 口径），渲染时只把
     价格/门控/询价字段覆盖回快照（overlayHeroPriceFields）；接口针对当前
     身份仍返回脱敏价/门控标记时照旧渲染门控文案，门控口径不放宽。
     未登录不发请求、渲染与改造前逐字节一致；回填到达前保持首屏现状。 */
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
    if ((authGate.isIdentity !== 1 && authGate.isLogin !== 1) || !hasAccessToken()) return undefined;
    const missing = heroPriceIds.filter((id) => !priceFetchedIdsRef.current.has(id));
    if (!missing.length) return undefined;
    // 先记已拉，避免分组卡位商品陆续到达时对同一 id 重复发请求；失败保持现状渲染
    missing.forEach((id) => priceFetchedIdsRef.current.add(id));
    let cancelled = false;
    const accessToken = localStorage.getItem('accessToken');
    const params = new URLSearchParams({ page: '1', ids: missing.join(','), size: String(missing.length) });
    fetch(`/api/product/product/list?${params.toString()}`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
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

  /* 旧版依赖 commonStore.shopRegClosed / shopName：注册入口开关与未登录欢迎语（/api/common/config/base） */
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

  /* ---- 左侧类目：对齐旧版 PcHomeHero.displayCategories —— 只取分类楼层接口（commonStore.allCate），
     装修配置的 left.categories 在原版并不参与渲染。若用配置兜底，首屏会先闪出配置里的示例分类
     （「女装 / 男装 / 内衣」等），拿到接口数据后才被替换。 */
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
  }, [activeSub]);

  useEffect(() => () => clearHideTimer(), []);

  const activeFloor = activeSub !== null ? displayCategories[activeSub] : undefined;

  /* ---- 右侧会员信息：旧版 useUserStore（登录后展示资产） ---- */
  const profile = useUserProfile();
  const authed = Boolean(profile);
  const profileName = String(profile?.nickname || profile?.dimUsername || profile?.username || '');
  const userDisplayName = authed ? profileName || t('会员') : right.user?.nickname || (siteName ? t('欢迎来{name}！', { name: siteName }) : t('欢迎来商城！'));
  /* 头像回退链（对齐 PcMine 口径并补内置兜底）：本人/装修配置头像 → 后台「会员默认头像」配置 → 内置默认头像。
     10023 的装修头像未配（picUrl 空）时旧实现直接空 src 无图，编辑器预览因写死默认图看不出来。 */
  const userAvatarSrc = (authed ? String(profile?.avatar || '') : picSrc(right.user?.avatar)) || configDefaultAvatar || DEFAULT_AVATAR_DATA_URI;
  const assetNumber = (value: unknown): string => {
    const num = Number(value ?? 0);
    if (!Number.isFinite(num)) return '0';
    return num >= 10000 ? `${(num / 10000).toFixed(1)}万` : String(num);
  };
  const assetMoney = (value: unknown): string => {
    const num = Number(value ?? 0);
    return Number.isFinite(num) ? num.toFixed(2) : '0.00';
  };
  /** 旧版 PcHomeHero.vue:1020 splitWanSuffix：万/亿/K/M/B 后缀单独一个 span */
  const splitWanSuffix = (value: string): { value: string; suffix: string } => {
    const match = value.match(/^(.*?)([万亿KMB])$/);
    return match ? { value: match[1], suffix: match[2] } : { value, suffix: '' };
  };
  const balanceDisplay = splitWanSuffix(assetMoney(profile?.balance));
  const pointsDisplay = splitWanSuffix(assetNumber(profile?.points));
  const needWideAssets = assetMoney(profile?.balance).length >= 7 || assetNumber(profile?.points).length >= 7;

  const { index: bannerIndex, setIndex: setBannerIndex, setPaused: setBannerPaused } = useCarousel(banners.length, 4500);
  const bannerSwipe = useSwipeDrag(bannerIndex, banners.length, setBannerIndex);

  const gradientDirection = HERO_GRADIENT_DIR[String(right.userCardGradientType || 'upDown')] || 'to bottom';
  const userCardGradient = right.userCardGradientColorA && right.userCardGradientColorB
    ? `linear-gradient(${gradientDirection}, ${right.userCardGradientColorA}, ${right.userCardGradientColorB})`
    : 'none';
  const premiumMember = right.premiumMember || {};
  const premiumShow = [true, 1, '1', 'true'].includes(premiumMember.show);
  const shops = {
    title: right.shopsTitle || t('店铺街'),
    subTitle: right.shopsSubTitle || '',
    subTitleBg: themeAwareBadgeColor(right.shopsSubTitleBg, 'var(--pc-primary)'),
    moreText: right.shopsMoreText || t('查看全部'),
    moreLink: right.shopsMoreLink,
    textColor: right.shopsTextColor || '#a06a38',
  };
  const subTitleBg = (card: any): string => {
    const colorA = card.moduleSubTitleBgColorA;
    const colorB = card.moduleSubTitleBgColorB;
    if (colorA && colorB) {
      return `linear-gradient(${HERO_GRADIENT_DIR[card.moduleSubTitleBgType || 'leftRight'] || 'to right'}, ${themeAwareBadgeColor(colorA, HERO_DEFAULT_SUBTITLE_A)}, ${themeAwareBadgeColor(colorB, HERO_DEFAULT_SUBTITLE_B)})`;
    }
    // 旧 getSubTitleBg：双渐变缺省时回落单色 moduleSubTitleBg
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
    '--dec-left-icon-size': `${leftIconSize}px`,
    '--dec-user-card-bg': right.userCardBackground || style.panelBackgroundColor || '#ffffff',
    '--dec-user-card-gradient': userCardGradient,
    '--dec-title-size': `${px(style.titleFontSize, 14)}px`,
    '--dec-title-color': style.titleColor ?? '#333333',
    '--dec-muted-color': style.mutedColor ?? '#999999',
    '--dec-price-color': themeAwareColor(style.priceColor, 'var(--price)'),
    '--dec-banner-radius': `${px(style.bannerRadius, 12)}px`,
    '--dec-card-radius': `${px(style.cardRadius, 12)}px`,
    // 曾在此硬写 '--general': '#e1251b'，会把该模块子树内的主题色钉成红色，
    // 与后台「主题风格」冲突。--general 由 RootLayout 注入，此处不再覆盖。
  };

  const renderCardProducts = (card: any) => {
    /* 滤掉编辑器设置补位的空占位条目（无 productId/图/名），避免前台渲染成无图+兜底价的幽灵商品 */
    const cardProducts = (Array.isArray(card.products) ? card.products : []).filter(
      (p: any) => p?.productId || p?.pic?.picUrl || p?.pic?.picThumb || p?.productName,
    );
    return (
    <div className="dec-pc-home-hero__card-products">
      {cardProducts.length ? (
        cardProducts.slice(0, 2).map((rawProduct: any, index: number) => {
          /* 价格回填覆盖（见上方 priceOverrides）：带 token 重拉到的同 id 商品
             只覆盖价格/门控/询价字段，pic/label 等装修快照字段保留原文 */
          const fresh = rawProduct?.productId ? priceOverrides[Number(rawProduct.productId)] : undefined;
          const product = fresh ? overlayHeroPriceFields(rawProduct, fresh) : rawProduct;
          /* 询价口径与其它卡片一致：all 显示「询价」且点击直达详情留资表单；partial 最低价起 + 弱标记 */
          const inqState = resolveInquiryState(product);
          const gateCopy = cardGateCopy(product, product.productPrice ?? product.price, priceAccess, inqState === 'all');
          const detailHref = productDetailHref(product);
          return (
          <div
            className="dec-pc-home-hero__card-product"
            key={index}
            onClick={(event) => {
              event.stopPropagation();
              openLink(inqState === 'all' ? withInquiryParam(detailHref) : detailHref);
            }}
          >
            <div className="dec-pc-home-hero__card-img-box">
              <img className="dec-pc-home-hero__card-img" src={picSrc(product.pic)} alt={product.productName || ''} loading="lazy" />
              {product.label ? (
                <div
                  className="dec-pc-home-hero__card-label"
                  style={{
                    background: product.labelBgColorA && product.labelBgColorB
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
              <div className="dec-pc-home-hero__card-price">
                {inqState === 'all' ? (
                  '询价'
                ) : gateCopy ? (
                  gateCopy.text
                ) : inqState === 'partial' ? (
                  /* 通栏异形小卡价格本身 12px/400：小数/万/起同 12px/400，不大于整数 */
                  <CardPriceText value={product.minPricedPrice ?? product.productPrice ?? product.price} extraSuffix=" 起" decSize={12} />
                ) : (
                  <CardPriceText value={product.productPrice ?? product.price} decSize={12} />
                )}
              </div>
            ) : null}
            {inqState === 'partial' && card.showPrice !== 0 ? <div className="dec-pc-home-hero__card-inquiry-note">部分型号询价</div> : null}
          </div>
          );
        })
      ) : null}
    </div>
    );
  };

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
      <div
        className="dec-pc-home-hero__subCata is-positioned"
        style={subStyle}
        onMouseEnter={clearHideTimer}
        onMouseLeave={scheduleHideSubView}
      >
        <div className="dec-pc-home-hero__subView is-active">
          <div className="dec-pc-home-hero__sub-left">
            <div className="dec-pc-home-hero__nav_cata_bd">
              <div className="dec-pc-home-hero__img-grid">
                {nodes.map((node) => (
                  <a className="dec-pc-home-hero__img-item" key={node.key} href={node.href} target="_blank" rel="noreferrer">
                    <div className="dec-pc-home-hero__img-pic">
                      {node.pic ? <img src={node.pic} alt="" loading="lazy" /> : <div className="dec-pc-home-hero__img-placeholder" />}
                    </div>
                    <div className="dec-pc-home-hero__img-name">{node.name}</div>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>,
      document.body,
    );
  };

  return (
    <div className={`dec-pc-home-hero${activeSub !== null ? ' is-cate-expanded' : ''}`} style={cssVars}>
      <div className="dec-pc-home-hero__layout">
        <section className="dec-pc-home-hero__panel dec-pc-home-hero__left" ref={leftRef}>
          <div className="dec-pc-home-hero__cate-area" onMouseLeave={scheduleHideSubView}>
            {displayCategories.length ? (
              <div className="dec-pc-home-hero__cate-list">
                {displayCategories.map((item, index) => (
                  <div
                    className={`dec-pc-home-hero__cate-item${activeSub === index ? ' is-active' : ''}`}
                    key={String(item.id || index)}
                    onMouseEnter={() => showSubView(index)}
                  >
                    <span className="dec-pc-home-hero__cate-icon" aria-hidden="true">
                      {/* 图标优先级：独立上传图片 > ICO 图标（shared toHeroCatItem 已归一） */}
                      {item.imageUrl ? (
                        <img className="dec-pc-home-hero__cate-icon-img" src={item.imageUrl} alt="" />
                      ) : item.iconFont ? (
                        <FloorIcon value={item.iconFont} size={leftIconSize} />
                      ) : null}
                    </span>
                    <div className="dec-pc-home-hero__cate-text">
                      <div className="dec-pc-home-hero__cate-title">
                        {item.catFloorNames.length ? (
                          item.catFloorNames.map((name, nameIndex) => (
                            <span key={`${name.categoryTitleName}-${nameIndex}`}>
                              <a className="dec-pc-home-hero__cate-link" href={name.link} target="_blank" rel="noreferrer">
                                {name.categoryTitleName}
                              </a>
                              {nameIndex < item.catFloorNames.length - 1 ? <span className="dec-pc-home-hero__cate-sep">/</span> : null}
                            </span>
                          ))
                        ) : (
                          <span className="dec-pc-home-hero__cate-link" onClick={() => openLink(item.entryLink)}>
                            {item.title || t('类目')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </section>

        <section className="dec-pc-home-hero__center">
          <div className="dec-pc-home-hero__center-top">
            <div className="dec-pc-home-hero__banner" onMouseEnter={() => setBannerPaused(true)} onMouseLeave={() => setBannerPaused(false)}>
              {banners.length ? (
                <div className="dec-pc-home-hero__banner-inner">
                  <div className={`dec-pc-home-hero__banner-viewport${bannerSwipe.dragging ? ' is-dragging' : ''}`} {...bannerSwipe.handlers}>
                    <div className="dec-pc-home-hero__banner-track" style={{ transform: `translateX(calc(-${bannerIndex * 100}% + ${bannerSwipe.offset}px))` }}>
                      {banners.map((banner, index) => (
                        <div className="dec-pc-home-hero__banner-slide" key={`${banner.picId || 'banner'}-${index}`}>
                          <div className="dec-pc-home-hero__banner-link" onClick={() => openLink(banner.picLink)}>
                            <img className="dec-pc-home-hero__banner-img" src={picSrc(banner)} alt={banner.picTitle || ''} loading={index === 0 ? 'eager' : 'lazy'} fetchPriority={index === 0 ? 'high' : 'low'} />
                          </div>
                        </div>
                      ))}
                    </div>
                    {banners.length > 1 ? (
                      <div className="dec-pc-home-hero__banner-dots">
                        {banners.map((banner, index) => (
                          <span
                            key={`${banner.picId || 'banner'}-${index}`}
                            className={`dec-pc-home-hero__banner-dot${index === bannerIndex ? ' is-active' : ''}`}
                            onClick={() => setBannerIndex(index)}
                          />
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="dec-pc-home-hero__promo-group">
              {promoCards.map((card, index) => (
                <div className="dec-pc-home-hero__panel dec-pc-home-hero__promo-card" key={index} onClick={() => openLink(card.link)}>
                  <div className="dec-pc-home-hero__card-header">
                    <div className="dec-pc-home-hero__card-title" title={card.moduleTitle || ''}>{card.moduleTitle || t('促销')}</div>
                    {card.moduleSubTitle ? (
                      <div className="dec-pc-home-hero__card-badge" style={{ background: subTitleBg(card) }}>{card.moduleSubTitle}</div>
                    ) : null}
                  </div>
                  {renderCardProducts(card)}
                </div>
              ))}
            </div>
          </div>

          <div className="dec-pc-home-hero__center-bottom">
            {productCards.length ? (
              <div className="dec-pc-home-hero__product-grid">
                {productCards.map((card, index) => (
                  <div className="dec-pc-home-hero__channel-card" key={index} onClick={() => openLink(card.link)}>
                    <div className="dec-pc-home-hero__card-header">
                      <div className="dec-pc-home-hero__card-title" title={card.moduleTitle || ''}>{card.moduleTitle || t('推荐')}</div>
                      {card.moduleSubTitle ? (
                        <div className="dec-pc-home-hero__card-badge" style={{ background: subTitleBg(card) }}>{card.moduleSubTitle}</div>
                      ) : null}
                    </div>
                    {renderCardProducts(card)}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </section>

        <section className="dec-pc-home-hero__right">
          <div className="dec-pc-home-hero__panel dec-pc-home-hero__user-card">
            {premiumShow ? (
              <div
                className={`dec-pc-home-hero__premium-member${premiumMember.description ? '' : ' is-title-only'}`}
                style={{ backgroundImage: `url("${PREMIUM_MEMBER_ENTRY_DATA_URI}")` }}
                title={premiumMember.description || premiumMember.title}
                onClick={() => openLink(premiumMember.link)}
              >
                <span className="dec-pc-home-hero__premium-member-title">{premiumMember.title || t('会员')}</span>
                {premiumMember.description ? <span className="dec-pc-home-hero__premium-member-desc">{premiumMember.description}</span> : null}
              </div>
            ) : null}
            <div className={`dec-pc-home-hero__user-top${authed ? ' is-authed' : ''}${premiumShow ? ' has-premium-member' : ''}`}>
              <img className="dec-pc-home-hero__avatar" src={userAvatarSrc} alt="" />
              <div className="dec-pc-home-hero__user-info">
                <div className={`dec-pc-home-hero__user-name${authed ? ' is-authed' : ''}`} title={userDisplayName}>{userDisplayName}</div>
                <div className="dec-pc-home-hero__user-links">
                  {authed ? (
                    <>
                      <Link className="dec-pc-home-hero__user-link" href="/member/profile">{t('账号设置')}</Link>
                      <span className="divider" />
                      <Link className="dec-pc-home-hero__user-link" href="/member/address">{t('收货地址')}</Link>
                    </>
                  ) : (
                    <>
                      {/* 旧版：shopRegClosed===0 才显示「注册」；「入驻」仅 isMerchant/isStore，海外版该位为「登录」 */}
                      {shopRegClosed === 0 ? (
                        <>
                          <Link className="dec-pc-home-hero__user-link" href="/register">{t('注册')}</Link>
                          <span className="divider" />
                        </>
                      ) : null}
                      <Link className="dec-pc-home-hero__user-link" href="/member/login">{t('登录')}</Link>
                    </>
                  )}
                </div>
              </div>
            </div>

            {authed ? (
              <div className={`dec-pc-home-hero__user-assets${needWideAssets ? ' dec-pc-home-hero__user-assets--wide' : ''}`}>
                <Link className="dec-pc-home-hero__asset-item" href="/member/coupon" title={t('优惠券 {n}', { n: assetNumber(profile?.coupon) })}>
                  <div className="dec-pc-home-hero__asset-num">{assetNumber(profile?.coupon)}</div>
                  <div className="dec-pc-home-hero__asset-label">{t('优惠券')}</div>
                </Link>
                <Link className="dec-pc-home-hero__asset-item" href="/member/balance" title={t('余额 ¥{n}', { n: assetMoney(profile?.balance) })}>
                  <div className="dec-pc-home-hero__asset-num">
                    <span className="dec-pc-home-hero__asset-num-value">{balanceDisplay.value}</span>
                    {balanceDisplay.suffix ? (
                      <span className="dec-pc-home-hero__asset-num-suffix">{balanceDisplay.suffix}</span>
                    ) : null}
                  </div>
                  <div className="dec-pc-home-hero__asset-label">{t('余额')}</div>
                </Link>
                <Link className="dec-pc-home-hero__asset-item" href="/member/points" title={t('积分 {n}', { n: assetNumber(profile?.points) })}>
                  <div className="dec-pc-home-hero__asset-num">
                    <span className="dec-pc-home-hero__asset-num-value">{pointsDisplay.value}</span>
                    {pointsDisplay.suffix ? (
                      <span className="dec-pc-home-hero__asset-num-suffix">{pointsDisplay.suffix}</span>
                    ) : null}
                  </div>
                  <div className="dec-pc-home-hero__asset-label">{t('积分')}</div>
                </Link>
              </div>
            ) : (
              <>
                <div className="dec-pc-home-hero__user-desc">
                  <div className="title">{right.user?.welcomeText || t('登录后更多精彩')}</div>
                  <div className="subtitle">{t('一键登录，福利好物全拥有')}</div>
                </div>
                <Link className="dec-pc-home-hero__login-btn" href="/member/login">{t('立即登录')}</Link>
              </>
            )}

            <div className="dec-pc-home-hero__user-actions">
              <Link className="dec-pc-home-hero__action-item" href="/member/order">
                <i className="dec-pc-home-hero__action-icon dec-pc-home-hero__action-icon--order" />
                <span>{t('我的订单')}</span>
              </Link>
              <Link className="dec-pc-home-hero__action-item" href="/member/browsinghistory">
                <i className="dec-pc-home-hero__action-icon dec-pc-home-hero__action-icon--history" />
                <span>{t('浏览记录')}</span>
              </Link>
              <Link className="dec-pc-home-hero__action-item" href="/member/favorite">
                <i className="dec-pc-home-hero__action-icon dec-pc-home-hero__action-icon--wish" />
                <span>{t('心愿单')}</span>
              </Link>
              <Link className="dec-pc-home-hero__action-item" href="/member/collectshop">
                <i className="dec-pc-home-hero__action-icon dec-pc-home-hero__action-icon--shop" />
                <span>{t('关注店铺')}</span>
              </Link>
            </div>
          </div>

          <div className="dec-pc-home-hero__panel dec-pc-home-hero__shops">
            <div className="dec-pc-home-hero__shops-header">
              <div className="title">
                {shops.title}
                {shops.subTitle ? <span className="hot" style={{ background: shops.subTitleBg }}>{shops.subTitle}</span> : null}
              </div>
              <div className="more" onClick={() => openLink(shops.moreLink)}>
                {shops.moreText}
                <i className="more-icon" aria-hidden />
              </div>
            </div>
            {shortcuts.length ? (
              <div className="dec-pc-home-hero__shop-list">
                {shortcuts.map((shortcut, index) => (
                  <div className="dec-pc-home-hero__shop-item" key={String(shortcut.picId ?? index)} onClick={() => openLink(shortcut.picLink)}>
                    <div className="dec-pc-home-hero__shop-img-box">
                      <img className="dec-pc-home-hero__shop-icon" src={picSrc(shortcut)} alt="" loading="lazy" />
                    </div>
                    <span className="dec-pc-home-hero__shop-enter" style={{ color: shops.textColor }}>{shortcut.picTitle || t('进入店铺')}</span>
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

/* ======================= 6. pc-home-coupon ======================= */

/**
 * PcCoupon.vue：itemPadding、frame{boxPaddingTop,boxPaddingBottom,boxPadding,backgroundColor,boxRadius 默认 8}、
 * showTitle==1、title、desc、titleColor；内部委托 home/Coupon.vue（/api/home/home/getCoupon）。
 *
 * 【2026-11-11 重做】结构改写为 dec-coupon__* 体系，与后台预览
 * admin-semi/src/pages/decoratePc/previews/PcCouponPreview.tsx 逐层同构，
 * 样式统一来自 src/decorate/coupon/coupon.scss（单一数据源，两端共用）。
 *
 * 旧实现的三个量测缺陷（线上实测）已消除：
 *  1. .use_btn 与 .coupon_detail 同为 .item 的 flex 横向子项 → 按钮被挤成 23.3×74px、
 *     文字折成 2.47 行、右边缘溢出容器 128.3px。新结构 item 为纵向 flex，按钮独占一行。
 *  2. .item 固定 max-width:246px，券少时右侧大片空白。新结构 grid 等分可用宽度。
 *  3. .coupon_edge 依赖 indexbody_sprite.png（线上 404）。新结构缺口改用纯 CSS 绘制。
 *
 * 券数不固定：接口当前可能只返回 1 张，故按实际条数（上限 4）渲染，
 * 通过 --dec-coupon-cols 让 grid 列数与券数一致。
 */
