import { useEffect, useState } from 'react';
import { Button, Input, Spin, Toast } from '@douyinfe/semi-ui';
import {
  BadgeCheck, Building2, CalendarClock, Check, CircleAlert, FileText, KeyRound,
  PencilLine, ReceiptText, RotateCcw, Zap,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import './InvoiceSettings.css';

const channelFields = [
  ['invoiceJcskBaseUrl', '接口地址', 'https://example.com'],
  ['invoiceJcskApiVersion', '接口版本', '1.0'],
  ['invoiceJcskDigitalAccountId', '数电账号 ID', '请输入数电账号 ID'],
  ['invoiceJcskUsername', '登录名', '请输入金财账号'],
  ['invoiceJcskPassword', '登录密码', '请输入登录密码'],
  ['invoiceJcskAppKey', 'AppKey', '请输入 AppKey'],
  ['invoiceJcskAppSecret', 'AppSecret', '请输入 16 字节密钥'],
] as const;
const sellerFields = [
  ['invoiceSellerName', '销售方名称', '请输入企业全称'],
  ['invoiceSellerTaxNo', '纳税人识别号', '请输入销售方税号'],
  ['invoiceMaker', '开票人', '选填'],
  ['invoiceTaxCode', '税收分类编码', '请输入税收分类编码'],
  ['invoiceTaxName', '税收分类名称', '选填'],
  ['invoiceTaxRate', '税率（小数）', '如 0.13'],
] as const;
const textFields = [...channelFields, ...sellerFields];
type TextKey = typeof textFields[number][0];
type Rules = {
  canInvoice: number;
  invoiceAdded: number;
  invoiceAutoEnabled: number;
  invoiceApplyNode: number;
  invoiceApplyDeadlineDays: string;
};
type Form = Rules & Record<TextKey, string> & { configured: Set<TextKey> };
const nodes = ['不限制', '支付后', '确认收货后', '订单完成后'];
const optional = new Set<TextKey>(['invoiceMaker', 'invoiceTaxName']);
const secrets = new Set<TextKey>(['invoiceJcskPassword', 'invoiceJcskAppKey', 'invoiceJcskAppSecret']);

function readForm(raw: Record<string, unknown>): Form {
  if (!raw || !['canInvoice', 'invoiceAdded', 'invoiceApplyNode', 'invoiceApplyDeadlineDays', 'invoiceAutoEnabled']
    .every(key => Object.prototype.hasOwnProperty.call(raw, key))) throw new Error();
  const node = Number(raw.invoiceApplyNode);
  const configured = new Set<TextKey>();
  const fields = {} as Record<TextKey, string>;
  for (const [key] of textFields) {
    if (secrets.has(key) && raw[key + 'Configured'] === true) configured.add(key);
    fields[key] = secrets.has(key) ? '' : String(raw[key] ?? '');
  }
  return {
    ...fields, configured,
    canInvoice: Number(raw.canInvoice) === 1 ? 1 : 0,
    invoiceAdded: Number(raw.invoiceAdded) === 1 ? 1 : 0,
    invoiceAutoEnabled: Number(raw.invoiceAutoEnabled) === 1 ? 1 : 0,
    invoiceApplyNode: nodes[node] && raw.invoiceApplyNode != null ? node : 3,
    invoiceApplyDeadlineDays: String(Math.max(0, Number(raw.invoiceApplyDeadlineDays) || 0)),
  };
}

function fieldError(key: TextKey, form: Form) {
  const value = form[key];
  if (!value && form.configured.has(key)) return '';
  if (!value.trim() && !optional.has(key)) return '请填写此项';
  if (key === 'invoiceJcskBaseUrl') {
    try {
      const url = new URL(value);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
        return '请填写不含账号、参数和片段的 HTTP 或 HTTPS 地址';
      }
    } catch {
      return '请输入完整的接口地址';
    }
  }
  if (key === 'invoiceJcskAppSecret' && new TextEncoder().encode(value).length !== 16) return '密钥长度必须为 16 字节';
  if (key === 'invoiceTaxRate' && (!/^\d*\.?\d+$/.test(value) || Number(value) > 1)) return '请输入 0 到 1 之间的税率';
  return '';
}

export default function InvoiceSettings() {
  const { t } = useI18n();
  const [form, setForm] = useState<Form>();
  const [saved, setSaved] = useState<Form>();
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    let active = true;
    apiGet<Record<string, unknown>>('/setting/config/invoiceSettings').then(raw => {
      if (!active) return;
      const next = readForm(raw);
      setForm(next);
      setSaved(next);
    }).catch(error => {
      if (active) setFailure(error instanceof Error && error.message ? error.message : t('未获取到完整的开票配置'));
    });
    return () => { active = false; };
  }, [attempt, t]);

  if (failure) return (
    <div className="inv-message" role="alert">
      <CircleAlert size={22} /><strong>{t('开票设置加载失败')}</strong>
      <span>{failure}</span>
      <Button onClick={() => { setFailure(''); setAttempt(attempt + 1); }}>{t('重新加载')}</Button>
    </div>
  );
  if (!form || !saved) return <div className="inv-message"><Spin size="large" /></div>;

  const patch = (changes: Partial<Form>) => setForm({ ...form, ...changes });
  const automatic = form.invoiceAutoEnabled === 1;
  const count = form.canInvoice + form.invoiceAdded;
  const unlimited = form.invoiceApplyNode === 0;
  const days = form.invoiceApplyDeadlineDays;
  const invalidDays = !unlimited && (!/^\d+$/.test(days) || Number(days) > 2147483647);
  const errors = automatic ? textFields.filter(([key]) => fieldError(key, form)) : [];

  // 按字段更新。不要回传无关的交易设置或未修改的渠道凭据。
  const changes: Record<string, string | number> = {};
  for (const key of ['canInvoice', 'invoiceAdded', 'invoiceApplyNode', 'invoiceAutoEnabled'] as const) {
    if (form[key] !== saved[key]) changes[key] = form[key];
  }
  if (!unlimited && days !== saved.invoiceApplyDeadlineDays) changes.invoiceApplyDeadlineDays = Number(days);
  if (automatic) {
    for (const [key] of textFields) {
      if (form[key] !== saved[key]) changes[key] = form[key];
    }
  }
  const dirty = Object.keys(changes).length > 0;
  const save = async () => {
    if (saving || !dirty) return;
    if (invalidDays || errors.length) {
      setShowErrors(true);
      document.getElementById(invalidDays ? 'inv-days' : errors[0][0])?.focus();
      return;
    }
    setSaving(true);
    try {
      const response = await apiPost<Record<string, unknown>>('/setting/config/saveInvoiceSettings', changes);
      const next = readForm(response);
      setSaved(next);
      setForm(next);
      setShowErrors(false);
      Toast.success(t('开票设置已保存'));
    } catch (error) {
      Toast.error(error instanceof Error && error.message ? error.message : t('保存失败，请重试'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="invoice-settings">
      <fieldset disabled={saving}>
        <section className="inv-panel inv-summary">
          <span className="inv-mark"><ReceiptText size={26} /></span>
          <div>
            <h2>{count ? t('开票申请已开放') : t('开票申请已关闭')}</h2>
            <p>{!count ? t('开启下方任一发票类型，即可允许买家申请开票。') :
              [form.canInvoice ? t('普通发票') : '', form.invoiceAdded ? t('增值税专用发票') : '',
                unlimited ? t('申请节点不限') : t(nodes[form.invoiceApplyNode]),
                invalidDays ? t('请检查申请期限') : unlimited || !Number(days) ? t('期限不限') : t('{days} 天内可申请', { days }),
              ].filter(Boolean).join(' · ')}</p>
          </div>
          <span className="inv-badge">{automatic ? <Zap size={15} /> : <PencilLine size={15} />}
            {automatic ? t('自动开票') : t('手动开票')}</span>
        </section>
        <div className="inv-grid">
          <section className="inv-panel">
            <h3><FileText />{t('发票类型')}</h3>
            {([
              ['canInvoice', ReceiptText, '普通发票', '允许买家申请普通发票'],
              ['invoiceAdded', BadgeCheck, '增值税专用发票', '允许企业买家申请增值税专用发票'],
            ] as const).map(([key, Icon, title, help]) => (
              <button type="button" key={key} className="inv-type" role="switch" aria-checked={!!form[key]}
                aria-label={t(title)} onClick={() => patch({ [key]: form[key] ? 0 : 1 })}>
                <span className="inv-icon"><Icon size={19} /></span>
                <span>{t(title)}<small>{t(help)}</small></span>
                <span className="inv-toggle" />
              </button>
            ))}
          </section>
          <section className="inv-panel">
            <h3><CalendarClock />{t('申请规则')}</h3>
            <div className="inv-nodes" role="group" aria-label={t('可开票节点')}>
              {nodes.map((label, index) => <button type="button" key={label} aria-pressed={form.invoiceApplyNode === index}
                onClick={() => patch({ invoiceApplyNode: index })}>{t(label)}</button>)}
            </div>
            <div className="inv-deadline">
              <label htmlFor="inv-days">{t('申请期限')}</label>
              <Input id="inv-days" disabled={unlimited || saving} value={unlimited ? '0' : days}
                suffix={t('天')} validateStatus={invalidDays ? 'error' : 'default'}
                onChange={value => patch({ invoiceApplyDeadlineDays: value })} />
            </div>
            {invalidDays ? <p role="alert">{t('请输入非负整数')}</p> :
              <p>{unlimited ? t('未限制申请节点，申请期限不生效。') : t('从所选节点起算，填 0 表示不限期限。')}</p>}
          </section>
        </div>
        <section className="inv-panel">
          <h3><PencilLine />{t('开票方式')}</h3>
          <div className="inv-grid">
            {([
              [0, PencilLine, '手动开票', '线下开具后，登记发票号码和附件'],
              [1, Zap, '自动开票', '通过金财数科开具电子发票'],
            ] as const).map(([mode, Icon, title, help]) => (
              <button type="button" className="inv-mode" key={mode} aria-pressed={form.invoiceAutoEnabled === mode}
                onClick={() => { patch({ invoiceAutoEnabled: mode }); setShowErrors(false); }}>
                <Icon size={21} /><span>{t(title)}<small>{t(help)}</small></span>
                <span className="inv-radio">{form.invoiceAutoEnabled === mode && <Check size={13} />}</span>
              </button>
            ))}
          </div>
        </section>
        {automatic && ([
          [KeyRound, '金财数科渠道', channelFields],
          [Building2, '销售方与税务信息', sellerFields],
        ] as const).map(([Icon, title, fields]) => (
          <section className="inv-panel" key={title}>
            <h3><Icon />{t(title)}</h3>
            {title === '金财数科渠道' && <p className="inv-hint">{t('已配置的密码和密钥无需重复填写。只有输入新值并保存后才会替换。')}</p>}
            <div className="inv-fields">
              {fields.map(([key, label, placeholder]) => {
                const message = showErrors && fieldError(key, form);
                return <div key={key}>
                  <label htmlFor={key}>{t(label)}</label>
                  <Input id={key} value={form[key]} disabled={saving} placeholder={form.configured.has(key) ? t('已配置，留空保留原值') : t(placeholder)}
                    mode={secrets.has(key) ? 'password' : undefined} autoComplete="off"
                    validateStatus={message ? 'error' : 'default'}
                    onChange={value => patch({ [key]: value })}
                    onBlur={() => { if (!secrets.has(key)) patch({ [key]: form[key].trim() }); }} />
                  {message && <p role="alert">{t(message)}</p>}
                </div>;
              })}
            </div>
          </section>
        ))}
      </fieldset>
      <footer className="inv-panel">
        <span role="status">{dirty ? <><CircleAlert size={16} />{t('有未保存的修改')}</> :
          <><Check size={16} />{t('已同步')}</>}</span>
        <Button theme="borderless" type="tertiary" icon={<RotateCcw size={15} />} disabled={!dirty || saving}
          onClick={() => { setForm(saved); setShowErrors(false); }}>{t('撤销修改')}</Button>
        <Button theme="solid" type="primary" disabled={!dirty || saving} loading={saving} onClick={save}>{t('保存设置')}</Button>
      </footer>
    </div>
  );
}
