'use client';

/** pc-title-ad：title 共享标题契约 + frame；无文案时空态；缺 showTitle 按显示。 */
import { Container, DecModuleTitle, px, type ModuleProps } from '../shared';

export function TitleAd({ module }: ModuleProps) {
  const title = module.title || {};
  const frame = module.frame || {};
  const align = Number(title.titleAlign) || 1;
  const effTitle = title.showTitle == null ? { ...title, showTitle: 1 } : title;
  return (
    <Container
      module={frame}
      className={`pc2dec-title-ad pc2dec-title-ad--align-${align}`}
      style={{
        backgroundColor: frame.backgroundColor || '',
        borderRadius: `${px(frame.boxRadius)}px`,
        overflow: px(frame.boxRadius) ? 'hidden' : undefined,
      }}
    >
      {!title.titleText || String(title.titleText).trim() === '' ? (
        <div className="pc2dec-title-empty">点击添加标题</div>
      ) : (
        <DecModuleTitle title={effTitle} />
      )}
    </Container>
  );
}
