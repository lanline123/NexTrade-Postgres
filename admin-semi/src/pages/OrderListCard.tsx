import { useState } from 'react';
import { Button, Checkbox, Dropdown, Toast } from '@douyinfe/semi-ui';
import { IconChevronDown, IconCopyStroked, IconFlag, IconFlagStroked, IconImage, IconMore } from '@douyinfe/semi-icons';
import Shop from '@icon-park/react/es/icons/Shop';
import { useI18n } from '../i18n';
import { canShip, isPickup, marks, orderTabs, paymentNames, payTypes, type ListOrder } from './orderListModel';

const money = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amount = (n: string | number) => '¥' + money.format(Number(n));

function CopyValue({ value, label }: { value: string; label: string }) {
  const { t } = useI18n();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      Toast.success(t('已复制'));
    } catch {
      Toast.error(t('复制失败，请手动复制'));
    }
  };
  return <button className="ol-copy" type="button" aria-label={t('复制') + t(label)} title={t('复制') + t(label)} onClick={copy}>
    <IconCopyStroked />
  </button>;
}

function Thumbnail({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed
    ? <img alt="" loading="lazy" src={src} onError={() => setFailed(true)} />
    : <span className="ol-placeholder"><IconImage size="large" /></span>;
}

function Goods({ row, open }: { row: ListOrder; open: () => void }) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const items = row.items || [];
  if (!items.length) return <div className="ol-muted">{t('暂无商品明细')}</div>;
  return <div className="ol-items">
    {(expanded ? items : items.slice(0, 1)).map((item, i) => (
      <button type="button" className="ol-item" key={item.itemId ?? i} onClick={open} title={item.productName || t('查看详情')}>
        <Thumbnail key={item.picThumb} src={item.picThumb} />
        <span>
          <strong>{item.isGift === 1 && <em>{t('赠品')}</em>}{item.productName || '—'}</strong>
          <span className="ol-spec">{item.skuValue && <span title={item.skuValue}>{item.skuValue}</span>}
            <span>{item.price != null && amount(item.price)} × {item.quantity ?? 1}</span>
          </span>
        </span>
      </button>
    ))}
    {items.length > 1 && <button className="ol-expand" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? t('收起商品') : t('共 {types} 种 · {qty} 件，展开全部', {
        types: items.length, qty: items.reduce((n, item) => n + Number(item.quantity ?? 1), 0),
      })}<IconChevronDown size="small" />
    </button>}
  </div>;
}

export type OrderAction = 'detail' | 'note' | 'ship' | 'remind' | 'receive' | 'refund' | 'cancelOrder' | 'cancelShipping';

export default function OrderListCard({ row, selected, toggle, act, deleted }: {
  row: ListOrder;
  selected: boolean;
  toggle: () => void;
  act: (action: OrderAction) => void;
  deleted: boolean;
}) {
  const { t } = useI18n();
  const [revealed, setRevealed] = useState(false);
  const open = () => act('detail');
  const pickup = isPickup(row);
  const shopIds = new Set(row.items?.map(item => item.shopId).filter(id => id != null));
  const shop = shopIds.size > 1 ? t('多店铺订单') : row.shopId === 0 ? t('官方自营')
    : row.shop?.shopTitle || row.shopName || (row.shopId ? t('店铺 #{id}', { id: row.shopId }) : '');
  const payMethod = paymentNames[row.payCode || ''] || payTypes[Number(row.payTypeId) - 1];
  // 只精简普通状态，保留拼团、预约和同城配送等业务文案。
  const state = !row.orderStatusName || ['已确认，待发货', '处理中，已发货'].includes(row.orderStatusName)
    ? orderTabs.find(tab => tab.key === String(row.orderStatus))?.label : row.orderStatusName;
  const flags = [
    row.afterSalesIng === 1 && '售后中',
    row.fundMode === 2 && (row.fundModeName || '总部统收'),
    [0, 1].includes(Number(row.paidCancelRefundStatus ?? -1)) && '买家取消退款中',
    row.paidCancelRefundStatus === 2 && '买家取消已退款',
    row.isGiftOrder && (row.giftStatus === 1 ? '礼物待领取' : row.giftStatus === 2 ? '礼物已领取' : '礼物'),
    row.offlinePaymentClaimStatus === 0 && '待确认收款',
    row.offlinePaymentClaimStatus != null && row.offlinePaymentClaimStatus !== 0 && row.offlinePaymentClaimStatusName,
  ].filter((flag): flag is string => !!flag);
  const actions = row.availableActions;
  const restricted = actions?.vendorOrderRestricted;
  const options: Array<{ key: OrderAction; label: string; disabled?: boolean }> = [];
  if (!deleted) {
    options.push({ key: 'note', label: '备注与标记' });
    if (row.orderStatus === 1 && Number(row.vendorId) > 0 && actions?.deliver !== false) {
      options.push({ key: 'remind', label: '催发货' });
    }
    if ([2, 3].includes(row.payStatus) && [1, 2, 5].includes(row.orderStatus)) {
      options.push({ key: 'refund', label: '主动退款' });
    }
    if (Number(row.isChangeOrderStatus) === 1) {
      if (actions?.deliver) options.push({ key: 'cancelOrder', label: '取消订单', disabled: restricted });
      if (actions?.confirmReceipt) options.push({ key: 'cancelShipping', label: '取消发货', disabled: restricted });
    }
  }
  const canReceive = row.orderStatus === 2 && !pickup && actions?.confirmReceipt !== false;
  const marked = row.mark ? marks[row.mark - 1] : undefined;
  const mobile = row.mobile || '';
  return (
    <article className={'ol-card' + (selected ? ' is-selected' : '')} aria-label={t('订单号') + row.orderSn}>
      <header className="ol-head">
        {!deleted && <Checkbox aria-label={t('选择订单') + row.orderSn} checked={selected} onChange={toggle} />}
        <span className="ol-sn"><button type="button" onClick={open}>{row.orderSn}</button>
          <CopyValue value={row.orderSn} label="订单号" />
        </span>
        <time>{row.addTime}</time>
        {shop && <span className="ol-store" title={shop}><Shop size={14} /><span>{shop}</span></span>}
        {row.orderSource && <span className="ol-source">{row.orderSource}</span>}
        {Number(row.parentOrderId) > 0 && <span className="ol-source" title={row.parentOrderSn}>{t('子订单')}</span>}
        {row.outTradeNo && <span className="ol-trade">{t('交易单号')} <span title={row.outTradeNo}>{row.outTradeNo}</span>
          <CopyValue value={row.outTradeNo} label="交易单号" /></span>}
        {!deleted && <button type="button" title={row.adminNote || t('备注与标记')} className="ol-note-button" onClick={() => act('note')}>
          {marked ? <IconFlag style={{ color: marked.color }} /> : <IconFlagStroked />}{t('备注')}
        </button>}
      </header>
      <div className="ol-columns ol-body">
        <Goods row={row} open={open} />
        <div className="ol-cell">
          <strong>{row.consignee || row.user?.nickname || row.user?.username || '—'}</strong>
          {mobile && <span className="ol-phone">
            <button type="button" aria-pressed={revealed} title={t(revealed ? '隐藏手机号' : '显示手机号')} onClick={() => setRevealed(!revealed)}>
              {revealed || mobile.length < 7 ? mobile : mobile.slice(0, 3) + '****' + mobile.slice(-4)}
            </button><CopyValue value={mobile} label="手机号" />
          </span>}
          {row.user?.username && row.user.username !== row.consignee && <small title={row.user.username}>{t('会员')} · {row.user.username}</small>}
        </div>
        <div className="ol-cell">
          <b className="ol-amount">{amount(row.totalAmount)}</b>
          <small>{[row.payStatusName && t(row.payStatusName), payMethod && t(payMethod)].filter(Boolean).join(' · ')}</small>
          {Number(row.paidAmount) > 0 && Number(row.paidAmount) !== Number(row.totalAmount) && <small>{t('已付')} {amount(row.paidAmount)}</small>}
          {Number(row.shippingFee) > 0 && <small>{t('含运费')} {amount(row.shippingFee!)}</small>}
        </div>
        <div className="ol-cell ol-logistics">
          <strong>{pickup ? t('到店自提') : row.shippingTypeName || row.logisticsName || row.shippingStatusName || '—'}</strong>
          {row.logisticsName && row.shippingTypeName && row.logisticsName !== row.shippingTypeName && <small>{row.logisticsName}</small>}
          {row.trackingNo && <span className="ol-track"><span title={row.trackingNo}>{row.trackingNo}</span><CopyValue value={row.trackingNo} label="快递单号" /></span>}
          {!row.trackingNo && row.shippingStatusName && (row.shippingTypeName || row.logisticsName) && <small>{row.shippingStatusName}</small>}
          {row.deliveryTimeText && <small className="ol-slot">{t('同城')} · {row.deliveryTimeText}</small>}
        </div>
        <div className="ol-cell">
          <span className="ol-status" data-status={row.orderStatus}>{t(state || '未知')}</span>
          {flags.map(flag => <small key={flag} className="ol-alert">{t(flag)}</small>)}
          {row.cancelRemark && <small title={row.cancelRemark}>{row.cancelRemark}</small>}
        </div>
        <div className="ol-actions">
          <Button size="small" theme="borderless" onClick={open}>{t('查看详情')}</Button>
          {!deleted && canShip(row) && <Button size="small" onClick={() => act('ship')}>{t('发货')}</Button>}
          {!deleted && canReceive && <Button size="small" onClick={() => act('receive')}>{t(row.shippingTypeId === 3 ? '完成配送' : '确认收货')}</Button>}
          {!!options.length && <Dropdown trigger="click" position="bottomRight" render={
            <Dropdown.Menu>{options.map(option => (
              <Dropdown.Item key={option.key} disabled={option.disabled} type={option.key.startsWith('cancel') ? 'danger' : 'tertiary'}
                onClick={() => act(option.key)}>
                <span title={option.disabled ? t('供应商订单由供应商本人维护，当前账号不可改配送/取消') : undefined}>{t(option.label)}</span>
              </Dropdown.Item>
            ))}</Dropdown.Menu>
          }><Button size="small" type="tertiary" theme="borderless" aria-label={t('更多操作')} icon={<IconMore />} /></Dropdown>}
        </div>
      </div>
      {(row.buyerNote || row.adminNote) && <footer className="ol-notes">
        {row.buyerNote && <span><b>{t('买家留言')}</b>{row.buyerNote}</span>}
        {row.adminNote && <span><b>{t('商家备注')}</b>{row.adminNote}</span>}
      </footer>}
    </article>
  );
}
