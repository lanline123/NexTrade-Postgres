'use client';

/**
 * pc-custom-ad2（原版独有）：{linkList 链接行（前 6）, picList 主图,
 * picList2[0..4] 中区五格, picList3 右侧分类格} 固定版式。
 */
import { navHref, picSrc, type ModuleProps } from '../shared';

export function CustomAd2({ module }: ModuleProps) {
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

  const proLink = (pic: any) =>
    pic ? (
      <a href={navHref(pic.picLink) || '#'} target="_blank" rel="noreferrer" title={pic.picTitle || ''}>
        <p className="pro_tit">{pic.picTitle || ''}</p>
        <p className="pro_sub_tit">{pic.picDesc || ''}</p>
        <img className="img" src={picSrc(pic)} alt={pic.picTitle || ''} loading="lazy" />
      </a>
    ) : null;

  return (
    <div className="pc2dec-custom2">
      <div className="pc2dec-custom2__main" style={{ background: 'linear-gradient(#b96131 0%, #6a452b 100%)' }}>
        <div className="pc2dec-custom2__left">
          {mainPicture ? (
            <a href={navHref(mainPicture.picLink) || '#'} target="_blank" rel="noreferrer" title={mainPicture.picTitle || ''}>
              <img src={picSrc(mainPicture)} alt={mainPicture.picTitle || ''} loading="lazy" />
            </a>
          ) : null}
          <ul className="pc2dec-custom2__links">
            {links.map((item, index) => (
              <li key={index}>
                {index < 6 ? (
                  <a href={navHref(item.link) || '#'} target="_blank" rel="noreferrer" title={item.text || ''}>
                    {item.text || ''}
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
        <div className="pc2dec-custom2__center">
          <div className="pc2dec-custom2__col">
            <div className="global_shoppe">{proLink(second[0])}</div>
            <div className="pro_shoppe">{proLink(second[1])}</div>
            <div className="pro_shoppe">{proLink(second[2])}</div>
          </div>
          <div className="pc2dec-custom2__col">
            <div className="pro_shoppe">{proLink(second[3])}</div>
            <div className="pro_shoppe">{proLink(second[4])}</div>
          </div>
        </div>
      </div>
      <ul className="pc2dec-custom2__cats">
        {third.map((pic: any, index: number) => (
          <li key={pic.picId ?? index}>
            <a href={navHref(pic.picLink) || '#'} target="_blank" rel="noreferrer" title={pic.picTitle || ''}>
              <p className="pro_tit" style={{ margin: 0, fontSize: 14 }}>
                {pic.picTitle || ''}
              </p>
              <p className="pro_sub_tit" style={{ margin: '4px 0 8px', fontSize: 12, color: '#999' }}>
                {pic.picDesc || ''}
              </p>
              <img src={picSrc(pic)} alt={pic.picTitle || ''} loading="lazy" style={{ width: '100%', borderRadius: 8, display: 'block' }} />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
