'use client';

import { useTranslation } from 'react-i18next';
import { navHref, picSrc } from './shared';
import type { ModuleProps } from './shared';

export function ContractCustomAd({ module }: ModuleProps) {
  const { t } = useTranslation();
  const links: Array<{ link: string; text: string }> = module.links || [];
  const raw = module.picList;
  const mainPicture = Array.isArray(raw) ? raw[0] : raw;
  const second: any[] = module.picList2 || [];
  const third: any[] = module.picList3 || [];
  if (!mainPicture && !second.length && !third.length) return null;

  /** .pro_shoppe / .global_pic 内部的 <a>：标题 + 副标题 + 图（旧版逐字，三处复用）。 */
  const proLink = (pic: any, className?: string) =>
    pic ? (
      <a
        className={className}
        href={navHref(pic.picLink) || '#'}
        target="_blank"
        rel="noreferrer"
        title={pic.picTitle || ''}
      >
        <p className="pro_tit">{pic.picTitle || ''}</p>
        <p className="pro_sub_tit">{t(pic.picDesc || '')}</p>
        <img className="img" src={picSrc(pic)} alt={pic.picTitle || ''} loading="lazy" />
      </a>
    ) : null;

  return (
    <div className="mod_global_imported">
      <div className="acea-row">
        <div className="global_food acea-row" style={{ background: 'linear-gradient(#b96131 0%, #6a452b 100%)' }}>
          <div className="left_banner">
            {mainPicture ? (
              <a
                href={navHref(mainPicture.picLink) || '#'}
                target="_blank"
                rel="noreferrer"
                title={mainPicture.picTitle || ''}
              >
                <img
                  className="img"
                  src={picSrc(mainPicture)}
                  alt={mainPicture.picTitle || ''}
                  style={{ width: 316, height: 450 }}
                  loading="lazy"
                />
              </a>
            ) : null}
            <div className="banner_link">
              <ul className="acea-row">
                {links.map((item, index) => (
                  <li key={index}>
                    {index < 6 ? (
                      <a href={navHref(item.link) || '#'} target="_blank" rel="noreferrer" title={t(item.text || '')}>
                        {t(item.text || '')}
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="center_con acea-row">
            <div className="left_con">
              <div className="global_shoppe">{proLink(second[0], 'global_pic')}</div>
              <div className="pro_item_wrap">
                <div className="pro_shoppe">{proLink(second[1])}</div>
                <div className="pro_shoppe">{proLink(second[2])}</div>
              </div>
            </div>
            <div className="right_con">
              <div className="pro_shoppe">{proLink(second[3])}</div>
              <div className="pro_shoppe">{proLink(second[4])}</div>
            </div>
          </div>
        </div>
        <div className="global_category">
          <ul className="acea-row">
            {third.map((pic: any, index: number) => (
              <li className={`jk_${index + 1}`} key={pic.picId ?? index}>
                <a
                  className="global_a"
                  href={navHref(pic.picLink) || '#'}
                  target="_blank"
                  rel="noreferrer"
                  title={pic.picTitle || ''}
                >
                  <p className="pro_tit">{pic.picTitle || ''}</p>
                  <p className="pro_sub_tit">{t(pic.picDesc || '')}</p>
                  <p className="pro_color" />
                  <img className="img" src={picSrc(pic)} alt={pic.picTitle || ''} loading="lazy" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/**
 * pcCustomAd1 —— 逐字照抄 components/home/CustomAd1.vue（:2-123）：
 *   .mod_on_new
 *     ├ .left_banner > a > img.img                                     ← picList[0]
 *     ├ .brand_buy.mr10
 *     │   ├ h4 > em > u.left_triangle + u.right_triangle + i.iconfont-pc.icon-jingpin + span（每日推荐）
 *     │   └ .acea-row.row-middle
 *     │       ├ a.brand_banner > img.img                                ← picList2[0]
 *     │       └ .brand_right > ul > li > a > p.pro_tit + p.pro_sub_tit + img.img(90×90)   ← picList2[1..]
 *     └ .brand_buy.life_pie
 *         ├ h4 > em > …icon-jingpintuijian + span（热销精品）
 *         ├ .acea-row.row-middle[style height:230px]
 *         │   ├ a.brand_banner > img.img + p.pro_tit + p.pro_sub_tit     ← picList3[0]
 *         │   └ .brand_right > ul > li ×2 > a > p.pro_tit + p.pro_sub_tit + img.img(90×90)  ← picList3[1..2]
 *         └ .life_pic > a.shp_a ×2 > img.img + p.shp_p.shp_pp + p.go.shp_p（GO >>）          ← picList3[3..4]
 */
