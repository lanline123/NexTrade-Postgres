import { useEffect, useState } from 'react';
import { apiGet } from '../api';
import type { Fields } from './productEditorModel';

export function useFulfillment(v: Fields, patch: (changes: Fields) => void) {
  const booking = [5, 6].includes(v.productType);
  const [templates, setTemplates] = useState<Fields[]>([]);
  const [notice, notify] = useState('');
  const [version, refresh] = useState(0);
  const [picked, choose] = useState('');
  const [focused, focusUnit] = useState<string | number>(0);
  const [paid, buy] = useState(true);
  useEffect(() => {
    if (!booking) return;
    let live = true;
    notify('正在读取预约模板…');
    apiGet<Fields[]>('/o2o/reservationTpl/list')
      .then((rows) => {
        if (!live) return;
        setTemplates(rows);
        notify(rows.length ? '' : '请先在预约模板管理中创建模板');
      })
      .catch(() => {
        if (live) notify('预约模板加载失败');
      });
    return () => {
      live = false;
    };
  }, [booking, version]);
  const presets = templates.map((t) => {
    const hours = Number(t.advanceNumber || 0) * (t.advanceUnit === 'd' ? 24 : 1);
    return [
      t.templateName,
      t.reservationType === 0
        ? '无需提前预约'
        : t.reservationType === 2
          ? '根据下单时间预约'
          : '至少提前 ' + t.advanceNumber + (t.advanceUnit === 'd' ? ' 天' : ' 小时'),
      t.reservationType === 1 ? hours : 0,
      Math.max(1, Number(t.maxDays) || 1),
      t.reservationType,
    ];
  });
  const tpl = templates.findIndex((t) => t.reservationTplId === v.reservationTplId);
  const slots = (v.reservationTimes || []).map((s: Fields) => [
    s.startTime?.slice(0, 5),
    s.endTime?.slice(0, 5),
  ]);
  const skus = v.skuRows.filter((s: Fields) => s.isEnabled);
  const selected = booking
    ? picked
    : v.skuType === 1
      ? 'single'
      : skus.find((s: Fields) => s.key === picked)?.key || skus[0]?.key;
  const value = { ...v, slots, tpl, units: v.units || [], split: v.split ?? true };
  return {
    v: value,
    paid,
    buy,
    picked: selected,
    choose,
    focused,
    focusUnit,
    presets,
    notice:
      notice || (booking && v.reservationTplId && tpl < 0 ? '原预约模板已失效，请重新选择' : ''),
    reload: () => refresh((n) => n + 1),
    patch: (changes: Fields) => {
      if (!booking) return patch(changes);
      if (changes.tpl != null) patch({ reservationTplId: templates[changes.tpl].reservationTplId });
      if (changes.slots)
        patch({
          reservationTimes: changes.slots.map(([startTime, endTime]: string[]) => ({
            startTime,
            endTime,
          })),
        });
    },
  };
}
