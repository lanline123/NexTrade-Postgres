import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { apiGet } from '../../../../api';
import { productShopLabel, type ProductShop } from '../../../../components/ProductShopTag';
import { orderedProducts, productGroupColumns, productGroupTabQuery, selectedIds } from '../../../../../../shared/pc-product-group/products';
import type { GroupSelection } from './GroupListEditor';
import def from './index';
import { PcBuyButtonVisual, resolvePcBuyBtn, usePcGlobalBuyStyle } from '../../previews/shared/PcBuyButton';
import './pcProductGroup.css';

import { useI18n } from '../../../../i18n';
type AnyRecord = Record<string, any>;

interface ProductItem extends ProductShop {
  productId?: number;
  productSn?: string;
  productName?: string;
  productDesc?: string;
  productPrice?: number | string;
  marketPrice?: number | string;
  productStock?: number;
  virtualSales?: number;
  picThumb?: string;
  picUrl?: string;
  picLarge?: string;
}

interface ProductGroupItem {
  id?: string | number;
  sourceType?: 'products' | 'productGroup' | 'category' | 'tag' | 'all';
  productGroupId?: string | number;
  productIds?: number[];
  title?: string;
  titlePic?: { picUrl?: string; picThumb?: string };
  productList?: ProductItem[];
}

const productGroupDefaults = { ...def.defaults(), productGroups: [] };

function isPlainObject(value: unknown): value is AnyRecord {
  return Object.prototype.toString.call(value) === '[object Object]';
}

function deepMerge<T extends AnyRecord>(defaults: T, source?: AnyRecord | null): T {
  const out: AnyRecord = Array.isArray(defaults) ? [...defaults] : { ...defaults };
  if (!source) return out as T;
  Object.keys(source).forEach((key) => {
    const base = out[key];
    const next = source[key];
    if (isPlainObject(base) && isPlainObject(next)) {
      out[key] = deepMerge(base as AnyRecord, next as AnyRecord);
    } else if (next !== undefined) {
      out[key] = next;
    }
  });
  return out as T;
}

function pickPic(source?: ProductItem | null): string {
  if (!source) return '';
  return source.picUrl || source.picThumb || source.picLarge || '';
}

function imageFormat(path?: string): string {
  if (!path) return '';
  return path;
}

function productImage(source?: { picUrl?: string; picThumb?: string; picLarge?: string } | null): string {
  if (!source) return '';
  return imageFormat(source.picUrl || source.picThumb || source.picLarge || '');
}

function formatImage(url?: string): string {
  return imageFormat(url);
}

/** 与 PC 端 themeAwareColor 一致：空值或旧版品牌红一律回落主题价格色 var(--price)，自定义色透传 */
const LEGACY_BRAND_REDS = new Set(['#ff4e4e', '#e1251b', '#e60012', '#ff4141']);
function themeAwarePriceColor(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return 'var(--price, #e1251b)';
  return LEGACY_BRAND_REDS.has(value.trim().toLowerCase()) ? 'var(--price, #e1251b)' : value;
}

function formatPriceParts(price?: number | string): { int: string; dec: string } {
  if (price === undefined || price === null) return { int: '0', dec: '00' };
  const num = typeof price === 'string' ? parseFloat(price) : price;
  if (!Number.isFinite(num)) return { int: '0', dec: '00' };
  const text = num.toFixed(2);
  const parts = text.split('.');
  return { int: parts[0] || '0', dec: parts[1] || '00' };
}

export default function PcProductGroupPreview({ data, selection }: { data: AnyRecord; selection?: GroupSelection }) {
  const { t } = useI18n();
  const config = useMemo(() => deepMerge<AnyRecord>(productGroupDefaults, data), [data]);
  const tabsRef = useRef<HTMLDivElement | null>(null);
  const [localIndex, setLocalIndex] = useState(0);
  const [showLeftArrow, setShowLeftArrow] = useState(false);
  const [showRightArrow, setShowRightArrow] = useState(false);
  const productGroups: ProductGroupItem[] = Array.isArray(config.productGroups) ? config.productGroups : [];
  const groupTitle = config.groupTitle || {};
  const showGroupTitle = Number(groupTitle.showTitle ?? 1) === 1;
  const activeIndex = showGroupTitle ? (selection?.index ?? localIndex) : 0;
  const previous = useRef(activeIndex);
  const slideDirection = activeIndex >= previous.current ? 'slide-left' : 'slide-right';
  const group = productGroups[activeIndex];
  const query = productGroupTabQuery(group, productGroupColumns(config));
  const [result, setResult] = useState<{ query: string; rows: ProductItem[]; failed?: boolean }>();
  const loading = !!query && query !== result?.query;
  const currentProductList = query && result?.query === query ? result.rows : [];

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
    previous.current = activeIndex;
    const el = tabsRef.current;
    if (!el) return;
    const tab = el.children[activeIndex] as HTMLElement | undefined;
    if (tab) el.scrollTo({ left: tab.offsetLeft + (tab.offsetWidth - el.clientWidth) / 2, behavior: 'smooth' });
    updateArrows();
    const observer = new ResizeObserver(updateArrows);
    observer.observe(el);
    Array.from(el.children).forEach(child => observer.observe(child));
    return () => observer.disconnect();
  }, [activeIndex, productGroups.length, showGroupTitle]);

  const scrollTabs = (direction: 'left' | 'right') => {
    const el = tabsRef.current;
    if (!el) return;
    const step = el.clientWidth * 0.6;
    el.scrollBy({ left: direction === 'left' ? -step : step, behavior: 'smooth' });
  };

  // 只在实际查询变化时取数，编辑标题、改色或拖排分组不刷新商品。
  useEffect(() => {
    if (!query) return;
    let alive = true;
    const params = Object.fromEntries(new URLSearchParams(query));
    apiGet<{ records?: ProductItem[]; list?: ProductItem[] }>('/product/product/list', {
      ...params, page: 1, productStatus: 1, checkStatus: 1,
    }).then(response => {
      if (!alive) return;
      const rows = Array.isArray(response) ? response : response.records ?? response.list ?? [];
      setResult({ query, rows: orderedProducts(group, rows) });
    }).catch(() => {
      if (!alive) return;
      const rows = selectedIds(group).length ? orderedProducts(group, group.productList || []) : [];
      setResult({ query, rows, failed: true });
    });
    return () => { alive = false; };
  }, [query]);

  const emptyText = !group ? t('请添加分组')
    : group.sourceType === 'productGroup' && !query ? t('请选择商品分组')
    : group.sourceType === 'category' && !query ? t('请选择商品分类')
    : !query ? t('请在右侧选择商品')
    : loading ? t('加载中…')
    : result?.failed ? t('商品加载失败') : t('暂无商品');
  // 显示开关统一做数字归一化：保存后重新载入时这些值可能为字符串 "0"/"1"
  const showProductName = Number(config.showProductName ?? 1) !== 0;
  const showProductPrice = Number(config.showProductPrice ?? 1) !== 0;
  const showCrossedOutPrice = Number(config.crossedOutPrice ?? 1) !== 0;
  const showSales = Number(config.showSales ?? 1) !== 0;
  const showActivityTag = Number(config.showActivityTag ?? 1) !== 0;
  const showShopTag = Number(config.showShopTag ?? 1) !== 0;
  /* 购买按钮（全站统一共享组件）：对象型存量与数字枚举都由 resolvePcBuyBtn 归一化；
     图标/颜色/尺寸与前台一致——旧预览里样式二/三共用同一张 SVG、描边色写死 #ff3f4f 的问题随之消除。 */
  const globalBuy = usePcGlobalBuyStyle();
  const buyBtn = resolvePcBuyBtn(config.buyBtnStyle, { moduleIcon: config.buyBtnIcon, global: globalBuy });

  const handleTabClick = selection?.select ?? setLocalIndex;

  const moduleClasses = `dec-pc-product-group--card-style-${config.productCardStyle ?? 1} dec-pc-product-group--list-style-${config.listStyle ?? 4}`;

  const pc = (config.productColor || {}) as AnyRecord;
  const ms = (config.moduleStyle || {}) as AnyRecord;
  const cs = (config.contentStyle || {}) as AnyRecord;
  const DEFAULT_PRICE_INT_SIZE = 28;
  const DEFAULT_PRICE_MARGIN_TOP = 10;

  const cssVars = {
    // 模块样式
    '--dec-box-padding': `${ms.boxPadding ?? 10}px`,
    '--dec-box-padding-top': `${ms.boxPaddingTop ?? 5}px`,
    '--dec-box-padding-bottom': `${ms.boxPaddingBottom ?? 5}px`,
    '--dec-module-bg': ms.backgroundColor || 'transparent',
    // 内容样式
    '--dec-content-padding-top': `${cs.paddingTop ?? 0}px`,
    '--dec-content-padding-bottom': `${cs.paddingBottom ?? 0}px`,
    '--dec-content-padding-lr': `${cs.paddingLeftRight ?? 0}px`,
    '--dec-content-radius': `${cs.boxRadius ?? 0}px`,
    '--dec-content-bg': cs.backgroundColor || 'transparent',
    '--dec-content-shadow': cs.boxShadow ? '0 2px 8px rgba(93, 113, 127, 0.08)' : 'none',
    // 商品卡片样式
    '--dec-card-padding': `${config.cardPadding ?? 0}px`,
    '--dec-card-radius': `${config.cardRadius ?? 4}px`,
    '--dec-card-bg': pc.backgroundColor || '#ffffff',
    // 商品信息样式
    '--dec-item-gap': `${pc.infoLeftRightPadding ?? 3}px`,
    '--dec-info-padding-lr': `${pc.infoLeftRightPadding ?? 3}px`,
    '--dec-title-color': pc.titleColor || '#19191b',
    '--dec-title-weight': config.productNameWeight ?? 400,
    '--dec-title-size': `${config.productNameSize ?? 18}px`,
    '--dec-title-rows': config.productNameRow ?? 1,
    '--dec-price-color': themeAwarePriceColor(pc.priceColor),
    '--dec-price-weight': String(config.productPriceWeight ?? 600),
    '--dec-price-size': `${config.productPriceSize ?? DEFAULT_PRICE_INT_SIZE}px`,
    '--dec-price-currency-size': `${config.productPriceCurrencySize ?? 14}px`,
    '--dec-price-currency-gap': `${config.productPriceCurrencyGap ?? 0}px`,
    '--dec-price-dec-size': `${DEFAULT_PRICE_INT_SIZE - 2}px`,
    '--dec-price-margin-top': `${config.productPriceMarginTop ?? DEFAULT_PRICE_MARGIN_TOP}px`,
    '--dec-origin-price-color': pc.crossedOutPriceColor || '#999999',
    // 分组标题样式
    '--dec-tab-margin-lr': `${groupTitle.marginLeftRight ?? 0}px`,
    '--dec-tab-title-size': `${groupTitle.bigTitleFontSize ?? 14}px`,
    '--dec-tab-title-color': groupTitle.titleColor || '#444444',
    '--dec-tab-title-active-color': groupTitle.activeTitleColor || '#FF0F23',
    '--dec-tab-active-bg': groupTitle.activeTitleBgColor || '#ffebf1',
    '--dec-tab-title-min-width': `${groupTitle.titleMinWidth ?? 80}px`,
    '--dec-tab-title-padding-tb': `${groupTitle.titlePaddingTopBottom ?? 8}px`,
    '--dec-tab-title-padding-lr': `${groupTitle.titlePaddingLeftRight ?? 12}px`,
    '--dec-tab-title-radius': `${groupTitle.titleRadius ?? 4}px`,
    '--dec-tab-line-color': groupTitle.splitLineColor || 'transparent',
    '--dec-tab-active-margin-l': `${groupTitle.activeBgMarginLeft ?? 0}px`,
    '--dec-tab-active-margin-r': `${groupTitle.activeBgMarginRight ?? 0}px`,
  } as CSSProperties;

  const itemWidthStyle = (index: number): CSSProperties => {
    const listStyle = Number(config.listStyle ?? 4);
    const gap = 'var(--dec-item-gap, 3px)';
    if (listStyle === 5) {
      // 一大两小布局：第一个占100%，后续占50%
      return { width: index % 3 === 0 ? '100%' : `calc((100% - ${gap}) / 2)` };
    }
    if (listStyle === 6) {
      return { width: `calc((100% - (${gap} * 4)) / 5)` };
    }
    if (listStyle === 7) {
      return { width: `calc((100% - (${gap} * 5)) / 6)` };
    }
    if (listStyle >= 1 && listStyle <= 4) {
      return { width: `calc((100% - (${gap} * ${listStyle - 1})) / ${listStyle})` };
    }
    return {};
  };

  return (
    <div className={`dec-pc-product-group ${moduleClasses}`} style={cssVars}>
      <div className="dec-pc-product-group__container">
        {/* 分组标题栏 */}
        {showGroupTitle ? (
          <div className="dec-pc-product-group__tabs-wrapper">
            {showLeftArrow ? (
              <div
                className="dec-pc-product-group__arrow dec-pc-product-group__arrow--left"
                onClick={(e) => {
                  e.stopPropagation();
                  scrollTabs('left');
                }}
              >
                <span className="dec-pc-product-group__arrow-btn">
                  <svg
                    className="dec-pc-product-group__arrow-icon dec-pc-product-group__arrow-icon--flip"
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    fill="none"
                    viewBox="0 0 16 16"
                  >
                    <path stroke="#1A1A1A" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M6.25 4.5 9.75 8l-3.5 3.5" />
                  </svg>
                </span>
              </div>
            ) : null}

            <div
              ref={tabsRef}
              className="dec-pc-product-group__tabs"
              onScroll={updateArrows}
              onMouseEnter={updateArrows}
            >
              {productGroups.map((item, index) => (
                <div
                  key={index}
                  className={`dec-pc-product-group__tab${index === activeIndex ? ' dec-pc-product-group__tab--active' : ''}`}
                  role="button" tabIndex={0} aria-pressed={index === activeIndex}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      handleTabClick(index);
                    }
                  }}
                  onClick={() => handleTabClick(index)}
                >
                  {index > 0 ? <div className="dec-pc-product-group__tab-line" /> : null}
                  <div className="dec-pc-product-group__tab-content">
                    {productImage(item.titlePic) ? (
                      <img className="dec-pc-product-group__tab-icon" src={productImage(item.titlePic)} alt="" />
                    ) : null}
                    <div className="dec-pc-product-group__tab-title">{item.title || t('分组 {n}', { n: index + 1 })}</div>
                  </div>
                </div>
              ))}
            </div>

            {showRightArrow ? (
              <div
                className="dec-pc-product-group__arrow dec-pc-product-group__arrow--right"
                onClick={(e) => {
                  e.stopPropagation();
                  scrollTabs('right');
                }}
              >
                <span className="dec-pc-product-group__arrow-btn">
                  <svg
                    className="dec-pc-product-group__arrow-icon"
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    fill="none"
                    viewBox="0 0 16 16"
                  >
                    <path stroke="#1A1A1A" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M6.25 4.5 9.75 8l-3.5 3.5" />
                  </svg>
                </span>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* 商品列表 */}
        <div className="dec-pc-product-group__products">
          <div
            key={activeIndex}
            className={`dec-pc-product-group__list dec-pc-product-group__list--enter-${slideDirection}`}
          >
            {!currentProductList.length && <div role="status" className="dec-pc-product-group__empty">{emptyText}</div>}
            {currentProductList.map((product, index) => {
              const priceParts = formatPriceParts(product.productPrice);
              return (
                <div key={index} className="dec-pc-product-group__item" style={itemWidthStyle(index)}>
                  <div className="dec-pc-product-group__card">
                    {/* 商品图片 */}
                    <div className="dec-pc-product-group__image">
                      <div
                        className="dec-pc-product-group__image-inner"
                        style={{ backgroundImage: `url(${formatImage(pickPic(product))})` }}
                      />
                    </div>
                    {/* 商品信息 */}
                    <div className="dec-pc-product-group__info">
                      {showProductName ? (
                        <div className="dec-pc-product-group__name">{product.productName}</div>
                      ) : null}
                      {showSales ? (
                        <div className="dec-pc-product-group__status-wrap">
                          <div className="dec-pc-product-group__sales">已售 {product.virtualSales ?? 0}</div>
                        </div>
                      ) : null}
                      {showActivityTag ? (
                        /* 活动标签行占位：预览无活动数据，显示时恒留空行保卡片等高（与前台同高同距） */
                        <div className="dec-pc-product-group__tag-wrap" aria-hidden="true" />
                      ) : null}
                      <div className="dec-pc-product-group__price-box">
                        <div className="dec-pc-product-group__price-row">
                          {showProductPrice ? (
                            <span className="dec-pc-product-group__price">
                              <span className="dec-pc-product-group__price-currency">¥</span>
                              <span className="dec-pc-product-group__price-int">{priceParts.int}</span>
                              <span className="dec-pc-product-group__price-dec">.{priceParts.dec}</span>
                            </span>
                          ) : null}
                          {showCrossedOutPrice && Number(product.marketPrice) > 0 ? (
                            <span className="dec-pc-product-group__origin-price">
                              <span className="dec-pc-product-group__price-originCurrency">¥</span>
                              {product.marketPrice}
                            </span>
                          ) : null}
                        </div>
                        {buyBtn.show ? (
                          <span
                            className={`dec-pc-product-group__cart-btn${buyBtn.style >= 5 && buyBtn.style <= 8 ? ` dec-pc-product-group__cart-btn--text-${buyBtn.style <= 6 ? 'outline' : 'solid'}` : ''}`}
                            style={buyBtn.iconColor ? { color: buyBtn.iconColor } : undefined}
                          >
                            <PcBuyButtonVisual style={buyBtn.style} customIcon={buyBtn.customIcon} />
                          </span>
                        ) : null}
                      </div>
                      {showShopTag ? (
                        <div className="dec-pc-product-group__shop">{productShopLabel(product, t) || t('官方自营')}</div>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
