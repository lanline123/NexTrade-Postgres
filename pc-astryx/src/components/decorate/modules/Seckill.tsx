'use client';

/**
 * pc-home-seckill：frame{边距/leftAndRightPadding/背景/圆角}、style（1→4列 /
 * 2→5列 / 6→横向6列滚动，缺省按预览 6 列横向）、showName/showPrice（!==0 显示）、
 * goodsGap/goodsPadding、buyBtnStyle（无 buyBtnSet 时 0/缺省=加号实心）、
 * textAlign/goodsNamePadding、title（seckillTitle 归一 + 倒计时）。
 * 数据 home/home/getSeckill?page=1&size=10，折扣角标向下取 1 位小数。
 */
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  BuyButtonVisual,
  DecModuleTitle,
  FormatPrice,
  SwiperNav,
  buyBtnClassName,
  buyProduct,
  decorateGoodsItemWidth,
  productSoldOut,
  px,
  resolveBuyBtnStyle,
  useCountdownNow,
  type ModuleProps,
} from '../shared';

export function Seckill({ module, initialData }: ModuleProps) {
  const [products, setProducts] = useState<any[]>(() => (Array.isArray(initialData) ? initialData : []));
  const [loading, setLoading] = useState(() => initialData === undefined);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialData !== undefined) return undefined;
    fetch('/api/home/home/getSeckill?page=1&size=10')
      .then((response) => response.json())
      .then((json) => {
        const list = json?.data?.records || json?.records || [];
        setProducts(Array.isArray(list) ? list : []);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const first = products[0];
  const endTimeRaw = first?.seckkillData?.seckillEndTime || first?.seckillEndTime || '';
  const endTime = endTimeRaw ? new Date(endTimeRaw).getTime() : 0;
  const now = useCountdownNow(endTime);

  if (loading || !products.length) return null;

  const title = module.title || {};
  const titleText = title.titleText || '限时秒杀';
  const style = Number(module.style ?? 6);
  const styleExplicit = module.style !== undefined && module.style !== null && module.style !== '';
  const buyBtn = resolveBuyBtnStyle(module.buyBtnStyle === undefined && !module.buyBtnSet ? 4 : module.buyBtnStyle, {
    zeroAs: module.buyBtnSet ? undefined : 4,
    moduleIcon: module.buyBtnIcon,
  });
  const showName = module.showName !== 0 && module.showName !== false;
  const showPrice = module.showPrice !== 0 && module.showPrice !== false;
  const goodsGap = px(module.goodsGap ?? module.goodsPadding, 10);
  const columns = style === 1 ? 4 : style === 2 ? 5 : 4;
  const frame = module.frame || {};
  const isSwiper = style === 6;

  return (
    <div
      style={{
        paddingLeft: px(frame.boxPadding),
        paddingRight: px(frame.boxPadding),
        marginTop: px(frame.boxPaddingTop),
        marginBottom: px(frame.boxPaddingBottom),
        backgroundColor: frame.backgroundColor || module.backgroundColor || '#fafafa',
        borderRadius: `${px(frame.boxRadius ?? module.boxRadius)}px`,
        overflow: px(frame.boxRadius ?? module.boxRadius) ? 'hidden' : undefined,
        paddingBottom: 14,
      }}
    >
      <div style={{ padding: `0 ${px(frame.leftAndRightPadding ?? module.innerPadding)}px` }}>
        <DecModuleTitle title={title} fallbackText={titleText} countdownTargetTs={endTime} now={now} countdownLabelFallback="倒计时" />
      </div>
      <div style={{ position: 'relative', padding: `0 ${px(frame.leftAndRightPadding ?? module.innerPadding)}px` }}>
        <SwiperNav
          visible={isSwiper && products.length > 6}
          onPrev={() => scrollRef.current?.scrollBy({ left: -scrollRef.current.clientWidth * 0.6, behavior: 'smooth' })}
          onNext={() => scrollRef.current?.scrollBy({ left: scrollRef.current.clientWidth * 0.6, behavior: 'smooth' })}
        />
        <div
          ref={scrollRef}
          className={isSwiper ? 'pc2dec-goods pc2dec-scroll-x' : 'pc2dec-goods'}
          style={{
            gap: `${goodsGap}px`,
            ...(isSwiper ? {} : { display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }),
          }}
        >
          {products.map((product, index) => {
            const base = Number(product.productPrice || product.marketPrice || 0);
            const sale = Number(product.seckillPrice || 0);
            const off = base > 0 && sale > 0 && sale < base ? Math.floor((1 - sale / base) * 1000) / 10 : 0;
            return (
              <div
                className="pc2dec-goods__item"
                key={product.productId ?? index}
                style={isSwiper ? { flex: `0 0 ${decorateGoodsItemWidth(6, goodsGap)}` } : styleExplicit ? { width: 'auto' } : undefined}
              >
                <div className="pc2dec-goods__card">
                  <Link href={product.seoLink || `/product/${product.productId ?? ''}`} target="_blank" title={product.productName}>
                    <div className="pc2dec-goods__image">
                      <img src={product.picUrl || product.picThumb || ''} alt={product.productName || ''} loading="lazy" />
                      {off > 0 ? <div className="pc2dec-goods__discount">优惠{off}%</div> : null}
                    </div>
                  </Link>
                  <div className="pc2dec-goods__info" style={{ padding: Number(module.goodsNamePadding) === 1 ? '10px 10px 4px' : undefined }}>
                    {showName ? (
                      <div className="pc2dec-goods__name" style={{ textAlign: Number(module.textAlign) === 2 ? 'center' : 'left' }}>
                        <Link href={product.seoLink || `/product/${product.productId ?? ''}`} target="_blank">
                          {product.productName}
                        </Link>
                      </div>
                    ) : null}
                  </div>
                  {showPrice ? (
                    <div className="pc2dec-goods__price-row">
                      <div className="pc2dec-goods__price-stack">
                        <FormatPrice value={product.seckillPrice ?? product.productPrice} />
                        {Number(product.productPrice || product.marketPrice) > 0 ? (
                          <FormatPrice value={product.productPrice ?? product.marketPrice} displayPrice />
                        ) : null}
                      </div>
                      {buyBtn.show ? (
                        <button
                          type="button"
                          className={`${buyBtnClassName(buyBtn.style)}${productSoldOut(product) ? ' disabled' : ''}`}
                          style={buyBtn.iconColor ? { color: buyBtn.iconColor } : undefined}
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            void buyProduct(product, { isQuick: 0 });
                          }}
                        >
                          <BuyButtonVisual style={buyBtn.style} customIcon={buyBtn.customIcon} />
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
