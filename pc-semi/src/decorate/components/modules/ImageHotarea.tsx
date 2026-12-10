'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Container, DecModuleTitle, ShopTitle, openLink, parseCssText, px } from './shared';
import type { ModuleProps } from './shared';

export function ImageHotarea({ module }: ModuleProps) {
    const { t } = useTranslation();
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
          const element = entry.target as HTMLDivElement;
          const picIndex = Number(element.dataset.picIndex);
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
  const scaleOf = (picIndex: number) => {
    const width = widths[picIndex] || 0;
    return width > 0 ? width / HOTAREA_ORIGINAL_WIDTH : 0;
  };
  const hotareaStyle = (sub: any, picIndex: number): Record<string, string> => {
    const scale = scaleOf(picIndex);
    if (!scale) return parseCssText(sub?.position);
    const w = Number(sub?.width) || 0;
    const h = Number(sub?.height) || 0;
    const left = Number(sub?.left ?? sub?.pageX) || 0;
    const top = Number(sub?.top ?? sub?.pageY) || 0;
    return {
      width: `${scale * w}px`,
      height: `${scale * h}px`,
      left: `${scale * left}px`,
      top: `${scale * top}px`,
    };
  };

  return (
    <Container module={frame}>
      {/* 更多链接文案由 ShopTitle 内部读 title.moreLink.title，原先的 rightText 传参是同一值的重复（无效参数） */}
      <ShopTitle title={module.title} />
      <div className="image-hotarea-warp" style={{ padding: innerPad ? `${innerPad}px` : undefined }}>
        <div className="image-ad-con">
          {pics.map((item, picIndex) => (
            <div className="image-ad-item" key={item.picId ?? picIndex}>
              <div className="item-content" style={{ padding: `${px(module.imgPadding)}px` }}>
                <div
                  className="item-content-hotatrea"
                  data-pic-index={picIndex}
                  ref={(element) => {
                    wrapRefs.current[picIndex] = element;
                  }}
                >
                  <div className="item-img-a">
                    <img className="item-img" src={item.picUrl || ''} alt="" loading="lazy" />
                  </div>
                  {(Array.isArray(item.hotarea) ? item.hotarea : []).map((sub: any, index: number) => (
                    <div
                      className="image-hotarea-link"
                      key={index}
                      style={hotareaStyle(sub, picIndex)}
                      onClick={() => openLink(sub.link)}
                    >
                      <span className="area_box_con_text">{sub.link?.name}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Container>
  );
}

/** PcTitleAd.vue：title 为共享标题契约、frame{leftAndRightPadding,backgroundColor,boxRadius}。
 * 标题本体走通用 DecModuleTitle（与其它模块同一套标题样式：样式/对齐/描述及排版/
 * 图标/背景/圆角/四边距/更多链接），此前是自维护的 .title-ad-* 渲染（不读标题
 * 四边距与 descLayout、字号默认值与通用口径不一致）。本函数只保留 frame 容器
 * 与无文案时的空态；老数据缺 showTitle 时按显示处理（该模块本体就是标题）。 */
