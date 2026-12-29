import { useEffect, useState } from 'react';
import { Button, Spin, Switch, Toast } from '@douyinfe/semi-ui';
import {
  ArrowUpRight, CheckCircle2, CircleAlert, Eye, EyeOff, Fingerprint, KeyRound,
  LockKeyhole, PencilLine, Radio, RotateCcw, ShieldCheck, X,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import './WechatLiveMiniAppSetting.css';

type Credentials = { wechatLiveMiniAppId: string; wechatLiveMiniAppSecret: string };
type Settings = Credentials & { miniImgSecCheck: number };
const empty: Settings = { wechatLiveMiniAppId: '', wechatLiveMiniAppSecret: '', miniImgSecCheck: 0 };
const readValue = (value: unknown) => value && value !== '0' ? String(value) : '';

export function WechatLiveMiniAppSetting() {
  const { t } = useI18n();
  const [saved, setSaved] = useState(empty);
  const [draft, setDraft] = useState(empty);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      apiGet<Credentials>('/setting/config/wechatLiveSettings'),
      apiGet<{ miniImgSecCheck: number }>('/setting/config/miniProgramRiskSettings'),
    ]).then(([live, risk]) => {
      if (!active) return;
      const data = {
        wechatLiveMiniAppId: readValue(live.wechatLiveMiniAppId),
        wechatLiveMiniAppSecret: readValue(live.wechatLiveMiniAppSecret),
        miniImgSecCheck: Number(risk.miniImgSecCheck) === 1 ? 1 : 0,
      };
      setSaved(data);
      setDraft(data);
      setFailed(false);
    }).catch(() => {
      if (active) setFailed(true);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [attempt]);

  if (loading) return <div className="wlm-message"><Spin size="large" /></div>;
  if (failed) return <div className="wlm-message" role="alert">
    <CircleAlert size={18} />{t('无法加载小程序设置')}
    <Button onClick={() => setAttempt(attempt + 1)}>{t('重新加载')}</Button>
  </div>;

  const id = draft.wechatLiveMiniAppId.trim();
  const secret = draft.wechatLiveMiniAppSecret.trim();
  const liveChanged = id !== saved.wechatLiveMiniAppId || secret !== saved.wechatLiveMiniAppSecret;
  const riskChanged = draft.miniImgSecCheck !== saved.miniImgSecCheck;
  const dirty = liveChanged || riskChanged;
  const complete = !!(id && secret);
  const checking = !!draft.miniImgSecCheck;

  function reset() {
    setDraft(saved);
    setVisible(false);
    setReplacing(false);
    setError('');
  }

  async function save() {
    if (!dirty || saving) return;
    if (liveChanged && !complete && (id || secret)) {
      setError(t('请配对填写 AppID 和 AppSecret，或同时清空两项。'));
      document.getElementById(id ? 'wlm-secret' : 'wlm-id')?.focus();
      return;
    }
    setSaving(true);
    setVisible(false);
    setError('');
    const credentials = { wechatLiveMiniAppId: id, wechatLiveMiniAppSecret: secret };
    const risk = { miniImgSecCheck: draft.miniImgSecCheck };
    const [liveResult, riskResult] = await Promise.allSettled([
      liveChanged ? apiPost('/setting/config/saveWechatLive', credentials) : undefined,
      riskChanged ? apiPost('/setting/config/saveMiniProgramRisk', risk) : undefined,
    ]);
    const liveOK = liveResult.status === 'fulfilled';
    const riskOK = riskResult.status === 'fulfilled';
    setSaved({ ...saved, ...(liveOK ? credentials : {}), ...(riskOK ? risk : {}) });
    if (liveOK) {
      setReplacing(false);
      setDraft({ ...draft, ...credentials });
    }
    setSaving(false);
    if (liveOK && riskOK) Toast.success(t('小程序设置已保存'));
    else setError(!liveOK && !riskOK ? t('保存失败，请重试') :
      !liveOK ? t('应用凭证保存失败，请重试') : t('头像安全检测设置保存失败，请重试'));
  }

  return <div className="wlm">
    <fieldset disabled={saving}>
      <section className="wlm-card wlm-live">
        <div>
          <div className="wlm-heading">
            <span className="wlm-icon"><Radio size={22} /></span>
            <h2>{t('小程序直播与视频号')}</h2>
            <span className="wlm-badge" data-ready={complete}>
              {complete ? t('凭证已填写') : id || secret ? t('待补全') : t('未配置')}
            </span>
          </div>
          <p>{t('填写直播与视频号使用的独立小程序凭证。')}</p>
          <label htmlFor="wlm-id">{t('小程序 ID')} <span>AppID</span></label>
          <div className="wlm-input">
            <Fingerprint size={18} />
            <input id="wlm-id" placeholder={t('请输入小程序 AppID')} autoComplete="off" spellCheck={false}
              value={draft.wechatLiveMiniAppId} onChange={e => {
                setDraft({ ...draft, wechatLiveMiniAppId: e.target.value });
                setError('');
              }} />
          </div>
          <label htmlFor="wlm-secret">{t('小程序密钥')} <span>AppSecret</span></label>
          <div className="wlm-input">
            <LockKeyhole size={17} />
            {saved.wechatLiveMiniAppSecret && !replacing ? <>
              <input id="wlm-secret" readOnly value="••••••••••••••••" />
              <button type="button" onClick={() => {
                setReplacing(true);
                setDraft({ ...draft, wechatLiveMiniAppSecret: '' });
                setError('');
              }}><PencilLine size={15} />{t('更换密钥')}</button>
            </> : <>
              <input key="edit" id="wlm-secret" autoFocus={replacing} type={visible ? 'text' : 'password'}
                autoComplete="new-password" spellCheck={false} value={draft.wechatLiveMiniAppSecret}
                placeholder={t('请输入小程序 AppSecret')} onChange={e => {
                  setDraft({ ...draft, wechatLiveMiniAppSecret: e.target.value });
                  setError('');
                }} />
              <button type="button" aria-label={visible ? t('隐藏密钥') : t('显示密钥')}
                onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={17} /> : <Eye size={17} />}</button>
              {replacing && <button type="button" onClick={() => {
                setReplacing(false);
                setVisible(false);
                setError('');
                setDraft({ ...draft, wechatLiveMiniAppSecret: saved.wechatLiveMiniAppSecret });
              }}><X size={15} />{t('取消')}</button>}
            </>}
          </div>
        </div>
        <aside>
          <div className="wlm-art" aria-hidden="true"><KeyRound size={28} /></div>
          <h3>{t('如何获取应用凭证？')}</h3>
          <ol>
            <li>{t('登录微信公众平台，选择对应的小程序。')}</li>
            <li>{t('进入「设置」中的「开发设置」。')}</li>
            <li>{t('找到 AppID 和 AppSecret，填入表单。')}</li>
          </ol>
          <a href="https://mp.weixin.qq.com/" target="_blank" rel="noopener noreferrer">
            {t('前往微信公众平台')}<ArrowUpRight size={16} />
          </a>
        </aside>
      </section>
      <section className="wlm-card">
        <div className="wlm-heading">
          <span className="wlm-icon wlm-shield"><ShieldCheck size={22} /></span>
          <h2>{t('头像安全检测')}</h2>
          <span className="wlm-state">{checking ? t('已开启') : t('已关闭')}</span>
          <Switch aria-label={t('头像安全检测')} checked={checking} disabled={saving}
            onChange={value => {
              setDraft({ ...draft, miniImgSecCheck: value ? 1 : 0 });
              setError('');
            }} />
        </div>
        <p>{t('开启后，用户上传头像时会调用微信内容安全接口，拦截违规图片。')}</p>
        <div className="wlm-limit"><CircleAlert size={16} />
          {t('每个小程序每分钟最多检测 2,000 次，每天最多 200,000 次。超出限额后，头像将直接放行。')}
        </div>
      </section>
      <footer className="wlm-card">
        <span role="status" data-dirty={dirty} data-error={!!error}>
          {dirty ? <CircleAlert size={16} /> : <CheckCircle2 size={16} />}
          {error || (saving ? t('正在保存…') : dirty ? t('有未保存的修改') : t('暂无修改'))}
        </span>
        <Button icon={<RotateCcw size={15} />} disabled={saving || !dirty} onClick={reset}>{t('撤销修改')}</Button>
        <Button theme="solid" disabled={!dirty || saving} loading={saving} onClick={save}>{t('保存设置')}</Button>
      </footer>
    </fieldset>
  </div>;
}
