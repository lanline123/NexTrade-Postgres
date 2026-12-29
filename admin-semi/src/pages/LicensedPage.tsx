import { useEffect, useRef, useState } from 'react';
import { Button, Input, Modal, Spin, Toast, Typography } from '@douyinfe/semi-ui';
import { BadgeCheck, CalendarDays, Copyright, Eye, EyeOff, Fingerprint, Globe2, KeyRound, Layers, RefreshCw, Server, Shield, Timer } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import { licenseRank, normalizeLicenseStatus, type LicenseStatus } from '../license';
import './LicensedPage.css';

interface Details {
  license?: string;
  licensedType?: string;
  licensedTypeName?: string;
  authorizedDomain?: string;
  deCopyright?: number;
  version?: string;
  expirationTime?: string;
}

function ShieldArt() {
  return (
    <svg className="lic-art" viewBox="0 0 360 240" aria-hidden="true">
      <defs>
        <linearGradient id="lic-edge" x2=".85" y2="1">
          <stop stopColor="white" /><stop offset=".45" stopColor="#8edaff" /><stop offset="1" stopColor="#658aff" />
        </linearGradient>
        <linearGradient id="lic-face" x2=".7" y2="1">
          <stop stopColor="#91deff" /><stop offset=".48" stopColor="#478cff" /><stop offset="1" stopColor="#2040b4" />
        </linearGradient>
        <path id="lic-shield" d="M0 -80 Q42 -57 68 -54 V-14 Q68 51 0 85 Q-68 51 -68 -14 V-54 Q-42 -57 0 -80Z" />
      </defs>
      <g fill="none" stroke="#b7e2ff" strokeOpacity=".3" transform="rotate(-20 180 120)">
        {[118,148,178].map(r => <ellipse key={r} cx="180" cy="120" rx={r} ry={r * .51} />)}
        <g fill="#c4efff"><circle cx="32" cy="120" r="4" /><circle cx="298" cy="120" r="3" /><circle cx="180" cy="29" r="3" /></g>
      </g>
      <g transform="translate(180 119) skewY(-7)">
        <use href="#lic-shield" x="9" y="3" fill="#2243b4" stroke="#82aeff" strokeWidth="3" />
        <use href="#lic-shield" fill="url(#lic-face)" stroke="url(#lic-edge)" strokeWidth="6" />
        <use href="#lic-shield" transform="scale(.86)" fill="none" stroke="#cbf2ff" opacity=".68" />
        <path d="M0 -76 Q42 -54 65 -51 V-14 Q65 49 0 81Z" fill="white" opacity=".12" />
        <circle cy="-10" r="15" fill="#fff" /><path d="M-6 -4 L-10 23 H10 L6 -4" fill="#fff" />
      </g>
    </svg>
  );
}

export default function LicensedPage() {
  const { t } = useI18n();
  const [status, setStatus] = useState<LicenseStatus>();
  const [details, setDetails] = useState<Details>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const request = useRef(0);

  async function load() {
    const id = ++request.current;
    setLoading(true);
    setRevealed(false);
    const [result, extra] = await Promise.allSettled([
      apiGet('/license/status'),
      apiGet<Details>('/setting/licensed/index'),
    ]);
    if (request.current !== id) return;
    setLoading(false);
    setFailed(result.status === 'rejected');
    if (result.status === 'rejected') return;
    const next = normalizeLicenseStatus(result.value);
    setStatus(next);
    setDetails(extra.status === 'fulfilled' ? extra.value : undefined);
    return next;
  }

  useEffect(() => {
    void load();
    return () => { request.current++; };
  }, []);

  function closeDialog() {
    setVisible(false);
    setInput('');
    setError('');
  }

  async function submit() {
    if (!input.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      await apiPost('/setting/licensed/saveLicensed', { license: input.trim() });
      closeDialog();
      const next = await load();
      if (next && licenseRank(next) && !licenseRank(status!)) {
        Toast.success(t('已授权'));
      } else {
        Toast.info(t('授权码已提交，请以当前授权状态为准。'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('保存失败'));
    } finally {
      setSaving(false);
    }
  }

  if (!status) {
    return <div className="lic-placeholder">{loading ? <Spin /> :
      <><span>{t('加载授权信息失败')}</span><Button onClick={load}>{t('重试')}</Button></>}</div>;
  }

  const active = licenseRank(status) > 0;
  const tier = status.tier === 'enterprise' ? t('企业版') : status.tier === 'commercial' ? t('商业版') : '';
  const headline = status.expired ? t('授权已过期') : active ? tier :
    status.status === 'unauthorized' ? t('未授权') : t('授权状态待确认');
  const hint = status.expired ? t('请联系授权方续期，完成后刷新状态。') : active ?
    t('已授权') : status.status === 'unauthorized' ? t('请向授权方获取授权码，完成本站授权。') : t('暂时无法确认授权，请稍后刷新状态。');
  const action = active || details?.license ? t('重新输入授权码') : t('输入授权码');
  const fields = [
    [BadgeCheck, t('授权类型'), details?.licensedTypeName || details?.licensedType || tier],
    [Globe2, t('授权域名'), details?.authorizedDomain],
    [CalendarDays, t('到期时间'), status.expiresAt || details?.expirationTime],
    [Server, t('系统版本'), details?.version],
    [Copyright, t('是否去版权'), details?.deCopyright == null ? null : Number(details.deCopyright) === 1 ? t('是') : t('否')],
    [Timer, t('校验时间'), status.checkedAt],
    ...(status.tier === 'enterprise' ? [[Layers, t('子域名额度'), `${status.subdomainsUsed ?? '—'} / ${status.subdomainLimit ?? '—'}`] as const] : []),
  ] as const;

  return (
    <div className="lic-page">
      <header>
        <h2>{t('授权信息')}</h2>
        <Button icon={<RefreshCw size={15} />} loading={loading} disabled={saving || loading}
          onClick={async () => { if (await load()) Toast.success(t('授权状态已刷新')); }}>{t('刷新状态')}</Button>
      </header>
      {failed && <div role="alert">{t('刷新失败，当前显示上次读取的授权信息。')}</div>}
      <section className="lic-banner">
        <ShieldArt />
        <div className="lic-summary">
          <div><Shield size={16} />{t('授权状态')}</div>
          <strong aria-live="polite">{headline}</strong>
          <p>{active && !status.expired && <span className="lic-dot" />}{hint}</p>
          <button type="button" disabled={loading || saving} onClick={() => setVisible(true)}>
            <KeyRound size={16} />{action}
          </button>
        </div>
      </section>
      <section className="lic-panel">
        <h3>{t('授权详情')}</h3>
        {!details && <div role="alert">{t('部分授权信息加载失败，请刷新重试。')}</div>}
        <dl>
          {fields.map(([Icon, label, value]) => (
            <div key={label}>
              <dt><Icon size={16} />{label}</dt>
              <dd>{value || '—'}</dd>
            </div>
          ))}
        </dl>
        {details?.license && <div className="lic-code">
          <KeyRound size={16} />{t('授权码')}
          <code>{revealed ? details.license : '•••• •••• •••• ••••'}</code>
          <Button theme="borderless" aria-label={revealed ? t('隐藏授权码') : t('显示授权码')}
            icon={revealed ? <EyeOff size={16} /> : <Eye size={16} />} onClick={() => setRevealed(!revealed)} />
        </div>}
        <div className="lic-instance">
          <Fingerprint size={18} />{t('实例标识')}
          <Typography.Text copyable={status.instanceKey ? { content: status.instanceKey } : false}>
            {status.instanceKey || '—'}
          </Typography.Text>
        </div>
      </section>
      <Modal title={action} visible={visible} width="min(460px, 92vw)" maskClosable={false}
        onCancel={() => { if (!saving) closeDialog(); }} onOk={submit} okText={t('提交授权码')}
        okButtonProps={{ disabled: !input.trim(), loading: saving }} cancelButtonProps={{ disabled: saving }}
        closeOnEsc={!saving} closable={!saving}>
        <div className="lic-editor">
          <label htmlFor="lic-input">{t('授权码')}</label>
          <Input id="lic-input" mode="password" autoFocus autoComplete="off" disabled={saving}
            placeholder={t('请输入授权码')} value={input} onEnterPress={submit}
            onChange={value => { setInput(value); setError(''); }} />
          {error && <div role="alert">{error}</div>}
        </div>
      </Modal>
    </div>
  );
}
