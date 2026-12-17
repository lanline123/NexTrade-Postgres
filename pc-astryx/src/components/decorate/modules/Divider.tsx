'use client';

/** pc-divider：lineType=2 显示线、lineStyle 线型、frame.itemHeight 默认 10。 */
import { Container, type ModuleProps } from '../shared';

export function Divider({ module }: ModuleProps) {
  const lineType = Number(module.lineType) || 2;
  const lineStyle = Number(module.lineStyle) || 1;
  const rawHeight = Number(module.frame?.itemHeight);
  const itemHeight = Number.isFinite(rawHeight) ? rawHeight : 10;
  const frameModule = module.frame || { innerPadding: 0, boxPaddingTop: 0, boxPaddingBottom: 0, boxPadding: 0, backgroundColor: '', boxRadius: 0 };
  return (
    <Container module={frameModule} className="pc2dec-divider">
      <div style={{ height: `${itemHeight}px` }}>
        {lineType === 2 ? (
          <div className={`pc2dec-divider__line line-style-${lineStyle}`}>
            <div className="item-line" />
          </div>
        ) : null}
      </div>
    </Container>
  );
}
