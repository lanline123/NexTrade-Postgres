import { useCallback, useEffect, useRef, useState } from 'react';
import { Banner, Button, Checkbox, Input, Modal, Spin, Tag, Toast } from '@douyinfe/semi-ui';
import {
  ArrowRight, Check, ChevronDown, CircleCheck, Clock3, Database, Download,
  FileText, GitCommitHorizontal, History, Layers3, Monitor, PanelsTopLeft,
  RefreshCw, Server, ShieldCheck, Smartphone,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import './system-update.css';

interface SurfaceVersion {
  surface: string;
  label: string;
  configured: boolean;
  currentStamp: string | null;
  currentDetail: string | null;
  latestStamp: string | null;
  updateAvailable: boolean;
  updatable: boolean;
}

interface PendingMigration {
  file: string;
  sha256: string;
  summary: string;
  changes: string[];
  destructive: boolean;
  requiresBackendRestart: boolean;
  sqlPreview: string | null;
  sqlTruncated: boolean;
}

interface ShaMismatch {
  file: string;
  registeredSha256: string;
  manifestSha256: string;
}

interface UpdateJob {
  jobId: string;
  productVersion: string;
  surfaces: string[];
  status: string;
  stage: string;
  message: string;
  operatorName: string;
  destructiveAck: boolean;
  createdAt: number;
  updatedAt: number;
}

interface UpdateStatus {
  sourceConfigured: boolean;
  updaterConfigured: boolean;
  baselineReady: boolean;
  currentProductVersion: string;
  currentGitSha: string;
  latestProductVersion: string | null;
  updateAvailable: boolean;
  surfaces: SurfaceVersion[];
  pendingMigrations: PendingMigration[];
  appliedMigrationCount: number;
  shaMismatches: ShaMismatch[];
  requiresMiniProgramUpdate: boolean;
  requiresAppUpdate: boolean;
  releaseNotes: string | null;
  lastCheckedAt: number;
  activeJob: UpdateJob | null;
}

const STATUS_TAG: Record<string, { color: string; label: string }> = {
  queued: { color: 'grey', label: '排队中' },
  downloading: { color: 'blue', label: '下载中' },
  verifying: { color: 'blue', label: '校验中' },
  backing_up: { color: 'blue', label: '备份中' },
  swapping: { color: 'orange', label: '换版中' },
  health_checking: { color: 'orange', label: '健康检查' },
  migrating: { color: 'orange', label: '迁移中' },
  migration_failed: { color: 'red', label: '迁移失败' },
  done: { color: 'green', label: '已完成' },
  failed: { color: 'red', label: '失败' },
  rolling_back: { color: 'orange', label: '回滚中' },
  rolled_back: { color: 'amber', label: '已回滚' },
  rollback_failed: { color: 'red', label: '回滚失败' },
};

function fmtTime(sec: number): string {
  if (!sec) return '-';
  return new Date(sec * 1000).toLocaleString();
}


const icons: Record<string, typeof Server> = { backend: Server, admin: PanelsTopLeft, pc: Monitor, h5: Smartphone };
const stages = ['queued', 'downloading', 'verifying', 'backing_up', 'migrating', 'swapping', 'health_checking'];
const eligible = (s: SurfaceVersion) => s.updatable && s.configured && s.updateAvailable && !!s.latestStamp;

function UpdateArtwork() {
  return (
    <svg className="su-art" viewBox="0 0 400 210" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="su-edge"><stop stopColor="#85baff"/><stop offset=".5" stopColor="#5079f7"/><stop offset="1" stopColor="#2855d4"/></linearGradient>
        <linearGradient id="su-face" x2=".85" y2="1"><stop stopColor="#b2eaff"/><stop offset=".62" stopColor="#659dff"/><stop offset="1" stopColor="#4367ed"/></linearGradient>
        <path id="su-tile" d="M135 87Q125 81 135 75L221 33Q232 28 243 33L329 75Q339 81 329 87L243 130Q232 135 221 130Z"/>
      </defs>
      <g stroke="#89aef6" opacity=".55" strokeDasharray="4 5">
        <path d="M0 86L103 137L338 22H400M38 209L232 114L400 197M62 10L400 176"/>
        <ellipse cx="232" cy="113" rx="160" ry="80"/>
      </g>
      <g fill="#749efa"><circle cx="103" cy="137" r="4"/><circle cx="338" cy="22" r="3"/><circle cx="362" cy="157" r="4"/></g>
      <use href="#su-tile" y="56" fill="#91b6ff" opacity=".3"/>
      <use href="#su-tile" y="43" fill="#afcaff" stroke="#91b6ff"/>
      <use href="#su-tile" y="36" fill="#f5fbff" stroke="#fff" strokeWidth="2"/>
      <use href="#su-tile" y="23" fill="#95baff"/>
      <use href="#su-tile" y="16" fill="#deedff" stroke="#fff" strokeWidth="2"/>
      <path fill="url(#su-edge)" d="M130 81v10q0 4 6 7l85 42q11 5 22 0l85-42q6-3 6-7V81Z"/>
      <use href="#su-tile" fill="url(#su-face)" stroke="#fff" strokeWidth="1.5"/>
      <path d="M232 104V61m-35 17 35-17 35 17" stroke="white" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M109 40v18m-9-9h18m239 48v12m-6-6h12" stroke="#6892ff" strokeWidth="3" strokeLinecap="round"/>
    </svg>
  );
}

export default function SystemUpdate() {
  const { t } = useI18n();
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [jobs, setJobs] = useState<UpdateJob[]>([]);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [ack, setAck] = useState(false);
  const [creating, setCreating] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [notesOpen, setNotesOpen] = useState(false);
  const busy = useRef(false);

  const load = useCallback(async (refresh = false) => {
    if (busy.current) return;
    busy.current = true;
    setChecking(refresh);
    try {
      const [s, j] = await Promise.all([
        refresh ? apiPost<UpdateStatus>('/setting/systemUpdate/refresh') : apiGet<UpdateStatus>('/setting/systemUpdate/status'),
        apiGet<UpdateJob[]>('/setting/systemUpdate/jobs'),
      ]);
      setStatus(s);
      setJobs(j || []);
      setError('');
      if (refresh) {
        setSelected([]);
        Toast.success(t('版本信息已刷新'));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t('无法获取更新信息'));
    } finally {
      busy.current = false;
      setChecking(false);
    }
  }, [t]);

  useEffect(() => { void load(); }, [load]);
  const active = status?.activeJob || jobs.find(j => stages.includes(j.status) || j.status === 'rolling_back');
  const activeId = active?.jobId;
  useEffect(() => {
    if (!activeId) return;
    const timer = window.setInterval(() => void load(), 3000);
    return () => window.clearInterval(timer);
  }, [activeId, load]);

  if (!status) return (
    <div className="su-panel su-empty" role="status">
      {error ? <>{error}<Button loading={checking} onClick={() => void load()}>{t('重新加载')}</Button></> : <Spin tip={t('正在读取版本信息')} />}
    </div>
  );

  const { surfaces, pendingMigrations: migrations, latestProductVersion: latest } = status;
  const available = surfaces.filter(eligible);
  const chosen = available.filter(s => selected.includes(s.surface));
  const backend = chosen.some(s => s.surface === 'backend');
  const risky = migrations.filter(m => m.destructive);
  const enabled = !!(status.sourceConfigured && status.updaterConfigured && status.baselineReady && latest && !active && !checking && !error);
  const changed = status.updateAvailable || surfaces.some(s => s.updateAvailable);
  const title = active ? t('正在更新系统') : !status.sourceConfigured ? t('更新源未配置') : !latest ? t('等待检查更新')
    : changed ? t('有可用更新') : surfaces.some(s => !s.currentStamp || !s.latestStamp) ? t('部分组件版本未知') : t('系统已是最新版本');
  const label = (key: string) => surfaces.find(s => s.surface === key)?.label || key;
  const progress = stages.filter(key => key !== 'migrating' || active?.surfaces.includes('backend'));
  const closeConfirm = () => {
    setConfirmOpen(false);
    setPassword('');
    setSubmitError('');
    setAck(false);
  };
  const createJob = async () => {
    if (!enabled || !chosen.length || !password || (risky.length && !ack) || creating) return;
    setCreating(true);
    setSubmitError('');
    try {
      const job = await apiPost<UpdateJob>('/setting/systemUpdate/createJob', {
        targetVersion: latest, surfaces: chosen.map(s => s.surface), password, confirmDestructive: ack,
      });
      setJobs(prev => [job, ...prev.filter(j => j.jobId !== job.jobId)]);
      closeConfirm();
      setSelected([]);
      Toast.success(t('更新任务已发起'));
      await load();
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : t('发起失败'));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="su-page">
      <section className="su-panel su-hero">
        <UpdateArtwork />
        <div className="su-hero-copy">
          <div className="su-meta"><Layers3 size={16}/>{t('当前版本')} v{status.currentProductVersion}
            <span className="su-commit"><GitCommitHorizontal size={15}/>{status.currentGitSha}</span>
          </div>
          <h2>{title} {latest && <strong>v{active?.productVersion || latest}</strong>}</h2>
          <div className="su-meta"><Clock3 size={14}/>{status.lastCheckedAt ? t('上次检查') + ' ' + fmtTime(status.lastCheckedAt) : t('尚未检查远程版本')}</div>
          <div className="su-row su-actions">
            <Button theme="solid" icon={<RefreshCw size={15}/>} loading={checking} disabled={!!active || !status.sourceConfigured || checking} onClick={() => void load(true)}>{t('检查更新')}</Button>
            {status.releaseNotes && <Button theme="borderless" icon={<FileText size={16}/>} onClick={() => setNotesOpen(true)}>{t('更新说明')}</Button>}
          </div>
        </div>
      </section>
      {error && <Banner type="danger" closeIcon={null} description={<>{t('刷新失败，当前显示上次读取的数据')} · {error} <Button theme="borderless" onClick={() => void load()}>{t('重试')}</Button></>}/>}
      {!status.sourceConfigured && <Banner type="warning" closeIcon={null} description={t('请联系运维检查更新源 github_repo 和令牌文件 token_file。当前仅显示本地版本。')}/>}
      {!status.baselineReady && <Banner type="warning" closeIcon={null} description={t('数据库基线未就绪，请先执行迁移 027 并回填登记记录，再发起更新。')}/>}
      {!status.updaterConfigured && <Banner type="info" closeIcon={null} description={t('更新服务未配置，当前仅可查看版本信息。')}/>}
      {(status.requiresMiniProgramUpdate || status.requiresAppUpdate) && <Banner type="warning" closeIcon={null} description={[status.requiresMiniProgramUpdate && t('小程序'), status.requiresAppUpdate && 'App'].filter(Boolean).join('、') + t(' 需单独发版，本次服务器更新不包含客户端。')}/>}
      {status.shaMismatches.map(m => <Banner key={m.file} type="danger" closeIcon={null} description={m.file + t(' 的校验值与已登记记录不一致，请人工核查。')}/>)}
      {active && <section className="su-panel" role="status">
        <div className="su-row"><Spin size="small"/><b>{t(STATUS_TAG[active.status]?.label || active.status)}</b>{active.message}</div>
        {progress.includes(active.status) && <div className="su-progress">{progress.map((key, i) =>
          <span key={key} className={i <= progress.indexOf(active.status) ? 'is-on' : ''} aria-current={key === active.status ? 'step' : undefined}>{t(STATUS_TAG[key].label)}</span>)}</div>}
      </section>}
      <section className="su-panel">
        <div className="su-row su-between">
          <h3><Layers3 size={18}/>{t('组件版本')}</h3>
          {!!available.length && <Checkbox disabled={!enabled} checked={chosen.length === available.length} indeterminate={!!chosen.length && chosen.length < available.length}
            onChange={e => setSelected(e.target.checked ? available.map(s => s.surface) : [])}>{t('全选可更新组件')}</Checkbox>}
        </div>
        <div className="su-grid">
          {surfaces.map(s => {
            const Icon = icons[s.surface] || Layers3;
            const checked = chosen.includes(s);
            const unknown = !s.configured || !s.currentStamp || !s.latestStamp;
            return <button key={s.surface} type="button" className={'su-item' + (checked ? ' is-selected' : '')} disabled={!enabled || !eligible(s)}
              aria-pressed={checked} onClick={() => setSelected(prev => checked ? prev.filter(k => k !== s.surface) : [...prev, s.surface])}>
              <span className="su-row"><span className={'su-icon su-' + s.surface}><Icon size={19}/></span><b>{s.label}</b>
                {eligible(s) && <span className="su-check">{checked && <Check size={13} strokeWidth={3}/>}</span>}
              </span>
              <span className="su-version">{t('当前')}<code title={s.currentStamp || ''}>{s.currentStamp || '—'}</code></span>
              <span className="su-version">{t('最新')}<code title={s.latestStamp || ''}>{s.latestStamp || '—'}</code></span>
              <span className={'su-state ' + (unknown ? '' : s.updateAvailable ? 'su-new' : 'su-ok')}>
                {!unknown && !s.updateAvailable ? <CircleCheck size={14}/> : <i/>}
                {t(!s.configured ? '目录未配置' : !s.currentStamp ? '无法读取本地版本' : !s.latestStamp ? '暂无远程版本' : !s.updateAvailable ? '已是最新' : !s.updatable ? '需手动更新' : '可更新')}
              </span>
              {s.currentDetail && <small>{s.currentDetail}</small>}
            </button>;
          })}
        </div>
        <div className="su-row su-between">
          <span className="su-meta"><ShieldCheck size={16}/>{backend && migrations.length ? t('已选后端，待执行迁移') + ' · ' + migrations.length : t('更新前自动校验并备份，完成后检查服务健康状态')}</span>
          <Button theme="solid" icon={<Download size={15}/>} disabled={!enabled || !chosen.length} onClick={() => setConfirmOpen(true)}>{t('更新所选组件')}{chosen.length ? ' (' + chosen.length + ')' : ''}</Button>
        </div>
      </section>
      <section className="su-panel">
        <div className="su-row su-between">
          <h3><Database size={18}/>{t('数据库迁移')}</h3>
          <span className="su-meta">{t('已登记')} {status.appliedMigrationCount} · {t('待执行')} {migrations.length}
            {!!risky.length && <Tag color="red">{risky.length} {t('项破坏性变更')}</Tag>}
          </span>
        </div>
        {migrations.length ? <>
          <p>{t('选中后端组件时会执行迁移。变更摘要来自 SQL 解析，展开可查看原文。')}</p>
          {migrations.map(m => <details className="su-detail" key={m.file}>
            <summary><ChevronDown size={16}/><code>{m.file}</code><span>{m.summary}</span>
              {m.requiresBackendRestart && <Tag color="orange">{t('需重启后端')}</Tag>}
              <Tag color={m.destructive ? 'red' : 'grey'}>{t(m.destructive ? '破坏性' : '常规')}</Tag>
            </summary>
            {m.changes.map((change, i) => <p key={i}>{change}</p>)}
            <pre>{m.sqlPreview || t('清单未携带 SQL 预览')}{m.sqlTruncated && '\n…' + t('已截断')}</pre>
          </details>)}
        </> : <div className="su-empty">{latest ? <><CircleCheck size={16}/>{t('没有待执行的迁移')}</> : t('检查更新后可查看迁移清单')}</div>}
      </section>
      <section className="su-panel">
        <div className="su-row su-between"><h3><History size={18}/>{t('更新记录')}</h3><span className="su-meta">{t('最近任务') + ' · ' + jobs.length}</span></div>
        {!jobs.length && <div className="su-empty"><History size={17}/>{t('暂无更新记录')}</div>}
        {jobs.map(job => <div key={job.jobId} className="su-log">
          <Tag color={(STATUS_TAG[job.status]?.color as never) || 'grey'}>{t(STATUS_TAG[job.status]?.label || job.status)}</Tag>
          <div><b>v{job.productVersion}</b>　{job.surfaces.map(label).join('、')}<p>{job.message}</p></div>
          <div>{job.operatorName}<p>{fmtTime(job.createdAt)}</p></div>
        </div>)}
      </section>
      <Modal visible={notesOpen} title={t('更新说明') + ' · v' + latest} onCancel={() => setNotesOpen(false)} footer={null}>
        <pre className="su-notes">{status.releaseNotes}</pre>
      </Modal>
      <Modal visible={confirmOpen} title={t('确认系统更新')} onCancel={() => { if (!creating) closeConfirm(); }} onOk={createJob}
        okText={t('确认更新')} cancelText={t('取消')} confirmLoading={creating} maskClosable={false}
        okButtonProps={{ disabled: !enabled || !chosen.length || !password || (!!risky.length && !ack) }}>
        <div className="su-confirm">
          <div className="su-row"><b>v{status.currentProductVersion}</b><ArrowRight size={16}/><b>v{latest}</b></div>
          {chosen.map(s => <div key={s.surface} className="su-row"><b>{s.label}</b><code>{s.currentStamp}</code><ArrowRight size={14}/><code>{s.latestStamp}</code></div>)}
          <div>{backend && migrations.length ? t('待执行迁移') + ' · ' + migrations.length + '。' + t('应用回滚不会撤销已执行的迁移，请确认数据库备份可用。') : t('本次更新不执行数据库迁移。')}</div>
          {!!risky.length && <>
            <Banner type="danger" closeIcon={null} description={t('目标版本包含破坏性迁移') + ' · ' + risky.map(m => m.file).join('、')}/>
            <Checkbox disabled={creating} checked={ack} onChange={e => setAck(!!e.target.checked)}>{t('我已知悉上述破坏性迁移')}</Checkbox>
          </>}
          <label htmlFor="su-password">{t('当前登录密码')}</label>
          <Input id="su-password" mode="password" autoComplete="current-password" placeholder={t('输入密码以确认更新')} value={password} disabled={creating} onChange={setPassword}/>
          {submitError && <div role="alert">{submitError}</div>}
        </div>
      </Modal>
    </div>
  );
}
