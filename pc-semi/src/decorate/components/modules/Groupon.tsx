'use client';

import { productHref } from '@/lib/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { formatDisplayPrice } from '@/lib/currency';
import FormatPrice from '@/components/FormatPrice';
import { useTranslation } from 'react-i18next';
import { BuyButtonVisual, buyBtnClassName, resolveBuyBtnStyle } from '../BuyButton';
import { CardPriceText, DecModuleTitle, SwiperNav, buyGrouponProduct, productSoldOut, px, decorateGoodsItemWidth } from './shared';
import type { ModuleProps } from './shared';

export function Groupon({ module, initialData }: ModuleProps) {
    const { t } = useTranslation();
  const [items, setItems] = useState<any[]>(() => (Array.isArray(initialData) ? initialData : []));
  const [loading, setLoading] = useState(() => initialData === undefined);
  const [now, setNow] = useState(0);
  const grouponScrollRef = useRef<HTMLDivElement | null>(null);

  const promotionId = module?.grouponActivityItem?.grouponPromotionId ? String(module.grouponActivityItem.grouponPromotionId) : '';

  useEffect(() => {
    // 服务端注水首屏时不再重复取数
    if (initialData !== undefined) return undefined;
    if (!promotionId) {
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    fetch(`/api/promotion/groupon/itemList?page=1&size=20&grouponPromotionId=${encodeURIComponent(promotionId)}`)
      .then((response) => response.json())
      .then((json) => {
        if (cancelled) return;
        const list = json?.data?.records || json?.records || [];
        setItems(Array.isArray(list) ? list : []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [promotionId]);

  const parseTime = (value: unknown): number => {
    if (value === undefined || value === null || value === '') return 0;
    const ms = new Date(String(value).replace(/-/g, '/')).getTime();
    return Number.isFinite(ms) ? ms : 0;
  };
  const notEnded = items.filter((item) => parseTime(item.endTime) >= Date.now());
  const topTime = notEnded.length ? Math.min(...notEnded.map((item) => parseTime(item.endTime)).filter((t) => t > 0)) : 0;

  useEffect(() => {
    if (!topTime) return undefined;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [topTime]);

  if (loading || !notEnded.length) return null;

  const title = module.title || {};
  const titleStyleRaw = Number(module.style ?? 4);
  const style = titleStyleRaw === 1 ? 3 : titleStyleRaw;
  const columns = style === 2 ? 4 : style === 3 ? 5 : style === 4 ? 6 : style === 6 ? 6 : 4;
  const goodsPadding = px(module.goodsPadding);
  const showName = Number(module.showName) === 1;
  const showPrice = Number(module.showPrice) === 1;
  /* 购买按钮（全站统一共享组件）：拼团存量数据的 buyBtnStyle=0/缺省表示「未配置」
     （旧编辑器未暴露该设置，前台一直写死加号图标），故无 buyBtnSet 标记时 0/缺省
     按 4=加号实心 解析；有标记后 0 才表示隐藏，-1 跟随全局。与秒杀同口径。 */
  const buyBtn = resolveBuyBtnStyle(
    module.buyBtnStyle === undefined && !module.buyBtnSet ? 4 : module.buyBtnStyle,
    { zeroAs: module.buyBtnSet ? undefined : 4, moduleIcon: module.buyBtnIcon },
  );
  const radius = px(module.boxRadius);
  const shellStyle: Record<string, any> = {
    backgroundColor: module.backgroundColor || undefined,
    borderRadius: radius ? `${radius}px` : undefined,
    overflow: radius ? 'hidden' : undefined,
    marginLeft: px(module.boxPadding),
    marginRight: px(module.boxPadding),
    marginTop: px(module.boxPaddingTop),
    marginBottom: px(module.boxPaddingBottom),
    padding: px(module.innerPadding) ? `0 ${px(module.innerPadding)}px` : undefined,
  };
  const minGroupNum = (item: any): number => {
    if (!item?.groupNum) return 0;
    try {
      const groups = JSON.parse(item.groupNum);
      return Array.isArray(groups) && groups.length ? Math.min(...groups.map((g: any) => Number(g.groupNum) || 0)) : 0;
    } catch {
      return 0;
    }
  };

  /* 旧 cardStyle=1：图下「拼团」倒计时条（未开始显示距开始），文本格式 X天 HH:MM:SS */
  const isCardStyle1 = Number(module.cardStyle) === 1;
  const cardCountdownText = (item: any): string => {
    const current = now || Date.now();
    const start = parseTime(item.startTime);
    const started = !(start > current);
    const target = started ? parseTime(item.endTime) : start;
    const ms = target - current;
    if (!target || ms <= 0) return '';
    const days = Math.floor(ms / 86400000);
    const hh = String(Math.floor((ms % 86400000) / 3600000)).padStart(2, '0');
    const mm = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0');
    const ss = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
    return days > 0 ? t('{d}天 {t}', { d: days, t: `${hh}:${mm}:${ss}` }) : `${hh}:${mm}:${ss}`;
  };

  return (
    <div className="module-groupon-goods_ad-wrapper">
      <div className={`module-ad-con module-goods_ad module-groupon-goods_ad ad-style__${style} ad-buy_btn_style__${buyBtn.style} ad-goods_style__${module.goodsStyle ?? 1} ad-goods_radio_style__${module.goodsRadioStyle ?? 1} ad-goods_name_row__${module.goodsNameRow ?? 1} ad-goods_name_padding__${module.goodsNamePadding} ad-text_align__${module.textAlign ?? 1} ad-text_weight__${module.textWeight} ad-goods-title_style__${title.titleStyle}`} style={shellStyle}>
        <div className="module-ad-content">
          <div className="mod_groupon">
            <div style={{ padding: `0 ${px(module.innerPadding)}px` }}>
              <DecModuleTitle
                title={title}
                fallbackText={t('拼团')}
                countdownTargetTs={topTime}
                now={now}
                countdownLabelFallback={t('距结束')}
              />
            </div>
            <div className="groupon_list_wrap">
            <div className={`goods-ad-warp${style === 6 ? ' has-nav' : ''}`} style={{ padding: goodsPadding ? `${goodsPadding}px` : '0' }}>
              <SwiperNav
                visible={style === 6 && notEnded.length > 6}
                onPrev={() => grouponScrollRef.current?.scrollBy({ left: -grouponScrollRef.current.clientWidth * 0.6, behavior: 'smooth' })}
                onNext={() => grouponScrollRef.current?.scrollBy({ left: grouponScrollRef.current.clientWidth * 0.6, behavior: 'smooth' })}
              />
              <div
                className={`goods-ad-con${style === 6 ? ' is-swiper groupon_list' : ''}`}
                ref={grouponScrollRef}
                style={{ gap: `${goodsPadding}px`, gridTemplateColumns: style === 6 ? undefined : `repeat(${columns}, minmax(0, 1fr))` }}
              >
                {notEnded.map((item, index) => (
                  <div className="proditem goods-ad-item" key={item.productId ?? index} style={{ width: decorateGoodsItemWidth(style, goodsPadding) }}>
                    <div className="item-content">
                      <div className="item-con">
                        <Link href={productHref(item)} target="_blank" className="g-item-warp" title={item.productName}>
                          <div className="pic">
                            <div className="groupon-item-image-wrapper">
                              <div className="groupon-item-image" style={{ width: Number(module.cardStyle) === 1 ? '90%' : '100%' }}>
                                <img className="pro_pic" src={item.picUrl || item.picThumb || ''} alt={item.productName || ''} loading="lazy" />
                              </div>
                            </div>
                            {isCardStyle1 ? (
                              <div className="countdown">
                                <div className="title">{t('拼团')}</div>
                                <div className="countdown-time">
                                  <div className="time">{!(parseTime(item.startTime) > (now || Date.now())) ? t('距结束') : '距开始'}</div>
                                  <div className="text">{cardCountdownText(item)}</div>
                                </div>
                              </div>
                            ) : null}
                          </div>
                        </Link>
                        {showName ? (
                          <div className="titleBox groupon-item__name" style={isCardStyle1 ? { marginBottom: 0 } : undefined}>
                            <div
                              className="title product-name-text"
                              data-group-label={t(`${minGroupNum(item) || 0}人团`)}
                              style={{ textAlign: Number(module.textAlign) === 1 ? 'left' : 'center', fontWeight: Number(module.textWeight) === 1 ? 'normal' : 'bold' }}
                            >
                              {item.productName}
                            </div>
                          </div>
                        ) : null}
                        {showPrice ? (
                          isCardStyle1 ? (
                            <div className="priceBox">
                              <div className="priceBoxNum">
                                <span className="minGrouponPrice">
                                  {/* 价格对齐商品分组：整数随 22px，小数/万等后缀固定 14px/400 */}
                                  <CardPriceText value={item.minGrouponPrice ?? item.grouponPrice} />
                                </span>
                                <div className="old">
                                  <span>{formatDisplayPrice(item.productPrice)}</span>
                                </div>
                              </div>
                              <div className="text">{t('拼')}</div>
                            </div>
                          ) : (
                            <div className="groupon-item__price" style={{ flexDirection: Number(module.textAlign) === 1 ? 'row' : 'column' }}>
                              <div className="price-wrapper">
                                {/* 价格对齐商品分组：￥/整数沿用 util/num 现有字号，小数/后缀固定 14px/400 */}
                                <span className="price-miaosha">
                                  <CardPriceText value={item.minGrouponPrice ?? item.grouponPrice} symbolClassName="util" integerClassName="num" decClassName="decimal" />
                                </span>
                                {Number(item.productPrice) > 0 ? <FormatPrice className="price-origin" value={item.productPrice} displayPrice /> : null}
                              </div>
                              {buyBtn.show ? (
                                <div className="buy">
                                  <button
                                    type="button"
                                    className={`view_detail ${buyBtnClassName(buyBtn.style)}${productSoldOut(item) ? ' disabled' : ''}`}
                                    style={buyBtn.iconColor ? { color: buyBtn.iconColor } : undefined}
                                    onClick={(event) => {
                                      event.preventDefault();
                                      event.stopPropagation();
                                      void buyGrouponProduct(item, promotionId);
                                    }}
                                  >
                                    <BuyButtonVisual style={buyBtn.style} customIcon={buyBtn.customIcon} />
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          )
                        ) : null}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ======================= 9. 其它模块（字段/DOM 对齐旧版） ======================= */

/** PcImageNav.vue：picList、navType(1 固定栅格/2 轮播)、navStyle(1 图+文/2 仅图/3 仅文)、
 * rowNum(3~6)、colNum(1~3)、radioStyle(2 圆角)、picPageType、backgroundColor、frame。 */
