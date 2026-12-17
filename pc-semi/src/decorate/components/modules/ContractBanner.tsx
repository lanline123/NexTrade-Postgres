'use client';

import { navHref, picSrc } from './shared';
import type { ModuleProps } from './shared';
import { GroupBanner } from './GroupBanner';

/**
 * pc-banner-hero（原版独有首屏，旧 pcBanner 迁新链）：
 * bannerStyle 1=默认（picList 主图 + picList2 小图 + picList3 图标行），
 * 2=简约（全宽轮播，复用 pc-group-banner 的 GroupBanner 平铺 picList）。
 * showCat/logo 与原版全局组件相关，C 端头部已承载，降级省略（与旧适配口径一致）。
 */
export function ContractBanner({ module }: ModuleProps) {
  const main: any[] = Array.isArray(module.picList) ? module.picList : [];
  const recommend: any[] = Array.isArray(module.picList2) ? module.picList2 : [];
  const icons: any[] = Array.isArray(module.picList3) ? module.picList3 : [];
  if (Number(module.bannerStyle ?? 1) === 2) {
    return <GroupBanner module={{ banners: main, frame: module.frame }} />;
  }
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

