'use client';

import { CONTRACT_ADAPTERS, FLAT_FRAME, linkHref, type ContractRenderPlan } from '../contract';
import { useTranslation } from 'react-i18next';
import type { SlideStyle } from './ContractSpecialSwiper';
import { ImageAd } from './ImageAd';
import { Product } from './Product';
import { Container, ShopTitle, navHref, picSrc, px } from './shared';
import type { ModuleProps } from './shared';

export function ContractCatProduct({ module }: ModuleProps) {
    const { t } = useTranslation();
  const links: Array<{ link: string; text: string }> = module.links || [];
  const moreHref = linkHref(module.moreLink);
  const bannerPics: any[] = module.banner?.picList || [];
  const promoPics: any[] = module.picList2 || [];
  const color = typeof module.color === 'string' ? module.color : '';
  const color2 = typeof module.color2 === 'string' ? module.color2 : '';
  const enTitle = typeof module.enTitle === 'string' ? module.enTitle : '';
  /**
   * 旧版分类商品模块有两种形态，宽度语义不同，不能混用：
   * - pcCatProductNormal（CatProductNormal.vue:169-171）：楼层块固定 608px 宽，
   *   在旧链首页 .home-warp 的 flex 两列里占一列；
   * - pcCatProductSimple（CatProductSimple.vue:97-120）：baseStyle==2 为
   *   「左图 230px + 右商品 950px」的左右结构，整块仍是通栏。
   */
  const columnWidth = module.layoutWidth === 608 ? 608 : undefined;
  /**
   * pcCatProductSimple 的 baseStyle==2：左图 + 右侧商品网格
   * （旧版 components/home/CatProductSimple.vue:16-21，
   *  左图取 picList[0]，左 230px / 右 950px 的 flex 布局）。
   */
  const isSimpleLeftLayout = Number(module.baseStyle) === 2 && bannerPics.length > 0;
  const leftPic = isSimpleLeftLayout ? bannerPics[0] : null;
  // 旧版 floor_tit 渐变条（CatProductNormal.vue:124 / CatProductWide.vue:118-119）
  const titGradient = color || color2
    ? `linear-gradient(30deg, ${color || color2} 0%, ${color2 || color} 100%)`
    : undefined;
  const promoCount = module.layoutWidth === 608 ? 4 : 6;
  const promoCards = (promoPics.length ? (
    <div className="dec-cat-promo">
      {promoPics.slice(0, promoCount).map((pic: any, index: number) => (
        <a
          key={index}
          className="dec-cat-promo__card"
          href={navHref(pic.picLink) || '#'}
          target="_blank"
          rel="noreferrer"
          title={pic.picTitle || ''}
        >
          <p className="dec-cat-promo__tit">{pic.picTitle || ''}</p>
          <p className="dec-cat-promo__sub" style={color ? { color } : undefined}>{pic.picDesc || ''}</p>
          <span className="dec-cat-promo__img">
            <img src={picSrc(pic)} alt={pic.picTitle || ''} loading="lazy" />
          </span>
        </a>
      ))}
    </div>
  ) : null);
  return (
    <Container module={FLAT_FRAME} className="dec-cat-product" style={columnWidth ? { width: `${columnWidth}px` } : undefined}>
      {titGradient ? (
        <div className="dec-cat-product__tit" style={{ background: titGradient }}>
          <div className="dec-cat-product__tit-row">
            <h4>{module.title?.titleText || module.title || ''}<i className="iconfont-pc icon-yuanjiaojiantouyou" /></h4>
            {enTitle ? <p className="dec-cat-product__tit-en">{enTitle}</p> : null}
          </div>
          {links.length ? (
            <div className="dec-cat-product__tit-links">
              {links.map((item, index) => (
                <a key={index} href={navHref(item.link) || '#'}>{item.text}{index < links.length - 1 ? ' |' : ''}</a>
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <ShopTitle title={module.title} />
      )}
      {!titGradient && (links.length || moreHref) ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, margin: '4px 0 10px', fontSize: 13, color: '#666' }}>
          {links.map((item, index) => (
            <a key={index} href={navHref(item.link) || '#'}>{item.text}</a>
          ))}
          {moreHref ? <a href={moreHref} style={{ marginLeft: 'auto', color: 'var(--pc-primary)' }}>{t('查看更多 ›')}</a> : null}
        </div>
      ) : null}
      {isSimpleLeftLayout ? (
        <div className="dec-cat-product__simple">
          {/* 左侧固定图（picList[0]） */}
          <div className="dec-cat-product__simple-left">
            {leftPic?.picLink ? (
              <a href={navHref(leftPic.picLink) || '#'} target="_blank" rel="noreferrer">
                <img src={leftPic.picUrl || leftPic.picThumb || ''} alt={module.title?.titleText || ''} />
              </a>
            ) : (
              <img src={leftPic?.picUrl || leftPic?.picThumb || ''} alt={module.title?.titleText || ''} />
            )}
          </div>
          {/* 右侧商品网格 */}
          <div className="dec-cat-product__simple-right">
            <Product module={{ products: module.product || {}, frame: FLAT_FRAME }} />
          </div>
        </div>
      ) : (
        <>
          {/* 原版：左侧 picList 轮播/图条 + 右侧 picList2 促销卡（CatProductNormal.vue:22-48） */}
          <div className={promoCards ? 'dec-cat-product__row' : undefined}>
            {bannerPics.length ? <ImageAd module={{ picList: bannerPics, frame: FLAT_FRAME }} /> : null}
            {promoCards}
          </div>
          <Product module={{ products: module.product || {}, frame: FLAT_FRAME }} />
        </>
      )}
    </Container>
  );
}

/* ============ 旧版 components/swiper/SpecialSwiper.vue（模板里的 <SwiperSpecialSwiper>） ============ */

/** 旧版 SlideStyle（SpecialSwiper.vue:44-52）。 */
