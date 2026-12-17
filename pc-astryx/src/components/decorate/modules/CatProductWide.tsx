'use client';

/**
 * pc-cat-product-wide（原版独有分类楼层·宽）：{categoryId（可数组）,title,
 * productIds,linkList,picList 左层叠轮播,picList2 中促销卡（前 6）,color,
 * color2,enTitle,childCategoryList（前 8）}。右侧热门商品前 5，
 * 取数 catProductWideConfig（productIds 优先，否则分类拉 8）。
 */
import { useEffect, useRef, useState } from 'react';
import { catProductWideConfig } from '../contract';
import { FormatPrice, picSrc, urlFormat, useDecorateProductList, type ModuleProps } from '../shared';

function SpecialSwiper({ slides, activeColor }: { slides: any[]; activeColor?: string }) {
  const list = Array.isArray(slides) ? slides : [];
  const [current, setCurrent] = useState(0);
  const timer = useRef<number | undefined>(undefined);
  const stop = () => {
    if (timer.current !== undefined) {
      window.clearInterval(timer.current);
      timer.current = undefined;
    }
  };
  const start = () => {
    stop();
    if (list.length > 1) {
      timer.current = window.setInterval(() => setCurrent((prev) => (prev + 1 + list.length) % list.length), 3000);
    }
  };
  useEffect(() => {
    setCurrent(0);
    start();
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length]);

  const slideStyle = (index: number): React.CSSProperties => {
    if (index === current) return { width: 195, opacity: 1, zIndex: 100 };
    if (index === current - 1 || (current === 0 && index === list.length - 1)) return { width: 155, opacity: 0.5, zIndex: 80, marginTop: -18 };
    if (index === current + 1 || (current === list.length - 1 && index === 0)) return { width: 175, opacity: 0.8, zIndex: 90, marginTop: -10 };
    return { width: 195, opacity: 0, zIndex: 0 };
  };

  if (!list.length) return null;
  return (
    <div onMouseOver={stop} onMouseOut={start}>
      <div className="pc2dec-special-swiper">
        {list.map((slide: any, index: number) => (
          <div className="pc2dec-special-swiper__slide" key={index} style={slideStyle(index)}>
            <a title="" href={urlFormat(slide?.picLink) || '#'} target="_blank" rel="noreferrer">
              <p className="caption" style={activeColor ? { color: '#fff' } : undefined}>
                {slide?.picTitle}
              </p>
              <p className="sub_tit">{slide?.picDesc || ''}</p>
              <img src={picSrc(slide)} alt={slide?.picTitle || ''} height={130} width={130} />
            </a>
          </div>
        ))}
      </div>
      <div className="pc2dec-special-swiper__nav">
        <span className="prev_btn" onClick={() => list.length && setCurrent((prev) => (prev - 1 + list.length) % list.length)}>
          &lt;
        </span>
        <span>
          {current + 1} / <em>{list.length}</em>
        </span>
        <span className="next_btn" onClick={() => list.length && setCurrent((prev) => (prev + 1 + list.length) % list.length)}>
          &gt;
        </span>
      </div>
    </div>
  );
}

export function CatProductWide({ module, initialData }: ModuleProps) {
  const titleRaw = module.title;
  const titleText =
    typeof titleRaw === 'string' ? titleRaw : Number(titleRaw?.showTitle ?? 1) === 0 ? '' : titleRaw?.titleText || titleRaw?.title || '';
  const categoryId = Array.isArray(module.categoryId) ? module.categoryId[0] : module.categoryId;
  const color = typeof module.color === 'string' ? module.color : '';
  const color2 = typeof module.color2 === 'string' ? module.color2 : '';
  const enTitle = typeof module.enTitle === 'string' ? module.enTitle : '';
  const picList: any[] = module.banner?.picList || (Array.isArray(module.picList) ? module.picList : []);
  const picList2: any[] = Array.isArray(module.picList2) ? module.picList2 : [];
  const linkList: any[] = Array.isArray(module.linkList) ? module.linkList : [];
  const childCategoryList: any[] = Array.isArray(module.childCategoryList) ? module.childCategoryList : [];
  const { products } = useDecorateProductList(catProductWideConfig(module), 5, module.shopId, initialData);
  const list: any[] = products.length > 5 ? products.slice(0, 5) : products;
  const textColorStyle = color ? { color } : undefined;

  return (
    <div className="pc2dec-floor-wide">
      <div className="pc2dec-floor-wide__left" style={{ background: `linear-gradient(30deg, ${color} 0%, ${color2} 100%)` }}>
        <h4>
          <a title={titleText} href={urlFormat({ path: 'list', seoLink: module.seoLink, id: categoryId })} target="_blank" rel="noreferrer">
            {titleText} <span style={{ fontSize: 10 }}>›</span>
          </a>
        </h4>
        <p className="pc2dec-floor-wide__en">{enTitle}</p>
        <SpecialSwiper slides={picList} activeColor={color} />
        <div className="pc2dec-floor-wide__comment">
          <ul>
            {linkList.map((item: any, index: number) => (
              <li key={index} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                <a target="_blank" rel="noreferrer" title={item?.linkTitle || ''} href={urlFormat(item?.link) || '#'}>
                  {item?.linkTitle || ''}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="pc2dec-floor-wide__center">
        <ul className="pc2dec-floor-wide__keywords">
          {childCategoryList.map((item: any, index: number) => (
            <li key={index}>
              {index < 8 ? (
                <>
                  {index !== 0 ? '|' : ''}
                  <a title={item?.categoryName} href={urlFormat({ path: 'list', seoLink: item?.seoLink, id: item?.categoryId })} target="_blank" rel="noreferrer">
                    {item?.categoryName}
                  </a>
                </>
              ) : null}
            </li>
          ))}
        </ul>
        <div className="pc2dec-floor-wide__goods">
          {picList2.map((item: any, index: number) => (
            <div className="pc2dec-pro-wrap" key={index}>
              {index < 6 ? (
                <a title={item?.picTitle} target="_blank" rel="noreferrer" href={urlFormat(item?.picLink) || '#'}>
                  <p className="pro_tit">{item?.picTitle}</p>
                  <p className="pro_sub_tit" style={textColorStyle}>
                    {item?.picDesc || ''}
                  </p>
                  <img loading="lazy" src={picSrc(item)} alt={item?.productName || ''} />
                </a>
              ) : null}
            </div>
          ))}
        </div>
      </div>
      <div className="pc2dec-floor-wide__hot">
        <p className="pc2dec-floor-wide__hot-tit">热门商品</p>
        <ul className="pc2dec-floor-wide__rank">
          {list.map((item: any) => (
            <li key={item.productId}>
              <a title={item.productName} target="_blank" rel="noreferrer" href={urlFormat({ path: 'product', seoLink: item.seoLink, sn: item.productSn })}>
                <img loading="lazy" alt={item.productName} src={picSrc(item)} height={60} width={60} />
                <span>
                  <span className="pro_name">
                    {item.saleMode || item.productSaleMode ? <span style={{ color: '#e1251b' }}>预售|</span> : null}
                    {item.productName}
                  </span>
                  <br />
                  <FormatPrice value={item.productPrice} />
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
