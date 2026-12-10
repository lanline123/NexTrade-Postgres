'use client';

import { useTranslation } from 'react-i18next';
import { ShopProductCard, useProductStyleMap } from '@/components/product/ShopProductCard';
import { PcProduct } from './PcProduct';
import { Container, ShopTitle, chunk, normalizeBuyBtnStyle, px, useDecorateProductList } from './shared';
import type { ModuleProps } from './shared';

export function Product({ module, initialData }: ModuleProps) {
    const { t } = useTranslation();
  const config = module.products || {};
  /**
   * 店铺商品卡片版式（源码 components/shop/ShopProduct.vue:4-8，module.style 决定）：
   *   1 / 2 / 3 → OneRowProductX（竖排 ProductCard，可换行）
   *   4       → OneBig2Small（一大两小，每 3 个一组）
   *   5       → OneRowProductX direction="land"（横排 ProductCardLand）
   *   6       → OneRowProductX direction="slide"（ProductCardSlide，横向不换行）
   *   7       → OneRow3Carousel（每屏 3 个 ProductCardSlide，轮播）
   *
   * 此前只按 style===2 切列数（5 列），其余版式全部退化为同一网格 → 后台配的版式不生效。
   */
  const cardStyle = Number(module.style) || 1;
  const columns = cardStyle === 2 ? 5 : 4;
  const goodsPadding = px(module.goodsPadding, 5);
  const frame = module.frame || {};
  const xPadding = frame.leftAndRightPadding ?? frame.innerPadding ?? module.innerPadding ?? 0;
  const showName = module.showName !== false && module.showName !== 0;
  const showBrief = module.showBrief !== false && module.showBrief !== 0;
  const showPrice = module.showPrice !== false && module.showPrice !== 0;
  const buyBtnConfig = normalizeBuyBtnStyle(module.buyBtnStyle);
  const buyBtnStyle = buyBtnConfig.style;
  /**
   * 卡片边框样式（源码 components/shop/product/ProductCard.vue）：
   * goodsStyle 2 → product-card-border-2；3 → product-card-border-3；
   * 1 → 无边框类；其余（默认/4）→ product-card-border-4。
   * goodsRadioStyle 2 → 图片圆角（image-box-radius）。
   * 此前这两个字段被读取但未落到 class，后台配置不生效。
   */
  const goodsStyle = Number(module.goodsStyle ?? 0);
  const cardBorderClass =
    goodsStyle === 2 ? 'product-card-border-2'
      : goodsStyle === 3 ? 'product-card-border-3'
        : goodsStyle === 1 ? ''
          : 'product-card-border-4';
  const goodsRadioStyle = Number(module.goodsRadioStyle ?? 0);

  const { products, loading } = useDecorateProductList(config, columns, module.shopId, initialData);

  /**
   * 生效商品样式（活动边框图 borderImage）。
   * 旧版 hooks/useProductStyle.ts：按模块内商品批量取生效样式。
   */
  const styleMap = useProductStyleMap(products as any);

  // 旧版首屏无数据时整块不渲染（TotalContainer v-if productList.length）
  if (!loading && !products.length) return null;

  const cssVars: Record<string, any> = {
    '--dec-columns': String(columns),
    '--dec-goods-padding': `${goodsPadding}px`,
  };

  const containerModule = {
    boxPadding: frame.boxPadding ?? module.boxPadding ?? 10,
    boxPaddingTop: frame.boxPaddingTop ?? module.boxPaddingTop ?? 5,
    boxPaddingBottom: frame.boxPaddingBottom ?? module.boxPaddingBottom ?? 5,
    boxRadius: frame.boxRadius ?? module.boxRadius ?? 0,
    backgroundColor: frame.backgroundColor || module.backgroundColor || '#ffffff',
    innerPadding: frame.innerPadding ?? module.innerPadding ?? 0,
  };

  return (
    <div className="dec-pc-product" style={cssVars}>
      <Container module={containerModule}>
        <div className="dec-pc-product__content" style={{ paddingLeft: px(xPadding), paddingRight: px(xPadding) }}>
          <ShopTitle title={module.title} />
          {loading ? (
            <div className="dec-pc-product__list" style={{ padding: `${goodsPadding}px` }}>
              {Array.from({ length: columns }).map((_, index) => (
                <div key={index} className="dec-pc-product__item">
                  <div className="dec-pc-product__card"><span className="dec-skeleton-line" /></div>
                </div>
              ))}
            </div>
          ) : (
            <div className="dec-pc-product__wrapper">
              {/* style=4：一大两小（源码 OneBig2Small.vue，每 3 个一组：1 大 + 2 小） */}
              {cardStyle === 4 ? (
                <div className="dec-pc-product__groups">
                  {chunk(products, 3).map((group, groupIndex) => (
                    <div className="dec-pc-product__group" key={groupIndex}>
                      <div className="dec-pc-product__group-big">
                        {group[0] ? (
                          <ShopProductCard product={group[0] as any} module={module} variant="standard" styleMap={styleMap} />
                        ) : null}
                      </div>
                      <div className="dec-pc-product__group-small">
                        {group[1] ? (
                          <ShopProductCard product={group[1] as any} module={module} variant="standard" styleMap={styleMap} />
                        ) : null}
                        {group[2] ? (
                          <ShopProductCard product={group[2] as any} module={module} variant="standard" styleMap={styleMap} />
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : cardStyle === 7 ? (
                /* style=7：每屏 3 个横滑卡片（源码 OneRow3Carousel.vue） */
                <div className="dec-pc-product__carousel">
                  {chunk(products, 3).map((group, groupIndex) => (
                    <div className="dec-pc-product__carousel-page" key={groupIndex}>
                      {group.map((product) => (
                        <ShopProductCard
                          key={product.productSn || product.productId}
                          product={product as any}
                          module={module}
                          variant="slide"
                          outWidth="33.3%"
                          styleMap={styleMap}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              ) : cardStyle === 5 || cardStyle === 6 ? (
                /* style=5 横排 / style=6 横向滑动（源码 OneRowProductX.vue direction） */
                <div className={`dec-pc-product__row${cardStyle === 6 ? ' is-slide' : ''}`}>
                  {products.map((product, index) => (
                    <ShopProductCard
                      key={product.productSn || product.productId || index}
                      product={product as any}
                      module={module}
                      variant={cardStyle === 5 ? 'land' : 'slide'}
                      styleMap={styleMap}
                    />
                  ))}
                </div>
              ) : (
                /* style=1/2/3：一行 N 个竖排卡片（源码 OneRowProductX.vue 默认方向） */
                <div className="dec-pc-product__list">
                  {products.map((product, index) => (
                    <div className="dec-pc-product__item" key={product.productSn || product.productId || index}>
                      <ShopProductCard product={product as any} module={module} variant="standard" styleMap={styleMap} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </Container>
    </div>
  );
}

/* ======================= 2b. pc-product（旧链 1:1 版式） ======================= */

/**
 * 旧版 decorate/components/pc/PcProduct.vue 的 1:1 还原（新版装修链 pc-product 楼层）。
 * 与店铺版 Product（ShopProductCard）的区别是卡片本体样式：
 *   - 白底 + 1px rgba(50,50,51,.08) 细边框 + 6px 圆角（固定，不随 goodsStyle）；
 *   - 图 1:1 cover；名称 13px 单行省略；简介 12px 单行；
 *   - 价格 14px/600/var(--dec-price-color)；底行 price + buy 按钮 margin-top:auto；
 *   - columns = style===2 ? 5 : 4；列表 gap 固定 12px；wrapper padding = goodsPadding(默认5)。
 * 样式表在 modules-source.scss .dec-pc-product（此前已移植，本组件首次真正使用）。
 */
