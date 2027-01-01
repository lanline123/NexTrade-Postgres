import { useState } from 'react';
import { useI18n } from '../i18n';
import type { Fields } from './productEditorModel';
const defaults = {
  depositType: 1,
  depositRatio: 20,
  depositFixedAmount: 1,
  isRoundDown: 0,
  finalPaymentType: 1,
  finalPaymentRelativeDays: 7,
  finalPaymentDurationDays: 3,
  finalPaymentDurationHours: 0,
  deliveryType: 1,
  restockLimit: 100,
  restockMode: 1,
  deliveryRelativeDays: 2,
  deliveryRelativeHours: 0,
};
export function ruleOf(v: Fields): Fields {
  const r = {
    ...defaults,
    ...Object.fromEntries(Object.entries(v.presaleConfig || {}).filter(([, n]) => n != null)),
  } as Fields;
  return Object.fromEntries(
    [
      ...Object.keys(defaults),
      'deliveryDate',
      'depositStartTime',
      'depositEndTime',
      'finalPaymentStartTime',
      'finalPaymentEndTime',
    ].map((k) => [k, r[k] == null || r[k] === '' ? null : Number(r[k])]),
  );
}
export function amountOf(r: Fields, price: number) {
  if (r.depositType === 2) return r.depositFixedAmount;
  // Match Decimal::round_dp(2) at half-cent boundaries.
  const units = Math.round(price * 100) * r.depositRatio;
  if (r.isRoundDown) return Math.floor(units / 10000);
  const floor = Math.floor(units / 100);
  const cents = units % 100 === 50 ? floor + (floor % 2) : Math.round(units / 100);
  return cents / 100;
}
export function presaleIssue(v: Fields) {
  if (!v.saleMode) return '';
  const r = ruleOf(v),
    valid = (n: number) => Number.isInteger(n) && n >= 0 && n <= 32767;
  if (
    r.deliveryType === 3 &&
    (v.productType !== 3 ||
      ![1, 2].includes(r.restockMode) ||
      !Number.isInteger(r.restockLimit) ||
      r.restockLimit < 1 ||
      r.restockLimit > 999999)
  )
    return '请设置 1 至 999999 件的预售上限和发卡方式';
  if (v.saleMode === 2) {
    if (v.presaleConfig?.limited || r.depositStartTime || r.depositEndTime) {
      if (!r.depositStartTime || !r.depositEndTime || r.depositEndTime <= r.depositStartTime)
        return '请检查定金支付时段';
      if (r.finalPaymentType === 2 && r.finalPaymentEndTime <= r.depositEndTime)
        return '尾款截止时间须晚于定金截止时间';
      if (r.deliveryType === 2 && r.deliveryDate + 86399 < r.depositEndTime)
        return '发货日期不能早于定金截止日期';
    }
    const prices: number[] =
      v.skuType === 2
        ? v.skuRows.filter((s: Fields) => s.isEnabled).map((s: Fields) => Number(s.skuPrice))
        : [Number(v.productPrice)];
    if (
      v.isInquiry ||
      (v.skuType === 2 && v.skuRows.some((s: Fields) => s.isEnabled && s.isInquiry))
    )
      return '定金预售需要明确的规格售价';
    if (
      r.depositType === 1 &&
      (!valid(r.depositRatio) || r.depositRatio < 1 || r.depositRatio > 99)
    )
      return '请输入 1 至 99 的整数比例';
    if (
      r.depositType === 2 &&
      (!r.depositFixedAmount || Number(r.depositFixedAmount.toFixed(2)) !== r.depositFixedAmount)
    )
      return '固定定金最多两位小数';
    if (prices.some((n) => !(amountOf(r, n) > 0 && amountOf(r, n) < n)))
      return '定金须大于零且低于每个启用规格的售价';
    if (
      r.finalPaymentType === 1 &&
      (![r.finalPaymentRelativeDays, r.finalPaymentDurationDays, r.finalPaymentDurationHours].every(
        valid,
      ) ||
        !(r.finalPaymentDurationDays || r.finalPaymentDurationHours))
    )
      return '请填写尾款开始时间和付款期限';
    if (
      r.finalPaymentType === 2 &&
      (!r.finalPaymentStartTime ||
        r.finalPaymentEndTime <= r.finalPaymentStartTime ||
        !r.finalPaymentEndTime)
    )
      return '尾款结束时间须晚于开始时间';
    if (
      r.finalPaymentType === 2 &&
      r.deliveryType === 2 &&
      r.deliveryDate + 86399 < r.finalPaymentStartTime
    )
      return '发货日期不能早于尾款开始日期';
  }
  if (
    (r.deliveryType === 1 && ![r.deliveryRelativeDays, r.deliveryRelativeHours].every(valid)) ||
    (r.deliveryType === 2 && !r.deliveryDate)
  )
    return '请填写发货时间';
  return '';
}
export function timeText(s: number, date = false) {
  if (!s) return '';
  const d = new Date(s * 1000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, date ? 10 : 16);
}
export default function PresaleEditor({
  v,
  patch,
  trial,
  focus,
}: {
  v: Fields;
  patch: (p: Fields) => void;
  trial?: string;
  focus: (key?: string) => void;
}) {
  const { t } = useI18n(),
    [step, select] = useState(0),
    deposit = v.saleMode === 2,
    r = ruleOf(v),
    rows: Fields[] = v.skuType === 2 ? v.skuRows.filter((s: Fields) => s.isEnabled) : [];
  const row = rows.find((s) => s.key === trial) || rows.find((s) => s.isDefault) || rows[0],
    price = Number(row?.skuPrice ?? v.productPrice) || 0,
    paid = deposit ? amountOf(r, price) : price;
  const limited = v.presaleConfig?.limited ?? !!r.depositStartTime;
  const update = (k: string, n: unknown) => patch({ presaleConfig: { ...r, limited, [k]: n } });
  const modes = (k: string, ...choices: string[]) => (
    <div className="pw-seg">
      {choices.map((n, i) => (
        <button
          type="button"
          key={n}
          aria-pressed={r[k] === i + 1}
          onClick={() => update(k, i + 1)}
        >
          {t(n)}
        </button>
      ))}
    </div>
  );
  const number = (k: string, label: string, unit: string) => (
    <label>
      {t(label)}{' '}
      <input
        type="number"
        aria-label={t(label)}
        value={r[k] ?? ''}
        min={0}
        step={k === 'depositFixedAmount' ? 0.01 : 1}
        onChange={(e) => update(k, e.target.value)}
      />{' '}
      {t(unit)}
    </label>
  );
  const date = (k: string, label: string, day = false) => (
    <label>
      {t(label)}{' '}
      <input
        type={day ? 'date' : 'datetime-local'}
        value={timeText(r[k], day)}
        onChange={(e) =>
          update(
            k,
            e.target.value
              ? new Date(e.target.value + (day ? 'T00:00' : '')).getTime() / 1000
              : null,
          )
        }
      />
    </label>
  );
  const change = (mode: number) => {
    select(0);
    patch({ saleMode: mode, presaleConfig: r });
  };
  const current = deposit ? step : 2;
  return (
    <div className="pw-pre">
      <div className="pw-pre-row">
        <div className="pw-seg">
          <button aria-pressed={!deposit} onClick={() => change(1)}>
            {t('全款预售')}
          </button>
          <button aria-pressed={deposit} onClick={() => change(2)}>
            {t('定金预售')}
          </button>
        </div>
        {!!rows.length && (
          <select
            aria-label={t('试算规格')}
            value={row.key}
            onChange={(e) => focus(e.target.value)}
          >
            {rows.map((s) => (
              <option key={s.key} value={s.key}>
                {s.skuValue} ¥{s.skuPrice}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="pw-pre-stages">
        {[
          deposit ? '下单付定金' : '下单付全款',
          '支付尾款',
          v.productType === 3 ? '发卡方式' : '开始发货',
        ].map((n, i) =>
          i === 1 && !deposit ? null : (
            <button
              key={i}
              disabled={!deposit && !i}
              aria-pressed={current === i}
              onClick={() => select(i)}
            >
              {t(n)}
              <b>
                {i === 2
                  ? r.deliveryType === 3
                    ? t(r.restockMode === 2 ? '到货确认发卡' : '到货即发')
                    : r.deliveryType === 2
                      ? timeText(r.deliveryDate, true) || t('待选择')
                      : t('付清后') +
                        ' ' +
                        r.deliveryRelativeDays +
                        t('天') +
                        ' ' +
                        r.deliveryRelativeHours +
                        t('小时')
                  : '¥' + Math.max(0, i === 0 ? paid : price - paid).toFixed(2)}
              </b>
            </button>
          ),
        )}
      </div>
      {current === 0 ? (
        <>
          <div className="pw-pre-row">
            {modes('depositType', '按比例', '固定金额')}
            {r.depositType === 2 ? (
              number('depositFixedAmount', '定金', '元')
            ) : (
              <>
                {number('depositRatio', '比例', '%')}
                <label>
                  <input
                    type="checkbox"
                    checked={!!r.isRoundDown}
                    onChange={(e) => update('isRoundDown', +e.target.checked)}
                  />
                  {t('向下取整')}
                </label>
              </>
            )}
          </div>
          {r.depositType === 1 && (
            <div className="pw-pre-row">
              <input
                type="range"
                min="1"
                max="99"
                aria-label={t('定金比例')}
                value={r.depositRatio ?? 1}
                onChange={(e) => update('depositRatio', +e.target.value)}
              />
              {[10, 20, 30, 50].map((n) => (
                <button key={n} onClick={() => update('depositRatio', n)}>
                  {n}%
                </button>
              ))}
            </div>
          )}
        </>
      ) : current === 1 ? (
        <>
          <div className="pw-pre-row">{modes('finalPaymentType', '相对时间', '固定时段')}</div>
          <div className="pw-pre-row">
            {r.finalPaymentType === 1 ? (
              <>
                {number('finalPaymentRelativeDays', '付定金', '天后开始')}
                {number('finalPaymentDurationDays', '付款期限', '天')}
                {number('finalPaymentDurationHours', '另加', '小时')}
              </>
            ) : (
              <>
                {date('finalPaymentStartTime', '开始')}
                {date('finalPaymentEndTime', '结束')}
              </>
            )}
          </div>
        </>
      ) : (
        <div className="pw-pre-row">
          {v.productType === 3
            ? modes('deliveryType', '付清后发卡', '指定日期', '到货即发')
            : modes('deliveryType', '付清后发货', '指定日期')}
          {r.deliveryType === 3 ? (
            <div className="pw-restock">
              {modes('restockMode', '自动发卡', '手动发卡')}
              {number('restockLimit', '预售上限', '件')}
              <small>
                {t(
                  r.restockMode === 2
                    ? '补货时间待定。付清后等待管理员在采购记录中确认发卡。'
                    : '补货时间待定。按同一规格付清时间排队，库存满足整单后自动发卡。',
                )}
              </small>
              <small>{t('全部规格共用名额，下单占用，取消或发卡后释放。')}</small>
            </div>
          ) : r.deliveryType === 2 ? (
            date('deliveryDate', v.productType === 3 ? '开始发卡' : '开始发货', true)
          ) : (
            <>
              {number('deliveryRelativeDays', '付清后', '天')}
              {number('deliveryRelativeHours', '另加', '小时')}
            </>
          )}
        </div>
      )}
      {current === 0 && (
        <div className="pw-pre-row">
          <b>{t('定金支付')}</b>
          <div className="pw-seg">
            <button
              aria-pressed={!limited}
              onClick={() =>
                patch({
                  presaleConfig: {
                    ...r,
                    depositStartTime: null,
                    depositEndTime: null,
                    limited: false,
                  },
                })
              }
            >
              {t('长期有效')}
            </button>
            <button aria-pressed={limited} onClick={() => update('limited', true)}>
              {t('指定时段')}
            </button>
          </div>
          {limited && (
            <>
              {date('depositStartTime', '定金开始')}
              {date('depositEndTime', '定金截止')}
            </>
          )}
        </div>
      )}
      {presaleIssue(v) && <small role="alert">{t(presaleIssue(v))}</small>}
    </div>
  );
}
