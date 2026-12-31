import { useState } from 'react';
import { Button, DatePicker, Modal, Switch } from '@douyinfe/semi-ui';
import { CalendarClock, CirclePause, CirclePlay, ChevronDown, Check, Clock3, X } from 'lucide-react';
import { useI18n } from '../i18n';
import type { Fields } from './productEditorModel';

function future(days: number, hour: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  return Math.floor(date.getTime() / 1000);
}
function format(time: number) {
  return new Date(time * 1000).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}

export default function ProductPublishing({
  values: v,
  patch,
}: {
  values: Fields;
  patch: (fields: Fields) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const enabled = !!v.manualSaleStatus,
    listed = !!v.productStatus;
  const unavailable = !!v.saleUnavailable;
  const scheduled = Number(v.saleTime) > 0;
  const restricted = !v.scheduleChanged && enabled && v.effectiveSaleStatus === 0;
  const channel = ['商城和门店', '线上商城', '门店收银台'][v.saleChannel] || '商城和门店';
  const state = !listed
    ? '已下架'
    : unavailable
      ? '状态待确认'
      : restricted
        ? '销售受限'
        : enabled
          ? '可售'
          : '已暂停';
  const action = enabled ? '暂停销售' : '恢复销售';
  const tip = !listed
    ? '已下架，重新上架后按下方设置销售'
    : unavailable
      ? '可售设置读取失败，保存时将保留原设置。'
      : restricted
        ? v.saleReason || '当前商品受到其他销售限制'
        : !enabled
          ? '商品保持上架，暂停接受新订单'
          : channel + (v.productType === 1 && v.saleMode === 1 ? '接受预订' : '接受下单');
  const presets = [
    ['今天 18:00', future(0, 18)],
    ['明天 09:00', future(1, 9)],
    ['一周后 09:00', future(7, 9)],
  ] as const;
  function setMode(next: number) {
    if (next === v.manualSaleStatus) return;
    const apply = () => {
      patch({ manualSaleStatus: next, saleTime: 0, scheduleChanged: true });
      setOpen(false);
    };
    if (!scheduled) {
      apply();
      return;
    }
    Modal.confirm({
      title: t('切换销售状态并清除原定时？'),
      content: format(v.saleTime) + ' · ' + t(action),
      okText: t('切换并清除'),
      cancelText: t('保留原设置'),
      onOk: apply,
    });
  }
  function setTime(time: number) {
    patch({ saleTime: time, scheduleChanged: true });
  }
  return (
    <div className="pw-publish">
      <div className="pw-statusline" aria-live="polite">
        <span data-tone={!listed ? 'off' : enabled && !unavailable && !restricted ? 'on' : 'hold'}>
          <i />
          {t(state)}
        </span>
        <small>{t(tip)}</small>
        {!unavailable && (
          <button
            type="button"
            className="pw-time-trigger"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <CalendarClock size={16} />
            {t(scheduled ? '调整定时' : enabled ? '定时暂停' : '定时恢复')}
            <ChevronDown size={14} />
          </button>
        )}
      </div>
      <div className="pw-publish-controls">
        <label>
          <Switch
            size="small"
            checked={listed}
            onChange={(value) => patch({ productStatus: Number(value) })}
          />
          {t(listed ? '已上架' : '已下架')}
        </label>
        {!unavailable && (
          <div role="group" aria-label={t('可售状态')}>
            <button type="button" aria-pressed={enabled} onClick={() => setMode(1)}>
              <CirclePlay size={16} />
              {t('正常销售')}
            </button>
            <button type="button" aria-pressed={!enabled} onClick={() => setMode(0)}>
              <CirclePause size={16} />
              {t('暂停销售')}
            </button>
          </div>
        )}
      </div>
      {open && !unavailable ? (
        <div className="pw-time-panel">
          <div>
            <strong>{t(enabled ? '暂停时间' : '恢复时间')}</strong>
            <DatePicker
              type="dateTime"
              format="yyyy-MM-dd HH:mm"
              placeholder={t('选择日期和时间')}
              value={scheduled ? new Date(v.saleTime * 1000) : undefined}
              onChange={(date) => setTime(date instanceof Date ? Math.floor(date.getTime() / 1000) : 0)}
            />
            <Button theme="borderless" icon={<Check size={15} />} onClick={() => setOpen(false)}>
              {t('完成')}
            </Button>
          </div>
          <div>
            {presets
              .filter(([, time]) => time > Date.now() / 1000)
              .map(([label, time]) => (
                <button
                  type="button"
                  key={label}
                  aria-pressed={v.saleTime === time}
                  onClick={() => setTime(time)}
                >
                  {t(label)}
                </button>
              ))}
          </div>
        </div>
      ) : null}
      {scheduled && (
        <div className="pw-next">
          <Clock3 size={15} />
          <span>
            {format(v.saleTime)} {t('自动')}
            {t(action)}
            {!listed && t('，不会自动上架')}
          </span>
          <button
            type="button"
            aria-label={t('取消定时')}
            title={t('取消定时')}
            onClick={() => {
              setTime(0);
              setOpen(false);
            }}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
