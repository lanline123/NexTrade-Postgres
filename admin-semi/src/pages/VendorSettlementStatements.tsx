import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  DatePicker,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Space,
  Table,
  Tag,
  Toast,
} from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import ListPage from '../framework/ListPage';
import type { ColumnConfig } from '../framework/types';

/**
 * 供应商对账结算单（vendorSettlementManage，C-LOW-3 / A7）。
 * 平台：按周期生成结算单（归集已结算供应商订单，金额构成
 * 供应价收益−供应商退款）→ 审核通过入供应商余额 / 驳回释放明细。
 * 供应商账号：同一页面仅见本人结算单（后端 vendor_scope 强制），
 * 生成/审核按钮点击会被后端 403（前端不靠隐藏做权限）。
 * 接口：/finance/vendorSettlement/{list,detail,items,generate,audit}
 */

interface StatementRow {
  statementId: number;
  statementSn?: string;
  vendorId?: number;
  vendorName?: string;
  periodStart?: number;
  periodEnd?: number;
  orderCount?: number;
  grossAmount?: number | string;
  refundAmount?: number | string;
  totalAmount?: number | string;
  status?: number;
  statusText?: string;
  auditRemark?: string;
  addTime?: number;
}

interface ItemRow {
  vendorSettlementOrderId: number;
  orderId?: number;
  orderSn?: string;
  shopId?: number;
  grossAmount?: number | string;
  refundAmount?: number | string;
  amount?: number | string;
}

const fmtTime = (secs?: number): string => {
  if (!secs) return '-';
  const d = new Date(secs * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const statusTag = (row: StatementRow) => {
  const color = row.status === 2 ? 'green' : row.status === 3 ? 'red' : 'amber';
  return <Tag color={color}>{row.statusText || '-'}</Tag>;
};

export default function VendorSettlementStatements() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [genVisible, setGenVisible] = useState(false);
  const [genVendorId, setGenVendorId] = useState<number | undefined>(undefined);
  const [genRange, setGenRange] = useState<[Date, Date] | null>(null);
  const [itemsOf, setItemsOf] = useState<StatementRow | null>(null);
  const [items, setItems] = useState<ItemRow[]>([]);
  const [rejectOf, setRejectOf] = useState<StatementRow | null>(null);
  const [rejectRemark, setRejectRemark] = useState('');

  const reload = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    if (!itemsOf) return;
    apiGet<ItemRow[]>('/finance/vendorSettlement/items', {
      statementId: itemsOf.statementId,
    })
      .then((rows) => setItems(Array.isArray(rows) ? rows : []))
      .catch((e: Error) => Toast.error(e.message || '明细加载失败'));
  }, [itemsOf]);

  const generate = async () => {
    if (!genVendorId || !genRange) {
      Toast.warning('请选择供应商与结算周期');
      return;
    }
    try {
      await apiPost('/finance/vendorSettlement/generate', {
        vendorId: genVendorId,
        periodStart: Math.floor(genRange[0].getTime() / 1000),
        periodEnd: Math.floor(genRange[1].getTime() / 1000),
      });
      Toast.success('结算单已生成，待审核');
      setGenVisible(false);
      reload();
    } catch (e) {
      Toast.error((e as Error).message || '生成失败');
    }
  };

  const audit = async (row: StatementRow, approve: boolean, remark = '') => {
    try {
      await apiPost('/finance/vendorSettlement/audit', {
        statementId: row.statementId,
        approve,
        remark,
      });
      Toast.success(approve ? '审核通过，已入供应商余额' : '已驳回，明细已释放');
      setRejectOf(null);
      setRejectRemark('');
      reload();
    } catch (e) {
      Toast.error((e as Error).message || '审核失败');
    }
  };

  const columns: ColumnConfig<StatementRow>[] = [
    { title: '结算单号', dataIndex: 'statementSn', width: 220 },
    {
      title: '供应商',
      dataIndex: 'vendorName',
      width: 160,
      render: (_v: string, r) => r.vendorName || `#${r.vendorId ?? ''}`,
    },
    {
      title: '结算周期',
      dataIndex: 'periodStart',
      width: 300,
      render: (_v: number, r) => `${fmtTime(r.periodStart)} ~ ${fmtTime(r.periodEnd)}`,
    },
    { title: '订单数', dataIndex: 'orderCount', width: 80 },
    { title: '供应价收益', dataIndex: 'grossAmount', width: 120 },
    { title: '供应商退款', dataIndex: 'refundAmount', width: 120 },
    { title: '净应得', dataIndex: 'totalAmount', width: 120 },
    {
      title: '状态',
      dataIndex: 'status',
      width: 110,
      render: (_v: number, r) => statusTag(r),
    },
    { title: '审核备注', dataIndex: 'auditRemark', width: 160 },
    {
      title: '生成时间',
      dataIndex: 'addTime',
      width: 160,
      render: (v: number) => fmtTime(v),
    },
  ];

  return (
    <>
      <div style={{ marginBottom: 12 }}>
        <Button type="primary" onClick={() => setGenVisible(true)}>
          按周期生成结算单
        </Button>
      </div>
      <ListPage<StatementRow>
        key={refreshKey}
        api="/finance/vendorSettlement/list"
        rowKey="statementId"
        pageSize={15}
        filters={[
          {
            field: 'keyword',
            label: '单号/供应商',
            type: 'input',
            placeholder: '输入结算单号或供应商名',
            width: 240,
          },
          {
            field: 'status',
            label: '状态',
            type: 'select',
            width: 150,
            options: [
              { label: '待审核', value: 1 },
              { label: '审核通过', value: 2 },
              { label: '已驳回', value: 3 },
            ],
          },
        ]}
        columns={columns}
        rowActions={(row) => (
          <Space>
            <Button theme="borderless" size="small" onClick={() => setItemsOf(row)}>
              明细
            </Button>
            {row.status === 1 && (
              <>
                <Popconfirm
                  title="审核通过并入供应商余额？"
                  onConfirm={() => void audit(row, true)}
                >
                  <Button theme="borderless" size="small" type="primary">
                    审核通过
                  </Button>
                </Popconfirm>
                <Button
                  theme="borderless"
                  size="small"
                  type="danger"
                  onClick={() => setRejectOf(row)}
                >
                  驳回
                </Button>
              </>
            )}
          </Space>
        )}
      />

      <Modal
        title="按周期生成供应商结算单"
        visible={genVisible}
        onOk={() => void generate()}
        onCancel={() => setGenVisible(false)}
      >
        <Space vertical align="start" style={{ width: '100%' }}>
          <InputNumber
            placeholder="供应商ID"
            value={genVendorId}
            onChange={(v) => setGenVendorId(typeof v === 'number' ? v : undefined)}
            style={{ width: 240 }}
          />
          <DatePicker
            type="dateTimeRange"
            placeholder={['周期开始', '周期结束']}
            onChange={(v) => {
              const arr = v as unknown as [Date, Date] | null;
              setGenRange(arr && arr[0] && arr[1] ? arr : null);
            }}
          />
        </Space>
      </Modal>

      <Modal
        title={`结算明细 ${itemsOf?.statementSn ?? ''}`}
        visible={!!itemsOf}
        onCancel={() => setItemsOf(null)}
        footer={null}
        width={760}
      >
        <Table<ItemRow>
          dataSource={items}
          rowKey="vendorSettlementOrderId"
          pagination={false}
          columns={[
            {
              title: '订单',
              dataIndex: 'orderSn',
              render: (_v: string, r: ItemRow) => r.orderSn || `#${r.orderId ?? ''}`,
            },
            { title: '店铺ID', dataIndex: 'shopId' },
            { title: '供应价收益', dataIndex: 'grossAmount' },
            { title: '供应商退款', dataIndex: 'refundAmount' },
            { title: '净应得', dataIndex: 'amount' },
          ]}
        />
      </Modal>

      <Modal
        title="驳回结算单"
        visible={!!rejectOf}
        onOk={() => { if (rejectOf) void audit(rejectOf, false, rejectRemark); }}
        onCancel={() => setRejectOf(null)}
      >
        <Input
          placeholder="驳回原因（必填，明细释放后可重新生成）"
          value={rejectRemark}
          onChange={setRejectRemark}
        />
      </Modal>
    </>
  );
}
