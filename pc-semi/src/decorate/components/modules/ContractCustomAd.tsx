'use client';

import { useTranslation } from 'react-i18next';
import { navHref, picSrc } from './shared';
import type { ModuleProps } from './shared';

/**
 * pc-custom-ad2（原版独有，旧 pcCustomAd2 迁新链）：
 * {linkList, picList, picList2, picList3} —— 链接行 + 三组图固定版式，
 * picList2[0..4] / picList3 按下标逐格取图。
 */
export function ContractCustomAd({ module }: ModuleProps) {
  const { t } = useTranslation();
  // linkList（{link:{link,title}|string, linkTitle}）→ {link, text} 链接行
  const links: Array<{ link: string; text: string }> = (Array.isArray(module.linkList) ? module.linkList : [])
    .map((item: any) => ({
      link: typeof item?.link === 'string' ? item.link : String(item?.link?.link || item?.link?.data || ''),
      text: String(item?.linkTitle || item?.link?.title || item?.title || ''),
    }))
    .filter((item) => item.text || item.link);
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

