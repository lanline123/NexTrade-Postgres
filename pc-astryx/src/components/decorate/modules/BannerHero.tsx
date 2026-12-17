'use client';

/**
 * pc-banner-hero（原版独有首屏）：bannerStyle 1=默认（picList 主图首张 +
 * picList2 推荐小图前 3 + picList3 图标行），2=简约（全宽轮播复用 GroupBanner）。
 * showCat/logo 由全局头部承载，省略（与 pc-semi 口径一致）。
 */
import { navHref, picSrc, type ModuleProps } from '../shared';
import { GroupBanner } from './GroupBanner';

export function BannerHero({ module }: ModuleProps) {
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
    <div>
      <div className="pc2dec-banner-hero__row">
        {hero ? (
          <a className="pc2dec-banner-hero__main" href={navHref(hero.picLink) || '#'} target="_blank" rel="noreferrer" title={hero.picTitle || ''} aria-label={hero.picTitle || ''}>
            <img src={picSrc(hero)} alt={hero.picTitle || ''} loading="eager" fetchPriority="high" />
          </a>
        ) : (
          <div />
        )}
        {firstSlide.length ? (
          <div className="pc2dec-banner-hero__rec">
            {firstSlide.map((pic: any, index: number) => (
              <a key={pic.picId ?? index} href={navHref(pic.picLink) || '#'} target="_blank" rel="noreferrer" title={pic.picTitle || ''} aria-label={pic.picTitle || ''}>
                <img src={picSrc(pic)} alt={pic.picTitle || ''} loading="lazy" />
              </a>
            ))}
          </div>
        ) : null}
      </div>
      {icons.length ? (
        <div className="pc2dec-banner-hero__icons">
          {icons.map((pic: any, index: number) => (
            <a key={pic.picId ?? index} href={navHref(pic.picLink) || '#'} target="_blank" rel="noreferrer" title={pic.picTitle || ''}>
              <img style={{ width: 32, height: 32 }} src={picSrc(pic)} alt={pic.picTitle || ''} loading="lazy" />
              <p>{pic.picTitle}</p>
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}
