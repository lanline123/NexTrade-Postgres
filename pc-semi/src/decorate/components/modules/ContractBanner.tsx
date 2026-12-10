'use client';

import { navHref, picSrc } from './shared';
import type { ModuleProps } from './shared';

export function ContractBanner({ module }: ModuleProps) {
  const main: any[] = module.main || [];
  const recommend: any[] = module.recommend || [];
  const icons: any[] = module.icons || [];
  if (!main.length && !recommend.length && !icons.length) return null;
  const hero = main[0];
  const firstSlide = recommend.slice(0, 3);
  return (
    <div className="banner container">
      <div className="inner">
        <div className="acea-row row-between-wrapper">
          <div className="left" />
          <div className="middle">
            <div className="acea-row">
              {hero ? (
                <div className="sliderBannerWrapper">
                  <div className="slider sliderBanner">
                    <div className="slider_list">
                      <div className="slider_wrapper">
                        <li className="slider_item">
                          <a
                            className="item__ad_lk"
                            href={navHref(hero.picLink) || '#'}
                            target="_blank"
                            rel="noreferrer"
                            title={hero.picTitle || ''}
                            aria-label={hero.picTitle || ''}
                          >
                            <img className="item-img" src={picSrc(hero)} alt={hero.picTitle || ''} loading="eager" fetchPriority="high" />
                          </a>
                        </li>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
              {firstSlide.length ? (
                <div className="sliderRecommendWrapper">
                  <div className="slider sliderRecommend">
                    <div className="slider_list">
                      <div className="slider_wrapper">
                        <li className="slider_item">
                          <div className="item-recommend">
                            {firstSlide.map((pic: any, index: number) => (
                              <a
                                key={pic.picId ?? index}
                                className="recommend-item"
                                href={navHref(pic.picLink) || '#'}
                                target="_blank"
                                rel="noreferrer"
                                title={pic.picTitle || ''}
                                aria-label={pic.picTitle || ''}
                              >
                                <img className="recommend-item__image" src={picSrc(pic)} alt={pic.picTitle || ''} loading="lazy" />
                              </a>
                            ))}
                          </div>
                        </li>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
          <div className="right">
            {icons.length ? (
              <div className="small-personal_center">
                <div className="vip-list acea-row">
                  {icons.map((pic: any, index: number) => (
                    <div className="lysy" key={pic.picId ?? index}>
                      <a href={navHref(pic.picLink) || '#'} target="_blank" rel="noreferrer" title={pic.picTitle || ''}>
                        <div>
                          <img style={{ width: 32, height: 32 }} src={picSrc(pic)} alt={pic.picTitle || ''} loading="lazy" />
                        </div>
                        <p>{pic.picTitle}</p>
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/** pcCatProductNormal / pcCatProductWide / pcCatProductSimple 共用：标题 + 关键词链接行 + 可选图片条 + 商品网格。
 *  原版视觉字段（CatProductNormal.vue / CatProductWide.vue）：
 *  - color/color2 → 标题栏 `linear-gradient(30deg, color, color2)` 白字渐变条；
 *  - enTitle（Wide）→ 渐变栏内的英文副标题；
 *  - picList2 → 促销卡列（Normal 前 4 张 / Wide 前 6 张），副标题用 color 着色。 */
