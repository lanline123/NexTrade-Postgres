'use client';

import { Container, px } from './shared';
import type { ModuleProps } from './shared';

export function Notice({ module }: ModuleProps) {
  const frame = module.frame || {};
  const containerModule = {
    boxPadding: frame.boxPadding ?? module.boxPadding ?? 10,
    boxPaddingTop: frame.boxPaddingTop ?? module.boxPaddingTop ?? 5,
    boxPaddingBottom: frame.boxPaddingBottom ?? module.boxPaddingBottom ?? 5,
    boxRadius: frame.boxRadius ?? module.boxRadius ?? 0,
    backgroundColor: frame.backgroundColor || module.backgroundColor || '#ffffff',
    innerPadding: frame.innerPadding ?? module.innerPadding ?? 0,
  };
  const itemStyle: Record<string, any> = {
    backgroundColor: frame.itemBackgroundColor ?? '#f3f7ff',
    borderRadius: `${px(frame.itemRadius, 4)}px`,
    height: `${px(frame.itemHeight, 35)}px`,
    color: frame.textColor ?? '#555555',
    boxSizing: 'content-box',
  };
  return (
    <Container module={containerModule} className="module-ad-con module-notice">
      <div className="notice-ad-warp">
        <div className="notice-con">
          <div className="notice-item">
            <div className="item-content">
              <div className="item-notice-con" style={itemStyle}>
                {module.icoPic?.picUrl ? (
                  <div className="item-notice-ico" style={{ width: `${px(frame.iconSize, 16)}px`, height: `${px(frame.iconSize, 16)}px` }}><img className="item-img" src={module.icoPic.picUrl} alt="" style={{ opacity: 1 }} loading="lazy" decoding="async" /></div>
                ) : null}
                <div className="item-notice-list">
                  <div className="item-notice-input" style={{ color: frame.textColor ?? '#555555', fontSize: `${px(frame.fontSize, 14)}px` }}>{module.text || ''}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Container>
  );
}

/** PcDivider.vue：lineType(2 显示线)、lineStyle(1..)、frame.itemHeight（默认 10）。 */
