import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Pagination, Select } from '@douyinfe/semi-ui';
import { IconClose } from '@douyinfe/semi-icons';
import { useI18n } from '../i18n';
import './list-controls.css';

export type StatusTone = 'positive' | 'warning' | 'danger' | 'neutral' | 'info';

export function StatusBadge({ tone = 'neutral', children }: { tone?: StatusTone; children: ReactNode }) {
  return <span className="list-status" data-tone={tone}>{children}</span>;
}

interface StatusFilterProps {
  label: string;
  value: string;
  options: Array<{ value: string; label: string; count?: number }>;
  onChange: (value: string) => void;
}

export function StatusFilter({ label, value, options, onChange }: StatusFilterProps) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const bar = ref.current;
    const active = bar?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!bar || !active) return;
    const item = active.getBoundingClientRect();
    const bounds = bar.getBoundingClientRect();
    if (item.left < bounds.left) bar.scrollLeft += item.left - bounds.left;
    else if (item.right > bounds.right) bar.scrollLeft += item.right - bounds.right;
  }, [value]);

  return (
    <nav className="list-status-filter" aria-label={label} ref={ref}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}>
          <span data-label={option.label}>{option.label}</span>
          {option.count != null && <b>{Number(option.count).toLocaleString()}</b>}
        </button>
      ))}
    </nav>
  );
}

export function FilterChip({ children, onRemove }: { children: string; onRemove: () => void }) {
  const { t } = useI18n();
  return (
    <button type="button" className="list-filter-chip" onClick={onRemove}
      title={children} aria-label={t('清空') + ' ' + children}>
      <span>{children}</span><IconClose size="small" aria-hidden="true" />
    </button>
  );
}

export function SelectionBar({ count, onClear, children, summary }: {
  count: number;
  onClear: () => void;
  children: ReactNode;
  summary?: ReactNode;
}) {
  const { t } = useI18n();
  if (!count) return null;
  return (
    <div className="list-selection" role="group" aria-label={t('批量操作')}>
      <div className="list-selection-summary" aria-live="polite">
        {summary ?? t('本页已选 {count} 项', { count })}
      </div>
      <div className="list-selection-actions">{children}</div>
      <Button theme="borderless" type="tertiary" size="small" onClick={onClear}>
        {t('取消选择')}
      </Button>
    </div>
  );
}

// 固定操作列之前，为名称、编号和勾选框保留至少 360px。
export function actionColumnPosition(width: number, actionWidth: number) {
  return width >= Math.max(560, actionWidth + 360) ? 'right' as const : undefined;
}

export function useListWidth() {
  const [element, ref] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return { ref, width };
}

const pageSizes = [10, 20, 50, 100];

interface ListPagerProps {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
  onSizeChange?: (size: number) => void;
  summary?: ReactNode;
}

export function ListPager({ page, pageSize, total, onChange, onSizeChange, summary }: ListPagerProps) {
  const { t } = useI18n();
  const { ref, width } = useListWidth();
  const compact = width < (onSizeChange ? 720 : 580);
  if (!total) return null;
  const first = Math.min((page - 1) * pageSize + 1, total);
  const last = Math.min(page * pageSize, total);
  return (
    <div className="list-pager" ref={ref}>
      <span className="list-pager-summary" aria-live="polite">
        {total > pageSize && <b>{first.toLocaleString()}–{last.toLocaleString()}</b>}
        {summary ?? t('共 {total} 条', { total: total.toLocaleString() })}
      </span>
      {compact && onSizeChange && (
        <Select size="small" aria-label={t('每页条数')} value={pageSize}
          optionList={pageSizes.map(size => ({ label: t('{size} 条/页', { size }), value: size }))}
          onChange={size => onSizeChange(Number(size))} />
      )}
      <Pagination total={total} currentPage={page} pageSize={pageSize} size={compact ? 'small' : 'default'}
        showQuickJumper={width >= (onSizeChange ? 990 : 850) && total > pageSize * 10}
        onPageChange={onChange} showSizeChanger={!compact && Boolean(onSizeChange)} pageSizeOpts={pageSizes}
        preventPageChangeOnPageSizeChange onPageSizeChange={onSizeChange} />
    </div>
  );
}
