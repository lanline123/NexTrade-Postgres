'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconArrowLeft, IconChevronRight, IconCopyStroked, IconCustomerSupportStroked,
  IconEyeClosedStroked, IconEyeOpenedStroked, IconMapPinStroked } from '@douyinfe/semi-icons';
import Truck from '@icon-park/react/es/icons/Truck';
import { useTranslation } from 'react-i18next';
import { apiGet } from '@/lib/client-api';
import type { OrderDetail } from './OrderDetailClient';
import DeliveryVan from './DeliveryVan';
import OrderSummaryRail from './OrderSummaryRail';
import './card-order-detail.scss';
import './physical-order-detail.scss';

interface Props {
  detail: OrderDetail;
  orderId: number;
  payment: string;
  countdown: string;
  canApply: boolean;
  itemReturns: boolean;
  refundShipping: boolean;
  copy: (value: string) => void;
  cancel: () => void;
  refund: () => void;
  confirm: () => void;
  remove: () => void;
  buyAgain: () => void;
  openShipping: () => void;
}

type Trace = { acceptStation?: string; location?: string; action?: string; acceptTime?: string };

export default function PhysicalOrderDetail({
  detail, orderId, payment, countdown, canApply, itemReturns, refundShipping, copy,
  cancel, refund, confirm, remove, buyAgain, openShipping,
}: Props) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const [trace, setTrace] = useState<Trace>();
  const actions = detail.availableActions || {};
  const status = Number(detail.orderStatus);
  const paid = Number(detail.payStatus) === 2;
  const shipped = status === 2 || status === 5;
  const tracking = Boolean(detail.trackingNo || detail.logisticsName);
  useEffect(() => {
    let active = true;
    setTrace(undefined);
    if (!tracking || !shipped) return;
    apiGet<{ traces?: Trace[] } | Trace[]>('user/order/shippingInfo', { id: orderId })
      .then(result => {
        if (!active) return;
        const nodes = Array.isArray(result) ? result : result?.traces;
        if (Array.isArray(nodes)) {
          const latest = nodes.reduce<Trace | undefined>((best, row) =>
            !best || (row.acceptTime || '') > (best.acceptTime || '') ? row : best, undefined);
          setTrace(latest);
        }
      })
      .catch(() => { /* 轨迹暂不可用时仍可通过物流弹窗重新查询。 */ });
    return () => { active = false; };
  }, [orderId, tracking, shipped, detail.trackingNo]);

  const station = trace?.acceptStation || trace?.location || '';
  const signed = /已签收|已妥投/.test(station) && !/未签收|拒签/.test(station);
  const dispatch = /派送中|正在派送|正在派件|派件中/.test(station);
  const title = status === 5 ? t('订单已完成') : status === 2
    ? signed ? t('包裹已签收') : dispatch ? t('包裹派送中') : tracking ? t('包裹运输中') : t('商家已发货')
    : status === 1 ? t('商家备货中') : detail.orderStatusName || t('等待付款');
  const subtitle = actions.toPay && countdown ? t('还剩') + ' ' + countdown + ' ' + t('订单自动取消')
    : trace?.acceptTime && status === 2 ? t('物流更新于') + ' ' + trace.acceptTime
    : detail.orderStatusTip || detail.shippingStatusName || detail.orderStatusName;
  const address = detail.userAddress || detail.address || '';
  const phone = detail.mobile || '';
  const invoice = detail.invoiceData;
  const steps = [
    ...(status === 5 ? [[t('已完成'), detail.receivedTime]] : []),
    ...(status === 2 && (signed || dispatch) ? [[title, trace?.acceptTime]] : []),
    ...(shipped ? [[t('商家已发货'), detail.shippingTime]] : []),
    ...(paid ? [[t('支付成功'), detail.payTime]] : []),
    [t('提交订单'), detail.addTime],
  ];
  const payName = Number(detail.balance) > 0
    ? Number(detail.balance) >= Number(detail.totalAmount) ? t('账户余额') : t('组合支付')
    : payment;
  const support = '/member/feedback/asklist?orderId=' + orderId + '&orderSn=' + encodeURIComponent(detail.orderSn || '');
  return (
    <div className="nt-card-order nt-physical">
      <div className="between heading">
        <div className="row">
          <Link className="back" href="/member/order/list" aria-label={t('返回订单列表')}><IconArrowLeft /></Link>
          <h1>{t('订单详情')}</h1>
        </div>
        <Link className="support" href={support}><IconCustomerSupportStroked />{t('咨询客服')}</Link>
      </div>
      <div className="grid">
        <div className="left">
          <section className="box hero">
            <div className="feature">
              <DeliveryVan />
              <div className="label"><Truck size={18} />
                {[shipped ? t('已发货') : detail.payStatusName, detail.logisticsName || detail.shippingTypeName || t('快递配送')].filter(Boolean).join(' · ')}
              </div>
              <h2>{title}</h2>
              <p>{subtitle}</p>
              <div className="actions">
                {actions.toPay && <Link className="main" href={'/order/pay?id=' + orderId}>{t('立即付款')}</Link>}
                {actions.toComment && <Link className="main" href={'/member/comment/info?orderId=' + orderId}>{t('评价商品')}</Link>}
                {tracking && <button className={actions.toComment ? 'white' : 'main'} onClick={openShipping}><Truck size={17} />{t('查看物流')}</button>}
                {status === 1 && !tracking && <Link className="main" href={support}>{t('咨询发货进度')}</Link>}
                {actions.confirmReceipt && <button className="white" onClick={confirm}>{t('确认收货')}</button>}
                {actions.cancelOrder && <button className="white" onClick={cancel}>{t('取消订单')}</button>}
                {actions.cancelPaidRefund && <button className="white" onClick={refund}>{t('取消并退款')}</button>}
                {actions.delOrder && <button className="white" onClick={remove}>{t('删除订单')}</button>}
              </div>
            </div>
            {tracking && <button className="tracking" onClick={openShipping}>
              <span className="pin"><IconMapPinStroked /></span>
              <span><strong>{station || detail.logisticsName || t('查看物流详情')}</strong>
                <small>{[trace?.acceptTime || detail.shippingTime, detail.trackingNo && t('运单号') + ' ' + detail.trackingNo].filter(Boolean).join(' · ')}</small>
              </span><IconChevronRight />
            </button>}
          </section>
          <section className="box details">
            <div className="between section-title"><h2>{t('订单信息')}</h2><span className="tag">{detail.orderStatusName || title}</span></div>
            {(address || phone || detail.consignee) && <>
              <div className="row"><IconMapPinStroked />
                <b>{visible ? detail.consignee : detail.consignee && Array.from(detail.consignee)[0] + '**'}</b>
                {visible ? phone : phone.length >= 8 ? phone.slice(0, 3) + ' **** ' + phone.slice(-4) : phone && '****'}
                <button aria-label={visible ? t('隐藏收货信息') : t('显示收货信息')} onClick={() => setVisible(!visible)}>
                  {visible ? <IconEyeClosedStroked /> : <IconEyeOpenedStroked />}
                </button>
              </div>
              {address && <p className="address">{visible ? address : address.slice(0, Math.min(10, Math.max(0, address.length - 6))) + ' ******'}</p>}
              <div className="rule" />
            </>}
            <div className="info">
              <div><small>{t('订单编号')}</small><div className="row num">{detail.orderSn}
                {detail.orderSn && <button className="copy" aria-label={t('复制订单编号')} onClick={() => copy(detail.orderSn || '')}><IconCopyStroked /></button>}
              </div></div>
              <div><small>{t('下单时间')}</small>{detail.addTime}</div>
              <div><small>{t('配送方式')}</small>{detail.shippingTypeName || t('快递配送')}</div>
              <div><small>{t('支付方式')}</small>{payName}</div>
              {[1, 2].includes(status) && Number(detail.autoDeliveryDays) > 0 && (
                <div><small>{t('自动收货')}</small>{t('订单将在 {days} 天后自动收货', { days: detail.autoDeliveryDays })}</div>
              )}
              {detail.shop?.shopTitle && <div><small>{t('下单门店')}</small>{detail.shop.shopTitle}</div>}
              {detail.buyerNote && <div><small>{t('买家留言')}</small>{detail.buyerNote}</div>}
              {invoice && <div><small>{t('发票信息')}</small>{[invoice.invoiceTitle || invoice.title, invoice.taxNo, invoice.invoiceType].filter(Boolean).join(' · ')}</div>}
            </div>
          </section>
        </div>
        <OrderSummaryRail physical detail={detail} orderId={orderId} steps={steps} canApply={canApply}
          itemReturns={itemReturns} refundShipping={refundShipping} buyAgain={buyAgain} />
      </div>
    </div>
  );
}
