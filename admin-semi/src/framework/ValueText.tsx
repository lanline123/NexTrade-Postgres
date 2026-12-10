import type { CSSProperties } from 'react';
import { formatDateTimeSec, formatMoney } from './valueFormat';

// 值展示标准组件（审计 C §4/§7：MoneyText / DateTimeText，PR-ui-05）。
// 渲染结果与 valueFormat 对应函数输出逐字一致，仅多一层 span 包裹（className/style 透传）。

export function MoneyText({
  value,
  className,
  style,
}: {
  value: unknown;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span className={className} style={style}>
      {formatMoney(value)}
    </span>
  );
}

export function DateTimeText({
  value,
  className,
  style,
}: {
  value?: number | null;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span className={className} style={style}>
      {formatDateTimeSec(value)}
    </span>
  );
}
