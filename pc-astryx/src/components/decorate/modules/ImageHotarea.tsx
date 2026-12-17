'use client';

/**
 * pc-image-hotarea：picList[].hotarea[]（width/height/pageX|left/pageY|top/link.name）、
 * imgPadding、title、frame；热区坐标基于 500px 基准按容器宽缩放。
 */
import { useEffect, useRef, useState } from 'react';
import { Container, ShopTitle, openLink, parseCssText, px, type ModuleProps } from '../shared';

export function ImageHotarea({ module }: ModuleProps) {
  const pics: any[] = Array.isArray(module.picList) ? module.picList : [];
  const frame = module.frame || {};
  const innerPad = px(frame.leftAndRightPadding ?? frame.innerPadding);
  const wrapRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const [widths, setWidths] = useState<Record<number, number>>({});

  useEffect(() => {
    const elements = Object.values(wrapRefs.current).filter((el): el is HTMLDivElement => Boolean(el));
    if (!elements.length || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver((entries) => {
      setWidths((current) => {
        const next = { ...current };
        entries.forEach((entry) => {
          const picIndex = Number((entry.target as HTMLDivElement).dataset.picIndex);
          if (Number.isFinite(picIndex)) next[picIndex] = entry.contentRect.width;
        });
        return next;
      });
    });
    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [pics.length]);

  if (!pics.length) return null;
  const HOTAREA_ORIGINAL_WIDTH = 500;
  const hotareaStyle = (sub: any, picIndex: number): Record<string, string> => {
    const width = widths[picIndex] || 0;
    const scale = width > 0 ? width / HOTAREA_ORIGINAL_WIDTH : 0;
    if (!scale) return parseCssText(sub?.position);
    return {
      width: `${scale * (Number(sub?.width) || 0)}px`,
      height: `${scale * (Number(sub?.height) || 0)}px`,
      left: `${scale * (Number(sub?.left ?? sub?.pageX) || 0)}px`,
      top: `${scale * (Number(sub?.top ?? sub?.pageY) || 0)}px`,
    };
  };

  return (
    <Container module={frame} className="pc2dec-hotarea">
      <ShopTitle title={module.title} />
      <div style={{ padding: innerPad ? `${innerPad}px` : undefined }}>
        {pics.map((item, picIndex) => (
          <div key={item.picId ?? picIndex} style={{ padding: `${px(module.imgPadding)}px` }}>
            <div
              className="pc2dec-hotarea__item"
              data-pic-index={picIndex}
              ref={(element) => {
                wrapRefs.current[picIndex] = element;
              }}
            >
              <img className="pc2dec-hotarea__img" src={item.picUrl || ''} alt="" loading="lazy" />
              {(Array.isArray(item.hotarea) ? item.hotarea : []).map((sub: any, index: number) => (
                <div className="pc2dec-hotarea__link" key={index} style={hotareaStyle(sub, picIndex)} onClick={() => openLink(sub.link)}>
                  <span>{sub.link?.name}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Container>
  );
}
