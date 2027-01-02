'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Modal, Toast } from '@douyinfe/semi-ui';
import {
  IconCopyStroked,
  IconEyeClosedStroked,
  IconEyeOpenedStroked,
  IconGiftStroked,
  IconShieldStroked,
  IconCustomerSupportStroked,
  IconCheckCircleStroked,
  IconShoppingBagStroked,
  IconHelpCircleStroked,
  IconArrowLeft,
  IconRefresh,
} from '@douyinfe/semi-icons';
import { useTranslation } from 'react-i18next';
import { apiPost } from '@/lib/client-api';
import { productHref } from '@/lib/link';
import { formatDisplayPriceWithExact as price } from '@/lib/currency';
import type { OrderDetail, OrderItem } from './OrderDetailClient';
import UpstreamDeliverySection from './UpstreamDeliverySection';
import './card-order-detail.scss';

type Card = NonNullable<OrderItem['eCard']>[number];
type Props = {
  detail: OrderDetail;
  orderId: number;
  payment: string;
  canApply: boolean;
  refresh: () => void;
  confirm: () => void;
  buyAgain: () => void;
  remove: () => void;
  cancelGift: () => void;
};

function textOf(card: Card) {
  return (
    card.linkUrl || [card.cardNumber, card.cardPassword || card.cardPwd].filter(Boolean).join(' ')
  );
}

function CardContent({ card, copy }: { card: Card; copy: (value: string) => void }) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const pwd = card.cardPassword || card.cardPwd;
  const link = card.linkUrl;
  const field = (title: string, value: string, secret = false) => (
    <div className="field">
      <span>{title}</span>
      <code>
        {secret && !visible ? (
          '•••• •••• ••••'
        ) : link && /^https?:\/\/[^\s/]+\S*$/i.test(link) ? (
          <a href={link} target="_blank" rel="noopener noreferrer">
            {link}
          </a>
        ) : (
          value
        )}
      </code>
      {secret && (
        <button
          aria-label={visible ? t('隐藏卡密') : t('显示卡密')}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <IconEyeClosedStroked /> : <IconEyeOpenedStroked />}
        </button>
      )}
      <button onClick={() => copy(value)}>
        <IconCopyStroked />
        {t('复制')}
      </button>
    </div>
  );
  return (
    <div className="card-entry">
      {link ? (
        field(t('发放内容'), link)
      ) : (
        <>
          {card.cardNumber && field(t('卡号'), card.cardNumber)}
          {pwd && field(t('卡密'), pwd, true)}
        </>
      )}
    </div>
  );
}

export default function CardOrderDetail({
  detail,
  orderId,
  payment,
  canApply,
  refresh,
  confirm,
  buyAgain,
  remove,
  cancelGift,
}: Props) {
  const { t } = useTranslation();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const items = detail.items || [],
    access = detail.digitalAccess,
    actions = detail.availableActions || {};
  const sealed = access?.mode === 'sealed' && !url;
  const gifted = access?.mode === 'gift' || !!url;
  const giftStatus = url ? 1 : (access?.giftStatus ?? detail.giftStatus);
  const pending = gifted && giftStatus === 1;
  const opened = !sealed && !gifted;
  const groups = opened
    ? items.map((item) => ({ item, cards: (item.eCard || []).filter(textOf) }))
    : [];
  const cards = groups.flatMap((group) => group.cards);
  const ready = sealed ? access?.ready : cards.length > 0;
  const shipped = Number(detail.orderStatus) === 2 || Number(detail.orderStatus) === 5;
  const quantity = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const balance = Number(detail.balance || 0);
  const payName =
    balance > 0
      ? balance >= Number(detail.totalAmount)
        ? t('账户余额')
        : t('账户余额') + ' + ' + payment
      : payment;
  const title = gifted
    ? pending
      ? t('等待好友领取')
      : giftStatus === 2
        ? t('好友已领取')
        : t('赠礼已结束')
    : sealed
      ? ready
        ? t('卡密已发放')
        : t('等待发放')
      : cards.length
        ? t('卡密已领取')
        : shipped
          ? t('订单已发货')
          : t('等待发放');
  const description = gifted
    ? pending
      ? url
        ? t('复制赠礼链接，发送给好友。')
        : t('可重新生成赠礼链接，发送给好友。')
      : detail.giftInfo?.closeReason || t('卡密仅领取人可见。')
    : sealed && ready
      ? t('共 {quantity} 件商品，您可以自己使用或送给好友。', { quantity })
      : cards.length
        ? t('请妥善保管下方的交付内容。')
        : shipped
          ? t('请查看下方交付信息。')
          : t('支付已完成，发放后可在本页查看。');
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      Toast.success(t('已复制'));
    } catch {
      Toast.error(t('复制失败，请手动复制'));
    }
  }
  function decide(share: boolean) {
    if (submitting.current) return;
    Modal.confirm({
      title: share
        ? pending
          ? t('重新生成赠礼链接？')
          : t('确认赠送好友？')
        : t('确认查看卡密？'),
      content: share
        ? pending
          ? t('新链接生成后，旧链接和二维码将失效。')
          : t('整笔订单将赠送给好友，送出后您将无法查看卡密。')
        : t('查看卡密后，整笔订单将无法再转赠。'),
      okText: share ? t('生成赠礼链接') : t('确认查看'),
      cancelText: t('取消'),
      onOk: async () => {
        if (submitting.current) return;
        submitting.current = true;
        setBusy(true);
        try {
          const result = await apiPost<{ token?: string }>('order/gift/decision', {
            orderId,
            share,
          });
          if (share && result?.token)
            setUrl(
              window.location.origin +
                '/mobile/pages/order/giftClaim?token=' +
                encodeURIComponent(result.token),
            );
          else refresh();
        } catch (error) {
          Toast.error(error instanceof Error ? error.message : t('操作失败，请刷新重试'));
        } finally {
          submitting.current = false;
          setBusy(false);
        }
      },
    });
  }
  const steps = [
    ...(Number(detail.orderStatus) === 5 ? [[t('已完成'), detail.receivedTime]] : []),
    ...(gifted ? [[title, detail.giftInfo?.claimTime]] : []),
    ...(shipped || ready ? [[t('卡密已发放'), detail.shippingTime]] : []),
    [t('支付成功'), detail.payTime],
    [t('提交订单'), detail.addTime],
  ];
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
    <div className="nt-card-order">
      <div className="between heading">
        <div className="row">
          <Link
            className="back"
            href="/member/order/list"
            aria-label={t('返回订单列表')}
            title={t('返回订单列表')}
          >
            <IconArrowLeft aria-hidden />
          </Link>
          <h1>{t('订单详情')}</h1>
        </div>
        <Link
          className="support"
          href={
            '/member/feedback/asklist?orderId=' +
            orderId +
            '&orderSn=' +
            encodeURIComponent(detail.orderSn || '')
          }
        >
          <IconCustomerSupportStroked />
          {t('咨询客服')}
        </Link>
      </div>
      <div className="grid">
        <div className="left">
          <section className={'box hero' + (sealed ? '' : ' opened')}>
            <div className="feature">
              <div className="art" aria-hidden="true" />
              <div className="label">
                <IconCheckCircleStroked />
                {t('支付成功')} · {t('自动发货')}
              </div>
              <h2>{title}</h2>
              <p>{description}</p>
              {(sealed || (pending && !url)) && (
                <div className="actions">
                  {sealed &&
                    (ready ? (
                      <button className="main" disabled={busy} onClick={() => decide(false)}>
                        <IconEyeOpenedStroked />
                        {t('查看卡密')}
                      </button>
                    ) : (
                      <button className="main" onClick={refresh}>
                        <IconRefresh />
                        {t('刷新状态')}
                      </button>
                    ))}
                  <button
                    className={sealed ? 'white' : 'main'}
                    disabled={busy}
                    onClick={() => decide(true)}
                  >
                    <IconGiftStroked />
                    {sealed ? t('赠送好友') : t('重新生成链接')}
                  </button>
                </div>
              )}
            </div>
            {url && (
              <div className="cards">
                <div className="field">
                  <code>{url}</code>
                  <button onClick={() => copy(url)}>
                    <IconCopyStroked />
                    {t('复制')}
                  </button>
                </div>
              </div>
            )}
            {cards.length > 0 && (
              <div className="cards">
                {groups.map(
                  ({ item, cards: rows }, i) =>
                    rows.length > 0 && (
                      <div key={item.itemId || i}>
                        {items.length > 1 && <h3>{item.productName}</h3>}
                        {rows.map((card, j) => (
                          <CardContent key={j} card={card} copy={copy} />
                        ))}
                      </div>
                    ),
                )}
                <div className="actions">
                  <button className="main" onClick={() => copy(cards.map(textOf).join('\n'))}>
                    <IconCopyStroked />
                    {t('复制全部')}
                  </button>
                </div>
              </div>
            )}
            {opened && (
              <UpstreamDeliverySection
                orderId={orderId}
                deliveredItems={groups
                  .filter((group) => group.cards.length)
                  .map((group) => group.item.itemId)}
              />
            )}
            <div className="notice">
              <IconShieldStroked />
              {sealed
                ? t('查看卡密后，整笔订单将无法再转赠。')
                : gifted
                  ? pending
                    ? t('请仅将链接分享给指定好友。')
                    : t('赠礼链接已失效。')
                  : t('请妥善保管卡密，不要将卡号、卡密或截图发送给他人。')}
            </div>
          </section>
          <section className="box details">
            <div className="between section-title">
              <h2>{t('订单信息')}</h2>
              <span className="tag">
                {Number(detail.orderStatus) === 2 && actions.confirmReceipt && !gifted
                  ? t('待确认收货')
                  : detail.orderStatusName}
              </span>
            </div>
            <div className="info">
              <div>
                <small>{t('订单编号')}</small>
                <div className="row num">
                  {detail.orderSn}
                  <button
                    className="copy"
                    aria-label={t('复制订单编号')}
                    onClick={() => copy(detail.orderSn || '')}
                  >
                    <IconCopyStroked />
                  </button>
                </div>
              </div>
              <div>
                <small>{t('下单时间')}</small>
                {detail.addTime}
              </div>
              <div>
                <small>{t('交付方式')}</small>
                {t('电子卡密 · 自动发货')}
              </div>
              <div>
                <small>{t('支付方式')}</small>
                {payName}
              </div>
              {detail.buyerNote && (
                <div>
                  <small>{t('买家留言')}</small>
                  {detail.buyerNote}
                </div>
              )}
              {detail.invoiceData && (
                <div>
                  <small>{t('发票信息')}</small>
                  {[
                    detail.invoiceData.invoiceTitle || detail.invoiceData.title,
                    detail.invoiceData.taxNo,
                    detail.invoiceData.invoiceType,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              )}
              {pending && detail.giftInfo?.expireTime && (
                <div>
                  <small>{t('赠礼有效期至')}</small>
                  {detail.giftInfo.expireTime}
                </div>
              )}
            </div>
            {(actions.confirmReceipt || actions.delOrder || actions.toComment || pending) && (
              <>
                <div className="rule" />
                <div className="between receipt">
                  <span className="muted">{sealed ? t('确认收货不会自动查看卡密。') : ''}</span>
                  <div className="row">
                    {pending && <button onClick={cancelGift}>{t('取消送礼物')}</button>}
                    {actions.delOrder && <button onClick={remove}>{t('删除订单')}</button>}
                    {actions.toComment && (
                      <Link href={'/member/comment/info?orderId=' + orderId}>{t('评价')}</Link>
                    )}
                    {actions.confirmReceipt && !gifted && (
                      <button className="outline" onClick={confirm}>
                        {t('确认收货')}
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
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
                      </div>
                    ))}
                    <div className="between">
                      <b>{price(item.price)}</b>
                      <span className="muted">× {item.quantity}</span>
                    </div>
                  </div>
                </div>
              );
            })}
            <div className="rule" />
            {amountRows.map(([name, value], i) =>
              i === 0 || Number(value) ? (
                <div key={i} className="price">
                  <span>{name}</span>
                  {price(value)}
                </div>
              ) : null,
            )}
            <div className="total">
              {t('实付款')}
              <b>{price(detail.totalAmount)}</b>
            </div>
            {(canApply || actions.rebuy) && (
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
      </div>
    </div>
  );
}
