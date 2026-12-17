'use client';

/**
 * pc-cat-product-normal（原版独有分类楼层·窄）：{categoryId,seoLink,title,
 * color,color2,picList 左轮播（fade 5s）,picList2 右促销卡（前 4）,
 * childCategoryList 关键词（前 6）}。原版不渲染商品列表。
 */
import { picSrc, urlFormat, useCarousel, type ModuleProps } from '../shared';

export function CatProductNormal({ module }: ModuleProps) {
  const titleRaw = module.title;
  const titleText =
    typeof titleRaw === 'string' ? titleRaw : Number(titleRaw?.showTitle ?? 1) === 0 ? '' : titleRaw?.titleText || titleRaw?.title || '';
  const color = typeof module.color === 'string' ? module.color : '';
  const color2 = typeof module.color2 === 'string' ? module.color2 : '';
  const picList: any[] = Array.isArray(module.picList) ? module.picList : Array.isArray(module.banner?.picList) ? module.banner.picList : [];
  const picList2: any[] = Array.isArray(module.picList2) ? module.picList2 : [];
  const childCategoryList: any[] = Array.isArray(module.childCategoryList) ? module.childCategoryList : [];
  const { index, setIndex, setPaused } = useCarousel(picList.length, 5000);
  const textColorStyle = color ? { color } : undefined;

  return (
    <div className="pc2dec-floor">
      <div className="pc2dec-floor__tit" style={{ background: `linear-gradient(30deg, ${color} 0%, ${color2} 100%)` }}>
        <h4>
          <a title={titleText} href={urlFormat({ path: 'list', seoLink: module.seoLink, id: module.categoryId })} target="_blank" rel="noreferrer">
            {titleText}
          </a>{' '}
          <span style={{ fontSize: 10 }}>›</span>
        </h4>
        <ul className="pc2dec-floor__keywords">
          {childCategoryList.slice(0, 6).map((item: any, index2: number) => (
            <li key={index2}>
              <a href={urlFormat({ path: 'list', seoLink: item?.seoLink, id: item?.categoryId })} title={item?.categoryName} target="_blank" rel="noreferrer">
                {item?.categoryName}
              </a>
              {' | '}
            </li>
          ))}
        </ul>
      </div>
      <div className="pc2dec-floor__body">
        {picList.length ? (
          <div className="pc2dec-floor__slider" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
            {picList.map((item: any, index2: number) => (
              <div
                className="pc2dec-floor__slide"
                key={index2}
                style={{ opacity: index2 === index ? 1 : 0, pointerEvents: index2 === index ? 'auto' : 'none' }}
              >
                <a title={item?.picTitle} href={urlFormat(item?.picLink) || '#'} target="_blank" rel="noreferrer">
                  <p className="caption" style={textColorStyle}>
                    {item?.picTitle}
                  </p>
                  <p className="sub_tit">{item?.picDesc || ''}</p>
                  <img alt={item?.picTitle} src={picSrc(item)} loading="lazy" />
                </a>
              </div>
            ))}
            <div className="pc2dec-floor__dots">
              {picList.map((_: any, index2: number) => (
                <span
                  key={index2}
                  style={color ? { backgroundColor: color, opacity: index2 === index ? 1 : 0.4 } : undefined}
                  onClick={() => setIndex(index2)}
                />
              ))}
            </div>
          </div>
        ) : (
          <div />
        )}
        <div className="pc2dec-pro-grid">
          {picList2.map((item: any, index2: number) => (
            <div className="pc2dec-pro-wrap" key={index2}>
              {index2 < 4 ? (
                <a title={item?.picTitle} href={urlFormat(item?.picLink) || '#'} target="_blank" rel="noreferrer">
                  <p className="pro_tit">{item?.picTitle}</p>
                  <p className="pro_sub_tit" style={textColorStyle}>
                    {item?.picDesc || ''}
                  </p>
                  <img alt={item?.picTitle} src={picSrc(item)} loading="lazy" />
                </a>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
