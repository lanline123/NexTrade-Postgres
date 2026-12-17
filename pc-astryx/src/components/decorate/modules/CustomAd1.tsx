'use client';

/**
 * pc-custom-ad1（原版独有）：{picList 左大图, picList2 每日推荐, picList3 热销精品}
 * 固定三列编辑版式，右下 GO >> 角标卡取 picList3[3..4]。
 */
import { navHref, picSrc, type ModuleProps } from '../shared';

export function CustomAd1({ module }: ModuleProps) {
  const left: any[] = module.picList || [];
  const rec: any[] = module.picList2 || [];
  const hot: any[] = module.picList3 || [];
  if (!left.length && !rec.length && !hot.length) return null;
  const href = (item: any) => navHref(item?.picLink) || '#';

  const rowCard = (item: any) =>
    item ? (
      <a className="pc2dec-custom1__row" href={href(item)} target="_blank" rel="noreferrer" title={item?.picTitle || ''}>
        <span>
          <p className="pro_tit">{item?.picTitle || ''}</p>
          <p className="pro_sub_tit">{item?.picDesc || ''}</p>
        </span>
        <img src={picSrc(item)} alt={item?.picTitle || ''} style={{ width: 90, height: 90, objectFit: 'cover', borderRadius: 8 }} loading="lazy" />
      </a>
    ) : null;

  return (
    <div className="pc2dec-custom1">
      <div className="pc2dec-custom1__left">
        {left[0] ? (
          <a href={href(left[0])} target="_blank" rel="noreferrer" title={left[0]?.picTitle || ''}>
            <img src={picSrc(left[0])} alt={left[0]?.picTitle || ''} style={{ background: '#eee' }} loading="lazy" />
          </a>
        ) : null}
      </div>

      <div>
        <h4>每日推荐</h4>
        <div className="pc2dec-custom1__body">
          {rec[0] ? (
            <a className="pc2dec-custom1__banner" href={href(rec[0])} target="_blank" rel="noreferrer" title={rec[0]?.picTitle || ''}>
              <img src={picSrc(rec[0])} alt={rec[0]?.picTitle || ''} loading="lazy" />
            </a>
          ) : (
            <div />
          )}
          <ul className="pc2dec-custom1__rows">
            {rec.map((item: any, index: number) => (index === 0 ? null : <li key={item?.picId ?? index}>{rowCard(item)}</li>))}
          </ul>
        </div>
      </div>

      <div>
        <h4>热销精品</h4>
        <div className="pc2dec-custom1__body" style={{ minHeight: 230 }}>
          {hot[0] ? (
            <a className="pc2dec-custom1__banner" href={href(hot[0])} target="_blank" rel="noreferrer" title={hot[0]?.picTitle || ''}>
              <img src={picSrc(hot[0])} alt={hot[0]?.picTitle || ''} loading="lazy" />
              <p className="pro_tit">{hot[0]?.picTitle || ''}</p>
              <p className="pro_sub_tit">{hot[0]?.picDesc || ''}</p>
            </a>
          ) : (
            <div />
          )}
          <ul className="pc2dec-custom1__rows">
            <li>{rowCard(hot[1])}</li>
            <li>{rowCard(hot[2])}</li>
          </ul>
        </div>
        <div className="pc2dec-custom1__life">
          {hot.slice(3, 5).map((item: any, index: number) =>
            item ? (
              <a key={item?.picId ?? index} href={href(item)} target="_blank" rel="noreferrer" title={item?.picTitle || ''}>
                <img src={picSrc(item)} alt={item?.picTitle || ''} loading="lazy" />
                <p className="shp_p">{item?.picTitle || ''}</p>
                <p className="shp_p go">
                  GO<em> &gt;&gt;</em>
                </p>
              </a>
            ) : null,
          )}
        </div>
      </div>
    </div>
  );
}
