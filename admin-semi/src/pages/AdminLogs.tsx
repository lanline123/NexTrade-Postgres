import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Modal, Space, Tag, Typography } from '@douyinfe/semi-ui';
import { apiDownload, apiGet } from '../api';
import { useI18n } from '../i18n';
import ListPage from '../framework/ListPage';
import type { ColumnConfig, FilterConfig } from '../framework/types';

/**
 * 管理日志（结构化筛选 + 导出）。
 * 【原版有·v6.0.1】所属/模块/动作/操作人/操作对象/时间筛选集与导出，
 * 走 ListPage 标准件；筛选选项来自后端 config 接口。
 */

const { Text } = Typography;

interface AdminLogRow {
  logId: number;
  userId?: number;
  username?: string;
  ipAddress?: string;
  logTime?: string;
  logInfo?: string;
  scopeType?: string;
  scopeId?: number;
  scopeName?: string;
  module?: string;
  moduleName?: string;
  action?: string;
  actionName?: string;
  bizType?: string;
  bizTypeName?: string;
  bizId?: string;
  hasDetail?: boolean;
  requestLog?: {
    url?: string;
    httpMethod?: string;
    classMethod?: string;
    requestParams?: string;
    addTime?: string;
    adminUsername?: string;
    adminIp?: string;
    platform?: string;
  } | null;
}

interface AdminLogConfig {
  modules: Array<{ value: string; label: string }>;
  actions: Array<{ value: string; label: string }>;
  bizTypes: Array<{ value: string; label: string }>;
  scopeTypes: Array<{ value: string; label: string }>;
}

function dayString(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export default function AdminLogs() {
  const { t } = useI18n();
  const [detail, setDetail] = useState<AdminLogRow | null>(null);
  const [config, setConfig] = useState<AdminLogConfig | null>(null);
  const filtersRef = useRef<Record<string, unknown>>({});
  const initialKeyword = useMemo(
    () => new URLSearchParams(window.location.search).get('keyword') || '',
    [],
  );

  useEffect(() => {
    apiGet<AdminLogConfig>('/authority/adminLog/config')
      .then((result) => setConfig(result))
      .catch(() => setConfig(null));
  }, []);

  // v6 默认近 30 天
  const initialFilters = useMemo(
    () => ({
      ...(initialKeyword ? { keyword: initialKeyword } : {}),
      startTime: dayString(-29),
      endTime: dayString(0),
    }),
    [initialKeyword],
  );

  const filters: FilterConfig[] = [
    {
      field: 'scopeType',
      label: '所属',
      type: 'select',
      placeholder: '全部所属',
      width: 140,
      options: config?.scopeTypes ?? [],
    },
    {
      field: 'scopeId',
      label: '店铺/供应商ID',
      type: 'number',
      placeholder: '所属ID',
      width: 150,
    },
    {
      field: 'module',
      label: '模块',
      type: 'select',
      placeholder: '全部模块',
      width: 150,
      options: config?.modules ?? [],
    },
    {
      field: 'action',
      label: '动作',
      type: 'select',
      placeholder: '全部动作',
      width: 140,
      options: config?.actions ?? [],
    },
    {
      field: 'username',
      label: '操作人',
      type: 'input',
      placeholder: '操作人名称',
      width: 160,
    },
    {
      field: 'bizId',
      label: '操作对象ID',
      type: 'input',
      placeholder: '对象ID',
      width: 150,
    },
    {
      field: 'keyword',
      label: '关键词',
      type: 'input',
      placeholder: '输入关键词或IP地址',
      width: 240,
    },
    { field: 'startTime', label: '开始日期', type: 'date', width: 160 },
    { field: 'endTime', label: '结束日期', type: 'date', width: 160 },
  ];

  const columns: ColumnConfig<AdminLogRow>[] = [
    { title: '编号', dataIndex: 'logId', width: 90 },
    { title: '操作者', dataIndex: 'username', width: 140 },
    {
      title: '所属',
      dataIndex: 'scopeName',
      width: 150,
      render: (value: string, record) =>
        record.scopeType === 'shop' || record.scopeType === 'vendor'
          ? `${value || '-'}`
          : value || '-',
    },
    {
      title: '模块',
      dataIndex: 'moduleName',
      width: 110,
      render: (value: string) => value || '-',
    },
    {
      title: '动作',
      dataIndex: 'actionName',
      width: 110,
      render: (value: string) => value || '-',
    },
    {
      title: '操作对象',
      dataIndex: 'bizId',
      width: 150,
      render: (_value: string, record) =>
        record.bizTypeName
          ? `${record.bizTypeName}${record.bizId ? `#${record.bizId}` : ''}`
          : record.bizId || '-',
    },
    { title: 'IP地址', dataIndex: 'ipAddress', width: 150 },
    { title: '操作日期', dataIndex: 'logTime', width: 180 },
    {
      title: '操作记录',
      dataIndex: 'logInfo',
      render: (value: string) => (
        <Text ellipsis={{ showTooltip: true }} style={{ maxWidth: 420 }}>
          {value || '-'}
        </Text>
      ),
    },
  ];

  const exportLogs = () => {
    const params = Object.fromEntries(
      Object.entries(filtersRef.current).filter(
        ([, value]) => value !== undefined && value !== null && value !== '',
      ),
    );
    void apiDownload('/authority/adminLog/export', params, 'admin-log.xlsx');
  };

  return (
    <div className="admin-log-page">
      <ListPage<AdminLogRow>
        api="/authority/adminLog/list"
        rowKey="logId"
        pageSize={10}
        actionWidth={110}
        initialFilters={initialFilters}
        onFiltersChange={(values) => {
          filtersRef.current = values;
        }}
        toolbarExtra={<Button onClick={exportLogs}>{t('导出')}</Button>}
        filters={filters}
        columns={columns}
        rowActions={(record) => (
          <Button
            theme="borderless"
            size="small"
            disabled={!record.hasDetail && !record.requestLog}
            onClick={() => setDetail(record)}
          >
            {t('查看')}
          </Button>
        )}
      />

      <Modal
        title={t('操作详情')}
        visible={Boolean(detail)}
        onCancel={() => setDetail(null)}
        width={640}
        footer={
          <Space>
            <Button onClick={() => setDetail(null)}>{t('关闭')}</Button>
          </Space>
        }
      >
        <div className="admin-log-detail-head">
          <Tag color="blue">{detail?.username || 'admin'}</Tag>
          {detail?.scopeName && <Tag>{detail.scopeName}</Tag>}
          {detail?.moduleName && <Tag>{detail.moduleName}</Tag>}
          {detail?.actionName && <Tag>{detail.actionName}</Tag>}
          <Text type="tertiary">{detail?.logTime}</Text>
          <Text type="tertiary">{detail?.ipAddress}</Text>
        </div>
        <div style={{ marginBottom: 12 }}>{detail?.logInfo}</div>
        {detail?.requestLog && (
          <pre className="admin-log-request">
            {JSON.stringify(detail.requestLog, null, 2)}
          </pre>
        )}
      </Modal>
    </div>
  );
}
