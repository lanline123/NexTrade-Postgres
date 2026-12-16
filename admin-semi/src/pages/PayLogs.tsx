import { useState } from 'react';
import { TabPane, Tabs } from '@douyinfe/semi-ui';
import ListPage from '../framework/ListPage';
import type { ColumnConfig } from '../framework/types';
import RefundLogs from './RefundLogs';

interface PayLogRow {
  paylogId: number;
  orderSn?: string;
  consignee?: string;
  payName?: string;
  payAmount?: number | string;
  refundAmount?: number | string;
  addTime?: string;
  payStatus?: number;
  payStatusName?: string;
}

const columns: ColumnConfig<PayLogRow>[] = [
  { title: '订单编号', dataIndex: 'orderSn', width: 220 },
  { title: '订单收件人', dataIndex: 'consignee', width: 150, render: (value: string) => value || '--' },
  { title: '支付方式', dataIndex: 'payName', width: 150 },
  { title: '支付金额', dataIndex: 'payAmount', width: 130 },
  { title: '已退款金额', dataIndex: 'refundAmount', width: 130, render: (value: number | string) => value ?? '-' },
  { title: '支付日期', dataIndex: 'addTime', width: 180 },
  {
    title: '支付状态',
    dataIndex: 'payStatusName',
    width: 120,
    render: (value: string, record) => (
      <span style={{ color: record.payStatus === 1 ? 'green' : 'red' }}>{value}</span>
    ),
  },
];

/**
 * 交易对账【原版有】：原「交易日志」改名，退款日志改名「退款流水」
 * 并入本页页签（原版 v6 菜单重组，退款流水菜单隐藏）。
 */
export default function PayLogs() {
  const [activeTab, setActiveTab] = useState('payLog');
  return (
    <>
      <Tabs type="button" activeKey={activeTab} onChange={(key) => setActiveTab(String(key))}>
        <TabPane tab="交易对账" itemKey="payLog" />
        <TabPane tab="退款流水" itemKey="refundLog" />
      </Tabs>
      {activeTab === 'refundLog' ? (
        <RefundLogs />
      ) : (
        <ListPage<PayLogRow>
      api="/finance/payLog/list"
      rowKey="paylogId"
      pageSize={10}
      actionWidth={0}
      filters={[
        {
          field: 'payStatus',
          label: '支付状态',
          type: 'select',
          width: 130,
          // paylog.pay_status 口径：0 待支付 / 1 已支付 / 2 已退款
          // （勿与 order.pay_status 的 2=已支付混用，v6 A8 修复移植）
          options: [
            { label: '待支付', value: 0 },
            { label: '已支付', value: 1 },
            { label: '已退款', value: 2 },
          ],
        },
        {
          field: 'keyword',
          label: '订单号',
          type: 'input',
          placeholder: '输入订单号',
          width: 240,
        },
      ]}
          columns={columns}
        />
      )}
    </>
  );
}
