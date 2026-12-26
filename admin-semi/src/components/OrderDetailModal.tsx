import { useEffect, useState } from 'react';
import {
  Avatar,
  Banner,
  Button,
  Dropdown,
  Form,
  Input,
  InputNumber,
  Select,
  Modal,
  SideSheet,
  Space,
  Table,
  Tag,
  TextArea,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { apiGet, apiPost, isDemo } from '../api';
import { useI18n } from '../i18n';
import {
  DeliveryPhotoSection,
  EditConsigneeModal,
  EditProductModal,
  EditShippingModal,
  LogisticsTraceModal,
  OperationLogModal,
  PaymentLogModal,
  SubOrderModal,
} from './OrderExtraDialogs';
import ProactiveRefundModal from './ProactiveRefundModal';
import SfRiderActions from './SfRiderActions';
import OfflinePaymentConfirmModal from './OfflinePaymentConfirmModal';

const { Text } = Typography;

interface OrderItem {
  itemId: number;
  productName: string;
  productSn: string;
  picThumb: string;
  price: string;
  quantity: number;
  deliveryQuantity: number;
  /** 成本价快照（下单时点冻结）；null/缺失=未知（存量订单），不冒充 */
  costPrice?: string | number | null;
}

interface OrderDetail extends Record<string, any> {
  orderId: number;
  orderSn: string;
  orderStatus: number;
  orderStatusName: string;
  payStatusName: string;
  shippingStatusName: string;
  consignee: string;
  mobile: string;
  address: string;
  buyerNote: string;
  adminNote: string;
  totalAmount: string;
  paidAmount: string;
  productAmount: string;
  shippingFee: string;
  invoiceFee: string;
  serviceFee: string;
  discountAmount: string;
  couponAmount: string;
  addTime: string;
  payTime: string;
  shippingTime: string;
  logisticsName: string;
  trackingNo: string;
  items: OrderItem[];
}

interface OrderShipment {
  shipmentId: number;
  orderId: number;
  shipmentNo: number;
  shippingMethod: number;
  logisticsName: string;
  trackingNo: string;
  shippingTime: number;
  legacy: boolean;
  items: Array<{ orderItemId: number; productName: string; quantity: number }>;
}

interface LogisticsOption {
  id: number;
  name: string;
}

interface OrderDetailModalProps {
  visible: boolean;
  orderId?: number;
  onCancel: () => void;
  onChanged: () => void;
  closeOnEsc?: boolean;
}

const statusColor: Record<string, string> = {
  待付款: 'orange',
  待发货: 'blue',
  待收货: 'cyan',
  已完成: 'green',
  已取消: 'grey',
};

export default function OrderDetailModal({ visible, orderId, onCancel, onChanged, closeOnEsc = false }: OrderDetailModalProps) {
  const { t } = useI18n();
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [logistics, setLogistics] = useState<LogisticsOption[]>([]);
  const [deliverOpen, setDeliverOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [moneyOpen, setMoneyOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [consigneeOpen, setConsigneeOpen] = useState(false);
  const [shippingOpen, setShippingOpen] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  const [subOrderOpen, setSubOrderOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [payLogOpen, setPayLogOpen] = useState(false);
  const [traceOpen, setTraceOpen] = useState(false);
  const [proactiveOpen, setProactiveOpen] = useState(false);
  const [offlineConfirmOpen, setOfflineConfirmOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [parcelOpen, setParcelOpen] = useState(false);
  const [parcelLogisticsId, setParcelLogisticsId] = useState<number | undefined>(undefined);
  const [parcelTrackingNo, setParcelTrackingNo] = useState('');
  const [parcelQty, setParcelQty] = useState<Record<number, number>>({});

  useEffect(() => {
    if (!visible || !orderId) return;
    let alive = true;
    apiGet<OrderDetail>('/order/order/detail', { id: orderId })
      .then((result) => alive && setDetail(result))
      .catch((error) => alive && Toast.error({ content: error.message }));
    apiGet<{ records: Array<{ logisticsId: number; logisticsName: string }> }>(
      '/setting/logisticsCompany/list',
      { page: 1, size: 100 },
    )
      .then((result) => {
        if (!alive) return;
        setLogistics(
          (result.records || []).map((item) => ({ id: item.logisticsId, name: item.logisticsName })),
        );
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [visible, orderId, reloadKey]);

  const refresh = () => {
    setReloadKey((key) => key + 1);
    onChanged();
  };

  const deleted = detail?.isDel === 1;
  const canDeliver = detail?.availableActions?.deliver === true;
  const canCancel = detail?.availableActions?.cancelOrder === true;
  const canConfirmOfflinePayment = detail?.availableActions?.confirmOfflinePayment === true;
  // 供应商订单：本人可自助改配送/取消，其他视角后端标受限，置灰+原因
  const vendorRestricted = detail?.availableActions?.vendorOrderRestricted === true;
  const canModifyShipping = detail?.availableActions?.modifyShippingInfo === true;
  const vendorRestrictedReason = t('供应商订单由供应商本人维护，当前账号不可改配送/取消');
  const canModifyMoney = detail?.availableActions?.modifyOrderMoney === true;
  // 主动退款【我方新增】：已支付（2）/退款中（3）且待发货/已发货/已完成
  const canProactiveRefund =
    detail != null &&
    (Number(detail.payStatus) === 2 || Number(detail.payStatus) === 3) &&
    (Number(detail.orderStatus) === 1 || Number(detail.orderStatus) === 2 || Number(detail.orderStatus) === 5);

  return (
    <>
      <SideSheet
        title={t('订单详情')}
        closeOnEsc={closeOnEsc && ![deliverOpen, noteOpen, moneyOpen, cancelOpen, consigneeOpen, shippingOpen,
          productOpen, subOrderOpen, logOpen, payLogOpen, traceOpen, proactiveOpen, offlineConfirmOpen, moreOpen, parcelOpen].some(Boolean)}
        visible={visible}
        onCancel={onCancel}
        width="min(900px, 100vw)"
        placement="right"
        bodyStyle={{ padding: '8px 24px 20px', overflowY: 'auto' }}
        footer={deleted || !detail ? <Button onClick={onCancel}>{t('关闭')}</Button> :
          <Space>
            <Button onClick={() => setNoteOpen(true)}>{t('备注')}</Button>
            {canModifyMoney && <Button onClick={() => setMoneyOpen(true)}>{t('改价')}</Button>}
            <Button onClick={() => setConsigneeOpen(true)}>{t('修改收货人')}</Button>
            <Button
              disabled={vendorRestricted || !canModifyShipping}
              title={vendorRestricted ? vendorRestrictedReason : undefined}
              onClick={() => setShippingOpen(true)}
            >
              {t('修改物流')}
            </Button>
            <Button onClick={() => setProductOpen(true)}>{t('修改商品')}</Button>
            <Dropdown
              trigger="click"
              position="topRight"
              render={
                <Dropdown.Menu>
                  <Dropdown.Item onClick={() => { setMoreOpen(false); setSubOrderOpen(true); }}>{t('子订单')}</Dropdown.Item>
                  <Dropdown.Item onClick={() => { setMoreOpen(false); setLogOpen(true); }}>{t('操作日志')}</Dropdown.Item>
                  <Dropdown.Item onClick={() => { setMoreOpen(false); setPayLogOpen(true); }}>{t('支付记录')}</Dropdown.Item>
                  <Dropdown.Item onClick={() => { setMoreOpen(false); setTraceOpen(true); }}>{t('物流跟踪')}</Dropdown.Item>
                </Dropdown.Menu>
              }
            >
              <Button onClick={() => setMoreOpen((open) => !open)}>{t('更多')}</Button>
            </Dropdown>
            {canProactiveRefund && (
              <Button type="warning" theme="borderless" onClick={() => setProactiveOpen(true)}>
                {t('主动退款')}
              </Button>
            )}
            {canConfirmOfflinePayment && (
              <Button type="danger" theme="borderless" onClick={() => setOfflineConfirmOpen(true)}>
                {t('确认收款')}
              </Button>
            )}
            {(canCancel || vendorRestricted) && (
              <Button
                type="danger"
                theme="borderless"
                disabled={vendorRestricted}
                title={vendorRestricted ? vendorRestrictedReason : undefined}
                onClick={() => setCancelOpen(true)}
              >
                {t('取消订单')}
              </Button>
            )}
            {canDeliver && (
              <Button theme="solid" type="primary" onClick={() => setDeliverOpen(true)}>
                {t('发货')}
              </Button>
            )}
            <Button onClick={onCancel}>{t('关闭')}</Button>
          </Space>
        }
      >
        {detail && (
          <div className="order-detail">
            <div className="order-detail-hero">
              <div>
                <div className="order-detail-label">{t('订单号')}</div>
                <div className="order-detail-number mono">{detail.orderSn}</div>
                <div className="order-detail-time">
                  {t('下单时间')} {detail.addTime || '-'}
                </div>
                {(detail as { deliveryTimeText?: string | null }).deliveryTimeText ? (
                  <div className="order-detail-time">
                    {t('送达时段')} {(detail as { deliveryTimeText?: string | null }).deliveryTimeText}
                  </div>
                ) : null}
              </div>
              <Space wrap>
                <Tag color={(statusColor[detail.orderStatusName] || 'blue') as any}>
                  {t(detail.orderStatusName || '-')}
                </Tag>
                <Tag color="green">{t(detail.payStatusName || '-')}</Tag>
                {detail.shippingStatusName && <Tag color="cyan">{t(detail.shippingStatusName)}</Tag>}
                {detail.afterSalesIng ? <Tag color="orange">{t('售后中')}</Tag> : null}
                {detail.fundMode === 2 ? (
                  <Tag color="purple">{t(detail.fundModeName || '总部统收')}</Tag>
                ) : null}
              </Space>
            </div>

            <div className="order-detail-grid">
              <div className="order-detail-card">
                <div className="order-detail-card-title">{t('收货信息')}</div>
                <div className="order-info-row">
                  <span>{t('收货人')}</span>
                  <b>{detail.consignee || '-'}</b>
                </div>
                <div className="order-info-row">
                  <span>{t('联系电话')}</span>
                  <b>{detail.mobile || '-'}</b>
                </div>
                <div className="order-info-row is-block">
                  <span>{t('收货地址')}</span>
                  <b>{detail.address || '-'}</b>
                </div>
              </div>

              <div className="order-detail-card">
                <div className="order-detail-card-title">{t('订单信息')}</div>
                <div className="order-info-row">
                  <span>{t('支付方式')}</span>
                  <b>{detail.payName || detail.payStatusName || '-'}</b>
                </div>
                <div className="order-info-row">
                  <span>{t('资金模式')}</span>
                  <b>{t(detail.fundModeName || (detail.fundMode === 2 ? '总部统收' : '门店入账'))}</b>
                </div>
                <div className="order-info-row">
                  <span>{t('支付时间')}</span>
                  <b>{detail.payTime || '-'}</b>
                </div>
                <div className="order-info-row">
                  <span>{t('发货时间')}</span>
                  <b>{detail.shippingTime || '-'}</b>
                </div>
                <div className="order-info-row">
                  <span>{t('物流公司')}</span>
                  <b>{detail.logisticsName || '-'}</b>
                </div>
                <div className="order-info-row">
                  <span>{t('物流单号')}</span>
                  <b className="mono">{detail.trackingNo || '-'}</b>
                </div>
              </div>
            </div>

            <div className="order-detail-card order-detail-goods">
              <div className="order-detail-card-title">{t('商品明细')}</div>
              <Table
                dataSource={detail.items || []}
                pagination={false}
                rowKey="itemId"
                columns={[
                  {
                    title: t('商品'),
                    dataIndex: 'productName',
                    render: (value: string, record: OrderItem) => (
                      <div className="product-cell">
                        {record.picThumb ? (
                          <Avatar shape="square" src={record.picThumb} size="small" />
                        ) : (
                          <div className="product-thumb">W</div>
                        )}
                        <div>
                          <div>{value}</div>
                          <Text type="tertiary" size="small">
                            {record.productSn}
                          </Text>
                        </div>
                      </div>
                    ),
                  },
                  { title: t('单价'), dataIndex: 'price', width: 110, render: (value: string) => `¥ ${value}` },
                  { title: t('数量'), dataIndex: 'quantity', width: 70 },
                  { title: t('已发货'), dataIndex: 'deliveryQuantity', width: 80 },
                  {
                    // 成本快照消费面：单件成本 + 单件毛利参考（售价-成本，未扣运费/优惠/佣金/税费）
                    title: t('成本价/毛利参考'),
                    dataIndex: 'costPrice',
                    width: 150,
                    render: (_: unknown, record: OrderItem) => {
                      if (record.costPrice === null || record.costPrice === undefined || record.costPrice === '') {
                        return <Text type="tertiary" size="small">{t('未知')}</Text>;
                      }
                      const cost = Number(record.costPrice);
                      const margin = Number(record.price || 0) - cost;
                      return (
                        <div>
                          <div>¥ {cost.toFixed(2)}</div>
                          <Text type={margin < 0 ? 'danger' : 'tertiary'} size="small">
                            {t('毛利')} ¥ {margin.toFixed(2)}
                          </Text>
                        </div>
                      );
                    },
                  },
                ]}
              />

              <Text type="tertiary" size="small" style={{ display: 'block', marginTop: 8 }}>
                {t('成本价为下单时点快照（供应商行取供货价），存量订单显示未知；毛利参考=单价-成本价，未扣运费、优惠、佣金与税费。')}
              </Text>
              <div className="order-detail-summary">
                <div>
                  <span>{t('商品金额')}</span>
                  <b>¥ {detail.productAmount}</b>
                </div>
                <div>
                  <span>{t('运费')}</span>
                  <b>¥ {detail.shippingFee}</b>
                </div>
                <div>
                  <span>{t('优惠')}</span>
                  <b>- ¥ {detail.discountAmount || detail.couponAmount}</b>
                </div>
                <div className="order-detail-total">
                  <span>{t('实付金额')}</span>
                  <b>¥ {detail.totalAmount}</b>
                </div>
              </div>
            </div>

            {Array.isArray(detail.shipments) && detail.shipments.length > 0 && (
              <div className="order-detail-card">
                <div className="order-detail-card-title">
                  {t('包裹')}（{detail.shipments.length}）
                  {!deleted && (Number(detail.orderStatus) === 2 || Number(detail.orderStatus) === 5) && (
                    <Button
                      theme="borderless"
                      size="small"
                      style={{ marginLeft: 8 }}
                      onClick={() => setParcelOpen(true)}
                    >
                      {t('追加包裹')}
                    </Button>
                  )}
                </div>
                {(detail.shipments as OrderShipment[]).map((parcel) => (
                  <div key={`${parcel.orderId}-${parcel.shipmentId}-${parcel.shipmentNo}`} className="order-info-row is-block">
                    <span>
                      {t('包裹')} {parcel.shipmentNo}
                      {parcel.legacy ? `（${t('历史快照')}）` : ''}
                    </span>
                    <b>
                      {parcel.logisticsName || '-'}
                      {parcel.trackingNo ? ` · ${parcel.trackingNo}` : ''}
                      {parcel.shippingTime
                        ? ` · ${new Date(parcel.shippingTime * 1000).toLocaleString()}`
                        : ''}
                      {parcel.items.length > 0
                        ? ` · ${parcel.items.map((i) => `${i.productName}×${i.quantity}`).join('、')}`
                        : ''}
                    </b>
                  </div>
                ))}
              </div>
            )}

            {detail.proxySplit && (
              <div className="order-detail-card">
                <div className="order-detail-card-title">{t('跨店履约分成')}</div>
                <div className="order-info-row is-block">
                  <span>{t('下单店')}</span>
                  <b>{detail.proxySplit.proxyShopTitle || detail.proxySplit.proxyShopId}</b>
                </div>
                <div className="order-info-row is-block">
                  <span>{t('履约门店')}</span>
                  <b>
                    {detail.proxySplit.hallStatus === 1
                      ? t('接单大厅待接单')
                      : detail.proxySplit.fulfillShopTitle || detail.proxySplit.fulfillShopId}
                  </b>
                </div>
                {detail.proxySplit.hallStatus > 0 && (
                  <div className="order-info-row is-block">
                    <span>{t('接单状态')}</span>
                    <b>
                      {detail.proxySplit.hallStatus === 1
                        ? t('待接单')
                        : detail.proxySplit.hallStatus === 2
                          ? t('已接单')
                          : detail.proxySplit.hallStatus === 3
                            ? t('已备货')
                            : t('已关闭')}
                      {detail.proxySplit.assignType === 1
                        ? `（${t('抢单')}）`
                        : detail.proxySplit.assignType === 2
                          ? `（${t('派单')}）`
                          : detail.proxySplit.assignType === 3
                            ? `（${t('超时改派')}）`
                            : ''}
                      {detail.proxySplit.reassignCount > 0
                        ? ` · ${t('改派 {count} 次', { count: detail.proxySplit.reassignCount })}`
                        : ''}
                    </b>
                  </div>
                )}
                <div className="order-info-row is-block">
                  <span>{t('分成比例（平台/下单店/履约店）')}</span>
                  <b>
                    {detail.proxySplit.platformRate}% / {detail.proxySplit.proxyRate}% /{' '}
                    {detail.proxySplit.fulfillRate}%
                  </b>
                </div>
                {detail.proxySplit.splitStatus === 1 ? (
                  <div className="order-info-row is-block">
                    <span>{t('分成金额（平台/下单店/履约店）')}</span>
                    <b>
                      ¥ {detail.proxySplit.platformAmount} / ¥ {detail.proxySplit.proxyAmount} / ¥{' '}
                      {detail.proxySplit.fulfillAmount}
                    </b>
                  </div>
                ) : (
                  <div className="order-info-row is-block">
                    <span>{t('分成状态')}</span>
                    <b>
                      {detail.proxySplit.splitStatus === 2
                        ? t('已跳过（线上分账渠道）')
                        : t('待分成（订单完成结算时执行）')}
                    </b>
                  </div>
                )}
              </div>
            )}

            <div className="order-detail-card">
              <div className="order-detail-card-title">{t('备注信息')}</div>
              <div className="order-info-row is-block">
                <span>{t('买家备注')}</span>
                <b>{detail.buyerNote || '-'}</b>
              </div>
              <div className="order-info-row is-block">
                <span>{t('商家备注')}</span>
                <b>{detail.adminNote || '-'}</b>
              </div>
            </div>

            {/* FIX2-B 顺丰同城（原版有 v5.8.67）：状态回显 + 呼叫/取消/查状态，
                未启用/无凭据时置灰并展示门禁原因。 */}
            {!deleted && <div className="order-detail-card">
              <div className="order-detail-card-title">{t('顺丰同城配送')}</div>
              <SfRiderActions orderId={detail.orderId} onChanged={refresh} />
            </div>}

            {/* FIX2-B 改约记录（原版有 v5.8.67）：预约/自提改约审计展示。 */}
            <RescheduleLogSection orderId={detail.orderId} />

            <DeliveryPhotoSection detail={detail} />
          </div>
        )}
      </SideSheet>

      <EditConsigneeModal
        visible={consigneeOpen}
        detail={detail}
        onCancel={() => setConsigneeOpen(false)}
        onSuccess={() => {
          setConsigneeOpen(false);
          refresh();
        }}
      />

      <EditShippingModal
        visible={shippingOpen}
        detail={detail}
        logistics={logistics}
        onCancel={() => setShippingOpen(false)}
        onSuccess={() => {
          setShippingOpen(false);
          refresh();
        }}
      />

      <EditProductModal
        visible={productOpen}
        detail={detail}
        onCancel={() => setProductOpen(false)}
        onSuccess={() => {
          setProductOpen(false);
          refresh();
        }}
      />

      <ProactiveRefundModal
        visible={proactiveOpen}
        orderId={orderId}
        onCancel={() => setProactiveOpen(false)}
        onSuccess={refresh}
      />

      {offlineConfirmOpen && detail && (
        <OfflinePaymentConfirmModal
          orderId={detail.orderId}
          claimId={detail.offlinePaymentClaimId || undefined}
          claimStatus={detail.offlinePaymentClaimStatus}
          onClose={() => setOfflineConfirmOpen(false)}
          onSaved={() => {
            setOfflineConfirmOpen(false);
            refresh();
          }}
        />
      )}

      <SubOrderModal visible={subOrderOpen} detail={detail} onCancel={() => setSubOrderOpen(false)} />
      <OperationLogModal visible={logOpen} detail={detail} onCancel={() => setLogOpen(false)} />
      <PaymentLogModal visible={payLogOpen} detail={detail} onCancel={() => setPayLogOpen(false)} />
      <LogisticsTraceModal visible={traceOpen} detail={detail} onCancel={() => setTraceOpen(false)} />

      <DeliverModal
        visible={deliverOpen}
        detail={detail}
        logistics={logistics}
        onCancel={() => setDeliverOpen(false)}
        onSuccess={() => {
          setDeliverOpen(false);
          refresh();
          onCancel();
        }}
      />

      <OrderNoteModal
        visible={noteOpen}
        detail={detail}
        onCancel={() => setNoteOpen(false)}
        onSuccess={() => {
          setNoteOpen(false);
          refresh();
        }}
      />

      <OrderMoneyModal
        visible={moneyOpen}
        detail={detail}
        onCancel={() => setMoneyOpen(false)}
        onSuccess={() => {
          setMoneyOpen(false);
          refresh();
        }}
      />

      <Modal
        title={t('追加包裹（一单多运单）')}
        visible={parcelOpen}
        onCancel={() => setParcelOpen(false)}
        width={560}
        footer={
          <Space>
            <Button onClick={() => setParcelOpen(false)}>{t('取消')}</Button>
            <Button
              type="primary"
              disabled={!parcelLogisticsId || !parcelTrackingNo.trim()}
              onClick={async () => {
                if (!detail) return;
                const items = (detail.items || [])
                  .map((item) => ({ itemId: item.itemId, quantity: parcelQty[item.itemId] || 0 }))
                  .filter((item) => item.quantity > 0);
                if (items.length === 0) {
                  Toast.warning({ content: t('请选择包裹内商品及数量') });
                  return;
                }
                try {
                  await apiPost('/order/order/shipment/add', {
                    orderId: detail.orderId,
                    shippingMethod: 1,
                    logisticsId: parcelLogisticsId,
                    trackingNo: parcelTrackingNo.trim(),
                    items,
                  });
                  Toast.success({ content: t('包裹已追加') });
                  setParcelOpen(false);
                  setParcelTrackingNo('');
                  setParcelQty({});
                  refresh();
                } catch (error) {
                  Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
                }
              }}
            >
              {t('追加包裹')}
            </Button>
          </Space>
        }
      >
        <Space vertical align="start" style={{ width: '100%' }}>
          <Text type="tertiary">{t('分箱发货时追加新运单；累计包裹数量不能超过购买数量。')}</Text>
          <Select
            placeholder={t('请选择物流公司')}
            style={{ width: '100%' }}
            value={parcelLogisticsId}
            onChange={(v) => setParcelLogisticsId(Number(v))}
            optionList={logistics.map((item) => ({ label: item.name, value: item.id }))}
          />
          <Input
            placeholder={t('物流单号')}
            value={parcelTrackingNo}
            onChange={setParcelTrackingNo}
          />
          {(detail?.items || []).map((item) => (
            <Space key={item.itemId}>
              <Text style={{ minWidth: 260 }}>{`${item.productName}（${t('购买')} ${item.quantity}）`}</Text>
              <InputNumber
                min={0}
                max={item.quantity}
                value={parcelQty[item.itemId] || 0}
                onChange={(v) =>
                  setParcelQty((prev) => ({ ...prev, [item.itemId]: Number(v) || 0 }))
                }
              />
            </Space>
          ))}
        </Space>
      </Modal>

      <OrderCancelModal
        visible={cancelOpen}
        detail={detail}
        onCancel={() => setCancelOpen(false)}
        onSuccess={() => {
          setCancelOpen(false);
          onChanged();
          onCancel();
        }}
      />
    </>
  );
}

export function DeliverModal({
  visible,
  detail,
  logistics,
  onCancel,
  onSuccess,
}: {
  visible: boolean;
  detail: { orderId: number; orderSn: string; afterSalesIng?: number; items?: Array<{ itemId?: number; quantity?: number; deliveryQuantity?: number }> } | null;
  logistics: LogisticsOption[];
  onCancel: () => void;
  onSuccess: () => void;
}) {
  const { t } = useI18n();
  const [formApi, setFormApi] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible && formApi) formApi.reset();
  }, [visible, formApi]);

  const submit = async () => {
    if (isDemo()) {
      Toast.warning({ content: t('演示模式不支持发货') });
      return;
    }
    if (!detail || !formApi) return;
    let values: Record<string, any>;
    try {
      values = await formApi.validate();
    } catch {
      return;
    }
    setSaving(true);
    try {
      const deliverData = (detail.items || [])
        .map((item) => ({
          itemId: item.itemId,
          toDeliveryQuantity: Math.max(0, Number(item.quantity) - Number(item.deliveryQuantity || 0)),
        }))
        .filter((item) => item.itemId && item.toDeliveryQuantity > 0);
      if (!deliverData.length) {
        Toast.warning(t('没有可发货的商品，请刷新订单'));
        return;
      }
      await apiPost('/order/order/deliver', {
        id: detail.orderId,
        shippingMethod: 1,
        logisticsId: values.logisticsId,
        trackingNo: values.trackingNo,
        deliverData,
      });
      Toast.success({ content: t('发货成功') });
      onSuccess();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('发货失败') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={t('订单发货') + ' · ' + (detail?.orderSn || '')}
      visible={visible}
      onCancel={onCancel}
      width={520}
      footer={
        <Space>
          <Button onClick={onCancel}>{t('取消')}</Button>
          <Button theme="solid" type="primary" loading={saving} onClick={submit}>
            {t('确认发货')}
          </Button>
        </Space>
      }
    >
      {detail?.afterSalesIng ? (
        <Banner
          type="warning"
          closeIcon={null}
          description={t('该订单有进行中的售后，发货前请先确认售后处理情况，避免误发')}
          style={{ marginBottom: 12 }}
        />
      ) : null}
      <Form getFormApi={setFormApi} labelPosition="top">
        <Form.Select
          field="logisticsId"
          label={t('物流公司')}
          placeholder={t('请选择物流公司')}
          filter
          optionList={logistics.map((item) => ({ label: item.name, value: item.id }))}
          rules={[{ required: true, message: t('请选择物流公司') }]}
        />
        <Form.Input
          field="trackingNo"
          label={t('快递单号')}
          placeholder={t('请输入快递单号')}
          rules={[{ required: true, message: t('请输入快递单号') }]}
        />
      </Form>
      <Text type="tertiary" size="small">
        {t('发货数量按未发货数量自动填充。')}
      </Text>
    </Modal>
  );
}

export function OrderNoteModal({
  visible,
  detail,
  onCancel,
  onSuccess,
}: {
  visible: boolean;
  detail: { orderId: number; adminNote?: string; mark?: number } | null;
  onCancel: () => void;
  onSuccess: () => void;
}) {
  const { t } = useI18n();
  const [formApi, setFormApi] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible && formApi && detail) {
      formApi.setValues({ adminNote: detail.adminNote || '', mark: detail.mark || 0 }, { isOverride: true });
    }
  }, [visible, formApi, detail]);

  const submit = async () => {
    if (!detail) return;
    if (isDemo()) {
      Toast.warning(t('演示模式不支持该操作'));
      return;
    }
    let values: Record<string, any>;
    try {
      values = await formApi.validate();
    } catch {
      return;
    }
    setSaving(true);
    try {
      await apiPost('/order/order/setAdminNote', {
        id: detail.orderId,
        adminNote: values.adminNote,
        mark: values.mark,
      });
      Toast.success({ content: t('备注已保存') });
      onSuccess();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={t('订单备注')}
      visible={visible}
      onCancel={onCancel}
      width={520}
      footer={
        <Space>
          <Button onClick={onCancel}>{t('取消')}</Button>
          <Button theme="solid" type="primary" loading={saving} onClick={submit}>
            {t('保存')}
          </Button>
        </Space>
      }
    >
      <Form getFormApi={setFormApi} labelPosition="top">
        <Form.Select
          field="mark"
          label={t('订单标记')}
          optionList={[
            { label: t('无标记'), value: 0 },
            { label: t('红色'), value: 1 },
            { label: t('黄色'), value: 2 },
            { label: t('绿色'), value: 3 },
            { label: t('蓝色'), value: 4 },
            { label: t('紫色'), value: 5 },
          ]}
        />
        <Form.TextArea
          field="adminNote"
          label={t('商家备注')}
          placeholder={t('仅后台可见')}
          autosize={{ minRows: 4, maxRows: 8 }}
        />
      </Form>
    </Modal>
  );
}

function OrderMoneyModal({
  visible,
  detail,
  onCancel,
  onSuccess,
}: {
  visible: boolean;
  detail: OrderDetail | null;
  onCancel: () => void;
  onSuccess: () => void;
}) {
  const { t } = useI18n();
  const [formApi, setFormApi] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible && formApi && detail) {
      formApi.setValues(
        {
          shippingFee: Number(detail.shippingFee || 0),
          invoiceFee: Number(detail.invoiceFee || 0),
          serviceFee: Number(detail.serviceFee || 0),
          discountAmount: Number(detail.discountAmount || 0),
        },
        { isOverride: true },
      );
    }
  }, [visible, formApi, detail]);

  const submit = async () => {
    if (!detail) return;
    let values: Record<string, any>;
    try {
      values = await formApi.validate();
    } catch {
      return;
    }
    setSaving(true);
    try {
      await apiPost('/order/order/modifyMoney', {
        id: detail.orderId,
        shippingFee: values.shippingFee,
        invoiceFee: values.invoiceFee,
        serviceFee: values.serviceFee,
        discountAmount: values.discountAmount,
      });
      Toast.success({ content: t('订单金额已更新') });
      onSuccess();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('改价失败') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={t('订单改价')}
      visible={visible}
      onCancel={onCancel}
      width={520}
      footer={
        <Space>
          <Button onClick={onCancel}>{t('取消')}</Button>
          <Button theme="solid" type="primary" loading={saving} onClick={submit}>
            {t('保存')}
          </Button>
        </Space>
      }
    >
      <Form getFormApi={setFormApi} labelPosition="top">
        <Form.InputNumber field="shippingFee" label={t('运费')} min={0} precision={2} style={{ width: '100%' }} />
        <Form.InputNumber field="invoiceFee" label={t('发票费')} min={0} precision={2} style={{ width: '100%' }} />
        <Form.InputNumber field="serviceFee" label={t('服务费')} min={0} precision={2} style={{ width: '100%' }} />
        <Form.InputNumber field="discountAmount" label={t('优惠金额')} min={0} precision={2} style={{ width: '100%' }} />
      </Form>
      <Text type="tertiary" size="small">
        {t('修改后将重新计算订单应付金额。')}
      </Text>
    </Modal>
  );
}

function OrderCancelModal({
  visible,
  detail,
  onCancel,
  onSuccess,
}: {
  visible: boolean;
  detail: OrderDetail | null;
  onCancel: () => void;
  onSuccess: () => void;
}) {
  const { t } = useI18n();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) setReason('');
  }, [visible]);

  const submit = async () => {
    if (!detail) return;
    if (!reason.trim()) {
      Toast.warning({ content: t('请填写取消原因') });
      return;
    }
    setSaving(true);
    try {
      await apiPost('/order/order/cancelOrder', { id: detail.orderId, description: reason.trim() });
      Toast.success({ content: t('订单已取消') });
      onSuccess();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('取消失败') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={t('取消订单')}
      visible={visible}
      onCancel={onCancel}
      width={480}
      footer={
        <Space>
          <Button onClick={onCancel}>{t('返回')}</Button>
          <Button theme="solid" type="danger" loading={saving} onClick={submit}>
            {t('确认取消')}
          </Button>
        </Space>
      }
    >
      <Text type="warning">{t('取消后订单将不再继续履约，请确认。')}</Text>
      <TextArea
        value={reason}
        onChange={setReason}
        placeholder={t('请填写取消原因')}
        autosize={{ minRows: 3, maxRows: 6 }}
        style={{ marginTop: 12 }}
      />
    </Modal>
  );
}

interface RescheduleLogRow {
  id: number;
  kind: number;
  kindLabel?: string;
  oldValue?: string;
  newValue?: string;
  userId?: number;
  addTime?: number;
}

/** 改约记录区块（FIX2-B）：无记录时整区不渲染，避免普通订单详情噪音。 */
function RescheduleLogSection({ orderId }: { orderId?: number }) {
  const { t } = useI18n();
  const [rows, setRows] = useState<RescheduleLogRow[]>([]);

  useEffect(() => {
    if (!orderId) return;
    let alive = true;
    apiGet<RescheduleLogRow[]>('/o2o/rescheduleLog/list', { orderId })
      .then((res) => alive && setRows(Array.isArray(res) ? res : []))
      .catch(() => alive && setRows([]));
    return () => {
      alive = false;
    };
  }, [orderId]);

  if (!rows.length) return null;
  return (
    <div className="order-detail-card">
      <div className="order-detail-card-title">
        {t('改约记录')}（{rows.length}）
      </div>
      <Table
        dataSource={rows}
        pagination={false}
        rowKey="id"
        columns={[
          {
            title: t('类型'),
            dataIndex: 'kindLabel',
            width: 100,
            render: (value: string, record: RescheduleLogRow) => (
              <Tag color={record.kind === 2 ? 'cyan' : 'blue'}>{t(value || '改约')}</Tag>
            ),
          },
          { title: t('原时段'), dataIndex: 'oldValue', render: (value: string) => value || '-' },
          { title: t('新时段'), dataIndex: 'newValue', render: (value: string) => value || '-' },
          {
            title: t('改约时间'),
            dataIndex: 'addTime',
            width: 170,
            render: (value: number) =>
              value ? new Date(value * 1000).toLocaleString() : '-',
          },
        ]}
      />
    </div>
  );
}
