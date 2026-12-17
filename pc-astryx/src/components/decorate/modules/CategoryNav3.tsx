'use client';

/**
 * pc-category-nav3：picList、titleText/showMore/showMoreText/moreLink（标题归一）、
 * backgroundColor、imageBackgroundColor、frame{边距/圆角/boxHeight 默认 352}。
 * 每屏固定 6 张，≥12 张无缝循环，5s 自动翻屏 + 拖拽 + 箭头。
 */
import { DecModuleTitle, SwiperNav, navHref, px, useLoopScroller, type ModuleProps } from '../shared';

const DISPLAY_NUM = 6;

export function CategoryNav3({ module }: ModuleProps) {
  const pics: any[] = Array.isArray(module.picList) ? module.picList : [];
  const frame = module.frame || {};
  const radius = px(frame.boxRadius);
  const canScroll = pics.length > DISPLAY_NUM;
  const canLoop = pics.length >= DISPLAY_NUM * 2;
  const scroller = useLoopScroller({ count: pics.length, displayNum: DISPLAY_NUM, canLoop, autoPlay: canScroll });
  const style: Record<string, any> = {
    '--dec-box-padding': `${px(frame.boxPadding)}px`,
    '--dec-box-padding-top': `${px(frame.boxPaddingTop)}px`,
    '--dec-box-padding-bottom': `${px(frame.boxPaddingBottom)}px`,
    '--dec-box-radius': `${radius}px`,
    '--dec-bg-color': module.backgroundColor || frame.backgroundColor || 'rgba(0, 0, 0, 0.02)',
    '--dec-box-height': `${px(frame.boxHeight) > 0 ? px(frame.boxHeight) : 352}px`,
    borderRadius: `${radius}px`,
    overflow: radius ? 'hidden' : undefined,
  };
  const renderItems = canLoop
    ? [
        ...pics.slice(-DISPLAY_NUM).map((pic, index) => ({ pic, key: `left-${index}` })),
        ...pics.map((pic, index) => ({ pic, key: `real-${index}` })),
        ...pics.slice(0, DISPLAY_NUM).map((pic, index) => ({ pic, key: `right-${index}` })),
      ]
    : pics.map((pic, index) => ({ pic, key: `real-${index}` }));

  return (
    <div className="pc2dec-catnav3" style={style}>
      <DecModuleTitle title={module.title || {}} fallbackText="热门推荐" />
      {pics.length ? (
        <div className="pc2dec-catnav3__list" ref={scroller.ref} {...scroller.handlers}>
          {renderItems.map(({ pic, key }) => (
            <div className="pc2dec-catnav3__item" key={key}>
              <a href={navHref(pic.picLink) || '#'} target="_blank" rel="noreferrer" title={pic.picTitle}>
                <div className="pc2dec-catnav3__image" style={{ backgroundColor: pic.imageBackgroundColor || module.imageBackgroundColor || undefined }}>
                  <img src={pic.picUrl || pic.picThumb || ''} alt={pic.picTitle || ''} loading="lazy" draggable={false} />
                </div>
                <div className="pc2dec-catnav3__name">{pic.picTitle}</div>
                {pic.picDesc ? <div className="pc2dec-catnav3__desc">{pic.picDesc}</div> : null}
              </a>
            </div>
          ))}
        </div>
      ) : null}
      <SwiperNav visible={canScroll} onPrev={() => scroller.stepPage(-1)} onNext={() => scroller.stepPage(1)} />
    </div>
  );
}
