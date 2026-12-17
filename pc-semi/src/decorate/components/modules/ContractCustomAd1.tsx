'use client';

import { useTranslation } from 'react-i18next';
import { navHref, picSrc } from './shared';
import type { ModuleProps } from './shared';

/**
 * pc-custom-ad1（原版独有，旧 pcCustomAd1 迁新链）：{picList, picList2, picList3}
 * 固定三列编辑版式：左大图 + 中「每日推荐」 + 右「热销精品」（含 GO >> 角标）。
 */
export function ContractCustomAd1({ module }: ModuleProps) {
  const { t } = useTranslation();
  const left: any[] = module.picList || [];
  const rec: any[] = module.picList2 || [];
  const hot: any[] = module.picList3 || [];
  if (!left.length && !rec.length && !hot.length) return null;
  const href = (item: any) => navHref(item?.picLink) || '#';

  /** 右侧「行卡」：pro_tit + pro_sub_tit + 90×90 图（旧版三处逐字复用）。 */
  const rowCard = (item: any) =>
    item ? (
      <a href={href(item)} target="_blank" rel="noreferrer" title={item?.picTitle || ''}>
        <p className="pro_tit">{item?.picTitle || ''}</p>
        <p className="pro_sub_tit">{t(item?.picDesc || '')}</p>
        <img
          className="img"
          src={picSrc(item)}
          alt={item?.picTitle || ''}
          style={{ width: 90, height: 90 }}
          loading="lazy"
        />
      </a>
    ) : null;

  return (
    <div className="mod_on_new">
      <div className="left_banner">
        {left[0] ? (
          <a href={href(left[0])} target="_blank" rel="noreferrer" title={left[0]?.picTitle || ''}>
            <img
              className="img"
              src={picSrc(left[0])}
              alt={left[0]?.picTitle || ''}
              style={{ background: '#eee' }}
              loading="lazy"
            />
          </a>
        ) : null}
      </div>

      <div className="brand_buy mr10">
        <h4>
          <em>
            <u className="left_triangle" />
            <u className="right_triangle" />
            <i className="iconfont-pc icon-jingpin" />
            <span>{t('每日推荐')}</span>
          </em>
        </h4>
        <div className="acea-row row-middle">
          {rec[0] ? (
            <a className="brand_banner" href={href(rec[0])} target="_blank" rel="noreferrer" title={rec[0]?.picTitle || ''}>
              <img className="img" src={picSrc(rec[0])} alt={rec[0]?.picTitle || ''} loading="lazy" />
            </a>
          ) : null}
          <div className="brand_right">
            <ul>
              {rec.map((item: any, index: number) =>
                index === 0 ? null : <li key={item?.picId ?? index}>{rowCard(item)}</li>,
              )}
            </ul>
          </div>
        </div>
      </div>

      <div className="brand_buy life_pie">
        <h4>
          <em>
            <u className="left_triangle" />
            <u className="right_triangle" />
            <i className="iconfont-pc icon-jingpintuijian" />
            <span>{t('热销精品')}</span>
          </em>
        </h4>
        <div className="acea-row row-middle" style={{ height: 230 }}>
          {hot[0] ? (
            <a className="brand_banner" href={href(hot[0])} target="_blank" rel="noreferrer" title={hot[0]?.picTitle || ''}>
              <img className="img" src={picSrc(hot[0])} alt={hot[0]?.picTitle || ''} loading="lazy" />
              <p className="pro_tit">{hot[0]?.picTitle || ''}</p>
              <p className="pro_sub_tit">{t(hot[0]?.picDesc || '')}</p>
            </a>
          ) : null}
          <div className="brand_right">
            <ul>
              <li>{rowCard(hot[1])}</li>
              <li>{rowCard(hot[2])}</li>
            </ul>
          </div>
        </div>
        <div className="life_pic">
          {hot.slice(3, 5).map((item: any, index: number) =>
            item ? (
              <a
                key={item?.picId ?? index}
                className="shp_a"
                href={href(item)}
                target="_blank"
                rel="noreferrer"
                title={item?.picTitle || ''}
              >
                <img className="img" src={picSrc(item)} alt={item?.picTitle || ''} loading="lazy" />
                <p className="shp_p shp_pp">{item?.picTitle || ''}</p>
                <p className="go shp_p">
                  GO<em className="index_iconfont"> &gt;&gt;</em>
                </p>
              </a>
            ) : null,
          )}
        </div>
      </div>
    </div>
  );
}

