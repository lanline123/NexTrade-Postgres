// 物流接口日志 admin 查询面（C-LOW-1，原版有）。
// 后端：GET /order/logisticsApiLog/list|detail|latest
//（平台账号 + logisticsApiLogManage 权限登记；菜单不按权限过滤，全站同口径）。
// v6 只有 orderPrintWaybill 按订单取最新一条，本页补独立排障列表。
import { useState } from 'react';
import { Button, Modal, Space, Tag, Toast, Typography } from '@douyinfe/semi-ui';
import { apiGet } from '../api';
import { useI18n } from '../i18n';
import ListPage from '../framework/ListPage';
import type { ColumnConfig } from '../framework/types';
import { unixToDateTime } from '../utils/format';

const { Text } = Typography;

interface LogisticsApiLogRow {
  id: number;
  orderId?: number;
  shipmentId?: number;
  providerType?: number;
  providerLabel?: string;
  orderCode?: string;
  logisticCode?: string;
  addTime?: number;
  hasPrintTemplate?: boolean;
  printTemplate?: string;
}

const PROVIDER_OPTIONS = [
  { label: '未知', value: 0 },
  { label: '快递鸟', value: 1 },
  { label: '快递100', value: 2 },
];

/** 物流接口日志：电子面单调用记录列表 + 面单模板详情。 */
export default function LogisticsApiLogs() {
  const { t } = useI18n();
  const [detail, setDetail] = useState<LogisticsApiLogRow | null>(null);

  const openDetail = async (record: LogisticsApiLogRow) => {
    try {
      const data = await apiGet<LogisticsApiLogRow>('/order/logisticsApiLog/detail', {
        id: record.id,
      });
      setDetail(data);
    } catch (error) {
      Toast.error({
        content: error instanceof Error ? error.message : t('操作失败'),
      });
    }
  };

  const columns: ColumnConfig<LogisticsApiLogRow>[] = [
    { title: 'ID', dataIndex: 'id', width: 80 },
    { title: '订单ID', dataIndex: 'orderId', width: 100, render: (v: number) => v ?? '-' },
    {
      title: '包裹ID',
      dataIndex: 'shipmentId',
      width: 100,
      render: (v: number) => (v ? v : '-'),
    },
    {
      title: '服务商',
      dataIndex: 'providerType',
      width: 110,
      render: (_v: number, record: LogisticsApiLogRow) => (
        <Tag color={(record.providerType === 1 ? 'blue' : record.providerType === 2 ? 'cyan' : 'grey') as never}>
          {t(record.providerLabel || '未知')}
        </Tag>
      ),
    },
    { title: '快递订单编号', dataIndex: 'orderCode', width: 200, render: (v: string) => v || '-' },
    { title: '物流单号', dataIndex: 'logisticCode', width: 200, render: (v: string) => v || '-' },
    {
      title: '面单模板',
      dataIndex: 'hasPrintTemplate',
      width: 100,
      render: (v: boolean) => (v ? t('有') : '-'),
    },
    { title: '发起时间', dataIndex: 'addTime', width: 170, render: (v: number) => unixToDateTime(v) },
  ];

  return (
    <div>
      <ListPage<LogisticsApiLogRow>
        api="/order/logisticsApiLog/list"
        rowKey="id"
        pageSize={10}
        actionWidth={100}
        filters={[
          {
            field: 'providerType',
            label: '服务商',
            type: 'select',
            placeholder: '全部服务商',
            width: 150,
            options: PROVIDER_OPTIONS,
          },
          {
            field: 'keyword',
            label: '单号',
            type: 'input',
            placeholder: '搜索快递订单编号/物流单号',
            width: 280,
          },
        ]}
        columns={columns}
        rowActions={(record) => (
          <Space spacing={2}>
            <Button theme="borderless" size="small" onClick={() => void openDetail(record)}>
              {t('详情')}
            </Button>
          </Space>
        )}
      />
      <Modal
        title={t('物流接口日志详情')}
        visible={detail !== null}
        onCancel={() => setDetail(null)}
        footer={null}
        width={720}
      >
        {detail ? (
          <div>
            <Text>
              {t('订单ID')} {detail.orderId ?? '-'} · {t('服务商')}{' '}
              {t(detail.providerLabel || '未知')} · {t('物流单号')}{' '}
              {detail.logisticCode || '-'}
            </Text>
            <pre
              style={{
                marginTop: 12,
                maxHeight: 360,
                overflow: 'auto',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
                fontSize: 12,
              }}
            >
              {detail.printTemplate || '-'}
            </pre>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
