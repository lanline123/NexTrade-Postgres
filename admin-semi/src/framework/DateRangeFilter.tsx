import { DatePicker } from '@douyinfe/semi-ui';
import { useEffect, useRef, useState, type ComponentRef, type CSSProperties } from 'react';
import { dateParam } from './valueFormat';
import { useI18n } from '../i18n';

interface DateRangeFilterProps {
  value: string[];
  onChange: (range: string[]) => void;
  className?: string;
  style?: CSSProperties;
}

function daysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date;
}

/** 只提交本地日历日期，避免 Date 序列化为 UTC 时间后日期偏移。 */
export default function DateRangeFilter({ value, onChange, className, style }: DateRangeFilterProps) {
  const { t } = useI18n();
  const picker = useRef<ComponentRef<typeof DatePicker>>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    // 面板渲染在 Portal 中，Esc 先收起日历，避免同时关闭外层抽屉。
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      picker.current?.close();
    };
    document.addEventListener('keydown', closeOnEscape, true);
    return () => document.removeEventListener('keydown', closeOnEscape, true);
  }, [open]);

  return (
    <DatePicker
      ref={picker}
      onOpenChange={setOpen}
      type="dateRange"
      format="yyyy-MM-dd"
      className={['admin-date-range', className].filter(Boolean).join(' ')}
      dropdownClassName="admin-range-panel"
      style={style}
      showClear
      placeholder={[t('下单开始日期'), t('结束日期')]}
      value={value.filter(Boolean)}
      presetPosition="top"
      presets={[
        { text: t('今天'), start: () => daysAgo(0), end: () => daysAgo(0) },
        { text: t('昨天'), start: () => daysAgo(1), end: () => daysAgo(1) },
        { text: t('近 7 天'), start: () => daysAgo(6), end: () => daysAgo(0) },
        { text: t('近 30 天'), start: () => daysAgo(29), end: () => daysAgo(0) },
      ]}
      onChange={dates => onChange(Array.isArray(dates) ? dates.map(dateParam).filter(Boolean) : [])}
    />
  );
}
