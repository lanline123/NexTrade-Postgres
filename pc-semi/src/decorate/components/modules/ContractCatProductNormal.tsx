'use client';

import { urlFormat } from '@/lib/link';
import { useTranslation } from 'react-i18next';
import { ImageAd } from './ImageAd';
import { picSrc, useCarousel } from './shared';
import type { ModuleProps } from './shared';

export function ContractCatProductNormal({ module }: ModuleProps) {
  const { t } = useTranslation();
  const titleRaw = module.title;
  const titleText = typeof titleRaw === 'string' ? titleRaw : ((titleRaw?.titleText as string) || '');
  const color = typeof module.color === 'string' ? module.color : '';
  const color2 = typeof module.color2 === 'string' ? module.color2 : '';
  const picList: any[] = Array.isArray(module.picList)
    ? module.picList
    : Array.isArray(module.banner?.picList)
      ? module.banner.picList
      : [];
  const picList2: any[] = Array.isArray(module.picList2) ? module.picList2 : [];
  const childCategoryList: any[] = Array.isArray(module.childCategoryList) ? module.childCategoryList : [];

  // 旧版 homeCatWrap = { autoplay: { delay: 5000 }, effect: 'fade' }（CatProductNormal.vue:59-66）
  const { index, setIndex, setPaused } = useCarousel(picList.length, 5000);

  const leftConStyle = { background: `linear-gradient(30deg, ${color} 0%, ${color2} 100%)` };
  const textColorStyle = color ? { color } : undefined;
  // 旧版 renderBullet 把 color 直接写进每个圆点的 inline style（含 active，故 active 也会是同一个色）
  const bulletStyle = color ? { color, backgroundColor: color } : undefined;

  return (
    <div className="mod_columns_wrap">
      <div className="mod_columns_floor">
        <div className="floor_tit acea-row row-between-wrapper" style={leftConStyle}>
          <h4 className="acea-row row-middle">
            <a
              title={titleText}
              href={urlFormat({ path: 'list', seoLink: module.seoLink, id: module.categoryId })}
              target="_blank"
              rel="noreferrer"
            >
              {titleText}
            </a>
            <span className="iconfont-pc icon-yuanjiaojiantouyou f10 ml10" />
          </h4>
          <div className="keywords">
            <ul className="acea-row row-middle">
              {childCategoryList.slice(0, 6).map((item: any, index2: number) => (
                <li key={index2}>
                  <a
                    href={urlFormat({ path: 'list', seoLink: item?.seoLink, id: item?.categoryId })}
                    title={item?.categoryName}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {item?.categoryName}
                  </a>
                  {' | '}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="acea-row">
          {picList.length ? (
            <div
              className="left_slider"
              onMouseEnter={() => setPaused(true)}
              onMouseLeave={() => setPaused(false)}
            >
              <div className="swiper" style={{ position: 'relative', width: '100%', height: '100%' }}>
                <div className="swiper-wrapper" style={{ position: 'relative', width: '100%', height: '100%' }}>
                  {picList.map((item: any, index2: number) => (
                    <div
                      className={`swiper-slide${index2 === index ? ' swiper-slide-active' : ''}`}
                      key={index2}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        opacity: index2 === index ? 1 : 0,
                        transition: 'opacity 0.5s',
                      }}
                    >
                      <li>
                        <a title={item?.picTitle} href={urlFormat(item?.picLink) || '#'} target="_blank" rel="noreferrer">
                          <p className="caption" style={textColorStyle}>
                            {item?.picTitle}
                          </p>
                          <p className="sub_tit">{item?.picDesc ? t(item.picDesc) : ''}</p>
                          <span className="pic-img-box">
                            <img alt={item?.picTitle} src={picSrc(item)} loading="lazy" />
                          </span>
                        </a>
                      </li>
                    </div>
                  ))}
                </div>
                <div className="swiper-pagination">
                  {picList.map((_: any, index2: number) => (
                    <span
                      key={index2}
                      className={`swiper-pagination-bullet${index2 === index ? ' swiper-pagination-bullet-active' : ''}`}
                      style={bulletStyle}
                      onClick={() => setIndex(index2)}
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="left_slider" />
          )}
          <div className="pro_con_warp">
            <div className="pro_con acea-row">
              {picList2.map((item: any, index2: number) => (
                <div className="pro_wrap" key={index2}>
                  {index2 < 4 ? (
                    <a title={item?.picTitle} href={urlFormat(item?.picLink) || '#'} target="_blank" rel="noreferrer">
                      <p className="pro_tit">{item?.picTitle}</p>
                      <p className="pro_sub_tit" style={textColorStyle}>
                        {item?.picDesc ? t(item.picDesc) : ''}
                      </p>
                      <span className="pic-img-box pic-img-box--small">
                        <img alt={item?.picTitle} src={picSrc(item)} loading="lazy" />
                      </span>
                    </a>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * pcImageAd（老链）—— 逐字照抄 components/home/ImageAd.vue:1-11。
 *
 *   div[style=width:100%]
 *     .module-pic-list[style=padding-top:boxPaddingTop;padding-bottom:boxPaddingBottom]
 *       .module-pic-list-item × picList
 *         a[href=picLink][target=_blank] > img.module-img[alt=picTitle][title=picTitle][loading=lazy]
 *
 * 与新版注册表里的 `ImageAd`（kebab `pc-image-ad`，七种栅格/轮播排版）不是同一个东西：
 * 老链 ImageAd.vue 只有「一列图片顺序铺开」，样式只有 `.module-img{width:100%;height:auto}`。
 * 所以老链单独走这个组件，新版 `pc-image-ad` 的 ImageAd 一行不动。
 */
