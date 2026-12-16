import { useCallback, useEffect, useState } from 'react';
import { Button, Checkbox, Input, InputNumber, Radio, RadioGroup, Spin, Toast } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import './NewMenuPages.css';

interface InvoiceForm {
  canInvoice: number;
  invoiceAdded: number;
  invoiceMode: number;
  channelCode?: string;
  channelConfigId?: number;
  invoiceNode: number;
  applyDeadlineDays: number;
  titleLibraryEnabled: number;
  mergeEnabled: number;
  shopInvoiceEnabled: number;
}
interface InvoiceChannel {
  id?: number;
  channelCode: string;
  configName: string;
  baseUrl: string;
  username: string;
  password: string;
  appKey: string;
  appSecret: string;
  apiVersion: string;
  status: number;
}
interface InvoiceSubject {
  status: string;
  subjectName?: string;
  taxNo?: string;
  message?: string;
}

const EMPTY_FORM: InvoiceForm = {
  canInvoice: 0, invoiceAdded: 0, invoiceMode: 1, channelCode: '', invoiceNode: 2,
  applyDeadlineDays: 7, titleLibraryEnabled: 0, mergeEnabled: 0, shopInvoiceEnabled: 0,
};
const EMPTY_CHANNEL: InvoiceChannel = {
  channelCode: 'jcsk', configName: '金财数科', baseUrl: '', username: '', password: '',
  appKey: '', appSecret: '', apiVersion: '', status: 1,
};
const SECRET_FIELDS: Array<{ key: 'username' | 'password' | 'appKey' | 'appSecret'; label: string }> = [
  { key: 'username', label: '登录名' },
  { key: 'password', label: '登录密码' },
  { key: 'appKey', label: 'appKey' },
  { key: 'appSecret', label: 'appSecret' },
];

/** 设置 › 经营设置 › 开票设置（原版 views/setting/config/invoice/Index.vue）。 */
export default function InvoiceSettings() {
  const { t } = useI18n();
  const [form, setForm] = useState<InvoiceForm>(EMPTY_FORM);
  const [channel, setChannel] = useState<InvoiceChannel>(EMPTY_CHANNEL);
  const [subject, setSubject] = useState<InvoiceSubject>({ status: 'NO_SUBJECT' });
  const [taxNo, setTaxNo] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [channelLoadFailed, setChannelLoadFailed] = useState(false);
  const [savedChannel, setSavedChannel] = useState('');

  const patchForm = (next: Partial<InvoiceForm>) => setForm((current) => ({ ...current, ...next }));
  const patchChannel = (next: Partial<InvoiceChannel>) => setChannel((current) => ({ ...current, ...next }));

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    setChannelLoadFailed(false);
    try {
      const settings = await apiGet<{ effective?: InvoiceForm; draft?: InvoiceForm }>('/setting/invoice/detail');
      patchForm({ ...EMPTY_FORM, ...(settings?.effective || settings?.draft || {}) });
      try {
        const [cfg, status] = await Promise.all([
          apiGet<InvoiceChannel | null>('/finance/invoiceChannel/config/current'),
          apiGet<InvoiceSubject>('/finance/invoiceChannel/platformSubject'),
        ]);
        if (cfg) {
          const next = { ...EMPTY_CHANNEL, ...cfg };
          setChannel(next);
          setSavedChannel(JSON.stringify(next));
        } else {
          setChannel(EMPTY_CHANNEL);
          setSavedChannel(JSON.stringify(EMPTY_CHANNEL));
        }
        setSubject(status || { status: 'NO_SUBJECT' });
        setTaxNo(status?.taxNo || '');
      } catch (error) {
        setChannelLoadFailed(true);
        Toast.error({ content: t('开票渠道或主体加载失败，手动开票仍可保存；自动开票请刷新后重试') });
      }
    } catch (error) {
      setLoadFailed(true);
      Toast.error({ content: `${t('开票设置加载失败，请刷新后重试')}${error instanceof Error ? `：${error.message}` : ''}` });
    } finally {
      setLoading(false);
    }
  }, [t]);
  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    if (saving || loading || loadFailed) return;
    if (!Number.isInteger(form.applyDeadlineDays) || form.applyDeadlineDays < 1 || form.applyDeadlineDays > 365) {
      Toast.warning({ content: t('请输入1至365之间的整数') });
      return;
    }
    const automatic = Number(form.canInvoice) === 1 && Number(form.invoiceMode) === 2;
    if (automatic && channelLoadFailed) {
      Toast.error({ content: t('开票渠道或主体加载失败，手动开票仍可保存；自动开票请刷新后重试') });
      return;
    }
    if (automatic) {
      for (const [key, label] of [
        ['baseUrl', '接口地址'], ['username', '登录名'], ['password', '登录密码'],
        ['appKey', 'appKey'], ['appSecret', 'appSecret'], ['apiVersion', '接口版本'],
      ] as Array<[keyof InvoiceChannel, string]>) {
        if (!String(channel[key] ?? '').trim()) {
          Toast.warning({ content: t('请输入{title}', { title: t(label) }) });
          return;
        }
      }
      try {
        const url = new URL(String(channel.baseUrl).trim());
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('invalid');
      } catch {
        Toast.warning({ content: t('接口地址格式不正确') });
        return;
      }
      if (!taxNo.trim()) {
        Toast.warning({ content: t('请输入{title}', { title: t('纳税人识别号') }) });
        return;
      }
    }
    const payload: Record<string, any> = {
      ...form,
      titleLibraryEnabled: form.titleLibraryEnabled,
      mergeEnabled: form.mergeEnabled,
      channelCode: automatic ? 'jcsk' : '',
      channelConfigId: automatic ? channel.id : undefined,
      shopInvoiceEnabled: automatic ? form.shopInvoiceEnabled : 0,
    };
    const dirty = automatic && (!channel.id || JSON.stringify(channel) !== savedChannel);
    const bind = automatic && (taxNo.trim() !== subject.taxNo || subject.status !== 'READY');
    setSaving(true);
    let enabled = false;
    try {
      const result = dirty
        ? await apiPost<InvoiceForm>('/setting/invoice/saveAndEnable', { ...payload, channelConfig: { ...channel } })
        : await apiPost<InvoiceForm>('/setting/invoice/enable', payload);
      enabled = true;
      patchForm({
        ...payload,
        ...(result || {}),
        channelCode: payload.channelCode,
        channelConfigId: result?.channelConfigId ?? form.channelConfigId,
        shopInvoiceEnabled: payload.shopInvoiceEnabled,
      });
      if (dirty) {
        const current = await apiGet<InvoiceChannel | null>('/finance/invoiceChannel/config/current');
        if (current) {
          const next = { ...EMPTY_CHANNEL, ...current };
          setChannel(next);
          setSavedChannel(JSON.stringify(next));
        }
      }
      if (bind) {
        const bound = await apiPost<InvoiceSubject>('/finance/invoiceChannel/platformSubject/bind', { companyTaxNo: taxNo.trim() });
        if (bound) {
          setSubject(bound);
          if (bound.taxNo) setTaxNo(bound.taxNo);
        }
      }
      Toast.success({ content: t('操作成功') });
    } catch (error) {
      const reason = error instanceof Error ? error.message : t('保存失败');
      Toast.error({ content: enabled ? t('设置已保存，开票主体绑定失败：{reason}', { reason }) : reason });
    } finally {
      setSaving(false);
    }
  };

  const enabled = Number(form.canInvoice) === 1;
  const automatic = enabled && Number(form.invoiceMode) === 2;
  if (loading) return <div className="new-page-card"><Spin spinning /></div>;
  if (loadFailed) {
    return <div className="new-page-card"><div style={{ marginBottom: 12 }}>{t('开票设置加载失败，请刷新后重试')}</div><Button onClick={() => void load()}>{t('重新加载')}</Button></div>;
  }

  return (
    <div className="new-page">
      <div className="new-page-card">
        <h3>{t('基础设置')}</h3>
        <div className="new-page-field">
          <label>{t('是否能开发票')}</label>
          <div className="new-page-field-body">
            <RadioGroup value={Number(form.canInvoice)} onChange={(event) => patchForm({ canInvoice: Number(event.target.value) })}>
              <Radio value={1}>{t('是')}</Radio><Radio value={0}>{t('否')}</Radio>
            </RadioGroup>
            <div className="new-page-muted">{t('如果为否，订单结算时将不显示发票，会员中心不可申请')}</div>
          </div>
        </div>
        {enabled ? (
          <>
            <div className="new-page-field">
              <label>{t('可开具发票类型')}</label>
              <div className="new-page-field-body">
                <Checkbox checked disabled>{t('普通发票')}</Checkbox>
                <Checkbox checked={Number(form.invoiceAdded) === 1} onChange={(e) => patchForm({ invoiceAdded: e.target.checked ? 1 : 0 })} style={{ marginLeft: 14 }}>{t('增值税专用发票')}</Checkbox>
                <div className="new-page-muted">{t('勾选增值税专用发票会同步开启发票资质提交和审核')}</div>
              </div>
            </div>
            <div className="new-page-field">
              <label>{t('可开票节点')}</label>
              <div className="new-page-field-body">
                <RadioGroup value={Number(form.invoiceNode)} onChange={(event) => patchForm({ invoiceNode: Number(event.target.value) })}>
                  <Radio value={1}>{t('订单下单')}</Radio><Radio value={2}>{t('订单确认收货')}</Radio>
                </RadioGroup>
                <div className="new-page-muted">{t('订单达到所选状态后，用户可申请开票。')}</div>
              </div>
            </div>
            <div className="new-page-field">
              <label>{t('可开票期限')}</label>
              <div className="new-page-field-body">
                <span>{t('自选中节点起')} </span>
                <InputNumber value={form.applyDeadlineDays} min={1} max={365} precision={0} onChange={(v) => patchForm({ applyDeadlineDays: Number(v || 0) })} style={{ width: 100 }} />
                <span> {t('天内可自助申请开票')}</span>
                <div className="new-page-muted">{t('超过该期限，自助开票入口自动关闭')}</div>
              </div>
            </div>
          </>
        ) : null}
      </div>
      {enabled ? (
        <div className="new-page-card">
          <h3>{t('开票方式')}</h3>
          <div className="new-page-field">
            <label>{t('开票方式')}</label>
            <div className="new-page-field-body">
              <RadioGroup value={Number(form.invoiceMode)} onChange={(event) => {
                const mode = Number(event.target.value);
                patchForm({ invoiceMode: mode, shopInvoiceEnabled: mode === 2 ? form.shopInvoiceEnabled : 0 });
              }}>
                <Radio value={1}>{t('手动开票')}</Radio><Radio value={2}>{t('自动开票')}</Radio>
              </RadioGroup>
              <div className="new-page-muted">{Number(form.invoiceMode) === 1 ? t('线下开具后登记发票号码和附件') : t('审核通过后自动开具')}</div>
            </div>
          </div>
          <div className="new-page-field">
            <label>{t('店铺独立开票')}</label>
            <div className="new-page-field-body">
              <RadioGroup value={Number(form.shopInvoiceEnabled)} disabled={Number(form.invoiceMode) !== 2} onChange={(event) => patchForm({ shopInvoiceEnabled: Number(event.target.value) })}>
                <Radio value={1}>{t('开启')}</Radio><Radio value={0}>{t('关闭')}</Radio>
              </RadioGroup>
              <div className="new-page-muted">{automatic ? t('开启后店铺订单由店铺自行开票') : t('仅自动开票可开启')}</div>
            </div>
          </div>
          {automatic ? (
            <div className="new-page-channel">
              <div className="new-page-muted" style={{ marginBottom: 12 }}>{t('自动开票前请先维护商品税务信息')}</div>
              <div className="new-page-field">
                <label style={{ flexBasis: 112 }}>{t('开票渠道')}</label>
                <div className="new-page-field-body"><Radio checked value="jcsk">{t('金财数科')}</Radio></div>
              </div>
              <div className="new-page-field">
                <label style={{ flexBasis: 112 }}>{t('接口地址')}</label>
                <div className="new-page-field-body"><Input value={channel.baseUrl || ''} onChange={(value) => patchChannel({ baseUrl: value.trim() })} /></div>
              </div>
              {SECRET_FIELDS.map((field) => (
                <div className="new-page-field" key={field.key}>
                  <label style={{ flexBasis: 112 }}>{t(field.label)}</label>
                  <div className="new-page-field-body">
                    <Input mode="password" value={String(channel[field.key] || '')} onChange={(value) => patchChannel({ [field.key]: value.trim() } as Partial<InvoiceChannel>)} />
                  </div>
                </div>
              ))}
              <div className="new-page-field">
                <label style={{ flexBasis: 112 }}>{t('接口版本')}</label>
                <div className="new-page-field-body"><Input value={channel.apiVersion || ''} onChange={(value) => patchChannel({ apiVersion: value })} /></div>
              </div>
              <div className="new-page-field">
                <label style={{ flexBasis: 112 }}>{t('纳税人识别号')}</label>
                <div className="new-page-field-body">
                  <Input value={taxNo} onChange={setTaxNo} />
                  <div className="new-page-muted">{subject.subjectName || ''} {subject.message || ''}</div>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      {enabled ? (
        <div className="new-page-card">
          <h3>{t('会员功能')}</h3>
          <div className="new-page-field">
            <label>{t('常用抬头库')}</label>
            <div className="new-page-field-body">
              <RadioGroup value={Number(form.titleLibraryEnabled)} onChange={(event) => patchForm({ titleLibraryEnabled: Number(event.target.value) })}>
                <Radio value={1}>{t('开启')}</Radio><Radio value={0}>{t('关闭')}</Radio>
              </RadioGroup>
            </div>
          </div>
          <div className="new-page-field">
            <label>{t('合并开票')}</label>
            <div className="new-page-field-body">
              <RadioGroup value={Number(form.mergeEnabled)} onChange={(event) => patchForm({ mergeEnabled: Number(event.target.value) })}>
                <Radio value={1}>{t('开启')}</Radio><Radio value={0}>{t('关闭')}</Radio>
              </RadioGroup>
            </div>
          </div>
        </div>
      ) : null}
      <div className="new-page-actions">
        <Button theme="solid" type="primary" size="large" loading={saving} disabled={loading || loadFailed} onClick={() => void save()}>{t('提 交')}</Button>
      </div>
    </div>
  );
}
