import { useCallback, useEffect, useState } from 'react';
import { Banner, Button, Popconfirm, Space, Tag, Toast } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';

/* ==================================================================
   顺丰同城呼叫操作区（FIX2-B，原版有 v5.8.67 渠道座位）
   订单详情与同城配送设置面共用：状态回显走
   GET /o2o/sfDelivery/orderStatus（sf_* 下发 + 门禁判定），
   呼叫/取消/查状态走既有三端点。未启用/无凭据/未开通时按钮
   置灰并展示后端门禁文案，不发单、不静默失败。
================================================================== */

export interface SfOrderStatus {
  hasDeliveryOrder?: boolean;
  deliveryOrderId?: number | null;
  deliveryOrderSn?: string | null;
  orderId?: number | null;
  carrierType?: number | null;
  sfOrderId?: string | null;
  sfBillId?: string | null;
  sfStatus?: number | null;
  sfStatusLabel?: string;
  sfCallState?: number | null;
  sfCallStateLabel?: string;
  sfFee?: string | null;
  sfDistance?: number | null;
  platformEnabled?: boolean;
  credentialsConfigured?: boolean;
  shopEnabled?: boolean;
  shopBindStatus?: number | null;
  canCall?: boolean;
  gateReason?: string | null;
  canCancel?: boolean;
  canQuery?: boolean;
}

interface SfCallResult {
  message?: string;
  sfOrderId?: string | null;
  sfStatus?: number | null;
}

export default function SfRiderActions({
  orderId,
  deliveryOrderId,
  onChanged,
}: {
  orderId?: number;
  deliveryOrderId?: number;
  onChanged?: () => void;
}) {
  const { t } = useI18n();
  const [status, setStatus] = useState<SfOrderStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [acting, setActing] = useState('');

  const reload = useCallback(async () => {
    if (!orderId && !deliveryOrderId) {
      setStatus(null);
      return;
    }
    setLoading(true);
    try {
      const res = await apiGet<SfOrderStatus>('/o2o/sfDelivery/orderStatus', {
        orderId: orderId || undefined,
        deliveryOrderId: deliveryOrderId || undefined,
      });
      setStatus(res || null);
    } catch (error) {
      // 状态拉取失败不拖垮宿主页面；按钮保持置灰并给出原因。
      setStatus({
        hasDeliveryOrder: false,
        canCall: false,
        gateReason: error instanceof Error ? error.message : t('顺丰同城状态加载失败'),
      });
    } finally {
      setLoading(false);
    }
  }, [orderId, deliveryOrderId, t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const act = async (action: 'callRider' | 'cancelRider' | 'queryStatus', successText: string) => {
    setActing(action);
    try {
      const res = await apiPost<SfCallResult>(`/o2o/sfDelivery/${action}`, {
        orderId: orderId || undefined,
        deliveryOrderId: status?.deliveryOrderId || deliveryOrderId || undefined,
      });
      Toast.success({ content: res?.message || successText });
      await reload();
      onChanged?.();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
      await reload();
    } finally {
      setActing('');
    }
  };

  if (!orderId && !deliveryOrderId) {
    return (
      <Banner
        type="info"
        closeIcon={null}
        description={t('填写商城订单号或派送单号后，可查看顺丰同城状态并呼叫骑手。')}
      />
    );
  }

  const gateReason = status?.gateReason || '';
  return (
    <div>
      <Space wrap style={{ marginBottom: 8 }}>
        <Tag color={status?.canCall ? 'green' : status?.canCancel ? 'cyan' : 'grey'}>
          {status?.sfCallStateLabel || t('未呼叫')}
        </Tag>
        {status?.sfStatusLabel && status?.sfStatus != null ? (
          <Tag color="blue">{t(status.sfStatusLabel)}</Tag>
        ) : null}
        {status?.sfOrderId ? (
          <span>
            {t('顺丰订单号')}：{status.sfOrderId}
          </span>
        ) : null}
        {status?.sfBillId ? (
          <span>
            {t('顺丰运单号')}：{status.sfBillId}
          </span>
        ) : null}
        {status?.sfFee ? (
          <span>
            {t('顺丰配送费')}：¥{status.sfFee}
          </span>
        ) : null}
        {status?.sfDistance != null ? (
          <span>
            {t('配送距离')}：{status.sfDistance}m
          </span>
        ) : null}
        {status?.deliveryOrderSn ? (
          <span>
            {t('派送单号')}：{status.deliveryOrderSn}
          </span>
        ) : null}
      </Space>
      {gateReason ? (
        <Banner type="warning" closeIcon={null} description={gateReason} style={{ marginBottom: 8 }} />
      ) : null}
      <Space wrap>
        <Popconfirm
          title={t('确认呼叫顺丰同城骑手？费用以顺丰同城实际扣费为准。')}
          disabled={!status?.canCall}
          onConfirm={() => void act('callRider', t('已呼叫顺丰同城骑手'))}
        >
          <Button
            theme="solid"
            type="primary"
            disabled={!status?.canCall || loading}
            loading={acting === 'callRider'}
          >
            {t('呼叫骑手')}
          </Button>
        </Popconfirm>
        <Popconfirm
          title={t('确认取消顺丰同城配送？取消后如需配送须重新呼叫。')}
          disabled={!status?.canCancel}
          onConfirm={() => void act('cancelRider', t('已取消顺丰同城配送'))}
        >
          <Button type="danger" disabled={!status?.canCancel || loading} loading={acting === 'cancelRider'}>
            {t('取消骑手')}
          </Button>
        </Popconfirm>
        <Button
          disabled={!status?.canQuery || loading}
          loading={acting === 'queryStatus'}
          onClick={() => void act('queryStatus', t('已刷新顺丰同城状态'))}
        >
          {t('查询状态')}
        </Button>
        <Button disabled={loading} onClick={() => void reload()}>
          {t('刷新')}
        </Button>
      </Space>
    </div>
  );
}
