/**
 * 发票座位补全（admin 座位补全线）：更正审核 / 开票主体管理 / 导出。
 * 端点来自 C-INV 发票全链（原版有·v6.0.1）：correctionList（本线补只读
 * 列表端点）/ correctionAudit / invoiceSubject list|save|delete /
 * orderInvoice/export。标准件 ListPage + confirmAction，样式走全局类。
 */
import { useMemo, useState } from 'react';
import { Button, Input, Modal, Space, Switch, Tag, TextArea, Toast } from '@douyinfe/semi-ui';
import { apiPost, getContextHeaders, getToken } from '../api';
import ListPage from '../framework/ListPage';
import type { ColumnConfig } from '../framework/types';
import { confirmAction, confirmDelete } from '../framework/confirm';
import { useI18n } from '../i18n';
import { unixToDateTime } from '../utils/format';

type Row = Record<string, any>;

const CORRECTION_STATUS = [
  { label: '待审核', value: 1 },
  { label: '已驳回', value: 2 },
  { label: '红冲中', value: 3 },
  { label: '已重开', value: 4 },
  { label: '已失效', value: 5 },
];

/** 开票记录 CSV 导出（带鉴权头 fetch，apiGet 会按 JSON 解析故单独走）。 */
export async function downloadInvoiceExport(filters: Record<string, unknown>): Promise<void> {
  const params = new URLSearchParams();
  if (filters.status !== undefined && filters.status !== '') params.set('status', String(filters.status));
  if (filters.keyword) params.set('keyword', String(filters.keyword));
  const qs = params.toString();
  const res = await fetch(`/adminapi/finance/orderInvoice/export${qs ? `?${qs}` : ''}`, {
    headers: { Authorization: `Bearer ${getToken()}`, ...getContextHeaders() },
  });
  if (!res.ok) throw new Error('导出失败');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'invoice-records.csv';
  link.click();
  URL.revokeObjectURL(url);
}

/** 发票更正审核：买家申请 → 审核通过全额红冲自动重开 / 驳回须原因。 */
export function InvoiceCorrectionList() {
  const { t } = useI18n();
  const [reloadToken, setReloadToken] = useState(0);
  const listQuery = useMemo(() => ({ _reload: reloadToken }), [reloadToken]);
  const [rejecting, setRejecting] = useState<Row | null>(null);
  const [reason, setReason] = useState('');

  const audit = async (row: Row, approve: boolean, rejectReason = '') => {
    await apiPost('/finance/orderInvoice/correctionAudit', {
      correctionId: row.id,
      approve,
      reason: rejectReason || undefined,
    });
    Toast.success({ content: t('操作成功') });
    setReloadToken((v) => v + 1);
  };

  const columns: ColumnConfig<Row>[] = [
    { title: t('更正单号'), dataIndex: 'id', width: 100 },
    { title: t('原发票申请'), dataIndex: 'applyId', width: 110 },
    { title: t('订单ID'), dataIndex: 'orderId', width: 110 },
    { title: t('原抬头'), dataIndex: 'companyName', width: 180 },
    {
      title: t('更正内容'),
      dataIndex: 'changes',
      width: 260,
      render: (value: unknown) => {
        if (!value) return '-';
        const obj = typeof value === 'string' ? safeParse(value) : (value as Row);
        const parts = Object.entries(obj || {})
          .filter(([, v]) => v !== undefined && v !== '')
          .map(([k, v]) => `${k}: ${String(v)}`);
        return parts.length ? parts.join('；') : '-';
      },
    },
    { title: t('申请原因'), dataIndex: 'reason', width: 180 },
    {
      title: t('状态'),
      dataIndex: 'status',
      width: 110,
      render: (value: unknown) => {
        const hit = CORRECTION_STATUS.find((o) => o.value === Number(value));
        return <Tag color={Number(value) === 1 ? 'orange' : 'grey'}>{t(hit?.label || String(value ?? '-'))}</Tag>;
      },
    },
    {
      title: t('申请时间'),
      dataIndex: 'addTime',
      width: 170,
      render: (value: unknown) => (value ? unixToDateTime(Number(value)) : '-'),
    },
  ];

  return (
    <>
      <ListPage<Row>
        api="/finance/orderInvoice/correctionList"
        rowKey="id"
        pageSize={10}
        query={listQuery}
        filters={[
          {
            field: 'status',
            label: t('状态'),
            type: 'select',
            placeholder: t('请选择状态'),
            options: CORRECTION_STATUS.map((o) => ({ ...o, label: t(o.label) })),
            width: 140,
          },
        ]}
        columns={columns}
        rowActions={(row) =>
          Number(row.status) === 1 ? (
            <Space>
              <Button
                theme="borderless"
                size="small"
                onClick={() =>
                  confirmAction({
                    title: t('通过更正申请'),
                    content: t('通过后原票全额红冲，入账后按更正信息自动重开，确认通过？'),
                    onOk: () => audit(row, true),
                  })
                }
              >
                {t('通过')}
              </Button>
              <Button
                theme="borderless"
                size="small"
                type="danger"
                onClick={() => {
                  setReason('');
                  setRejecting(row);
                }}
              >
                {t('驳回')}
              </Button>
            </Space>
          ) : null
        }
      />
      <Modal
        title={t('驳回更正申请')}
        visible={Boolean(rejecting)}
        onCancel={() => setRejecting(null)}
        onOk={() => {
          if (!reason.trim()) {
            Toast.warning({ content: t('驳回须填写原因') });
            return;
          }
          const row = rejecting as Row;
          setRejecting(null);
          void audit(row, false, reason.trim()).catch((e) =>
            Toast.error({ content: e instanceof Error ? e.message : t('操作失败') }),
          );
        }}
        okText={t('确认驳回')}
        cancelText={t('取消')}
        width={520}
      >
        <div className="auto-config-field">
          <label>{t('驳回原因')}</label>
          <div className="auto-config-control">
            <TextArea value={reason} onChange={setReason} rows={3} placeholder={t('请输入驳回原因')} />
          </div>
        </div>
      </Modal>
    </>
  );
}

function safeParse(text: string): Row {
  try {
    return JSON.parse(text) as Row;
  } catch {
    return {};
  }
}

const SUBJECT_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'name', label: '主体名称' },
  { key: 'taxNo', label: '纳税人识别号' },
  { key: 'address', label: '注册地址' },
  { key: 'phone', label: '注册电话' },
  { key: 'bank', label: '开户银行' },
  { key: 'account', label: '银行账号' },
  { key: 'taxCode', label: '税收分类编码' },
  { key: 'taxName', label: '税收分类名称' },
];

/** 开票主体管理：平台/店铺多主体、默认主体、停用代替删除。 */
export function InvoiceSubjectList() {
  const { t } = useI18n();
  const [reloadToken, setReloadToken] = useState(0);
  const listQuery = useMemo(() => ({ _reload: reloadToken }), [reloadToken]);
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState<Row>({});
  const [saving, setSaving] = useState(false);

  const openEdit = (row?: Row) => {
    setForm(row ? { ...row } : { isDefault: 0, status: 1 });
    setEditing(row || {});
  };

  const submit = async () => {
    if (!String(form.name || '').trim() || !String(form.taxNo || '').trim()) {
      Toast.warning({ content: t('主体名称与纳税人识别号必填') });
      return;
    }
    setSaving(true);
    try {
      await apiPost('/finance/invoiceSubject/save', {
        ...form,
        id: form.id || undefined,
        isDefault: form.isDefault ? 1 : 0,
        status: form.status === 0 ? 0 : 1,
      });
      Toast.success({ content: t('操作成功') });
      setEditing(null);
      setReloadToken((v) => v + 1);
    } catch (e) {
      Toast.error({ content: e instanceof Error ? e.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnConfig<Row>[] = [
    { title: t('主体名称'), dataIndex: 'name', width: 220 },
    { title: t('纳税人识别号'), dataIndex: 'taxNo', width: 200 },
    {
      title: t('归属'),
      dataIndex: 'shopId',
      width: 110,
      render: (value: unknown) => (Number(value) === 0 ? t('平台') : `${t('店铺')} ${String(value)}`),
    },
    {
      title: t('默认主体'),
      dataIndex: 'isDefault',
      width: 110,
      render: (value: unknown) =>
        Number(value) === 1 ? <Tag color="green">{t('默认')}</Tag> : '-',
    },
    {
      title: t('状态'),
      dataIndex: 'status',
      width: 100,
      render: (value: unknown) => (Number(value) === 0 ? t('已停用') : t('启用')),
    },
  ];

  return (
    <>
      <ListPage<Row>
        api="/finance/invoiceSubject/list"
        rowKey="id"
        pageSize={10}
        query={listQuery}
        columns={columns}
        toolbarExtra={
          <Button theme="solid" type="primary" onClick={() => openEdit()}>
            {t('新增主体')}
          </Button>
        }
        rowActions={(row) => (
          <Space>
            <Button theme="borderless" size="small" onClick={() => openEdit(row)}>
              {t('编辑')}
            </Button>
            {Number(row.status) !== 0 && (
              <Button
                theme="borderless"
                size="small"
                type="danger"
                onClick={() =>
                  confirmDelete({
                    title: t('停用开票主体'),
                    content: t('停用后该主体不再用于新开票，确认停用？'),
                    onOk: async () => {
                      await apiPost('/finance/invoiceSubject/delete', { id: row.id });
                      Toast.success({ content: t('操作成功') });
                      setReloadToken((v) => v + 1);
                    },
                  })
                }
              >
                {t('停用')}
              </Button>
            )}
          </Space>
        )}
      />
      <Modal
        title={form.id ? t('编辑开票主体') : t('新增开票主体')}
        visible={Boolean(editing)}
        onCancel={() => setEditing(null)}
        onOk={() => void submit()}
        okText={t('保存')}
        cancelText={t('取消')}
        okButtonProps={{ loading: saving }}
        width={560}
      >
        {SUBJECT_FIELDS.map((f) => (
          <div className="auto-config-field" key={f.key}>
            <label>{t(f.label)}</label>
            <div className="auto-config-control">
              <Input
                value={String(form[f.key] ?? '')}
                onChange={(v) => setForm((c) => ({ ...c, [f.key]: v }))}
              />
            </div>
          </div>
        ))}
        <div className="auto-config-field">
          <label>{t('设为默认主体')}</label>
          <div className="auto-config-control">
            <Switch
              checked={Number(form.isDefault) === 1}
              onChange={(next) => setForm((c) => ({ ...c, isDefault: next ? 1 : 0 }))}
            />
          </div>
        </div>
      </Modal>
    </>
  );
}

// 导出入口供发票申请页工具栏复用（apiGet 预检权限点名文案走 Toast）。
export async function exportInvoiceRecords(filters: Record<string, unknown>): Promise<void> {
  try {
    await downloadInvoiceExport(filters);
  } catch (e) {
    Toast.error({ content: e instanceof Error ? e.message : '导出失败' });
  }
}

