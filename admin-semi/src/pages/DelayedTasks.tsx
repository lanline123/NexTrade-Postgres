// 我方新增（FIX3-C）：延迟任务 admin 座位——列表（含死信）+ 手动重试/取消。
// 后端：GET /setting/delayedTask/list、POST /setting/delayedTask/retry|cancel
//（平台账号 + delayedTaskManage 权限登记；菜单不按权限过滤，全站同口径）。
import { useCallback, useEffect, useState } from 'react';
import { Button, Popconfirm, Space, Tag, Toast, Typography } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import ListPage from '../framework/ListPage';
import type { ColumnConfig } from '../framework/types';
import { unixToDateTime } from '../utils/format';

const { Text } = Typography;

interface DelayedTaskRow {
  id: number;
  taskType?: string;
  bizKey?: string;
  payload?: unknown;
  status?: number;
  statusLabel?: string;
  executeTime?: number;
  dispatchCount?: number;
  failCount?: number;
  lastError?: string;
  addTime?: number;
  updateTime?: number;
  canRetry?: boolean;
  canCancel?: boolean;
}

// 状态码与后端 delayed_task STATUS_* 一致：0待执行 1执行中 2已完成
// 3失败待重试 4已取消 5死信。
const STATUS_OPTIONS = [
  { label: '待执行', value: 0 },
  { label: '执行中', value: 1 },
  { label: '已完成', value: 2 },
  { label: '失败待重试', value: 3 },
  { label: '已取消', value: 4 },
  { label: '死信', value: 5 },
];

const STATUS_TAG_COLOR: Record<number, string> = {
  0: 'blue',
  1: 'cyan',
  2: 'green',
  3: 'orange',
  4: 'grey',
  5: 'red',
};

/** 延迟任务：状态/类型/重试次数/下次执行/错误列表，死信可见可处置。 */
export default function DelayedTasks() {
  const { t } = useI18n();
  const [listKey, setListKey] = useState(0);
  const [deadCount, setDeadCount] = useState<number | null>(null);
  const [actingId, setActingId] = useState<number | null>(null);

  const loadCounts = useCallback(async () => {
    try {
      const data = await apiGet<{ statusCounts?: number[] }>('/setting/delayedTask/list', {
        page: 1,
        size: 1,
      });
      setDeadCount(data?.statusCounts?.[5] ?? 0);
    } catch {
      setDeadCount(null);
    }
  }, []);

  useEffect(() => {
    void loadCounts();
  }, [loadCounts, listKey]);

  const refresh = () => setListKey((key) => key + 1);

  const act = async (record: DelayedTaskRow, action: 'retry' | 'cancel') => {
    if (actingId) return;
    setActingId(record.id);
    try {
      await apiPost(`/setting/delayedTask/${action}`, { id: record.id });
      Toast.success(t(action === 'retry' ? '已重置为待执行' : '任务已取消'));
      refresh();
    } catch (error) {
      Toast.error({
        content: error instanceof Error ? error.message : t('操作失败'),
      });
    } finally {
      setActingId(null);
    }
  };

  const columns: ColumnConfig<DelayedTaskRow>[] = [
    { title: 'ID', dataIndex: 'id', width: 80 },
    {
      title: '状态',
      dataIndex: 'status',
      width: 110,
      render: (v: number, record: DelayedTaskRow) => (
        <Tag color={(STATUS_TAG_COLOR[v] || 'grey') as never}>
          {t(record.statusLabel || '未知')}
        </Tag>
      ),
    },
    { title: '任务类型', dataIndex: 'taskType', width: 180, render: (v: string) => v || '-' },
    { title: '业务键', dataIndex: 'bizKey', width: 180, render: (v: string) => v || '-' },
    {
      title: '重试次数',
      dataIndex: 'failCount',
      width: 150,
      render: (_: any, record: DelayedTaskRow) =>
        `${record.failCount ?? 0} / ${t('分发')} ${record.dispatchCount ?? 0}`,
    },
    {
      title: '下次执行',
      dataIndex: 'executeTime',
      width: 170,
      render: (v: number, record: DelayedTaskRow) =>
        record.status === 2 || record.status === 4 || record.status === 5
          ? '-'
          : unixToDateTime(v),
    },
    {
      title: '最近错误',
      dataIndex: 'lastError',
      width: 280,
      render: (v: string) =>
        v ? (
          <Text ellipsis={{ showTooltip: true }} style={{ maxWidth: 260 }}>
            {v}
          </Text>
        ) : (
          '-'
        ),
    },
    { title: '创建时间', dataIndex: 'addTime', width: 170, render: (v: number) => unixToDateTime(v) },
    { title: '更新时间', dataIndex: 'updateTime', width: 170, render: (v: number) => unixToDateTime(v) },
  ];

  return (
    <div>
      <ListPage<DelayedTaskRow>
        key={listKey}
        api="/setting/delayedTask/list"
        rowKey="id"
        pageSize={10}
        actionWidth={160}
        filters={[
          {
            field: 'status',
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
            placeholder: '搜索任务类型/业务键',
            width: 260,
          },
        ]}
        columns={columns}
        toolbarExtra={
          <Space>
            {deadCount !== null && deadCount > 0 ? (
              <Tag color="red">
                {t('死信')} {deadCount}
              </Tag>
            ) : null}
            <Button onClick={refresh}>{t('刷新')}</Button>
          </Space>
        }
        rowActions={(record) => (
          <Space spacing={2}>
            {record.canRetry ? (
              <Popconfirm
                title={t('重置为立即待执行并清零重试计数，确定重试？')}
                onConfirm={() => void act(record, 'retry')}
              >
                <Button theme="borderless" size="small" loading={actingId === record.id}>
                  {t('重试')}
                </Button>
              </Popconfirm>
            ) : null}
            {record.canCancel ? (
              <Popconfirm
                title={t(record.status === 5 ? '丢弃该死信任务，确定取消？' : '取消该任务，确定？')}
                onConfirm={() => void act(record, 'cancel')}
              >
                <Button theme="borderless" size="small" type="danger" loading={actingId === record.id}>
                  {t('取消')}
                </Button>
              </Popconfirm>
            ) : null}
          </Space>
        )}
      />
    </div>
  );
}
