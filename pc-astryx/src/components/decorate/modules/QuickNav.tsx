'use client';

/** pc-home-quick-nav：items[] + style{containerAlign,itemGap,singleLine,fontSize,textColor,hoverColor,fontWeight,lineHeight,iconSize,iconGap} + frame。 */
import { navHref, picSrc, px, themeAwareColor, type ModuleProps } from '../shared';

export function QuickNav({ module }: ModuleProps) {
  const items: any[] = Array.isArray(module.items) ? module.items : [];
  if (!items.length) return null;
  const frame = module.frame || {};
  const style = module.style || {};
  const align = Number(style.containerAlign ?? 1);
  const cssVars: Record<string, any> = {
    '--dec-box-padding': `${px(frame.boxPadding)}px`,
    '--dec-box-padding-top': `${px(frame.boxPaddingTop)}px`,
    '--dec-box-padding-bottom': `${px(frame.boxPaddingBottom)}px`,
    '--dec-box-radius': `${px(frame.boxRadius)}px`,
    '--dec-bg-color': frame.backgroundColor ?? 'transparent',
    '--dec-font-size': `${px(style.fontSize, 14)}px`,
    '--dec-text-color': style.textColor ?? '#333333',
    '--dec-hover-color': themeAwareColor(style.hoverColor, 'var(--pc2-brand)'),
    '--dec-container-justify': align === 2 ? 'center' : align === 3 ? 'flex-end' : 'flex-start',
    '--dec-item-gap': `${px(style.itemGap, 16)}px`,
    '--dec-single-line': Number(style.singleLine ?? 0) === 1 ? 'nowrap' : 'wrap',
    '--dec-font-weight': style.fontWeight ?? 400,
    '--dec-line-height': `${px(style.lineHeight, 36)}px`,
    '--dec-icon-size': `${px(style.iconSize, 18)}px`,
    '--dec-icon-gap': `${px(style.iconGap, 6)}px`,
  };
  return (
    <div className="pc2dec-quick-nav" style={cssVars}>
      <div className="pc2dec-quick-nav__row">
        {items.map((item, index) => (
          <a key={item.picId ?? index} className="pc2dec-quick-nav__item" href={navHref(item.picLink) || '#'} target="_blank" rel="noreferrer" title={item.picTitle ?? ''}>
            {picSrc(item) ? <img className="pc2dec-quick-nav__icon" src={picSrc(item)} alt="" loading="lazy" decoding="async" /> : null}
            {item.picTitle ? <span>{item.picTitle}</span> : null}
          </a>
        ))}
      </div>
    </div>
  );
}
