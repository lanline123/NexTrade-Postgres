'use client';

/**
 * pc-home-groupon：grouponActivityItem.grouponPromotionId（必填才取数）、
 * style（1→3列/2→4列/3→5列/4→6列/6 横向6列，默认 4）、goodsPadding、
 * innerPadding/boxPadding/backgroundColor/boxRadius、showName/showPrice（===1 显示）、
 * cardStyle（1=倒计时条卡）、textAlign/textWeight、buyBtnStyle（同秒杀口径）、title。
 * 数据 promotion/groupon/itemList?page=1&size=20，只显未结束活动。
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  BuyButtonVisual,
  DecModuleTitle,
  FormatPrice,
  SwiperNav,
  buyBtnClassName,
  buyGrouponProduct,
  decorateGoodsItemWidth,
  formatDisplayPrice,
  productSoldOut,
  px,
  resolveBuyBtnStyle,
  useCountdownNow,
  type ModuleProps,
} from '../shared';

export function Groupon({ module, initialData }: ModuleProps) {
  const [items, setItems] = useState<any[]>(() => (Array.isArray(initialData) ? initialData : []));
  const [loading, setLoading] = useState(() => initialData === undefined);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const promotionId = module?.grouponActivityItem?.grouponPromotionId ? String(module.grouponActivityItem.grouponPromotionId) : '';

  useEffect(() => {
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
  const now = useCountdownNow(topTime);

  if (loading || !notEnded.length) return null;

  const title = module.title || {};
  const styleRaw = Number(module.style ?? 4);
  const style = styleRaw === 1 ? 3 : styleRaw;
  const columns = style === 2 ? 4 : style === 3 ? 5 : style === 4 ? 6 : style === 6 ? 6 : 4;
  const goodsPadding = px(module.goodsPadding);
  const showName = Number(module.showName) === 1;
  const showPrice = Number(module.showPrice) === 1;
  const buyBtn = resolveBuyBtnStyle(module.buyBtnStyle === undefined && !module.buyBtnSet ? 4 : module.buyBtnStyle, {
    zeroAs: module.buyBtnSet ? undefined : 4,
    moduleIcon: module.buyBtnIcon,
  });
  const radius = px(module.boxRadius);
  const isCardStyle1 = Number(module.cardStyle) === 1;
  const isSwiper = style === 6;

  const minGroupNum = (item: any): number => {
    if (!item?.groupNum) return 0;
    try {
      const groups = JSON.parse(item.groupNum);
      return Array.isArray(groups) && groups.length ? Math.min(...groups.map((g: any) => Number(g.groupNum) || 0)) : 0;
    } catch {
      return 0;
    }
  };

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
    return days > 0 ? `${days}天 ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
  };

  return (
    <div
      style={{
        backgroundColor: module.backgroundColor || undefined,
        borderRadius: radius ? `${radius}px` : undefined,
        overflow: radius ? 'hidden' : undefined,
        marginLeft: px(module.boxPadding),
        marginRight: px(module.boxPadding),
        marginTop: px(module.boxPaddingTop),
        marginBottom: px(module.boxPaddingBottom),
        padding: px(module.innerPadding) ? `0 ${px(module.innerPadding)}px 14px` : '0 0 14px',
      }}
    >
      <div style={{ padding: `0 ${px(module.innerPadding)}px` }}>
        <DecModuleTitle title={title} fallbackText="拼团" countdownTargetTs={topTime} now={now} countdownLabelFallback="距结束" />
      </div>
      <div style={{ position: 'relative', padding: goodsPadding ? `${goodsPadding}px` : '0' }}>
        <SwiperNav
          visible={isSwiper && notEnded.length > 6}
          onPrev={() => scrollRef.current?.scrollBy({ left: -scrollRef.current.clientWidth * 0.6, behavior: 'smooth' })}
          onNext={() => scrollRef.current?.scrollBy({ left: scrollRef.current.clientWidth * 0.6, behavior: 'smooth' })}
        />
        <div
          ref={scrollRef}
          className={isSwiper ? 'pc2dec-goods pc2dec-scroll-x' : 'pc2dec-goods'}
          style={{
            gap: `${goodsPadding}px`,
            ...(isSwiper ? {} : { display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }),
          }}
        >
          {notEnded.map((item, index) => (
            <div
              className="pc2dec-goods__item"
              key={item.productId ?? index}
              style={isSwiper ? { flex: `0 0 ${decorateGoodsItemWidth(6, goodsPadding)}` } : undefined}
            >
              <div className="pc2dec-goods__card">
                <Link href={item.seoLink || `/product/${item.productId ?? ''}`} target="_blank" title={item.productName}>
                  <div className="pc2dec-goods__image" style={isCardStyle1 ? { padding: '0 5%' } : undefined}>
                    <img src={item.picUrl || item.picThumb || ''} alt={item.productName || ''} loading="lazy" />
                  </div>
                  {isCardStyle1 ? (
                    <div className="pc2dec-groupon-countdown">
                      <span>拼团</span>
                      <span>
                        {!(parseTime(item.startTime) > (now || Date.now())) ? '距结束' : '距开始'} {cardCountdownText(item)}
                      </span>
                    </div>
                  ) : null}
                </Link>
                {showName ? (
                  <div className="pc2dec-goods__info">
                    <div
                      className="pc2dec-goods__name"
                      style={{ textAlign: Number(module.textAlign) === 1 ? 'left' : 'center', fontWeight: Number(module.textWeight) === 1 ? 'normal' : 'bold' }}
                    >
                      <span className="pc2dec-groupon-tag">{minGroupNum(item) || 0}人团</span>
                      {item.productName}
                    </div>
                  </div>
                ) : null}
                {showPrice ? (
                  isCardStyle1 ? (
                    <div className="pc2dec-goods__price-row">
                      <div className="pc2dec-goods__price-stack">
                        {/* 卡式 1 与普通式同走 FormatPrice：小数/后缀固定 14px/400 */}
                        <FormatPrice value={item.minGrouponPrice ?? item.grouponPrice} />
                        <s className="pc2dec-price-origin">{formatDisplayPrice(item.productPrice)}</s>
                      </div>
                      <span style={{ color: '#e1251b', fontWeight: 700 }}>拼</span>
                    </div>
                  ) : (
                    <div className="pc2dec-goods__price-row" style={{ flexDirection: Number(module.textAlign) === 1 ? 'row' : 'column', alignItems: Number(module.textAlign) === 1 ? 'center' : 'flex-start' }}>
                      <div className="pc2dec-goods__price-stack">
                        <FormatPrice value={item.minGrouponPrice ?? item.grouponPrice} />
                        {Number(item.productPrice) > 0 ? <FormatPrice value={item.productPrice} displayPrice /> : null}
                      </div>
                      {buyBtn.show ? (
                        <button
                          type="button"
                          className={`${buyBtnClassName(buyBtn.style)}${productSoldOut(item) ? ' disabled' : ''}`}
                          style={buyBtn.iconColor ? { color: buyBtn.iconColor } : undefined}
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            void buyGrouponProduct(item, promotionId);
                          }}
                        >
                          <BuyButtonVisual style={buyBtn.style} customIcon={buyBtn.customIcon} />
                        </button>
                      ) : null}
                    </div>
                  )
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
