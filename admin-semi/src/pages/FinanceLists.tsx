import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Banner,
  Button,
  Input,
  Modal,
  Radio,
  RadioGroup,
  Space,
  Spin,
  Table,
  TabPane,
  Tabs,
  Tag,
  TextArea,
  Toast,
} from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import ListPage from '../framework/ListPage';
import type { ColumnConfig } from '../framework/types';
import { useI18n } from '../i18n';
import ImageUploader from '../components/ImageUploader';
import { exportInvoiceRecords } from './InvoiceSeats';
import { unixToDateTime } from '../utils/format';

interface FinanceRow extends Record<string, any> {
  id?: number;
}

const amountText = (value: unknown): string => {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(2) : '--';
};

/** 只读展示行。 */
function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', lineHeight: '32px' }}>
      <div style={{ width: 120, flexShrink: 0, color: 'var(--semi-color-text-2)' }}>{label}</div>
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
    </div>
  );
}

function FormRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ marginBottom: 6 }}>{label}</div>
      {children}
    </div>
  );
}

/** 拆分 paymentVoucher / invoiceAttachment 的逗号或 JSON 字符串。 */
const splitUrls = (value: unknown): string[] => {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value.map((item) => String(typeof item === 'object' ? (item as any)?.url || '' : item)).filter(Boolean);
  }
  const text = String(value).trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text) as unknown[];
      return splitUrls(parsed);
    } catch {
      /* 按逗号分隔处理 */
    }
  }
  return text.split(',').map((item) => item.trim()).filter(Boolean);
};

// ——————————————————————————————————————————————
// 退款审核（finance/refundApply）【原版有】：页签（待审核/退款中带角标、
// 已退款/已拒绝/全部）+ 详情审核（同意/拒绝/线下转账）+ 删除/批量删除
// ——————————————————————————————————————————————

const REFUND_STATUS_OPTIONS = [
  { label: '待处理', value: 0 },
  { label: '处理中', value: 1 },
  { label: '已处理', value: 2 },
  { label: '已取消', value: 3 },
  { label: '已拒绝', value: 4 },
];

export function RefundApplyList() {
  const { t } = useI18n();
  const [reloadToken, setReloadToken] = useState(0);
  // 页签【原版有】：pending 待审核 / refunding 退款中（带角标）/
  // refunded 已退款 / rejected 已拒绝 / '' 全部
  const [refundTab, setRefundTab] = useState('');
  const [tabCounts, setTabCounts] = useState<{ pending: number; refunding: number }>({
    pending: 0,
    refunding: 0,
  });
  const keywordRef = useRef('');
  const keywordTimerRef = useRef<number | undefined>(undefined);
  const listQuery = useMemo(
    () => ({ _reload: reloadToken, refundTab: refundTab || undefined }),
    [reloadToken, refundTab],
  );

  // 角标跟随售后编号 / 订单编号筛选（不含页签本身），失败不影响列表
  const loadTabCounts = useCallback(async () => {
    try {
      const result = await apiGet<Record<string, any>>('/finance/refundApply/tabCount', {
        keyword: keywordRef.current || undefined,
      });
      setTabCounts({
        pending: Number(result?.pending) || 0,
        refunding: Number(result?.refunding) || 0,
      });
    } catch {
      /* 角标失败不影响列表 */
    }
  }, []);

  useEffect(() => {
    void loadTabCounts();
  }, [loadTabCounts, reloadToken]);
  const [detail, setDetail] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [note, setNote] = useState('');
  const [voucher, setVoucher] = useState<string[]>([]);

  const openDetail = async (row: FinanceRow) => {
    setDetail(row);
    setNote(String(row.refundNote || ''));
    setVoucher(splitUrls(row.paymentVoucher));
    setLoading(true);
    try {
      const result = await apiGet<Record<string, any>>('/finance/refundApply/detail', { refundId: row.refundId });
      setDetail(result || row);
      setNote(String(result?.refundNote || ''));
      setVoucher(splitUrls(result?.paymentVoucher));
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('加载失败') });
    } finally {
      setLoading(false);
    }
  };

  const audit = async (refundStatus: number) => {
    if (!detail?.refundId) return;
    const refundNote = note.trim();
    if (refundStatus === 4 && !refundNote) {
      Toast.warning({ content: t('拒绝原因不能为空') });
      return;
    }
    setSubmitting(true);
    try {
      await apiPost('/finance/refundApply/audit', { refundId: detail.refundId, refundStatus, refundNote });
      Toast.success({ content: t('审核完成') });
      setDetail(null);
      setReloadToken((token) => token + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('审核失败') });
    } finally {
      setSubmitting(false);
    }
  };

  const offlineAudit = async () => {
    if (!detail?.refundId) return;
    setSubmitting(true);
    try {
      await apiPost('/finance/refundApply/offlineAudit', {
        refundId: detail.refundId,
        paymentVoucher: voucher.join(','),
      });
      Toast.success({ content: t('操作成功') });
      setDetail(null);
      setReloadToken((token) => token + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') });
    } finally {
      setSubmitting(false);
    }
  };

  // 删除 / 批量删除【原版有】：接 finance/refundApply/del 与 batch(type=del)
  const deleteRows = (rows: FinanceRow[], clear?: () => void) => {
    const ids = rows.map((row) => Number(row.refundId)).filter((id) => id > 0);
    if (!ids.length) return;
    Modal.confirm({
      title: t('确认删除'),
      content: t('删除后不可恢复，确认删除选中的退款申请吗？'),
      onOk: async () => {
        try {
          if (ids.length === 1) {
            await apiPost('/finance/refundApply/del', { id: ids[0] });
          } else {
            await apiPost('/finance/refundApply/batch', { type: 'del', ids });
          }
          Toast.success({ content: t('删除成功') });
          clear?.();
          setReloadToken((token) => token + 1);
        } catch (error) {
          Toast.error({ content: error instanceof Error ? error.message : t('删除失败') });
        }
      },
    });
  };

  const columns: ColumnConfig<FinanceRow>[] = [
    { title: t('退款类型'), dataIndex: 'refundTypeName', width: 120 },
    // 来源【我方新增】：平台主动 / 商家主动 / 买家售后 / 手工退款
    { title: t('来源'), dataIndex: 'initiatorName', width: 100 },
    {
      title: t('退款信息'),
      dataIndex: 'refundNote',
      render: (value: unknown) => {
        const text = String(value || '').trim();
        return text || '-';
      },
    },
    {
      title: t('退款金额'),
      dataIndex: 'refundBalance',
      width: 120,
      render: (value: unknown) => amountText(value),
    },
    {
      title: t('退款状态'),
      dataIndex: 'refundStatus',
      width: 120,
      render: (value: unknown, row: FinanceRow) => row.refundStatusName || REFUND_STATUS_OPTIONS.find((o) => o.value === Number(value))?.label || String(value ?? '-'),
    },
    {
      title: t('申请时间'),
      dataIndex: 'addTime',
      width: 170,
      render: (value: unknown) => (String(value ?? '').includes('-') ? String(value) : unixToDateTime(value)),
    },
  ];

  const status = Number(detail?.refundStatus);
  const canAudit = status === 0;
  const isOffline = Number(detail?.isOffline) === 1;

  return (
    <>
      <Tabs
        type="button"
        activeKey={refundTab}
        onChange={(key) => setRefundTab(String(key))}
      >
        <TabPane tab={`${t('待审核')} (${tabCounts.pending})`} itemKey="pending" />
        <TabPane tab={`${t('退款中')} (${tabCounts.refunding})`} itemKey="refunding" />
        <TabPane tab={t('已退款')} itemKey="refunded" />
        <TabPane tab={t('已拒绝')} itemKey="rejected" />
        <TabPane tab={t('全部')} itemKey="" />
      </Tabs>
      <ListPage<FinanceRow>
        api="/finance/refundApply/list"
        rowKey="refundId"
        pageSize={10}
        query={listQuery}
        selectable
        batchActions={(rows, clear) => (
          <Button theme="borderless" type="danger" size="small" onClick={() => deleteRows(rows, clear)}>
            {t('批量删除')}
          </Button>
        )}
        onFiltersChange={(filters) => {
          const keyword = String(filters.keyword || '');
          if (keyword !== keywordRef.current) {
            keywordRef.current = keyword;
            window.clearTimeout(keywordTimerRef.current);
            keywordTimerRef.current = window.setTimeout(() => void loadTabCounts(), 400);
          }
        }}
        filters={[
          {
            field: 'keyword',
            label: t('售后编号/订单编号'),
            type: 'input',
            placeholder: t('输入售后编号或订单编号'),
            width: 240,
          },
          {
            field: 'refundStatus',
            label: t('退款状态'),
            type: 'select',
            placeholder: t('请选择状态'),
            options: REFUND_STATUS_OPTIONS.map((o) => ({ ...o, label: t(o.label) })),
            width: 150,
          },
        ]}
        columns={columns}
        rowActions={(row) => (
          <Space>
            <Button theme="borderless" size="small" onClick={() => void openDetail(row)}>
              {Number(row.refundStatus) === 0 ? t('处理申请') : t('查看详情')}
            </Button>
            <Button theme="borderless" type="danger" size="small" onClick={() => deleteRows([row])}>
              {t('删除')}
            </Button>
          </Space>
        )}
      />
      <Modal
        title={detail ? `${t('退款审核')}-${detail.refundId}` : ''}
        visible={Boolean(detail)}
        onCancel={() => setDetail(null)}
        footer={null}
        width={720}
      >
        <Spin spinning={loading}>
          {detail && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <InfoRow label={t('退款类型')}>{detail.refundTypeName || '-'}</InfoRow>
              <InfoRow label={t('退款状态')}>
                <Tag>{detail.refundStatusName || '-'}</Tag>
              </InfoRow>
              <InfoRow label={t('退款总额')}>{amountText(detail.refundBalance)}</InfoRow>
              <InfoRow label={t('线上退款金额')}>{amountText(detail.onlineBalance)}</InfoRow>
              {Number(detail.creditBalance ?? 0) > 0 && (
                <InfoRow label={t('账期退款金额（恢复授信额度）')}>{amountText(detail.creditBalance)}</InfoRow>
              )}
              {detail.isCreditOrder === 1 && (
                <InfoRow label={t('未结算账期剩余')}>{amountText(detail.creditAmount)}</InfoRow>
              )}
              <InfoRow label={t('线下退款金额')}>{amountText(detail.offlineBalance)}</InfoRow>
              {isOffline && (
                <InfoRow label={t('支付凭证')}>
                  <ImageUploader value={voucher} onChange={setVoucher} max={5} />
                </InfoRow>
              )}
              <FormRow label={t('本次操作备注')}>
                <TextArea
                  value={note}
                  onChange={(value) => setNote(value)}
                  rows={3}
                  disabled={!canAudit && !isOffline}
                  placeholder={t('本次操作备注')}
                />
              </FormRow>
              <div>
                <div style={{ marginBottom: 6 }}>{t('操作日志')}</div>
                <Table
                  size="small"
                  pagination={false}
                  rowKey="logId"
                  columns={[
                    { title: t('退款方式'), dataIndex: 'refundTypeName' },
                    { title: t('流水号'), dataIndex: 'transactionId' },
                    { title: t('金额'), dataIndex: 'refundAmount', render: (v: unknown) => amountText(v) },
                    { title: t('时间'), dataIndex: 'addTime', render: (v: unknown) => unixToDateTime(v) },
                  ]}
                  dataSource={detail.logs || []}
                />
              </div>
              <Banner
                type="info"
                closeIcon={null}
                description={t('处理状态为取消时，佣金等相关功能会忽略该退款；积分、优惠券等退还与本操作无关。')}
              />
              <Space>
                {canAudit && !isOffline && (
                  <Button theme="solid" type="primary" loading={submitting} onClick={() => void audit(1)}>
                    {t('同意退款')}
                  </Button>
                )}
                {canAudit && (
                  <Button theme="solid" type="danger" loading={submitting} onClick={() => void audit(4)}>
                    {t('拒绝退款')}
                  </Button>
                )}
                {canAudit && (
                  <Button theme="light" loading={submitting} onClick={() => void audit(3)}>
                    {t('取消')}
                  </Button>
                )}
                {isOffline && canAudit && (
                  <Button theme="solid" loading={submitting} onClick={() => void offlineAudit()}>
                    {t('确认已线下转账')}
                  </Button>
                )}
              </Space>
            </div>
          )}
        </Spin>
      </Modal>
    </>
  );
}

// ——————————————————————————————————————————————
// 会员提现申请（finance/userWithdrawApply）：审核（已完成/拒绝）
// ——————————————————————————————————————————————

const ACCOUNT_TYPE_LABELS: Record<number, string> = { 1: '银行卡', 2: '支付宝', 3: '微信' };

export function WithdrawApplyList() {
  const { t } = useI18n();
  const [reloadToken, setReloadToken] = useState(0);
  const listQuery = useMemo(() => ({ _reload: reloadToken }), [reloadToken]);
  const [editing, setEditing] = useState<Record<string, any> | null>(null);
  const [status, setStatus] = useState<number>(1);
  const [postscript, setPostscript] = useState('');
  const [saving, setSaving] = useState(false);

  const openEdit = (row: FinanceRow) => {
    setEditing(row);
    setStatus(Number(row.status) || 0);
    setPostscript(String(row.postscript || ''));
  };

  const submit = async () => {
    if (!editing) return;
    if (!postscript.trim()) {
      Toast.warning({ content: t('管理员备注不能为空!') });
      return;
    }
    setSaving(true);
    try {
      await apiPost('/finance/userWithdrawApply/update', {
        id: editing.id,
        postscript: postscript.trim(),
        status,
      });
      Toast.success({ content: t('操作成功') });
      setEditing(null);
      setReloadToken((token) => token + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnConfig<FinanceRow>[] = [
    { title: t('会员名称'), dataIndex: 'username', width: 150 },
    { title: t('金额'), dataIndex: 'amount', width: 110, render: (v: unknown) => amountText(v) },
    { title: t('手续费(元)'), dataIndex: 'handlingFee', width: 110, render: (v: unknown) => amountText(v) },
    { title: t('手续费率'), dataIndex: 'handlingRate', width: 100 },
    {
      title: t('提现账号类型'),
      dataIndex: 'accountTypeText',
      width: 120,
      render: (_v: unknown, row: FinanceRow) =>
        row.accountTypeText || ACCOUNT_TYPE_LABELS[Number(row.accountData?.accountType)] || '-',
    },
    {
      title: t('到款状态'),
      dataIndex: 'statusType',
      width: 110,
      render: (value: unknown, row: FinanceRow) => {
        if (value) return String(value);
        const map: Record<number, string> = { 0: t('待处理'), 1: t('已完成'), 2: t('拒绝申请') };
        return map[Number(row.status)] || String(row.status ?? '-');
      },
    },
    { title: t('操作时间'), dataIndex: 'addTime', width: 170 },
  ];

  const accountData = editing?.accountData || {};

  return (
    <>
      <ListPage<FinanceRow>
        api="/finance/userWithdrawApply/list"
        rowKey="id"
        pageSize={10}
        query={listQuery}
        filters={[
          { field: 'keyword', label: t('会员'), type: 'input', placeholder: t('输入会员名称'), width: 220 },
          {
            field: 'status',
            label: t('到款状态'),
            type: 'select',
            placeholder: t('请选择状态'),
            options: [
              { label: t('待处理'), value: 0 },
              { label: t('已完成'), value: 1 },
              { label: t('拒绝申请'), value: 2 },
            ],
            width: 140,
          },
        ]}
        columns={columns}
        rowActions={(row) => (
          <Button theme="borderless" size="small" onClick={() => openEdit(row)}>
            {Number(row.status) === 0 ? t('审核') : t('查看')}
          </Button>
        )}
      />
      <Modal
        title={editing ? `${t('提现申请')}-${editing.username || editing.id}` : ''}
        visible={Boolean(editing)}
        onCancel={() => setEditing(null)}
        onOk={() => void submit()}
        okText={t('提交')}
        cancelText={t('取消')}
        okButtonProps={{ loading: saving }}
        width={560}
      >
        {editing && (
          <div>
            <Banner
              type="info"
              closeIcon={null}
              style={{ marginBottom: 14 }}
              description={`${t('会员名称：')}${editing.username || '-'}　${t('金额：')}${amountText(editing.amount)}`}
            />
            <InfoRow label={t('提现方式')}>{ACCOUNT_TYPE_LABELS[Number(accountData.accountType)] || '-'}</InfoRow>
            <InfoRow label={t('姓名')}>{accountData.accountName || '-'}</InfoRow>
            <InfoRow label={t('银行卡号或账号')}>{accountData.accountNo || '-'}</InfoRow>
            {accountData.bankName && <InfoRow label={t('银行名称')}>{accountData.bankName}</InfoRow>}
            {accountData.identity && <InfoRow label={t('身份证号')}>{accountData.identity}</InfoRow>}
            <FormRow label={t('管理员备注')}>
              <TextArea value={postscript} onChange={(v) => setPostscript(v)} rows={2} placeholder={t('管理员备注')} />
            </FormRow>
            <FormRow label={t('到款状态')}>
              <RadioGroup value={status} onChange={(e) => setStatus(Number(e.target.value))}>
                <Radio value={1}>{t('已完成')}</Radio>
                <Radio value={2}>{t('拒绝申请')}</Radio>
              </RadioGroup>
            </FormRow>
          </div>
        )}
      </Modal>
    </>
  );
}

// ——————————————————————————————————————————————
// 充值订单（finance/userRechargeOrder）：审核（已支付/无效）
// ——————————————————————————————————————————————

export function RechargeOrderList() {
  const { t } = useI18n();
  const [reloadToken, setReloadToken] = useState(0);
  const listQuery = useMemo(() => ({ _reload: reloadToken }), [reloadToken]);
  const [editing, setEditing] = useState<Record<string, any> | null>(null);
  const [status, setStatus] = useState<number>(1);
  const [postscript, setPostscript] = useState('');
  const [saving, setSaving] = useState(false);

  const openEdit = (row: FinanceRow) => {
    setEditing(row);
    setStatus(Number(row.status) || 0);
    setPostscript(String(row.postscript || ''));
  };

  const submit = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await apiPost('/finance/userRechargeOrder/update', {
        orderId: editing.orderId ?? editing.id,
        postscript: postscript.trim() || undefined,
        status,
      });
      Toast.success({ content: t('操作成功') });
      setEditing(null);
      setReloadToken((token) => token + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnConfig<FinanceRow>[] = [
    { title: t('会员名称'), dataIndex: 'username', width: 150 },
    { title: t('手机号'), dataIndex: 'mobile', width: 140 },
    { title: t('金额'), dataIndex: 'amount', width: 110, render: (v: unknown) => amountText(v) },
    { title: t('赠送金额'), dataIndex: 'discountMoney', width: 110, render: (v: unknown) => amountText(v) },
    {
      title: t('到款状态'),
      dataIndex: 'statusType',
      width: 110,
      render: (value: unknown, row: FinanceRow) => {
        if (value) return String(value);
        const map: Record<number, string> = { 0: t('待支付'), 1: t('已支付'), 2: t('无效') };
        return map[Number(row.status)] || String(row.status ?? '-');
      },
    },
    { title: t('操作时间'), dataIndex: 'addTime', width: 170 },
  ];

  return (
    <>
      <ListPage<FinanceRow>
        api="/finance/userRechargeOrder/list"
        rowKey="orderId"
        pageSize={10}
        query={listQuery}
        filters={[
          { field: 'keyword', label: t('会员'), type: 'input', placeholder: t('输入会员名称'), width: 220 },
          {
            field: 'status',
            label: t('到款状态'),
            type: 'select',
            placeholder: t('请选择状态'),
            options: [
              { label: t('待支付'), value: 0 },
              { label: t('已支付'), value: 1 },
              { label: t('无效'), value: 2 },
            ],
            width: 140,
          },
        ]}
        columns={columns}
        rowActions={(row) => (
          <Button theme="borderless" size="small" onClick={() => openEdit(row)}>
            {Number(row.status) === 0 ? t('审核') : t('查看')}
          </Button>
        )}
      />
      <Modal
        title={editing ? `${t('充值订单')}-${editing.orderId ?? editing.id}` : ''}
        visible={Boolean(editing)}
        onCancel={() => setEditing(null)}
        onOk={() => void submit()}
        okText={t('提交')}
        cancelText={t('取消')}
        okButtonProps={{ loading: saving }}
        width={520}
      >
        {editing && (
          <div>
            <Banner
              type="info"
              closeIcon={null}
              style={{ marginBottom: 14 }}
              description={`${t('会员名称：')}${editing.username || '-'}　${t('金额：')}${amountText(editing.amount)}　${t('赠送金额：')}${amountText(editing.discountMoney)}`}
            />
            <FormRow label={t('管理员备注')}>
              <TextArea value={postscript} onChange={(v) => setPostscript(v)} rows={2} placeholder={t('管理员备注')} />
            </FormRow>
            <FormRow label={t('到款状态')}>
              <RadioGroup value={status} onChange={(e) => setStatus(Number(e.target.value))}>
                <Radio value={1}>{t('已支付')}</Radio>
                <Radio value={2}>{t('无效')}</Radio>
              </RadioGroup>
            </FormRow>
          </div>
        )}
      </Modal>
    </>
  );
}

// ——————————————————————————————————————————————
// 用户发票资质（finance/userInvoice）：编辑 + 审核（1 通过 / 2 待审核 / 3 未通过）
// ——————————————————————————————————————————————

const USER_INVOICE_STATUS = [
  { label: '审核通过', value: 1 },
  { label: '待审核', value: 2 },
  { label: '审核未通过', value: 3 },
];

export function UserInvoiceList() {
  const { t } = useI18n();
  const [reloadToken, setReloadToken] = useState(0);
  const listQuery = useMemo(() => ({ _reload: reloadToken }), [reloadToken]);
  const [editing, setEditing] = useState<Record<string, any> | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);

  const openEdit = async (row: FinanceRow) => {
    setEditing(row);
    setLoading(true);
    try {
      const result = await apiGet<Record<string, any>>('/finance/userInvoice/detail', { invoiceId: row.invoiceId ?? row.id });
      const data = result || row;
      setForm({
        status: Number(data.status ?? 2),
        applyReply: String(data.applyReply || ''),
        companyName: String(data.companyName || ''),
        companyCode: String(data.companyCode || ''),
        companyAddress: String(data.companyAddress || ''),
        companyPhone: String(data.companyPhone || ''),
        companyBank: String(data.companyBank || ''),
        companyAccount: String(data.companyAccount || ''),
      });
    } catch {
      setForm({
        status: Number(row.status ?? 2),
        applyReply: String(row.applyReply || ''),
        companyName: String(row.companyName || ''),
        companyCode: String(row.companyCode || ''),
        companyAddress: String(row.companyAddress || ''),
        companyPhone: String(row.companyPhone || ''),
        companyBank: String(row.companyBank || ''),
        companyAccount: String(row.companyAccount || ''),
      });
    } finally {
      setLoading(false);
    }
  };

  const setField = (field: string, value: unknown) => setForm((prev) => ({ ...prev, [field]: value }));

  const submit = async () => {
    if (!editing) return;
    if (Number(form.status) === 3 && !String(form.applyReply || '').trim()) {
      Toast.warning({ content: t('申请未通过原因不能为空') });
      return;
    }
    setSaving(true);
    try {
      await apiPost('/finance/userInvoice/update', {
        invoiceId: editing.invoiceId ?? editing.id,
        status: Number(form.status),
        applyReply: String(form.applyReply || ''),
        companyName: String(form.companyName || ''),
        companyCode: String(form.companyCode || ''),
        companyAddress: String(form.companyAddress || ''),
        companyPhone: String(form.companyPhone || ''),
        companyBank: String(form.companyBank || ''),
        companyAccount: String(form.companyAccount || ''),
      });
      Toast.success({ content: t('修改成功') });
      setEditing(null);
      setReloadToken((token) => token + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('修改失败') });
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnConfig<FinanceRow>[] = [
    { title: t('申请会员'), dataIndex: 'username', width: 150 },
    { title: t('公司名称'), dataIndex: 'companyName' },
    { title: t('申请日期'), dataIndex: 'addTime', width: 170 },
    {
      title: t('申请状态'),
      dataIndex: 'status',
      width: 120,
      render: (value: unknown, row: FinanceRow) =>
        row.statusName || USER_INVOICE_STATUS.find((o) => o.value === Number(value))?.label || String(value ?? '-'),
    },
  ];

  return (
    <>
      <ListPage<FinanceRow>
        api="/finance/userInvoice/list"
        rowKey="invoiceId"
        pageSize={10}
        query={listQuery}
        filters={[
          { field: 'keyword', label: t('会员'), type: 'input', placeholder: t('输入会员名称'), width: 220 },
          {
            field: 'status',
            label: t('申请状态'),
            type: 'select',
            placeholder: t('请选择状态'),
            options: USER_INVOICE_STATUS.map((o) => ({ ...o, label: t(o.label) })),
            width: 140,
          },
        ]}
        columns={columns}
        rowActions={(row) => (
          <Button theme="borderless" size="small" onClick={() => void openEdit(row)}>
            {t('编辑')}
          </Button>
        )}
      />
      <Modal
        title={editing ? `${t('发票资质')}-${editing.username || (editing.invoiceId ?? editing.id)}` : ''}
        visible={Boolean(editing)}
        onCancel={() => setEditing(null)}
        onOk={() => void submit()}
        okText={t('保存')}
        cancelText={t('取消')}
        okButtonProps={{ loading: saving }}
        width={620}
      >
        <Spin spinning={loading}>
          {editing && (
            <div>
              <FormRow label={t('公司名称')}>
                <Input value={form.companyName} onChange={(v) => setField('companyName', v)} />
              </FormRow>
              <FormRow label={t('纳税人识别码')}>
                <Input value={form.companyCode} onChange={(v) => setField('companyCode', v)} />
              </FormRow>
              <FormRow label={t('注册地址')}>
                <Input value={form.companyAddress} onChange={(v) => setField('companyAddress', v)} />
              </FormRow>
              <FormRow label={t('注册电话')}>
                <Input value={form.companyPhone} onChange={(v) => setField('companyPhone', v)} />
              </FormRow>
              <FormRow label={t('开户银行')}>
                <Input value={form.companyBank} onChange={(v) => setField('companyBank', v)} />
              </FormRow>
              <FormRow label={t('银行账户')}>
                <Input value={form.companyAccount} onChange={(v) => setField('companyAccount', v)} />
              </FormRow>
              <FormRow label={t('申请状态')}>
                <RadioGroup value={Number(form.status)} onChange={(e) => setField('status', Number(e.target.value))}>
                  {USER_INVOICE_STATUS.map((option) => (
                    <Radio key={option.value} value={option.value}>
                      {t(option.label)}
                    </Radio>
                  ))}
                </RadioGroup>
              </FormRow>
              {Number(form.status) === 3 && (
                <FormRow label={t('申请未通过原因')}>
                  <TextArea value={form.applyReply} onChange={(v) => setField('applyReply', v)} rows={2} />
                </FormRow>
              )}
            </div>
          )}
        </Spin>
      </Modal>
    </>
  );
}

// ——————————————————————————————————————————————
// 订单发票（finance/orderInvoice）：编辑（开票 / 作废 / 附件）
// ——————————————————————————————————————————————

const ORDER_INVOICE_STATUS = [
  { label: '待处理', value: 0 },
  { label: '已开', value: 1 },
  { label: '失败/作废', value: 2 },
];

interface OrderInvoiceAttachment {
  url?: string;
  [key: string]: unknown;
}

export function OrderInvoiceList() {
  const { t } = useI18n();
  const [reloadToken, setReloadToken] = useState(0);
  const listQuery = useMemo(() => ({ _reload: reloadToken }), [reloadToken]);
  const [editing, setEditing] = useState<Record<string, any> | null>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [attachments, setAttachments] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);

  const openEdit = async (row: FinanceRow) => {
    setEditing(row);
    setLoading(true);
    try {
      const result = await apiGet<Record<string, any>>('/finance/orderInvoice/detail', { id: row.id });
      const data = result || row;
      setForm({
        status: Number(data.status ?? 0),
        applyReply: String(data.applyReply || ''),
        invoiceNo: String(data.invoiceNo || ''),
        amount: String(data.amount ?? ''),
      });
      setAttachments(splitUrls(data.invoiceAttachment));
    } catch {
      setForm({
        status: Number(row.status ?? 0),
        applyReply: String(row.applyReply || ''),
        invoiceNo: String(row.invoiceNo || ''),
        amount: String(row.amount ?? ''),
      });
      setAttachments(splitUrls(row.invoiceAttachment));
    } finally {
      setLoading(false);
    }
  };

  const setField = (field: string, value: unknown) => setForm((prev) => ({ ...prev, [field]: value }));

  const submit = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await apiPost('/finance/orderInvoice/update', {
        id: editing.id,
        status: Number(form.status),
        applyReply: String(form.applyReply || ''),
        invoiceNo: String(form.invoiceNo || ''),
        amount: form.amount === '' ? undefined : Number(form.amount),
        invoiceAttachment: attachments.map((url) => ({ url })),
      });
      Toast.success({ content: t('修改成功') });
      setEditing(null);
      setReloadToken((token) => token + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('修改失败') });
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnConfig<FinanceRow>[] = [
    { title: t('申请会员'), dataIndex: 'username', width: 130 },
    {
      title: t('发票类型'),
      dataIndex: 'invoiceTypeName',
      width: 110,
      render: (value: unknown, row: FinanceRow) =>
        String(value || '') || (Number(row.invoiceType) === 2 ? t('增值发票') : t('普通发票')),
    },
    { title: t('公司名称/抬头'), dataIndex: 'companyName', width: 180 },
    { title: t('金额'), dataIndex: 'amount', width: 100, render: (v: unknown) => amountText(v) },
    {
      title: t('申请订单'),
      dataIndex: 'orderSn',
      width: 220,
      render: (value: unknown, row: FinanceRow) => (
        <span>
          {Number(row.isMerged) === 1 ? (
            <>
              <Tag color="blue" style={{ marginRight: 6 }}>{t('合并开票')}</Tag>
              {Array.isArray(row.mergedOrderSns) && row.mergedOrderSns.length
                ? row.mergedOrderSns.join('、')
                : String(value ?? '-')}
            </>
          ) : (
            String(value ?? '-')
          )}
        </span>
      ),
    },
    {
      title: t('申请日期'),
      dataIndex: 'orderInvoiceAddTime',
      width: 170,
      render: (value: unknown, row: FinanceRow) =>
        value ? unixToDateTime(value) : String(row.addTime ?? '').includes('-') ? String(row.addTime) : unixToDateTime(row.addTime),
    },
    {
      title: t('申请状态'),
      dataIndex: 'status',
      width: 110,
      render: (value: unknown, row: FinanceRow) =>
        row.statusName || ORDER_INVOICE_STATUS.find((o) => o.value === Number(value))?.label || String(value ?? '-'),
    },
    {
      title: t('红冲状态'),
      dataIndex: 'redStatus',
      width: 130,
      render: (value: unknown, row: FinanceRow) => {
        const labels: Record<number, string> = { 0: '-', 1: '待红冲', 2: '红冲中', 3: '部分红冲', 4: '全部红冲', 5: '红冲失败' };
        const label = labels[Number(value ?? 0)] || '-';
        return Number(row.redAmount) > 0 ? `${t(label)} ${amountText(row.redAmount)}` : t(label);
      },
    },
    {
      // 自动开票状态/失败原因（此前 VO 下发 lastError 无人看，商家无从知晓失败原因）
      title: t('自动开票'),
      dataIndex: 'applyStatus',
      width: 220,
      render: (_: unknown, row: FinanceRow) => {
        if (Number(row.invoiceMode) !== 2) return t('手动');
        const label =
          ({ 3: t('待开票'), 4: t('开票中'), 5: t('已开票'), 6: t('开票失败') } as Record<number, string>)[
            Number(row.applyStatus)
          ] || t('自动');
        return (
          <span>
            <Tag color={Number(row.applyStatus) === 6 ? 'red' : Number(row.applyStatus) === 5 ? 'green' : 'orange'}>
              {label}
            </Tag>
            {row.lastError ? (
              <span style={{ display: 'block', color: '#d54941', fontSize: 12, whiteSpace: 'normal' }}>
                {String(row.lastError)}
              </span>
            ) : null}
          </span>
        );
      },
    },
  ];

  return (
    <>
      <ListPage<FinanceRow>
        api="/finance/orderInvoice/list"
        rowKey="id"
        pageSize={10}
        query={listQuery}
        toolbarExtra={
          <Button onClick={() => void exportInvoiceRecords({})}>{t('导出开票记录')}</Button>
        }
        filters={[
          { field: 'keyword', label: t('会员'), type: 'input', placeholder: t('输入会员名称'), width: 220 },
          {
            field: 'status',
            label: t('申请状态'),
            type: 'select',
            placeholder: t('请选择状态'),
            options: ORDER_INVOICE_STATUS.map((o) => ({ ...o, label: t(o.label) })),
            width: 140,
          },
          {
            field: 'invoiceType',
            label: t('发票类型'),
            type: 'select',
            placeholder: t('请选择类型'),
            options: [
              { label: t('普通发票'), value: 1 },
              { label: t('增值发票'), value: 2 },
            ],
            width: 140,
          },
        ]}
        columns={columns}
        rowActions={(row) => (
          <>
            <Button theme="borderless" size="small" onClick={() => void openEdit(row)}>
              {Number(row.status) === 0 ? t('开票') : t('编辑')}
            </Button>
            {Number(row.invoiceMode) === 2 && [3, 6].includes(Number(row.applyStatus)) ? (
              <>
                <Button
                  theme="borderless"
                  size="small"
                  onClick={() =>
                    void apiPost('/finance/orderInvoice/autoIssue', { id: row.id, force: true })
                      .then((r: any) => {
                        Toast.success({ content: String(r?.message || t('已触发自动开票')) });
                        setReloadToken((token) => token + 1);
                      })
                      .catch((error: unknown) =>
                        Toast.error({ content: error instanceof Error ? error.message : t('自动开票失败') }),
                      )
                  }
                >
                  {t('自动开票')}
                </Button>
                <Button
                  theme="borderless"
                  size="small"
                  onClick={() =>
                    void apiPost('/finance/orderInvoice/toManual', { id: row.id })
                      .then(() => {
                        Toast.success({ content: t('已转手动开票') });
                        setReloadToken((token) => token + 1);
                      })
                      .catch((error: unknown) =>
                        Toast.error({ content: error instanceof Error ? error.message : t('操作失败') }),
                      )
                  }
                >
                  {t('转手动')}
                </Button>
              </>
            ) : null}
            {Number(row.applyStatus) === 5 && Number(row.redStatus) !== 4 ? (
              <Button
                theme="borderless"
                size="small"
                onClick={() =>
                  void apiPost('/finance/orderInvoice/manualRed', { id: row.id, reason: '销货退回' })
                    .then(() => {
                      Toast.success({ content: t('红冲单已创建') });
                      setReloadToken((token) => token + 1);
                    })
                    .catch((error: unknown) =>
                      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') }),
                    )
                }
              >
                {t('红冲')}
              </Button>
            ) : null}
            {[1, 5].includes(Number(row.redStatus)) ? (
              <Button
                theme="borderless"
                size="small"
                onClick={() =>
                  void apiGet('/finance/orderInvoice/redList', { id: row.id })
                    .then((list: any) => {
                      const pending = (Array.isArray(list) ? list : []).find((r: any) => [1, 4].includes(Number(r.status)));
                      if (!pending) throw new Error(t('无待执行红冲单'));
                      return apiPost('/finance/orderInvoice/executeRed', { redId: pending.id });
                    })
                    .then(() => {
                      Toast.success({ content: t('红冲完成') });
                      setReloadToken((token) => token + 1);
                    })
                    .catch((error: unknown) =>
                      Toast.error({ content: error instanceof Error ? error.message : t('红冲失败') }),
                    )
                }
              >
                {t('执行红冲')}
              </Button>
            ) : null}
            {Number(row.applyStatus) !== 5 ? (
              <Button
                theme="borderless"
                size="small"
                onClick={() =>
                  void apiPost('/finance/orderInvoice/void', { id: row.id, reason: '后台作废' })
                    .then(() => {
                      Toast.success({ content: t('发票已作废') });
                      setReloadToken((token) => token + 1);
                    })
                    .catch((error: unknown) =>
                      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') }),
                    )
                }
              >
                {t('作废')}
              </Button>
            ) : null}
            {Number(row.applyStatus) === 5 && Number(row.archiveStatus) !== 1 ? (
              <Button
                theme="borderless"
                size="small"
                onClick={() =>
                  void apiPost('/finance/orderInvoice/archive', { id: row.id })
                    .then(() => {
                      Toast.success({ content: t('发票已归档') });
                      setReloadToken((token) => token + 1);
                    })
                    .catch((error: unknown) =>
                      Toast.error({ content: error instanceof Error ? error.message : t('操作失败') }),
                    )
                }
              >
                {t('归档')}
              </Button>
            ) : null}
            <Button
              theme="borderless"
              size="small"
              onClick={() =>
                void apiPost('/finance/orderInvoice/recheck', { id: row.id })
                  .then((r: any) => Toast.success({ content: String(r?.note || t('复核完成')) }))
                  .catch((error: unknown) =>
                    Toast.error({ content: error instanceof Error ? error.message : t('复核失败') }),
                  )
              }
            >
              {t('复核')}
            </Button>
          </>
        )}
      />
      <Modal
        title={editing ? `${t('订单发票')}-${editing.orderSn || editing.id}` : ''}
        visible={Boolean(editing)}
        onCancel={() => setEditing(null)}
        onOk={() => void submit()}
        okText={t('保存')}
        cancelText={t('取消')}
        okButtonProps={{ loading: saving }}
        width={620}
      >
        <Spin spinning={loading}>
          {editing && (
            <div>
              <InfoRow label={t('公司名称')}>{form.companyName || editing.companyName || '-'}</InfoRow>
              <InfoRow label={t('纳税人识别码')}>{editing.companyCode || '-'}</InfoRow>
              <InfoRow label={t('发票内容')}>{editing.invoiceContent || '-'}</InfoRow>
              <InfoRow label={t('收票人邮箱')}>{editing.email || '-'}</InfoRow>
              {Number(editing.isMerged) === 1 ? (
                <InfoRow label={t('合并开票订单')}>
                  {Array.isArray(editing.mergedOrderSns) && editing.mergedOrderSns.length
                    ? editing.mergedOrderSns.join('、')
                    : editing.orderSn || '-'}
                </InfoRow>
              ) : null}
              {editing.lastError ? (
                <InfoRow label={t('自动开票失败原因')}>
                  <span style={{ color: '#d54941' }}>{String(editing.lastError)}</span>
                </InfoRow>
              ) : null}
              <FormRow label={t('申请状态')}>
                <RadioGroup value={Number(form.status)} onChange={(e) => setField('status', Number(e.target.value))}>
                  {ORDER_INVOICE_STATUS.map((option) => (
                    <Radio key={option.value} value={option.value}>
                      {t(option.label)}
                    </Radio>
                  ))}
                </RadioGroup>
              </FormRow>
              <FormRow label={t('发票金额')}>
                <Input value={form.amount} onChange={(v) => setField('amount', v)} style={{ width: 200 }} />
              </FormRow>
              <FormRow label={t('发票号码')}>
                <Input value={form.invoiceNo} onChange={(v) => setField('invoiceNo', v)} style={{ width: 300 }} />
              </FormRow>
              {Number(form.status) === 2 && (
                <FormRow label={t('申请未通过原因')}>
                  <TextArea value={form.applyReply} onChange={(v) => setField('applyReply', v)} rows={2} />
                </FormRow>
              )}
              <FormRow label={t('上传发票附件')}>
                <ImageUploader value={attachments} onChange={setAttachments} max={5} />
              </FormRow>
            </div>
          )}
        </Spin>
      </Modal>
    </>
  );
}
