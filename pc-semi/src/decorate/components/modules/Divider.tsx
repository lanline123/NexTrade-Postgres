'use client';

import { Container, px } from './shared';
import type { ModuleProps } from './shared';

export function Divider({ module }: ModuleProps) {
  const lineType = Number(module.lineType) || 2;
  const lineStyle = Number(module.lineStyle) || 1;
  const rawHeight = Number(module.frame?.itemHeight);
  const itemHeight = Number.isFinite(rawHeight) ? rawHeight : 10;
  const frameModule = module.frame || {
    innerPadding: 0,
    boxPaddingTop: 0,
    boxPaddingBottom: 0,
    boxPadding: 0,
    backgroundColor: '',
    boxRadius: 0,
  };
  return (
    <Container module={frameModule} className="module-ad-con module-white_line">
      <div className="white-line-warp">
        <div className="white-line-con" style={{ height: `${itemHeight}px` }}>
          {lineType === 2 ? (
            <div className={`white-line-item line-style-${lineStyle}`}>
              <div className="item-line" />
            </div>
          ) : null}
        </div>
      </div>
    </Container>
  );
}

/** PcSpacer.vue：frame{boxPadding,boxPaddingTop,boxPaddingBottom,boxRadius}、blankHeight、backgroundColor。 */
