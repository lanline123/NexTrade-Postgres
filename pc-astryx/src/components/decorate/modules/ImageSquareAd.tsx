'use client';

/**
 * pc-image-square-ad：picList、picType（5=左大图+右上下2图 / 6=左大图+右上1下2 /
 * 7=上大图+下2图 / 1~4=2/3/4/2x2 列栅格）、imgPadding、title、frame。
 */
import { Container, ShopTitle, navHref, px, type ModuleProps } from '../shared';

export function ImageSquareAd({ module }: ModuleProps) {
  const pics: any[] = Array.isArray(module.picList) ? module.picList : [];
  if (!pics.length) return null;
  const picType = Number(module.picType ?? 5);
  const frame = module.frame || {};
  const xPadding = px(frame.leftAndRightPadding ?? frame.innerPadding ?? 0);
  const cell = (index: number) => {
    const pic = pics[index];
    if (!pic) return null;
    const inner = (
      <span className="item-img-a">
        <img src={pic.picUrl || pic.picThumb || ''} alt={pic.picTitle || ''} loading="lazy" />
      </span>
    );
    return pic.picLink ? (
      <a className="item-content" href={navHref(pic.picLink) || '#'} target="_blank" rel="noreferrer">
        {inner}
      </a>
    ) : (
      <div className="item-content">{inner}</div>
    );
  };
  const gapVar = { ['--img-gap' as string]: `${px(module.imgPadding)}px` } as Record<string, string>;
  return (
    <Container module={frame} className="pc2dec-square">
      <div style={{ padding: `${xPadding}px` }}>
        <ShopTitle title={module.title} />
        {picType === 5 || picType === 7 ? (
          <div className={`pc2dec-square__layout pc2dec-square__layout--${picType}`} style={gapVar}>
            <div>{cell(0)}</div>
            <div className="pc2dec-square__grid2">
              <div>{cell(1)}</div>
              <div>{cell(2)}</div>
            </div>
          </div>
        ) : picType === 6 ? (
          <div className="pc2dec-square__layout pc2dec-square__layout--6" style={gapVar}>
            <div>{cell(0)}</div>
            <div className="pc2dec-square__grid2">
              <div>{cell(1)}</div>
              <div className="pc2dec-square__grid3">
                <div>{cell(2)}</div>
                <div>{cell(3)}</div>
              </div>
            </div>
          </div>
        ) : (
          <div className={`pc2dec-square__cols pc2dec-square__cols--${picType}`} style={gapVar}>
            {pics.map((_, index) => (
              <div key={index}>{cell(index)}</div>
            ))}
          </div>
        )}
      </div>
    </Container>
  );
}
