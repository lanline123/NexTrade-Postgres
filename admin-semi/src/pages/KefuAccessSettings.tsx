import { useEffect, useState } from 'react';
import { Button, Input, InputNumber, Switch, TextArea, Toast } from '@douyinfe/semi-ui';
import {
  Bot, Check, CircleCheck, Clock3, Hand, Headset, ImagePlus, Info,
  RotateCcw, Sparkles, UserRound, UsersRound, WandSparkles,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import GalleryPickerModal from '../components/GalleryPickerModal';
import EmptyState from '../framework/EmptyState';
import LoadingSkeleton from '../framework/LoadingSkeleton';
import { useI18n } from '../i18n';
import { TrialCard } from './KefuAccessTrial';
import './kefu-access.css';

type Access = { shopId: number; autoAccessMode: number; returnCustomerAccess: number };
type Reception = {
  scope: 'platform' | 'shop';
  enabled: boolean;
  mode: 'aiFirst' | 'humanFirst' | 'humanOnly';
  fallbackNoAgent: boolean;
  cooldownMinutes: number | '';
  botName: string;
  botAvatar: string;
  welcomeText: string;
  humanHours: string;
  serviceTimeShow: boolean;
};

const ACCESS = '/im/shopKefuConfig/accessConfig';
const AI = '/im/aiKefu/receptionConfig';

// 两组配置的权限和接口相互独立，读取失败时不允许用默认值覆盖线上设置。
function useSettings<T extends object>(url: string) {
  const [saved, setSaved] = useState<T>();
  const [draft, setDraft] = useState<T>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setError('');
    apiGet<T>(url).then((data) => {
      if (!active) return;
      if (!data || !Object.keys(data).length) throw new Error('未获取到配置');
      setSaved(data);
      setDraft(data);
    }).catch((e) => {
      if (active) setError(e instanceof Error && e.message ? e.message : '加载失败');
    });
    return () => { active = false; };
  }, [url, attempt]);

  return {
    draft, saved, error,
    dirty: draft && saved && Object.keys(draft).some((key) => draft[key as keyof T] !== saved[key as keyof T]),
    retry: () => setAttempt((n) => n + 1),
    reset: () => setDraft(saved),
    patch: (changes: Partial<T>) => setDraft((current) => current && { ...current, ...changes }),
    commit: (data: T) => { setSaved(data); setDraft(data); },
  };
}

function LoadState({ error, retry }: { error: string; retry: () => void }) {
  const { t } = useI18n();
  return error ? <EmptyState variant="error" description={t(error)} onAction={retry} /> : <LoadingSkeleton rows={3} />;
}

const modes = [
  { value: 'aiFirst', label: 'AI 优先', icon: Bot },
  { value: 'humanFirst', label: '人工优先', icon: UsersRound },
  { value: 'humanOnly', label: '仅人工', icon: Headset },
] as const;

export default function KefuAccessSettings() {
  const { t } = useI18n();
  const access = useSettings<Access>(ACCESS + '/detail');
  const reception = useSettings<Reception>(AI);
  const human = access.draft;
  const ai = reception.draft;
  const [saving, setSaving] = useState(false);
  const [pickAvatar, setPickAvatar] = useState(false);
  const [saveError, setSaveError] = useState('');
  const dirty = !!(access.dirty || reception.dirty);
  useEffect(() => { if (!dirty) setSaveError(''); }, [dirty]);
  const automatic = Number(human?.autoAccessMode) === 0;
  const platform = ai?.scope === 'platform';
  const humanFirst = ai?.mode === 'humanFirst';
  const active = ai?.enabled && ai.mode !== 'humanOnly';
  const readOnly = !platform || saving;
  const cooldownValid = ai && ai.cooldownMinutes !== '' && Number.isInteger(ai.cooldownMinutes) &&
    ai.cooldownMinutes >= 0 && ai.cooldownMinutes <= 1440;
  const validation = !ai || !reception.dirty ? '' :
    platform && !ai.botName.trim() ? t('请填写 AI 客服名称') :
    platform && !ai.welcomeText.trim() ? t('请填写欢迎语') :
    active && !cooldownValid ? t('冷却时间需为 0 到 1440 的整数') : '';

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const save = async () => {
    if (saving || !dirty || validation) return;
    setSaving(true);
    setSaveError('');
    const jobs: Array<{ label: string; request: Promise<void> }> = [];
    if (human && access.dirty) {
      jobs.push({
        label: t('人工接入'),
        request: apiPost(ACCESS + '/save', human).then(() => access.commit(human)),
      });
    }
    if (ai && reception.dirty) {
      const value = cooldownValid ? ai : { ...ai, cooldownMinutes: reception.saved!.cooldownMinutes };
      const next = platform ? {
        ...value, botName: ai.botName.trim(), botAvatar: ai.botAvatar.trim(),
        humanHours: ai.humanHours.trim(), welcomeText: ai.welcomeText.trim(),
      } : value;
      const { enabled, mode, cooldownMinutes, fallbackNoAgent, botName, botAvatar, humanHours, welcomeText, serviceTimeShow } = next;
      const payload = {
        enabled, mode, cooldownMinutes,
        ...(platform ? { botName, botAvatar, humanHours, welcomeText, serviceTimeShow } : { fallbackNoAgent }),
      };
      jobs.push({
        label: t('AI 接待'),
        request: apiPost(AI, payload).then(() => reception.commit(next)),
      });
    }
    const results = await Promise.allSettled(jobs.map((job) => job.request));
    const failures = results.flatMap((result, i) => result.status === 'rejected'
      ? [jobs[i].label + ' · ' + (result.reason?.message || t('保存失败'))] : []);
    setSaving(false);
    if (failures.length) setSaveError(t('保存失败') + ' · ' + failures.join(' / '));
    else Toast.success({ content: t('接入规则已保存') });
  };

  return (
    <div className="kefu-access">
      <div className="ka-layout">
        <div className="ka-editor">
          <section className="ka-panel">
            <header className="ka-title">
              <span className="ka-symbol"><Headset size={19} /></span>
              <h2>{t('人工接入')}</h2>
            </header>
            {!human ? <LoadState {...access} /> : (
              <>
                <div className="ka-options" role="radiogroup" aria-label={t('选择接入方式')}>
                  {[
                    { value: 0, title: '自动接入', desc: '分配给当前接待人数最少的在线客服', icon: WandSparkles },
                    { value: 1, title: '手动接入', desc: '客服在工作台手动接入待处理会话', icon: Hand },
                  ].map(({ value, title, desc, icon: Icon }) => (
                    <label key={value}>
                      <input type="radio" name="accessMode" value={value} disabled={saving}
                        checked={Number(human.autoAccessMode) === value}
                        onChange={() => access.patch({ autoAccessMode: value })} />
                      <span><Icon size={17} />{t(title)}<i><Check size={12} strokeWidth={3} /></i></span>
                      <small>{t(desc)}</small>
                    </label>
                  ))}
                </div>
                <div className="ka-row ka-return">
                  <div>
                    <strong>{t('回头客优先接入')}</strong>
                    <p>{automatic ? t('上次接待的客服在线时，优先分配给该客服。') : t('手动接入时不自动分配回头客。')}</p>
                  </div>
                  <Switch aria-label={t('回头客优先接入')} disabled={saving || !automatic}
                    checked={automatic && Number(human.returnCustomerAccess) === 1}
                    onChange={(checked) => access.patch({ returnCustomerAccess: checked ? 1 : 0 })} />
                </div>
              </>
            )}
          </section>

          <section className="ka-panel">
            <header className="ka-title">
              <span className="ka-symbol ka-ai"><Sparkles size={19} /></span>
              <h2>{t('AI 自动接待')}</h2>
              {ai && <>
                <span className="ka-scope">{platform ? t('平台级') : t('店铺级')}</span>
                <Switch aria-label={t('开启 AI 接待')} disabled={saving} checked={ai.enabled}
                  onChange={(enabled) => reception.patch({ enabled })} />
              </>}
            </header>
            {!ai ? <LoadState {...reception} /> : (
              <>
                <div className="ka-modes" role="radiogroup" aria-label={t('接待方式')}>
                  {modes.map(({ value, label, icon: Icon }) => (
                    <label key={value}>
                      <input type="radio" name="receptionMode" checked={ai.mode === value}
                        value={value} disabled={saving || !ai.enabled} onChange={() => reception.patch({ mode: value })} />
                      <Icon size={16} />{t(label)}
                    </label>
                  ))}
                </div>
                <p className="ka-note"><Info size={14} />
                  {!ai.enabled ? t('AI 接待已关闭，新会话将按人工接入规则分配。')
                    : ai.mode === 'humanOnly' ? t('所有会话均由人工客服接待，AI 不会自动回复。')
                    : humanFirst ? t('优先由人工客服接待。客服在线但忙碌时，买家仍会等待人工接入。')
                    : t('AI 先回复买家，需要人工协助时按上方规则分配客服。')}
                </p>
                {ai.enabled && humanFirst && (
                  <div className="ka-row ka-divided">
                    <div><strong>{t('无人在线时由 AI 接待')}</strong>
                      {platform && <p>{t('平台默认开启，店铺可单独调整。')}</p>}
                    </div>
                    <Switch aria-label={t('无人在线时由 AI 接待')} checked={ai.fallbackNoAgent}
                      disabled={platform || saving} onChange={(fallbackNoAgent) => reception.patch({ fallbackNoAgent })} />
                  </div>
                )}
                {active && (
                  <div className="ka-row ka-divided">
                    <div><label htmlFor="ka-cooldown">{t('人工会话冷却时间')}</label>
                      <p>{t('闲置超时后按接待方式重新分配。设为 0 则无需等待。')}</p>
                    </div>
                    <InputNumber id="ka-cooldown" aria-label={t('人工会话冷却时间')} min={0} max={1440}
                      precision={0} innerButtons suffix={t('分钟')} disabled={saving} value={ai.cooldownMinutes}
                      onChange={(v) => reception.patch({ cooldownMinutes: v === '' ? '' : Number(v) })} />
                  </div>
                )}
                {!platform && <p className="ka-note"><Info size={14} />{t('店铺启用 AI 接待需要平台同时开启 AI 服务。')}</p>}
              </>
            )}
          </section>

          {ai && <section className="ka-panel ka-profile" data-search-target="config:botName">
            <header className="ka-title">
              <span className="ka-symbol ka-identity"><UserRound size={19} /></span>
              <h2>{t('客服形象与欢迎语')}</h2>
              {!platform && <span className="ka-scope">{t('沿用平台设置')}</span>}
            </header>
            <div className="ka-profile-grid">
              <div>
                <label htmlFor="ka-name">{t('AI 客服名称')}</label>
                <Input id="ka-name" value={ai.botName} disabled={readOnly} maxLength={50}
                  placeholder={t('输入客服名称')} onChange={(botName) => reception.patch({ botName })} />
              </div>
              <div>
                <label htmlFor="ka-avatar">{t('AI 客服头像')}</label>
                <div className="ka-avatar-field">
                  <Input id="ka-avatar" value={ai.botAvatar} disabled={readOnly} showClear maxLength={500}
                    placeholder={t('图片地址，留空使用默认头像')} onChange={(botAvatar) => reception.patch({ botAvatar })} />
                  {platform && <Button aria-label={t('从图库选择头像')} title={t('从图库选择头像')}
                    disabled={saving} icon={<ImagePlus size={18} />} onClick={() => setPickAvatar(true)} />}
                </div>
              </div>
            </div>
            <label htmlFor="ka-welcome">{t('欢迎语')}</label>
            <TextArea id="ka-welcome" value={ai.welcomeText} disabled={readOnly} maxCount={500} maxLength={500}
              rows={3} placeholder={t('买家进入客服时 AI 的第一句问候')}
              onChange={(welcomeText) => reception.patch({ welcomeText })} />
            <div className="ka-row ka-hours">
              <label htmlFor="ka-hours"><Clock3 size={15} />{t('人工服务时间')}</label>
              <span>{t('展示给买家')}<Switch aria-label={t('展示服务时间')} checked={ai.serviceTimeShow}
                disabled={readOnly} size="small" onChange={(serviceTimeShow) => reception.patch({ serviceTimeShow })} /></span>
            </div>
            <Input id="ka-hours" disabled={readOnly} placeholder={t('例如 09:00–21:00')} maxLength={100}
              value={ai.humanHours} onChange={(humanHours) => reception.patch({ humanHours })} />
            {pickAvatar && <GalleryPickerModal visible onCancel={() => setPickAvatar(false)} onConfirm={([url]) => {
              if (url) reception.patch({ botAvatar: url });
              setPickAvatar(false);
            }} />}
          </section>}

          <footer className="ka-actions" data-dirty={dirty}>
            <div role="status">
              {validation || (dirty && saveError) ? <span className="ka-error">{validation || saveError}</span>
                : dirty ? <span className="ka-changed">{t('有未保存的修改')}</span>
                : access.error || reception.error ? t('部分配置未加载')
                : human && ai ? <><CircleCheck size={16} />{t('已保存')}</> : t('加载中…')}
            </div>
            <Button theme="borderless" type="tertiary" disabled={!dirty || saving}
              icon={<RotateCcw size={15} />} onClick={() => {
                access.reset();
                reception.reset();
                setSaveError('');
              }}>{t('撤销修改')}</Button>
            <Button theme="solid" loading={saving} disabled={!dirty || !!validation} onClick={save}>
              {t('保存设置')}
            </Button>
          </footer>
        </div>
        {ai && <TrialCard settings={ai} />}
      </div>
    </div>
  );
}
