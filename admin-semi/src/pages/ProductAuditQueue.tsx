// 原版有·v6.0.1：商品审核队列（治理专属，经营模式菜单隐藏、
// 后端治理平台门兜底）。队列列表/通过/驳回/批量通过/待办计数；
// 后端 /product/product/auditQueue/{list,detail,audit,batchApprove}。
import { useCallback, useEffect, useState } from 'react';
import { Button, Modal, Space, Tag, TextArea, Toast } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import ListPage from '../framework/ListPage';
import type { ColumnConfig } from '../framework/types';
import { unixToDateTime } from '../utils/format';

interface AuditQueueRow {
  productId: number;
  productName?: string;
  productSn?: string;
  picThumb?: string;
  productPrice?: string;
  productStock?: number;
  shopId?: number;
  shopName?: string;
  categoryName?: string;
  auditSubmittedAt?: number;
  checkStatus?: number;
  checkReason?: string;
}

interface QueueCounts {
  pending: number;
  approved: number;
  rejected: number;
  all: number;
}

// check_status：0待审核 1已通过 2已驳回（与后端 CHECK_STATUS_* 一致）。
const STATUS_OPTIONS = [
  { label: '待审核', value: 0 },
  { label: '已通过', value: 1 },
  { label: '已驳回', value: 2 },
];

const STATUS_TAG: Record<number, { label: string; color: string }> = {
  0: { label: '待审核', color: 'orange' },
  1: { label: '已通过', color: 'green' },
  2: { label: '已驳回', color: 'red' },
};

/** 商品审核队列：待审处置 + 已审历史，计数与列表同源。 */
export default function ProductAuditQueue() {
  const { t } = useI18n();
  const [listKey, setListKey] = useState(0);
  const [counts, setCounts] = useState<QueueCounts | null>(null);
  const [actingId, setActingId] = useState<number | null>(null);
  const [rejecting, setRejecting] = useState<AuditQueueRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadCounts = useCallback(async () => {
    try {
      const data = await apiGet<{ counts?: QueueCounts }>(
        '/product/product/auditQueue/list',
        { page: 1, size: 1 },
      );
      setCounts(data?.counts ?? null);
    } catch {
      setCounts(null);
    }
  }, []);

  useEffect(() => {
    void loadCounts();
  }, [loadCounts, listKey]);

  const refresh = () => setListKey((key) => key + 1);

  const audit = async (record: AuditQueueRow, checkStatus: 1 | 2, reason?: string) => {
    if (actingId) return;
    setActingId(record.productId);
    try {
      await apiPost('/product/product/auditQueue/audit', {
        id: record.productId,
        checkStatus,
        checkReason: reason ?? '',
      });
      Toast.success(t(checkStatus === 1 ? '审核通过' : '已驳回'));
      setRejecting(null);
      setRejectReason('');
      refresh();
    } catch (error) {
      // 权限不足点名等后端 msg 原样透出（api 层抛 Error(message)）。
      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
    } finally {
      setActingId(null);
    }
  };

  const batchApprove = async (rows: AuditQueueRow[], clear: () => void) => {
    const ids = rows.filter((r) => r.checkStatus === 0).map((r) => r.productId);
    if (!ids.length) {
      Toast.warning(t('所选商品均非待审核'));
      return;
    }
    try {
      const results = await apiPost<Array<{ id: number; success: boolean; message?: string }>>(
        '/product/product/auditQueue/batchApprove',
        { ids },
      );
      const failed = (results || []).filter((r) => !r.success);
      if (failed.length) {
        Toast.warning(
          t('批量通过完成，{count} 条失败', { count: failed.length }),
        );
      } else {
        Toast.success(t('批量审核通过'));
      }
      clear();
      refresh();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
    }
  };

  const columns: ColumnConfig<AuditQueueRow>[] = [
    { title: 'ID', dataIndex: 'productId', width: 80 },
    {
      title: '商品',
      dataIndex: 'productName',
      width: 280,
      render: (v: string, record: AuditQueueRow) => (
        <Space>
          {record.picThumb ? (
            <img
              src={record.picThumb}
              alt=""
              style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 4 }}
            />
          ) : null}
          <span>{v || '-'}</span>
        </Space>
      ),
    },
    { title: '货号', dataIndex: 'productSn', width: 140, render: (v: string) => v || '-' },
    { title: '价格', dataIndex: 'productPrice', width: 110, render: (v: string) => (v ? `¥ ${v}` : '-') },
    { title: '库存', dataIndex: 'productStock', width: 90 },
    {
      title: '店铺',
      dataIndex: 'shopName',
      width: 160,
      render: (v: string, record: AuditQueueRow) =>
        record.shopId && record.shopId > 0 ? v || '-' : t('平台自营'),
    },
    { title: '类目', dataIndex: 'categoryName', width: 140, render: (v: string) => v || '-' },
    {
      title: '状态',
      dataIndex: 'checkStatus',
      width: 110,
      render: (v: number, record: AuditQueueRow) => (
        <Space vertical align="start" spacing={2}>
          <Tag color={(STATUS_TAG[v]?.color || 'grey') as never}>
            {t(STATUS_TAG[v]?.label || '未知')}
          </Tag>
          {v === 2 && record.checkReason ? <span>{record.checkReason}</span> : null}
        </Space>
      ),
    },
    {
      title: '提交时间',
      dataIndex: 'auditSubmittedAt',
      width: 170,
      render: (v: number) => (v ? unixToDateTime(v) : '-'),
    },
  ];

  return (
    <div>
      <ListPage<AuditQueueRow>
        key={listKey}
        api="/product/product/auditQueue/list"
        rowKey="productId"
        pageSize={10}
        actionWidth={160}
        selectable
        rowSelectable={(row) => row.checkStatus === 0}
        filters={[
          {
            field: 'checkStatus',
            label: '状态',
            type: 'select',
            placeholder: '全部状态',
            width: 150,
            options: STATUS_OPTIONS,
          },
          {
            field: 'keyword',
            label: '关键词',
            type: 'input',
            placeholder: '搜索商品名/货号',
            width: 260,
          },
        ]}
        columns={columns}
        toolbarExtra={
          <Space>
            {counts ? (
              <>
                <Tag color="orange">
                  {t('待审核')} {counts.pending}
                </Tag>
                <Tag color="green">
                  {t('已通过')} {counts.approved}
                </Tag>
                <Tag color="red">
                  {t('已驳回')} {counts.rejected}
                </Tag>
              </>
            ) : null}
            <Button onClick={refresh}>{t('刷新')}</Button>
          </Space>
        }
        batchActions={(rows, clear) => (
          <Button type="primary" onClick={() => void batchApprove(rows, clear)}>
            {t('批量通过')}
          </Button>
        )}
        rowActions={(record) =>
          record.checkStatus === 0 ? (
            <Space spacing={2}>
              <Button
                theme="borderless"
                size="small"
                loading={actingId === record.productId}
                onClick={() => void audit(record, 1)}
              >
                {t('通过')}
              </Button>
              <Button
                theme="borderless"
                size="small"
                type="danger"
                onClick={() => {
                  setRejecting(record);
                  setRejectReason('');
                }}
              >
                {t('驳回')}
              </Button>
            </Space>
          ) : null
        }
      />
      <Modal
        title={t('驳回商品')}
        visible={rejecting !== null}
        onCancel={() => setRejecting(null)}
        onOk={() => { if (rejecting) void audit(rejecting, 2, rejectReason.trim()); }}
        okText={t('确认驳回')}
        cancelText={t('取消')}
        confirmLoading={actingId !== null}
      >
        <div style={{ marginBottom: 12 }}>{rejecting?.productName}</div>
        <TextArea
          value={rejectReason}
          onChange={setRejectReason}
          maxCount={255}
          placeholder={t('驳回原因（选填）')}
          rows={4}
        />
      </Modal>
    </div>
  );
}
