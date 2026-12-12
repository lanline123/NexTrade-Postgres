import ListPage from '../framework/ListPage';
import type { ColumnConfig } from '../framework/types';

/**
 * 用户现金日志（userCashLogManage，C-LOW-3 / C20）。
 * 独立现金流水面：记线下现金实收/找零供柜台对账；
 * 与余额日志（userBalanceLogManage）分工——余额日志记余额
 * 账户增减，现金日志不驱动余额。接口 GET /finance/userCashLog/list
 * （仅平台账号）。
 */

interface CashLogRow {
  cashLogId: number;
  addTime?: number;
  orderTypeText?: string;
  orderId?: number;
  orderSn?: string;
  username?: string;
  userId?: number;
  cashAmount?: number | string;
  cashChangeAmount?: number | string;
  netAmount?: number | string;
}

const fmtTime = (secs?: number): string => {
  if (!secs) return '-';
  const d = new Date(secs * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const columns: ColumnConfig<CashLogRow>[] = [
  { title: '记录时间', dataIndex: 'addTime', width: 180, render: (v: number) => fmtTime(v) },
  { title: '单据类型', dataIndex: 'orderTypeText', width: 110 },
  {
    title: '单据',
    dataIndex: 'orderSn',
    width: 200,
    render: (_v: string, record) => record.orderSn || `#${record.orderId ?? ''}`,
  },
  {
    title: '会员',
    dataIndex: 'username',
    width: 160,
    render: (_v: string, record) =>
      record.username || (record.userId ? `#${record.userId}` : '-'),
  },
  { title: '实收现金', dataIndex: 'cashAmount', width: 130 },
  { title: '找零', dataIndex: 'cashChangeAmount', width: 130 },
  { title: '净收额', dataIndex: 'netAmount', width: 130 },
];

export default function UserCashLogs() {
  return (
    <ListPage<CashLogRow>
      api="/finance/userCashLog/list"
      rowKey="cashLogId"
      pageSize={15}
      filters={[
        {
          field: 'keyword',
          label: '单号/会员',
          type: 'input',
          placeholder: '输入单号或会员用户名',
          width: 240,
        },
        {
          field: 'orderType',
          label: '单据类型',
          type: 'select',
          width: 160,
          options: [
            { label: '充值订单', value: 1 },
            { label: '订单', value: 2 },
          ],
        },
      ]}
      columns={columns}
    />
  );
}
