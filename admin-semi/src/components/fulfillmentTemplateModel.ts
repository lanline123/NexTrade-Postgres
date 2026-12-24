import { useEffect, useState } from 'react';
import { apiGet } from '../api';

export interface Template {
  id?: number;
  name: string;
  labels: string[];
  timing: 'before' | 'after' | 'link';
  channels: string[];
  modes?: Template['timing'][];
  parts?: (string | number)[];
  quota: number;
  days: number;
}

export const blank: Template = {
  name: '',
  labels: ['充值账号'],
  timing: 'before',
  channels: ['inbox'],
  quota: 1,
  days: 0,
};
export const timings = { before: '付款前填写', after: '付款后填写', link: '发送履约链接' };
export const channels = { inbox: '站内消息', email: '买家邮箱', chat: '客服聊天' };

export function useTemplates() {
  const [rows, setRows] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setLoading(true);
    apiGet<Template[]>('/product/upstream/templates')
      .then((data) => {
        if (live) {
          setRows(data || []);
          setError('');
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [version]);
  return { rows, error, loading, reload: () => setVersion((n) => n + 1) };
}

export function templateSettings(template: Template) {
  const modes = template.modes || [template.timing];
  const fields = template.labels.map((label, index) => ({
    label,
    key: index ? 'field_' + index : 'invite_code',
    type: 'text',
    required: true,
  }));
  return {
    fulfillmentType: 'buff',
    fulfillmentMode: modes.length === 1 && modes[0] === 'before' ? 'immediate' : 'link',
    quotaPerUnit: template.quota,
    linkValidDays: template.days,
    quotaField: 'quantity',
    formSchemaText: JSON.stringify({
      fields,
      templateId: template.id,
      templateName: template.name,
      timing: template.timing,
      modes,
      parts: template.parts,
      fixedQuantity: true,
      multiRow: false,
      channels: modes.includes('link') ? template.channels : [],
    }),
    submitTemplateText: JSON.stringify({
      targetParam: 'orders_text',
      lineTemplate: template.parts
        ? template.parts
            .map((p) =>
              typeof p === 'number' ? '{' + fields[p].key + '}' : p === '@qty' ? '{quantity}' : p,
            )
            .join('')
        : [...fields.map((f) => '{' + f.key + '}'), '{quantity}'].join(' '),
      joiner: '\n',
    }),
    resultMappingText: JSON.stringify({
      batchIdPath: 'batch_id',
      displayTemplate: '已完成 {invite_code} 的服务',
      statusMap: {
        done: 'completed',
        failed: 'failed',
        needs_check: 'manual',
        pending: 'processing',
      },
    }),
  };
}
