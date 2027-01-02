'use client';

import Link from 'next/link';
import { IconCheckCircleStroked, IconHelpCircleStroked, IconShoppingBagStroked } from '@douyinfe/semi-icons';
import { useTranslation } from 'react-i18next';
import { productHref } from '@/lib/link';
import { formatDisplayPriceWithExact as price } from '@/lib/currency';
import type { OrderDetail } from './OrderDetailClient';

export default function OrderSummaryRail({ detail, orderId, steps, canApply, buyAgain, physical, itemReturns, refundShipping }: {
  detail: OrderDetail;
  orderId: number;
  steps: (string | null | undefined)[][];
  canApply: boolean;
  buyAgain: () => void;
  physical?: boolean;
  itemReturns?: boolean;
  refundShipping?: boolean;
}) {
  const { t } = useTranslation();
  const items = detail.items || [];
  const actions = detail.availableActions || {};
  const balance = Number(detail.balance || 0);
  const pending = physical && Number(detail.payStatus) !== 2;
  const amountRows: [string, unknown][] = [
    [t('商品总额'), detail.productAmount ?? detail.totalAmount],
    [t('运费'), detail.shippingFee],
    [t('附加费用'), detail.serviceFee],
    [t('优惠券抵扣'), -Number(detail.couponAmount)],
    [t('积分抵扣'), -Number(detail.pointsAmount)],
    [t('优惠金额'), -Number(detail.discountAmount)],
    [t('余额支付'), balance],
    [t('在线支付'), detail.onlinePaidAmount],
    [t('线下支付'), detail.offlinePaidAmount],
    [t('信用支付'), detail.creditAmount],
  ];
  return (
    <div className="right">
      <section className="box summary">
        <h2 className="section-title">{t('商品与支付')}</h2>
        {items.map((item, i) => {
          const href = productHref(item) || '/search';
          const pic = item.picThumb || item.productPicThumb || item.picUrl;
          const sku = Array.isArray(item.skuData)
            ? item.skuData.map((s) => [s.name, s.value].filter(Boolean).join('：')).join(' / ')
            : item.skuData || item.skuValue;
          return (
            <div className="item" key={item.itemId || i}>
              <Link className="thumb" href={href}>
                {pic ? (
                  <img src={pic} alt={item.productName || ''} />
                ) : (
                  <IconShoppingBagStroked />
                )}
              </Link>
              <div>
                <Link className="name" href={href}>
                  {item.productName}
                </Link>
                <div className="spec">{sku || item.productSn}</div>
                {item.extraSkuData?.map((extra, j) => (
                  <div className="spec" key={j}>
                    {extra.attrName}：{extra.attrValue}
                    {physical && Number(extra.attrPrice) > 0 && ' +' + price(extra.attrPrice)}
                  </div>
                ))}
                <div className="between">
                  <b>{price(item.price)}</b>
                  {items.length > 1 && itemReturns && item.isGift === 0 && Number(item.quantity) > Number(item.aftersalesNumber || 0) && (
                    <Link className="item-return" href={'/member/return/info?orderId=' + orderId + '&itemId=' + item.itemId}>{t('申请售后')}</Link>
                  )}
                  <span className="muted">× {item.quantity}</span>
                </div>
              </div>
            </div>
          );
        })}
        <div className="rule" />
        {amountRows.map(([name, value], i) =>
          i === 0 || (physical && i === 1) || Number(value) ? (
            <div key={i} className="price">
              <span>{name}</span>
              {price(value)}
            </div>
          ) : null,
        )}
        <div className="total">
          {pending ? t('应付款') : t('实付款')}
          <b>{price(pending ? detail.unpaidAmount ?? detail.totalAmount : detail.totalAmount)}</b>
        </div>
        {(canApply || actions.rebuy || refundShipping) && (
          <div className="secondary">
            {canApply && (
              <Link href={'/member/return/info?orderId=' + orderId}>
                <IconHelpCircleStroked />
                {items.length > 1 ? t('整单售后') : t('申请售后')}
              </Link>
            )}
            {canApply && items.length > 1 && (
              <Link href={'/member/aftersales/apply?orderId=' + orderId}>
                {t('按商品售后')}
              </Link>
            )}
            {refundShipping && <Link href={'/member/return/info?orderId=' + orderId}>{t('申请退运费')}</Link>}
            {canApply && actions.rebuy && <i />}
            {actions.rebuy && (
              <button onClick={buyAgain}>
                <IconShoppingBagStroked />
                {t('再次购买')}
              </button>
            )}
          </div>
        )}
      </section>
      <section className="box timeline">
        <h2 className="section-title">{t('订单进度')}</h2>
        {steps.map(([name, stamp], i) => (
          <div className={i === 0 ? 'step current' : 'step'} key={i}>
            <span className="dot">{i > 0 && <IconCheckCircleStroked />}</span>
            <div className="between">
              <strong>{name}</strong>
              <time>{stamp}</time>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
