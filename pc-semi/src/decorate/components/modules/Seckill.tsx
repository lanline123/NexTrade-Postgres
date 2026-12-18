'use client';

import { productHref } from '@/lib/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import FormatPrice from '@/components/FormatPrice';
import { useTranslation } from 'react-i18next';
import { BuyButtonVisual, buyBtnClassName, resolveBuyBtnStyle } from '../BuyButton';
import { CardPriceText, DecModuleTitle, SwiperNav, buyProduct, normalizeLegacyTitle, productSoldOut, px, decorateGoodsItemWidth } from './shared';
import type { ModuleProps } from './shared';

export function Seckill({ module, initialData }: ModuleProps) {
    const { t } = useTranslation();
  const [products, setProducts] = useState<any[]>(() => (Array.isArray(initialData) ? initialData : []));
  const [loading, setLoading] = useState(() => initialData === undefined);
  const [now, setNow] = useState(0);
  const seckillScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    // 服务端注水首屏时不再重复取数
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
  useEffect(() => {
    if (!endTime) return undefined;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [endTime]);

  if (loading || !products.length) return null;

  const title = module.title || {};
  // 老平铺字段 seckillTitle 已由 normalizeLegacyTitle 搬进 title 契约，这里只读契约（去掉残留老路径）
  const titleText = title.titleText || t('限时秒杀');
  const style = Number(module.style ?? 6);
  /* 数据里没有 style 时落到 6（契约：style6 = 横向大卡 + swiper）。但编辑器画布预览（PcSeckillPreview）
     压根不读 style，永远画「每行 6 个竖向小卡、溢出可横向滚动」→ 用户看到两端不一致，且面板里没有
     「展示样式」入口可选。处理：style 显式给出时照旧输出 ad-style__N（老链 camelCase 页面不受影响），
     没给就按预览布局渲染（不挂 ad-style__N，宽度改走 flex-basis 压掉 .is-swiper 的 248px）。 */
  const styleExplicit = module.style !== undefined && module.style !== null && module.style !== '';
  /* 购买按钮（全站统一共享组件）：秒杀存量数据的 buyBtnStyle=0/缺省表示「未配置」
     而非隐藏（旧版专门打补丁强制显示加购钮），故无 buyBtnSet 标记（未经新版编辑器
     显式保存）时 0/缺省按 4=加号实心 解析——与此前写死加号图标的观感一致；
     有标记后 0 才表示隐藏，-1 跟随全局。 */
  const buyBtn = resolveBuyBtnStyle(
    module.buyBtnStyle === undefined && !module.buyBtnSet ? 4 : module.buyBtnStyle,
    { zeroAs: module.buyBtnSet ? undefined : 4, moduleIcon: module.buyBtnIcon },
  );
  const showName = module.showName !== 0 && module.showName !== false;
  const showPrice = module.showPrice !== 0 && module.showPrice !== false;
  const goodsGap = px(module.goodsGap ?? module.goodsPadding, 10);
  /* 旧 getItemWidth：style1=25%（4个/行）、style2=20%（5个/行）、其余（3/4/7…）默认 25%，
     style 6 才是横向 swiper */
  const columns = style === 1 ? 4 : style === 2 ? 5 : 4;
  const frame = module.frame || {};
  const frameStyle: Record<string, any> = {
    paddingLeft: px(frame.boxPadding),
    paddingRight: px(frame.boxPadding),
    marginTop: px(frame.boxPaddingTop),
    marginBottom: px(frame.boxPaddingBottom),
    '--seckill-content-padding-x': `${px(frame.leftAndRightPadding ?? module.innerPadding)}px`,
    backgroundColor: frame.backgroundColor || module.backgroundColor || '#fafafa',
    borderRadius: `${px(frame.boxRadius ?? module.boxRadius)}px`,
    overflow: px(frame.boxRadius ?? module.boxRadius) ? 'hidden' : undefined,
  };

  return (
    <div className="module-seckill-goods_ad-wrapper">
      <div
        className={`module-ad-con module-goods_ad module-seckill-goods_ad ad-style__${styleExplicit ? style : 'preview'} ad-buy_btn_style__${buyBtn.style} ad-goods_style__${module.goodsStyle ?? 1} ad-goods_radio_style__${module.goodsRadioStyle ?? 1} ad-goods_name_row__${module.goodsNameRow ?? 1} ad-text_align__${module.textAlign ?? 1} ad-text_weight__${module.textWeight} ad-goods_name_padding__${module.goodsNamePadding} ad-goods-title_style__${title.titleStyle}`}
        style={frameStyle}
      >
        <div className="module-ad-content">
          <div className="mod_seckill">
            <div style={{ padding: `0 ${px(frame.leftAndRightPadding ?? module.innerPadding)}px` }}>
              <DecModuleTitle
                title={title}
                fallbackText={titleText}
                countdownTargetTs={endTime}
                now={now}
                countdownLabelFallback={t('倒计时')}
              />
            </div>
            <div className={`goods-ad-warp${style === 6 ? ' has-nav' : ''}`}>
              <SwiperNav
                visible={style === 6 && products.length > 6}
                onPrev={() => seckillScrollRef.current?.scrollBy({ left: -seckillScrollRef.current.clientWidth * 0.6, behavior: 'smooth' })}
                onNext={() => seckillScrollRef.current?.scrollBy({ left: seckillScrollRef.current.clientWidth * 0.6, behavior: 'smooth' })}
              />
              <div
                className={`goods-ad-con${style === 6 ? ' is-swiper' : ''}`}
                ref={seckillScrollRef}
                style={{ gap: `${goodsGap}px`, gridTemplateColumns: style === 6 ? undefined : `repeat(${columns}, minmax(0, 1fr))` }}
              >
                {products.map((product, index) => (
                  /* 无 style 时按预览布局：flex-basis 写 1/6 宽（内联优先，压掉 .is-swiper 的 flex:0 0 248px） */
                  <div
                    className="proditem goods-ad-item"
                    key={product.productId ?? index}
                    style={styleExplicit ? { width: decorateGoodsItemWidth(style, goodsGap) } : { flex: `0 0 ${decorateGoodsItemWidth(6, goodsGap)}` }}
                  >
                    <div className="item-content">
                      <div className="item-con">
                        <Link href={productHref(product)} target="_blank" className="item-image-a" title={product.productName}>
                          <div className="seckill-item-image-wrapper">
                            <div className="item-photo seckill-item-image">
                              <img className="item-image pro_pic" src={product.picUrl || product.picThumb || ''} alt={product.productName || ''} loading="lazy" />
                            </div>
                            {(() => {
                              /* 折扣角标：与编辑器预览同口径 —— 基准价优先 productPrice、回退 marketPrice，
                                 折扣 = (1 - 秒杀价/基准价)，保留 1 位小数（向下取），且只在 > 0 时显示。
                                 旧实现用 Math.round 且只看基准价是否存在 → 会出现「优惠0%」。 */
                              const base = Number(product.productPrice || (product as any).marketPrice || 0);
                              const sale = Number(product.seckillPrice || 0);
                              const off = base > 0 && sale > 0 && sale < base ? Math.floor((1 - sale / base) * 1000) / 10 : 0;
                              return off > 0 ? <div className="seckill-item-discount">优惠{off}%</div> : null;
                            })()}
                          </div>
                        </Link>
                        <div className="item-info" style={{ padding: Number(module.goodsNamePadding) === 1 ? '0 10px' : undefined }}>
                          {showName ? (
                            <div className="item-name seckill-item__name" style={{ textAlign: Number(module.textAlign) === 2 ? 'center' : 'left' }}>
                              <Link
                                className="item-name-a"
                                href={productHref(product)}
                                target="_blank"
                              >
                                {product.productName}
                              </Link>
                            </div>
                          ) : null}
                        </div>
                        {showPrice ? (
                          <div className="price-container">
                            <div className="item-action seckill-item__price">
                              <div className="price-stack">
                                <div className="item-price">
                                  {/* 价格对齐商品分组：￥/整数沿用 util/num 现有字号，小数/后缀固定 14px/400 */}
                                  <span className="price-miaosha">
                                    <CardPriceText value={product.seckillPrice ?? product.productPrice} symbolClassName="util" integerClassName="num" decClassName="decimal" />
                                  </span>
                                </div>
                                {Number(product.productPrice || product.marketPrice) > 0 ? (
                                  <FormatPrice className="price-origin" value={product.productPrice ?? product.marketPrice} displayPrice />
                                ) : null}
                              </div>
                            </div>
                            {buyBtn.show ? (
                              <div className="buy-container">
                                <div className="item-buy">
                                  <button
                                    type="button"
                                    className={`view_detail ${buyBtnClassName(buyBtn.style)}${productSoldOut(product) ? ' disabled' : ''}`}
                                    style={buyBtn.iconColor ? { color: buyBtn.iconColor } : undefined}
                                    onClick={(event) => {
                                      event.preventDefault();
                                      event.stopPropagation();
                                      void buyProduct(product, { isQuick: 0 });
                                    }}
                                  >
                                    <BuyButtonVisual style={buyBtn.style} customIcon={buyBtn.customIcon} />
                                  </button>
                                </div>
                              </div>
                            ) : null}
                          </div>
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
  );
}

/* ======================= 8. pc-home-groupon ======================= */

/** PcGrouponLegacy.vue 字段：grouponActivityItem.grouponPromotionId（必填才取数）、
 * style(1→3列/2→4列/3→5列/4→6列/6 横向6列，默认4)、goodsPadding、innerPadding、boxPadding/Top/Bottom、
 * backgroundColor/boxRadius、showName(==1)/showPrice(==1)、cardStyle、textAlign、textWeight、buyBtnStyle、
 * title{...同 Seckill}。数据 /api/promotion/groupon/itemList。 */
