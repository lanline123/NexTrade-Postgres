'use client';

/**
 * pc-category-nav：热门分类（category/category/hot，服务端注水优先）、
 * displayNum/rowNum（1~10，默认 6）、title（showTitle/titleName 归一）、
 * backgroundColor（内容层）、frame{边距/圆角/背景/boxHeight 默认 328}。
 * 超一屏时无缝循环滚动 + 5s 自动翻页 + 拖拽 + 箭头。
 */
import { useEffect, useState } from 'react';
import { DecModuleTitle, SwiperNav, px, useLoopScroller, type ModuleProps } from '../shared';

export function CategoryNav({ module, initialData }: ModuleProps) {
  const [categories, setCategories] = useState<any[]>(() => (Array.isArray(initialData) ? initialData : []));
  const frame = module.frame || {};
  const radius = px(frame.boxRadius);
  const displayNum = Math.min(10, Math.max(1, px(module.displayNum ?? module.rowNum, 6)));
  const canScroll = categories.length > displayNum;
  const canLoop = canScroll;
  const scroller = useLoopScroller({ count: categories.length, displayNum, canLoop, autoPlay: canLoop });

  useEffect(() => {
    if (Array.isArray(initialData)) return undefined;
    let cancelled = false;
    fetch('/api/category/category/hot')
      .then((response) => response.json())
      .then((json) => {
        if (cancelled) return;
        const list = json?.data?.records || json?.data || json?.records || [];
        setCategories(Array.isArray(list) ? list : []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const renderItems = canLoop
    ? [
        ...categories.slice(-displayNum).map((item, index) => ({ item, key: `left-${index}` })),
        ...categories.map((item, index) => ({ item, key: `real-${index}` })),
        ...categories.slice(0, displayNum).map((item, index) => ({ item, key: `right-${index}` })),
      ]
    : categories.map((item, index) => ({ item, key: `real-${index}` }));

  return (
    <div
      style={{
        backgroundColor: frame.backgroundColor || 'transparent',
        borderRadius: `${radius}px`,
        overflow: radius ? 'hidden' : undefined,
        paddingLeft: px(frame.boxPadding),
        paddingRight: px(frame.boxPadding),
        paddingTop: px(frame.boxPaddingTop),
        paddingBottom: px(frame.boxPaddingBottom),
      }}
    >
      {categories.length ? (
        <div style={{ backgroundColor: module.backgroundColor || undefined, height: px(frame.boxHeight) > 0 ? px(frame.boxHeight) : 328, borderRadius: 12 }}>
          <DecModuleTitle title={module.title || {}} fallbackText="热门分类" />
          <div className="pc2dec-catnav__wrap">
            <SwiperNav visible={canScroll} onPrev={() => scroller.stepPage(-1)} onNext={() => scroller.stepPage(1)} />
            <div className="pc2dec-catnav__list" ref={scroller.ref} {...scroller.handlers}>
              {renderItems.map(({ item, key }) => (
                <div className="pc2dec-catnav__item" key={key} style={{ flex: `0 0 calc(100% / ${displayNum})`, maxWidth: `calc(100% / ${displayNum})` }}>
                  <a href={item.seoLink || `/category/${item.categoryId ?? ''}`} target="_blank" rel="noreferrer" title={item.categoryName || ''}>
                    <div className="pc2dec-catnav__image">
                      {item.categoryPic ? (
                        <img
                          src={item.categoryPic}
                          alt={item.categoryName || ''}
                          loading="lazy"
                          draggable={false}
                          onError={(event) => {
                            event.currentTarget.style.visibility = 'hidden';
                          }}
                        />
                      ) : null}
                    </div>
                    <div className="pc2dec-catnav__name">{item.categoryName}</div>
                  </a>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
