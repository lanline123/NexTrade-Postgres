import { useEffect, useRef, useState } from 'react';
import { Banner, Button, Input, Select, SideSheet, TextArea, Toast } from '@douyinfe/semi-ui';
import { Check, PackageCheck, Truck } from 'lucide-react';
import { apiGet, apiPost, isDemo } from '../api';
import { useI18n } from '../i18n';
import { canShip, type ListOrder } from './orderListModel';

type Shipment = { logisticsId?: number; trackingNo: string };
type Company = { logisticsId: number; logisticsName?: string; companyName?: string };
const blank: Shipment = { trackingNo: '' };

export function remainingItems(row: ListOrder) {
  return (row.items || []).flatMap(item => {
    const remaining = Number(item.quantity) - Number(item.deliveryQuantity || 0);
    return item.itemId && remaining > 0 ? [{ itemId: item.itemId, toDeliveryQuantity: remaining }] : [];
  });
}

export function readyToShip(row: ListOrder) {
  return !!canShip(row) && remainingItems(row).length > 0;
}

export function recipient(row: ListOrder) {
  const name = row.consignee || '';
  const phone = String(row.mobile || '');
  return [
    name ? name.slice(0, 1) + '*' + (name.length > 2 ? name.slice(-1) : '') : '—',
    phone.length >= 7 ? phone.slice(0, 3) + '****' + phone.slice(-4) : phone ? '****' : '',
  ].join('  ');
}

export default function DeliverySheet({ orders, batch, onClose }: {
  orders: ListOrder[];
  batch: boolean;
  onClose: (changed: boolean) => void;
}) {
  const { t } = useI18n();
  const [method, setMethod] = useState(1);
  const [remark, setRemark] = useState('');
  const [common, setCommon] = useState<Shipment>(blank);
  const [fields, setFields] = useState<Record<number, Shipment>>({});
  const [companies, setCompanies] = useState<Company[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [companyState, setCompanyState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [choosingCompany, setChoosingCompany] = useState(false);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sent, setSent] = useState<number[]>([]);
  const [errors, setErrors] = useState<Record<number, string>>({});
  const form = useRef<HTMLDivElement>(null);
  const submitting = useRef(false);
  const pending = orders.filter(row => !sent.includes(row.orderId));
  const warnings = pending.filter(row => row.afterSalesIng).length;
  useEffect(() => {
    let alive = true;
    setCompanyState('loading');
    apiGet<{ records: Company[] }>('/setting/logisticsCompany/list', { page: 1, size: 200 })
      .then(data => {
        if (!alive) return;
        setCompanies(data.records || []);
        setCompanyState('ready');
      })
      .catch(() => { if (alive) setCompanyState('failed'); });
    return () => { alive = false; };
  }, [attempt]);

  const options = companies.map(c => ({ label: c.logisticsName || c.companyName || String(c.logisticsId), value: c.logisticsId }));
  const valid = (value: Shipment) => method === 3 || (!!value.logisticsId && !!value.trackingNo.trim());
  const complete = pending.filter(row => valid(fields[row.orderId] || blank)).length;
  const close = () => { if (!submitting.current) onClose(sent.length > 0); };
  const submit = async () => {
    if (submitting.current || !pending.length) return;
    if (isDemo()) return Toast.warning(t('演示模式不支持发货'));
    if (complete !== pending.length) {
      setChecked(true);
      requestAnimationFrame(() => {
        const invalid = form.current?.querySelector<HTMLElement>('.ship-invalid');
        invalid?.scrollIntoView({ block: 'center' });
        invalid?.querySelector<HTMLElement>('input, [role=combobox], [tabindex="0"]')?.focus({ preventScroll: true });
      });
      return;
    }
    submitting.current = true;
    setSaving(true);
    setErrors({});
    const failed: Record<number, string> = {};
    try {
      for (const row of pending) {
        const value = fields[row.orderId] || blank;
        try {
          await apiPost('/order/order/deliver', {
            id: row.orderId, deliverData: remainingItems(row), shippingMethod: method,
            logisticsId: method === 1 ? value.logisticsId : 0,
            trackingNo: method === 1 ? value.trackingNo.trim() : '',
            ...(!batch ? { billRemark: remark.trim() } : {}),
          });
          setSent(ids => [...ids, row.orderId]);
        } catch (error) {
          failed[row.orderId] = error instanceof Error ? error.message : t('发货失败');
        }
      }
      if (!Object.keys(failed).length) {
        Toast.success(t(batch ? '批量发货成功' : '发货成功'));
        onClose(true);
      } else {
        setErrors(failed);
        requestAnimationFrame(() => form.current?.querySelector('.ship-error')?.scrollIntoView({ block: 'nearest' }));
      }
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  const shippingInputs = (value: Shipment, update: (patch: Partial<Shipment>) => void, shared = false) => {
    const showErrors = checked && !shared;
    const missingCompany = showErrors && !value.logisticsId;
    const missingNumber = showErrors && !value.trackingNo.trim();
    return <div className="ship-inputs">
      <div className={missingCompany ? 'ship-invalid' : ''}>
        <span>{t(shared ? '统一物流公司' : '物流公司')}</span>
        {/* Semi 受控下拉的 onChange 在关闭动画后触发，立即填充批量表单需要先用 onSelect 记录选项。 */}
        <Select filter showClear onDropdownVisibleChange={setChoosingCompany} loading={companyState === 'loading'} disabled={saving}
          aria-label={t('物流公司')} placeholder={t('请选择物流公司')} value={value.logisticsId}
          optionList={options} validateStatus={missingCompany ? 'error' : 'default'}
          onSelect={v => update({ logisticsId: Number(v) })}
          onChange={v => { if (v == null) update({ logisticsId: undefined }); }} />
        {missingCompany && <small role="alert">{t('请选择物流公司')}</small>}
      </div>
      <div className={missingNumber ? 'ship-invalid' : ''}>
        <span>{t(shared ? '统一运单号' : '运单号')}</span>
        <Input showClear aria-label={t('运单号')} disabled={saving} value={value.trackingNo}
          placeholder={t('请输入运单号')} validateStatus={missingNumber ? 'error' : 'default'}
          onChange={trackingNo => update({ trackingNo })} />
        {missingNumber && <small role="alert">{t('请填写运单号')}</small>}
      </div>
    </div>;
  };

  return <SideSheet visible className="ship-sheet" width={batch ? 'min(670px, 100vw)' : 'min(510px, 100vw)'}
    title={t(batch ? '订单批量发货' : '订单发货')} maskClosable={false} closeOnEsc={!saving && !choosingCompany} closable={!saving} onCancel={close}
    footer={<div className="ship-footer">
      {batch && <span role="status">{saving || sent.length ? t('已发货 {done} / {total} 单', { done: sent.length, total: orders.length })
        : t('已填写 {done} / {total} 单', { done: complete, total: pending.length })}</span>}
      <Button type="tertiary" disabled={saving} onClick={close}>{t(sent.length ? '关闭' : '取消')}</Button>
      <Button theme="solid" loading={saving} onClick={submit} icon={<PackageCheck size={16} />}>
        {batch ? t('确认发货 {count} 单', { count: pending.length }) : t('确认发货')}
      </Button>
    </div>}>
    <div className="ship-form framework-drawer-content" ref={form}>
      {!!warnings && <Banner type="warning" closeIcon={null} description={t('所选订单中有 {count} 单存在进行中的售后，发货前请先确认售后处理情况，避免误发', { count: warnings })} />}
      {!batch && <div className="ship-method" role="group" aria-label={t('配送方式')}>
        {[1, 3].map(id => <button type="button" key={id} disabled={saving} aria-pressed={id === method}
          onClick={() => { setMethod(id); setChecked(false); }}>
          {id === 1 ? <Truck size={18} /> : <PackageCheck size={18} />}{t(id === 1 ? '快递物流' : '无需物流')}
        </button>)}
      </div>}
      {method === 1 && (companyState === 'failed' || (companyState === 'ready' && !companies.length)) &&
        <div className="ship-failure" role="alert">{t(companyState === 'failed' ? '物流公司加载失败' : '暂无物流公司')}
          <Button size="small" onClick={() => setAttempt(n => n + 1)}>{t('重试')}</Button>
        </div>}
      {batch && pending.length > 1 && <div className="ship-common">
        {shippingInputs(common, patch => setCommon(prev => ({ ...prev, ...patch })), true)}
        <div className="ship-common-actions">
          <small>{t('仅填入空白项，保留逐单填写的物流信息')}</small>
          <Button disabled={saving || (!common.logisticsId && !common.trackingNo.trim())} onClick={() => {
            setFields(prev => {
              const next = { ...prev };
              pending.forEach(({ orderId }) => {
                const current = prev[orderId] || blank;
                next[orderId] = { logisticsId: current.logisticsId || common.logisticsId,
                  trackingNo: current.trackingNo.trim() || common.trackingNo.trim() };
              });
              return next;
            });
          }}>{t('填入空白项')}</Button>
        </div>
      </div>}
      {orders.map(row => {
        const id = row.orderId;
        const done = sent.includes(id);
        return <section className="ship-row" key={id}>
          <header><strong>{row.orderSn}</strong>{!!row.afterSalesIng && !done && <span className="ship-warning">{t('售后中')}</span>}{done ? <span className="ship-done"><Check size={15} />{t('已发货')}</span> : <span>{recipient(row)}</span>}</header>
          {!done && <>
            {!batch && <div className="ship-goods">
              {row.items?.map(item => {
                const qty = Number(item.quantity) - Number(item.deliveryQuantity || 0);
                if (!item.itemId || qty <= 0) return null;
                return <div key={item.itemId}>
                  {item.picThumb && <img alt="" src={item.picThumb} />}
                  <div>{item.productName}{item.skuValue && <small>{item.skuValue}</small>}</div>
                  <span>{t('待发 {count} 件', { count: qty })}</span>
                </div>;
              })}
            </div>}
            {method === 1 && shippingInputs(fields[id] || blank, patch => setFields(prev => ({
              ...prev, [id]: { ...(prev[id] || blank), ...patch },
            })))}
            {errors[id] && <div role="alert" className="ship-error">{errors[id]}</div>}
          </>}
        </section>;
      })}
      {!batch && <label className="ship-note">{t('发货备注')}
        <TextArea disabled={saving} value={remark} onChange={setRemark} rows={3} placeholder={t('选填')} />
      </label>}
    </div>
  </SideSheet>;
}
