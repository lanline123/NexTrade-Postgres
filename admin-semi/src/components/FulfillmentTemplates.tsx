import { useEffect, useState } from 'react';
import { Button, Checkbox, Input, InputNumber, Modal, Popconfirm, RadioGroup, Space, Tag, Toast, Typography } from '@douyinfe/semi-ui';
import { apiGet, apiPost, isDemo } from '../api';
import { useI18n } from '../i18n';

export interface Template {
  id?: number;
  name: string;
  labels: string[];
  timing: 'before' | 'after' | 'link';
  channels: string[];
  quota: number;
  days: number;
}

const blank: Template = { name: '', labels: ['充值账号'], timing: 'before', channels: ['inbox'], quota: 1, days: 0 };
export const timings = { before: '付款前填写', after: '付款后填写', link: '发送履约链接' };
const channels = { inbox: '站内消息', email: '买家邮箱', chat: '客服聊天' };

export function useTemplates() {
  const [rows, setRows] = useState<Template[]>([]);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    apiGet<Template[]>('/product/upstream/templates').then(data => {
      if (live) { setRows(data || []); setError(''); }
    }).catch(e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [version]);
  return { rows, error, reload: () => setVersion(n => n + 1) };
}

export function templateSettings(template: Template) {
  const fields = template.labels.map((label, index) => ({
    label, key: index ? 'field_' + index : 'invite_code', type: 'text', required: true,
  }));
  return {
    fulfillmentType: 'buff', fulfillmentMode: template.timing === 'before' ? 'immediate' : 'link',
    quotaPerUnit: template.quota, linkValidDays: template.days, quotaField: 'quantity',
    formSchemaText: JSON.stringify({ fields, templateId: template.id, templateName: template.name,
      timing: template.timing, fixedQuantity: true, multiRow: false,
      channels: template.timing === 'link' ? template.channels : [] }),
    submitTemplateText: JSON.stringify({ targetParam: 'orders_text',
      lineTemplate: [...fields.map(f => '{' + f.key + '}'), '{quantity}'].join(' '), joiner: '\n' }),
    resultMappingText: JSON.stringify({ batchIdPath: 'batch_id', displayTemplate: '已完成 {invite_code} 的服务',
      statusMap: { done: 'completed', failed: 'failed', needs_check: 'manual', pending: 'processing' } }),
  };
}

export default function FulfillmentTemplates({ onSaved }: { onSaved?: () => void }) {
  const { t } = useI18n();
  const { rows, error, reload } = useTemplates();
  const [draft, setDraft] = useState<Template>();
  const [saving, setSaving] = useState(false);
  const patch = (change: Partial<Template>) => setDraft(current => current && ({ ...current, ...change }));
  const submit = async (item: Template, del = false) => {
    if (isDemo() || saving) return;
    if (!del && (!item.name.trim() || item.labels.some(label => !label.trim()) || !(item.quota > 0) ||
        (item.timing === 'link' && !item.channels.length))) {
      Toast.warning(t('请填写名称、字段、正数额度并选择发送渠道'));
      return;
    }
    setSaving(true);
    try {
      await apiPost('/product/upstream/template/' + (del ? 'del' : 'save'), del ? { id: item.id } : item);
      setDraft(undefined);
      reload();
      onSaved?.();
      Toast.success(t(del ? '已删除' : '已保存'));
    } catch (e) { Toast.error((e as Error).message); }
    finally { setSaving(false); }
  };
  return <section style={{ display: 'grid', gap: 12 }}>
    <Space><Typography.Title heading={5}>{t('填单模板')}</Typography.Title>
      <Button onClick={() => setDraft(blank)}>{t('+ 新建模板')}</Button></Space>
    <Typography.Text type="tertiary">{t('可在商品规格中复用。更新或删除模板不影响已关联的商品和历史订单。')}</Typography.Text>
    {error && <div>{error} <Button onClick={reload}>{t('重试')}</Button></div>}
    {rows.map(row => <Space key={row.id} wrap>
      <strong>{row.name}</strong><Tag>{t(timings[row.timing])}</Tag>
      <span>{row.labels.join(' / ')} · {t('每件额度')} {row.quota}</span>
      <Button theme="borderless" onClick={() => setDraft(row)}>{t('编辑')}</Button>
      <Popconfirm title={t('确定删除模板？')} onConfirm={() => submit(row, true)}>
        <Button type="danger" theme="borderless">{t('删除')}</Button>
      </Popconfirm>
    </Space>)}
    {draft && <Modal visible title={t('填单模板')} onCancel={() => setDraft(undefined)}
      width="min(620px,96vw)" onOk={() => submit(draft)} confirmLoading={saving} okText={t('保存模板')}>
      <div style={{ display: 'grid', gap: 14, maxHeight: '68vh', overflow: 'auto' }}>
        <Input placeholder={t('模板名称，如 账号充值')} maxLength={80} value={draft.name} onChange={name => patch({ name })} />
        <RadioGroup type="button" value={draft.timing} onChange={e => patch({ timing: e.target.value })}
          options={Object.entries(timings).map(([value, name]) => ({ value, label: t(name) }))} />
        {draft.timing === 'link' ? <>
          <Space wrap>{Object.entries(channels).map(([key, title]) =>
            <Checkbox key={key} checked={draft.channels.includes(key)} onChange={e =>
              patch({ channels: e.target.checked ? [...draft.channels, key] : draft.channels.filter(c => c !== key) })}>{t(title)}</Checkbox>)}</Space>
          <Typography.Text type="tertiary" size="small">{t('付款后自动生成链接。邮箱需已验证，邮件和聊天需要配置 PC 域名。客服可看到聊天中的链接，持链接者可提交。')}</Typography.Text>
        </> : <Typography.Text type="tertiary">{t(draft.timing === 'before' ? '结账时填写，付款成功后自动提交。' : '付款后从订单详情进入填写，不额外发送链接。')}</Typography.Text>}
        <strong>{t('买家填写的内容')}</strong>
        {draft.labels.map((label, i) => <div key={i} style={{ display: 'flex', gap: 8 }}>
          <Input value={label} placeholder={t('字段名称，如 邀请码')} maxLength={60}
            onChange={v => patch({ labels: draft.labels.map((s, j) => i === j ? v : s) })} />
          <Button disabled={draft.labels.length === 1} onClick={() => patch({ labels: draft.labels.filter((_, j) => i !== j) })}>{t('移除')}</Button>
        </div>)}
        <Button disabled={draft.labels.length >= 10} onClick={() => patch({ labels: [...draft.labels, ''] })}>{t('+ 添加字段')}</Button>
        <Space wrap>{t('每件额度')}<InputNumber min={1} precision={0} value={draft.quota} onChange={n => patch({ quota: Number(n) })} />
          {draft.timing !== 'before' && <>{t('有效天数，0 为不限')}<InputNumber min={0} precision={0} value={draft.days} onChange={n => patch({ days: Number(n) })} /></>}
        </Space>
        <Typography.Text type="tertiary">{t('提交顺序（空格分隔）')} · {draft.labels.join(' + ')} + {draft.quota}</Typography.Text>
      </div>
    </Modal>}
  </section>;
}
