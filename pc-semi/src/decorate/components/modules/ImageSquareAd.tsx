'use client';

import { Container, ShopTitle, navHref, px } from './shared';
import type { ModuleProps } from './shared';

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
      <div className="item-img-a">
        <img src={pic.picUrl || pic.picThumb || ''} alt={pic.picTitle || ''} loading="lazy" />
      </div>
    );
    return pic.picLink ? (
      <a className="item-content" href={navHref(pic.picLink) || '#'} target="_blank" rel="noreferrer">
        {inner}
      </a>
    ) : (
      <div className="item-content">{inner}</div>
    );
  };
  return (
    <Container module={frame} className="module-image-square-ad">
      <div style={{ padding: `${xPadding}px` }}>
        <ShopTitle title={module.title} />
        {picType === 5 ? (
          <div className="image-list" style={{ ['--img-gap' as string]: `${px(module.imgPadding)}px` }}>
            <div className="image-square-layout image-square-layout-height2">
              <div className="image-ad-item">{cell(0)}</div>
              <div className="grid-layout-2">
                <div className="image-ad-item">{cell(1)}</div>
                <div className="image-ad-item">{cell(2)}</div>
              </div>
            </div>
          </div>
        ) : picType === 7 ? (
          <div className="image-list" style={{ ['--img-gap' as string]: `${px(module.imgPadding)}px` }}>
            <div className="image-square-layout2">
              <div className="image-ad-item">{cell(0)}</div>
              <div className="grid-layout-2">
                <div className="image-ad-item">{cell(1)}</div>
                <div className="image-ad-item">{cell(2)}</div>
              </div>
            </div>
          </div>
        ) : picType === 6 ? (
          <div className="image-list" style={{ ['--img-gap' as string]: `${px(module.imgPadding)}px` }}>
            <div className="image-square-layout image-square-layout3 image-square-layout-height2">
              <div className="image-ad-item">{cell(0)}</div>
              <div className="grid-layout-2">
                <div>
                  <div className="image-ad-item">{cell(1)}</div>
                </div>
                <div className="grid-layout-3">
                  <div className="image-ad-item">{cell(2)}</div>
                  <div className="image-ad-item">{cell(3)}</div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="image-list" style={{ ['--img-gap' as string]: `${px(module.imgPadding)}px` }}>
            <div className={`image-square-layout-${picType} image-square-layout-height1`}>
              {pics.map((pic, index) => (
                <div className="image-ad-item" key={index}>
                  {cell(index)}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Container>
  );
}

/** PcImageHotarea.vue：picList[].hotarea[]（width/height/pageX|left/pageY|top/link.name）、
 * imgPadding、title、frame（TotalContainer）；热区坐标基于 500px 基准，窄容器按比例缩放由 CSS 变量完成。 */
