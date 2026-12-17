'use client';

/** pc-notice：frame{itemBackgroundColor/itemRadius/itemHeight/textColor/iconSize/fontSize} + icoPic + text；frame 默认 10/5/5/0/#fff。 */
import { Container, px, type ModuleProps } from '../shared';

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
  return (
    <Container module={containerModule} className="pc2dec-notice">
      <div
        className="pc2dec-notice__item"
        style={{
          backgroundColor: frame.itemBackgroundColor ?? '#f3f7ff',
          borderRadius: `${px(frame.itemRadius, 4)}px`,
          height: `${px(frame.itemHeight, 35)}px`,
          color: frame.textColor ?? '#555555',
        }}
      >
        {module.icoPic?.picUrl ? (
          <span className="pc2dec-notice__ico" style={{ width: `${px(frame.iconSize, 16)}px`, height: `${px(frame.iconSize, 16)}px` }}>
            <img src={module.icoPic.picUrl} alt="" loading="lazy" decoding="async" />
          </span>
        ) : null}
        <span style={{ color: frame.textColor ?? '#555555', fontSize: `${px(frame.fontSize, 14)}px` }}>{module.text || ''}</span>
      </div>
    </Container>
  );
}
