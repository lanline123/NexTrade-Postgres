'use client';

import { px } from './shared';
import type { ModuleProps } from './shared';

export function Spacer({ module }: ModuleProps) {
  const frame = module.frame || {};
  const height = module.blankHeight ?? 30;
  return (
    <div
      className="pc-spacer module-ad-con module-white_blank"
      style={{
        paddingLeft: px(frame.boxPadding),
        paddingRight: px(frame.boxPadding),
        paddingTop: px(frame.boxPaddingTop),
        paddingBottom: px(frame.boxPaddingBottom),
        boxSizing: 'border-box',
        width: '100%',
      }}
    >
      <div
        className="pc-spacer__content"
        style={{
          width: '100%',
          height: `${height}px`,
          minHeight: '10px',
          backgroundColor: module.backgroundColor || 'transparent',
          borderRadius: `${px(frame.boxRadius)}px`,
          boxSizing: 'border-box',
        }}
      />
    </div>
  );
}

/** PcBanner2.vue：picList、number(1~3 每屏张数，默认 1)、slideGap（默认 12）、
 * frame{boxPadding,boxPaddingTop,boxPaddingBottom,boxRadius,backgroundColor,leftAndRightPadding}。 */
