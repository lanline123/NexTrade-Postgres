import {paidIssue} from './paidUnits';
import { useEffect, useState } from 'react';
import { Button, Select, Space, Typography } from '@douyinfe/semi-ui';
import { apiGet } from '../api';
import { useI18n } from '../i18n';
import RichTextEditor from './RichTextEditor';

const { Text } = Typography;
type Slot = { startTime: string; endTime: string };
type Block = { type: string; html?: string; pic?: string; videoUrl?: string };
type Props = { formApi: any; values: Record<string, any> };
const emptySlot = { startTime: '', endTime: '' };

export function ProductSourceSelect({ formApi, values, existingGroup, productId, onGroups }: Props & { existingGroup?: number; productId?: number; onGroups?: (rows: {value:number;label:string}[])=>void }) {
  const { t } = useI18n();
  const type = Number(values.productType);
  const gift = type === 7 || type === 8;
  const field = gift ? 'giftCardGroupsId' : 'reservationTplId';
  const [options, setOptions] = useState<Array<{ label: string; value: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    if (gift) onGroups?.([]);
    const request = gift
      ? apiGet<Array<{ cardGroupsId: number; cardGroupName: string; cardType: number }>>(
          '/promotion/giftCardGroups/getGiftCardGroups',
          { cardType: type === 7 ? 2 : 1, productId, giftCardGroupsId: existingGroup || undefined },
        ).then(rows => rows.filter(row => Number(row.cardType) === (type === 7 ? 2 : 1))
          .map(row => ({ value: row.cardGroupsId, label: row.cardGroupName })))
      : apiGet<Array<{ reservationTplId: number; templateName: string; shopId: number }>>('/o2o/reservationTpl/list')
          .then(rows => rows.map(row => ({ value: row.reservationTplId, label: row.templateName })));
    request.then(rows => { if (active) {setOptions(rows); if (gift) onGroups?.(rows);} })
      .catch(err => { if (active) setError(err.message || t('加载失败')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [type, existingGroup, productId, onGroups, gift, reload, t]);

  return <Space vertical align="start">
    <Space>
      <Select filter loading={loading} style={{ width: "min(320px, 55vw)" }} optionList={options}
        placeholder={t(gift ? (type === 7 ? '请选择实体礼品卡' : '请选择电子礼品卡') : '请选择预约模板')}
        value={values[field] || undefined} onSelect={id => formApi.setValue(field, Number(id))} />
      <Button type="tertiary" disabled={loading} onClick={() => setReload(n => n + 1)}>{t('刷新')}</Button>
    </Space>
    {error && <Text type="danger">{error}</Text>}
    {!loading && !error && !options.length && <Text type="warning">{t(gift
      ? '暂无可选礼品卡，请先创建并启用对应类型的礼品卡分组。' : '暂无预约模板，请先在预约模板管理中创建。')}</Text>}
    <Text type="tertiary" size="small">{t(type === 7 ? '实体礼品卡需要配送。' : type === 8
      ? '电子礼品卡无需配送。' : type === 5 ? '顾客预约后到店消费，无需配送。' : '顾客预约后由商家上门服务，无需物流配送。')}</Text>
  </Space>;
}

export function ReservationTimes({ formApi, values }: Props) {
  const { t } = useI18n();
  const slots: Slot[] = values.reservationTimes?.length ? values.reservationTimes : [emptySlot];
  const set = (next: Slot[]) => formApi.setValue('reservationTimes', next);
  return <Space vertical align="start">
    {slots.map((slot, index) => <Space key={index}>
      {(['startTime', 'endTime'] as const).map(key => <label key={key}>
        {key === 'endTime' && ' – '}
        <input type="time" aria-label={t(key === 'startTime' ? '开始时间' : '结束时间')} value={slot[key]}
          style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--semi-color-border)', color: 'inherit', background: 'var(--semi-color-fill-0)' }}
          onChange={e => set(slots.map((s, i) => i === index ? { ...s, [key]: e.target.value } : s))} />
      </label>)}
      {slots.length > 1 && <Button type="danger" theme="borderless" onClick={() => set(slots.filter((_, i) => i !== index))}>{t('删除')}</Button>}
    </Space>)}
    <Space wrap><Button onClick={()=>set([{startTime:'09:00',endTime:'12:00'},{startTime:'14:00',endTime:'18:00'}])} disabled={slots.some(s=>s.startTime||s.endTime)}>{t('上午 / 下午')}</Button><Button disabled={slots.length >= 10} onClick={() => set([...slots, emptySlot])}>{t('添加时段')}</Button>
      <Text type="tertiary" size="small">{t('最多 10 段，请按时间先后填写，时段不能重叠。')}</Text></Space>
  </Space>;
}

export function paidBlocks(value: unknown): Block[] {
  if (Array.isArray(value) && value.length) return value;
  return [{ type: 'text', html: typeof value === 'string' ? value : '' }];
}

export function DeliveryContent({ formApi, values, optional }: Props & { optional?: boolean }) {
  const { t } = useI18n();
  const paid = Number(values.productType) === 4;
  const blocks = paidBlocks(paid ? values.paidContent : values.virtualSample);
  return <div style={{ width: '100%' }}>
    <Text strong>{t(paid ? '付费内容详情' : '虚拟商品信息')}{optional ? t('（选填）') : ' *'}</Text>
    <p>{t(paid ? '购买后可见，请将公开介绍填写在下方普通商品详情中。' : '此处填写的内容将在订单详情中展示。')}</p>
    {blocks.map((block, index) => block.type === 'pic' || block.type === 'video'
      ? <p key={index}>{t('已保留原有媒体')} · {block.pic || block.videoUrl} <Button onClick={()=>formApi.setValue('paidContent',blocks.filter((_,i)=>i!==index))}>{t('移除')}</Button></p>
      : <RichTextEditor key={index} height={280} value={block.html || ''}
          onChange={html => {
            if (!paid) formApi.setValue('virtualSample', html);
            else formApi.setValue('paidContent', paidBlocks(formApi.getValue('paidContent'))
              .map((b, i) => i === index ? { ...b, type: 'text', html } : b));
          }} />)}
    {paid&&<Button onClick={()=>formApi.setValue('paidContent',[...blocks,{type:'text',html:''}])}>{t('添加内容段落')}</Button>}
  </div>;
}

function hasBody(html = '') {
  return /<(img|video|audio|iframe)\b/i.test(html) || !!html.replace(/<[^>]*>|&nbsp;|[\s\u200b\ufeff]/gi, '');
}

export function prepareProductType(payload: Record<string, any>, upstreamDelivery = false) {
  const type = Number(payload.productType);
  const booking = type === 5 || type === 6;
  if (type !== 1) Object.assign(payload, { saleMode: 0, isWeighing: 0 });
  if (type !== 1 && type !== 7) {
    Object.assign(payload, { noShipping: 1, freeShipping: 1, isLogistics: 0, isShopPickup: 0,
      isShopDelivery: 0, isSupportCod: 0, productWeight: 0, shippingTplId: 0 });
  }
  if (type === 2) {
    if (!upstreamDelivery && !hasBody(payload.virtualSample)) return '请填写虚拟商品信息';
  } else delete payload.virtualSample;
  if (type === 4) {
    if (payload.units) return paidIssue(payload);
    if (!paidBlocks(payload.paidContent).some(block => block.type==='unit'||block.pic || block.videoUrl || hasBody(block.html))) return '请填写付费内容详情';
  } else delete payload.paidContent;
  if (type === 7 || type === 8) {
    if (!payload.giftCardGroupsId) return '请选择默认礼品卡组';
    if (type === 7) payload.noShipping = 0;
  } else delete payload.giftCardGroupsId;
  if (booking) {
    if (!payload.reservationTplId) return '请选择预约模板';
    const slots: Slot[] = payload.reservationTimes || [];
    if (!slots.length || slots.length > 10) return '请填写 1 至 10 个预约时段';
    if (slots.some((s, i) => !s.startTime || !s.endTime || s.startTime >= s.endTime ||
      (i > 0 && s.startTime < slots[i - 1].endTime))) return '请按时间先后填写完整的预约时段，时段不能重叠';
    payload.deliveryMode = 1;
    delete payload.productStock;
  } else {
    delete payload.reservationTimes;
    delete payload.reservationTplId;
  }
}
