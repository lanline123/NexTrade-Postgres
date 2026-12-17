'use client';

/** pc-spacer：frame 边距/圆角 + blankHeight（默认 30）+ backgroundColor。 */
import { px, type ModuleProps } from '../shared';

export function Spacer({ module }: ModuleProps) {
  const frame = module.frame || {};
  const height = module.blankHeight ?? 30;
  return (
    <div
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
