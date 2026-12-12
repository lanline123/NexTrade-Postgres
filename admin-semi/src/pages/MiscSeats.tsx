/**
 * admin 座位补全（扫座位发现）：邮件模板 / 打印日志 / 推送日志。
 * 端点均为既有后端（原版有），此前 admin 无座位。标准件 ListPage。
 */
import { useMemo, useState } from 'react';
import { Button, Input, Modal, TextArea, Toast } from '@douyinfe/semi-ui';
import { apiPost } from '../api';
import ListPage from '../framework/ListPage';
import type { ColumnConfig } from '../framework/types';
import { useI18n } from '../i18n';
import { unixToDateTime } from '../utils/format';

type Row = Record<string, any>;

const timeCol = (title: string, dataIndex: string): ColumnConfig<Row> => ({
  title,
  dataIndex,
  width: 170,
  render: (value: unknown) => (value ? unixToDateTime(Number(value)) : '-'),
});

/** 邮件模板：列表 + 编辑主题/内容。 */
export function MailTemplateList() {
  const { t } = useI18n();
  const [reloadToken, setReloadToken] = useState(0);
  const listQuery = useMemo(() => ({ _reload: reloadToken }), [reloadToken]);
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState<Row>({});

  const columns: ColumnConfig<Row>[] = [
    { title: t('模板编码'), dataIndex: 'code', width: 200 },
    { title: t('模板名称'), dataIndex: 'name', width: 220 },
    { title: t('邮件主题'), dataIndex: 'subject', width: 320 },
    {
      title: t('状态'),
      dataIndex: 'status',
      width: 100,
      render: (value: unknown) => (Number(value) === 0 ? t('停用') : t('启用')),
    },
  ];

  return (
    <>
      <ListPage<Row>
        api="/setting/mailTemplates/list"
        rowKey="id"
        pageSize={10}
        query={listQuery}
        columns={columns}
        rowActions={(row) => (
          <Button
            theme="borderless"
            size="small"
            onClick={() => {
              setForm({ ...row });
              setEditing(row);
            }}
          >
            {t('编辑')}
          </Button>
        )}
      />
      <Modal
        title={t('编辑邮件模板')}
        visible={Boolean(editing)}
        onCancel={() => setEditing(null)}
        onOk={() => {
          void apiPost('/setting/mailTemplates/update', form)
            .then(() => {
              Toast.success({ content: t('操作成功') });
              setEditing(null);
              setReloadToken((v) => v + 1);
            })
            .catch((e) => Toast.error({ content: e instanceof Error ? e.message : t('保存失败') }));
        }}
        okText={t('保存')}
        cancelText={t('取消')}
        width={620}
      >
        <div className="auto-config-field">
          <label>{t('邮件主题')}</label>
          <div className="auto-config-control">
            <Input value={String(form.subject ?? '')} onChange={(v) => setForm((c) => ({ ...c, subject: v }))} />
          </div>
        </div>
        <div className="auto-config-field">
          <label>{t('邮件内容')}</label>
          <div className="auto-config-control">
            <TextArea
              value={String(form.content ?? '')}
              onChange={(v) => setForm((c) => ({ ...c, content: v }))}
              rows={8}
            />
          </div>
        </div>
      </Modal>
    </>
  );
}

/** 打印日志（小票打印下）。 */
export function PrintLogList() {
  const { t } = useI18n();
  const columns: ColumnConfig<Row>[] = [
    { title: t('日志号'), dataIndex: 'id', width: 100 },
    { title: t('订单号'), dataIndex: 'orderSn', width: 180 },
    { title: t('打印机'), dataIndex: 'printerName', width: 180 },
    {
      title: t('状态'),
      dataIndex: 'status',
      width: 110,
      render: (value: unknown) =>
        ({ 0: t('待推送'), 1: t('已推送'), 2: t('失败') } as Record<number, string>)[Number(value)] ??
        String(value ?? '-'),
    },
    { title: t('失败原因'), dataIndex: 'errorMsg', width: 260 },
    timeCol(t('创建时间'), 'addTime'),
  ];
  return <ListPage<Row> api="/print/printLog/list" rowKey="id" pageSize={10} columns={columns} />;
}

/** 推送日志（消息管理下）。 */
export function PushLogList() {
  const { t } = useI18n();
  const columns: ColumnConfig<Row>[] = [
    { title: t('日志号'), dataIndex: 'id', width: 100 },
    { title: t('会员'), dataIndex: 'username', width: 160 },
    { title: t('标题'), dataIndex: 'title', width: 260 },
    { title: t('内容'), dataIndex: 'content', width: 320 },
    {
      title: t('状态'),
      dataIndex: 'status',
      width: 110,
      render: (value: unknown) => (Number(value) === 1 ? t('已发送') : t('待发送')),
    },
    timeCol(t('创建时间'), 'addTime'),
  ];
  return (
    <ListPage<Row>
      api="/user/pushLog/list"
      rowKey="id"
      pageSize={10}
      filters={[{ field: 'keyword', label: t('关键词'), type: 'input', placeholder: t('输入标题关键词'), width: 220 }]}
      columns={columns}
    />
  );
}
