import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Modal, Spin, Toast } from '@douyinfe/semi-ui';
import {
  AlertTriangle, ArrowUpFromLine, Check, CheckCircle2, CircleHelp, CodeXml, Copy,
  Eye, FileCheck2, FileText, Globe2, Info, Maximize2, RotateCcw, ShieldCheck, X,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import EmptyState from '../framework/EmptyState';
import { confirmAction } from '../framework/confirm';
import { useI18n } from '../i18n';
import google from '../assets/decorate/mobileLogin/google.png';
import './OpsCodeSettings.css';

// 沿用 AutoConfigPage 的字段声明，供后台全局搜索生成器读取。
const def = {
  getApi: '/setting/config/opsCodeSettings',
  saveApi: '/setting/config/saveOpsCode',
  sections: [
    { title: '站长验证（meta 标签）', fields: ['verifyGoogle', 'verifyBing', 'verifyBaidu', 'verify360', 'verifySogou', 'verifyShenma'] },
    { title: '站长验证（验证文件）', fields: ['verifyFileName', 'verifyFileContent'] },
    { title: '第三方代码', fields: ['headCode', 'bodyCode'] },
  ],
  labels: {
    verifyGoogle: 'Google', verifyBing: 'Bing', verifyBaidu: '百度',
    verify360: '360', verifySogou: '搜狗', verifyShenma: '神马',
    verifyFileName: '验证文件名', verifyFileContent: '验证文件内容',
    headCode: '头部代码（headCode）', bodyCode: '底部代码（bodyCode）',
  },
} as const;

type Key = keyof typeof def.labels;
type Values = Record<Key, string>;
type Platform = typeof def.sections[0]['fields'][number];
type ScriptKey = 'headCode' | 'bodyCode';
const keys = Object.keys(def.labels) as Key[];
const platforms = def.sections[0].fields;
const metaNames: Record<Platform, string> = {
  verifyGoogle: 'google-site-verification', verifyBing: 'msvalidate.01',
  verifyBaidu: 'baidu-site-verification', verify360: '360-site-verification',
  verifySogou: 'sogou_site_verification', verifyShenma: 'shenma-site-verification',
};
const tabs = [
  { title: '标签验证', icon: Globe2 },
  { title: '验证文件', icon: FileCheck2 },
  { title: '第三方代码', icon: CodeXml },
];
const normalize = (data: Partial<Values>) => Object.fromEntries(
  keys.map(key => [key, typeof data[key] === 'string' ? data[key].trim() : '']),
) as Values;
const lengthOf = (text: string) => Array.from(text).length;

function fileError(name: string) {
  if (!name) return '';
  if (name.length > 128) return '文件名不能超过 128 个字符';
  if (name.includes('..') || /[\\/]/.test(name)) return '请只填写文件名，不包含路径';
  if (!/^[A-Za-z0-9._-]+$/.test(name)) return '文件名只能含字母、数字、点、下划线和横线';
  if (!/\.(html|txt)$/i.test(name) || name.length <= 5) return '请使用有效的 .html 或 .txt 文件名';
  return '';
}

// 在 template 的惰性文档中只读取单个 meta 的属性，任何输入都不挂载到页面。
function readMeta(value: string, key: Platform) {
  if (!/[<>]/.test(value)) return { value, error: '' };
  const template = document.createElement('template');
  template.innerHTML = value.trim();
  const tag = template.content.firstElementChild;
  if (template.content.childNodes.length !== 1 || tag?.localName !== 'meta' || !tag.getAttribute('content')?.trim()) {
    return { value, error: '请粘贴单个验证标签或验证码' };
  }
  if (tag.getAttribute('name')?.trim().toLowerCase() !== metaNames[key]) {
    return { value, error: '标签与当前平台不匹配，请检查 name 属性' };
  }
  const content = tag.getAttribute('content')!.trim();
  if (/[<>]/.test(content)) return { value, error: '验证码中不能包含标签' };
  return { value: content, error: '' };
}

function validate(values: Values) {
  const errors: Partial<Values> = {};
  for (const key of platforms) {
    const error = readMeta(values[key], key).error;
    if (error) errors[key] = error;
    else if (lengthOf(values[key]) > 200) errors[key] = '验证码不能超过 200 个字符';
  }
  const name = values.verifyFileName.trim();
  const content = values.verifyFileContent.trim();
  const invalid = fileError(name);
  if (invalid) errors.verifyFileName = invalid;
  else if (!name && content) errors.verifyFileName = '请填写验证文件名';
  if (name && !content) errors.verifyFileContent = '请填写验证文件内容';
  if (lengthOf(values.verifyFileContent) > 4096) errors.verifyFileContent = '文件内容不能超过 4096 个字符';
  for (const key of def.sections[2].fields) {
    if (lengthOf(values[key]) > 20000) errors[key] = '代码不能超过 20000 个字符';
  }
  return errors;
}

function Mark({ platform }: { platform: Platform }) {
  const marks: Record<Platform, ReactNode> = {
    verifyGoogle: <img src={google} alt="" />,
    verifyBing: <svg viewBox="0 0 32 32"><path fill="#1095df" d="M5 2q0-2 2-1l7 4q1 .5 1 2v13l-10 6Z"/><path fill="#12b5c6" d="m16 10 9 4q3 1 3 5v2l-8 2z"/><path fill="#0878b5" d="M5 25 18 17l8 2q4 2-1 5l-11 7q-2 1-4-1z"/></svg>,
    verifyBaidu: <svg viewBox="0 0 32 32" fill="#315cf6"><ellipse cx="5" cy="12" rx="3.1" ry="4.3" transform="rotate(-20 5 12)"/><ellipse cx="12" cy="6" rx="3.2" ry="4.6"/><ellipse cx="21" cy="6" rx="3.2" ry="4.6"/><ellipse cx="27" cy="13" rx="3.2" ry="4.5" transform="rotate(20 27 13)"/><path d="M6 21c4-5 6-9 10-9s6 4 10 9c5 7 0 10-5 9-4-1-6-1-10 0-6 1-10-3-5-9"/><text x="8" y="26" fontSize="12" fontWeight="bold" fill="white">du</text></svg>,
    verify360: <svg viewBox="0 0 36 32"><circle cx="18" cy="16" r="14" fill="none" stroke="#24b44d" strokeWidth="3"/><path d="M7 10q9-8 18-3l-4 4Z" fill="#ffac26"/><rect y="11" width="36" height="11" fill="var(--surface)"/><text x="1" y="22" fontSize="17" fill="#1bad46" fontWeight="bold">360</text></svg>,
    verifySogou: <svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="15" fill="#fc682b"/><path d="M23 9C20 6 9 6 9 12s14 2 14 8c0 7-12 6-15 3" fill="none" stroke="white" strokeWidth="4"/></svg>,
    verifyShenma: <svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="15" fill="#ff981a"/><path d="M8 24q5-7 11-8l-7-1-3 3-4-1 5-7 6-1 2-4 2 4q8 2 7 12-3-5-6-5l3 7-8 4 3-5z" fill="white"/></svg>,
  };
  return <span className="ops-mark" aria-hidden="true">{marks[platform]}</span>;
}

async function copyText(text: string, t: ReturnType<typeof useI18n>['t']) {
  try {
    await navigator.clipboard.writeText(text);
    Toast.success({ content: t('已复制') });
  } catch {
    Toast.error({ content: t('无法访问剪贴板，请手动复制') });
  }
}

function Editor({ value, onChange, label, disabled, invalid, placeholder }: {
  value: string; onChange: (value: string) => void; label: string;
  disabled: boolean; invalid: boolean; placeholder: string;
}) {
  const lines = useRef<HTMLDivElement>(null);
  return <div className="ops-editor">
    <div aria-hidden="true" ref={lines}>{value.split('\n').map((_, index) => index + 1).join('\n')}</div>
    <textarea wrap="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-label={label} aria-invalid={invalid}
      value={value} disabled={disabled} placeholder={placeholder}
      onScroll={event => { if (lines.current) lines.current.scrollTop = event.currentTarget.scrollTop; }}
      onChange={event => onChange(event.target.value)} />
  </div>;
}

export default function OpsCodeSettings() {
  const { t } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const [saved, setSaved] = useState<Values>(() => normalize({}));
  const [values, setValues] = useState(saved);
  const [tab, setTab] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState(false);
  const [guide, setGuide] = useState(false);
  const [expanded, setExpanded] = useState<ScriptKey | null>(null);
  const [retry, setRetry] = useState(0);
  const busy = saving || reading;
  const errors = validate(values);
  const changed = keys.filter(key => values[key] !== saved[key]);
  const filled = platforms.filter(key => values[key].trim() && !errors[key]);
  const scripts = def.sections[2].fields;
  const set = (key: Key, value: string) => setValues(old => ({ ...old, [key]: value }));
  const resetFile = () => setValues(old => ({ ...old, verifyFileName: '', verifyFileContent: '' }));

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    apiGet<Values>(def.getApi).then(data => {
      if (!active) return;
      const next = normalize(data || {});
      setSaved(next);
      setValues(next);
    }).catch(error => {
      if (active) setLoadError(error instanceof Error && error.message ? error.message : '加载失败');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [retry]);

  useLayoutEffect(() => {
    const node = root.current;
    const reveal = (event: Event) => setTab(Number((event.target as HTMLElement).dataset.searchReveal));
    node?.addEventListener('search-reveal', reveal);
    return () => node?.removeEventListener('search-reveal', reveal);
  }, [loading, loadError]);

  useEffect(() => {
    if (!changed.length) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changed.length]);

  async function persist() {
    const payload = normalize(values);
    setSaving(true);
    try {
      await apiPost(def.saveApi, payload);
      setSaved(payload);
      setValues(payload);
      Toast.success({ content: t('保存成功') });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally { setSaving(false); }
  }

  function save() {
    if (busy || !changed.length) return;
    const invalid = keys.find(key => errors[key]);
    if (invalid) {
      setTab(def.sections.findIndex(section => section.fields.some(key => key === invalid)));
      requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('[data-search-target="config:' + invalid + '"] :is(input,textarea)')?.focus());
      Toast.error({ content: t(errors[invalid]!) });
      return;
    }
    if (scripts.some(key => changed.includes(key))) {
      confirmAction({
        title: t('确认更新全站代码？'),
        content: t('改动将应用到 PC 和 H5 的所有页面。请确认代码来源可信，并已检查本次修改。'),
        okText: t('确认保存'), onOk: persist,
      });
    } else void persist();
  }

  async function importFile(files: FileList) {
    if (busy || !files.length) return;
    if (files.length !== 1) return Toast.error({ content: t('一次只能导入一个文件') });
    const file = files[0];
    const invalid = fileError(file.name);
    if (invalid) return Toast.error({ content: t(invalid) });
    if (file.size > 4096 * 4 + 3) return Toast.error({ content: t('文件内容不能超过 4096 个字符') });
    setReading(true);
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (!text.trim() || lengthOf(text) > 4096) return Toast.error({ content: t('文件内容应为 1 至 4096 个字符') });
      setValues(old => ({ ...old, verifyFileName: file.name, verifyFileContent: text }));
      Toast.success({ content: t('已填入文件名和内容，保存后生效') });
    } catch { Toast.error({ content: t('无法读取文件，请使用 UTF-8 文本文件') }); }
    finally { setReading(false); }
  }

  if (loading) return <div className="ops-loading"><Spin /></div>;
  if (loadError) return <EmptyState variant="error" description={t(loadError)} onAction={() => setRetry(n => n + 1)} />;

  const renderError = (key: Key) => errors[key] && <div id={'ops-error-' + key} className="ops-error" role="alert">{t(errors[key]!)}</div>;
  const fieldProps = (key: Key) => ({
    id: 'ops-' + key, disabled: busy, value: values[key], spellCheck: false,
    'aria-invalid': !!errors[key], 'aria-describedby': errors[key] ? 'ops-error-' + key : undefined,
  });
  const renderEditor = (key: ScriptKey) => (
    <Editor label={t(def.labels[key])} value={values[key]} onChange={value => set(key, value)}
      disabled={busy} invalid={!!errors[key]} placeholder={key === 'headCode'
        ? t('粘贴需在页面头部加载的代码') : t('粘贴统计或分析代码')} />
  );
  const panel = (index: number) => ({
    id: 'ops-panel-' + index, role: 'tabpanel', 'aria-labelledby': 'ops-tab-' + index,
    'data-search-reveal': index, hidden: index !== tab, className: 'ops-panel',
  });
  const tagLines = filled.map(key => {
    const token = values[key].trim().replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    return '<meta name="' + metaNames[key] + '" content="' + token + '">';
  });

  return (
    <div className="ops-settings" ref={root}>
      <div className="ops-sheet">
        <div className="ops-top">
          <div className="ops-tabs" role="tablist" aria-label={t('运营代码与验证')}>
            {tabs.map(({ title, icon: Icon }, i) => {
              const fields = def.sections[i].fields;
              const invalid = fields.some(key => errors[key]);
              const dirty = fields.some(key => changed.includes(key));
              return <button type="button" role="tab" key={title} aria-selected={tab === i} id={'ops-tab-' + i}
                aria-controls={'ops-panel-' + i} tabIndex={tab === i ? 0 : -1} onClick={() => setTab(i)}
                onKeyDown={event => {
                  const next = { ArrowRight: (i + 1) % 3, ArrowLeft: (i + 2) % 3, Home: 0, End: 2 }[event.key];
                  if (next === undefined) return;
                  event.preventDefault();
                  setTab(next);
                  root.current?.querySelector<HTMLElement>('#ops-tab-' + next)?.focus();
                }}>
                <Icon size={17} />{t(title)}
                {(invalid || dirty) && <i className={invalid ? 'is-invalid' : ''} aria-label={t(invalid ? '有待修正项' : '未保存')} />}
              </button>;
            })}
          </div>
          <button className="ops-help" onClick={() => setGuide(true)} aria-label={t('配置指南')}>
            <CircleHelp size={16} /><span>{t('配置指南')}</span>
          </button>
        </div>
        <section {...panel(0)}>
          <div className="ops-heading ops-meta-heading">
            <div>
              <h2>{t('搜索引擎验证')}<span className="ops-count">{t('已填写 {n}/6', { n: filled.length })}</span></h2>
              <p>{t('粘贴验证码或完整的 meta 标签，自动提取 content 值。')}</p>
            </div>
            <Button type="tertiary" theme="outline" icon={<Eye size={16} />} disabled={!filled.length}
              onClick={() => setPreview(true)}>{t('预览标签')}</Button>
          </div>
          <div className="ops-grid">
            {platforms.map(key => (
              <div key={key} data-search-target={'config:' + key} className="ops-platform"
                data-modified={changed.includes(key) || undefined} data-invalid={!!errors[key] || undefined}>
                <label htmlFor={'ops-' + key}>
                  <Mark platform={key} />
                  <span><strong>{t(def.labels[key])}</strong><small>{metaNames[key]}</small></span>
                  {filled.includes(key) && <CheckCircle2 size={17} className="ops-check" aria-label={t('已填写')} />}
                </label>
                <div className="ops-entry">
                  <input {...fieldProps(key)} placeholder={t('粘贴验证码或 meta 标签')} autoComplete="off"
                    aria-label={t(def.labels[key])}
                    onPaste={event => {
                      const text = event.clipboardData.getData('text/plain');
                      if (!text.includes('<')) return;
                      event.preventDefault();
                      const result = readMeta(text, key);
                      set(key, result.value);
                      if (!result.error) Toast.success({ content: t('已提取 {name} 验证码', { name: t(def.labels[key]) }) });
                    }}
                    onChange={event => set(key, readMeta(event.target.value, key).value)} />
                  {values[key] && <button type="button" aria-label={t('清空 {name}', { name: t(def.labels[key]) })}
                    disabled={busy} onClick={() => { set(key, ''); document.getElementById('ops-' + key)?.focus(); }}><X size={15} /></button>}
                </div>
                {renderError(key)}
              </div>
            ))}
          </div>
          <div className="ops-note"><Info size={15} />{t('保存后，标签将在 5 分钟内更新到 PC 首页。请回到对应平台完成验证。')}</div>
        </section>
        <section {...panel(1)}>
          <div className="ops-heading"><div>
            <h2>{t('验证文件托管')}</h2>
            <p>{t('PC 站点根目录可托管一个验证文件。导入文件自动填写，也可以手动录入。')}</p>
          </div>
          {(values.verifyFileName || values.verifyFileContent) && <Button theme="borderless" type="tertiary"
            disabled={busy} onClick={resetFile} icon={<X size={15} />}>{t('清空文件')}</Button>}</div>
          <div className="ops-files">
            <input type="file" ref={upload} disabled={busy} hidden accept=".txt,.html" onChange={event => {
              if (event.target.files) void importFile(event.target.files);
              event.target.value = '';
            }} />
            <button className="ops-drop" type="button" disabled={busy} data-dragging={dragging}
              onClick={() => upload.current?.click()}
              onDragOver={event => { event.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={event => { event.preventDefault(); setDragging(false); void importFile(event.dataTransfer.files); }}>
              <span><ArrowUpFromLine size={25} /></span>
              <strong>{t(reading ? '正在读取…' : dragging ? '松开即可导入' : '点击选择或拖入文件')}</strong>
              <small>{t('支持 .html 和 .txt，最多 4096 个字符')}</small>
            </button>
            <div className="ops-manual">
              <div data-search-target="config:verifyFileName">
                <label htmlFor="ops-verifyFileName">{t('验证文件名')}</label>
                <input {...fieldProps('verifyFileName')} placeholder="baidu_verify_xxxx.html"
                  onChange={event => set('verifyFileName', event.target.value)} />
                {renderError('verifyFileName')}
              </div>
              <div data-search-target="config:verifyFileContent">
                <label htmlFor="ops-verifyFileContent">{t('验证文件内容')}<small>{lengthOf(values.verifyFileContent)} / 4096</small></label>
                <textarea {...fieldProps('verifyFileContent')} placeholder={t('粘贴平台提供的完整文件内容')}
                  onChange={event => set('verifyFileContent', event.target.value)} />
                {renderError('verifyFileContent')}
              </div>
            </div>
          </div>
          <div className="ops-note"><FileText size={16} />{values.verifyFileName.trim() && !errors.verifyFileName
            ? <>{t('访问路径')} <code>/{values.verifyFileName.trim()}</code>
              <button aria-label={t('复制路径')} onClick={() => copyText('/' + values.verifyFileName.trim(), t)}><Copy size={14} /></button></>
            : t('文件名和内容需同时填写。清空两项并保存即可取消托管。')}</div>
        </section>
        <section {...panel(2)}>
          <div className="ops-heading"><div>
            <h2>{t('第三方代码')}</h2>
            <p>{t('在 PC 与 H5 全站加载第三方服务。客服脚本请在「客服设置」中配置。')}</p>
          </div></div>
          <div className="ops-warning"><AlertTriangle size={17} />{t('代码将原样执行，可能影响访客数据安全和页面性能。仅使用可信服务商的官方代码。')}</div>
          <div className="ops-scripts">
            {scripts.map(key => <div key={key} className="ops-script" data-search-target={'config:' + key}>
              <div className="ops-script-title"><strong>{t(key === 'headCode' ? '头部代码' : '底部代码')}</strong>
                <code>{key === 'headCode' ? '<head>' : '</body>'}</code>
                <button aria-label={t('展开编辑') + ' ' + key} onClick={() => setExpanded(key)}><Maximize2 size={15} />{t('展开')}</button>
              </div>
              <p>{t(key === 'headCode' ? '需要优先加载的代码' : '推荐放置统计与分析代码')}</p>
              {renderEditor(key)}
              <div className="ops-meter">{renderError(key)}<small>{lengthOf(values[key])} / 20000</small></div>
            </div>)}
          </div>
        </section>
        <footer className="ops-footer">
          <span role="status">{changed.length
            ? <><i />{t('{count} 项未保存', { count: changed.length })}</>
            : <><ShieldCheck size={17} />{t('仅平台管理员可修改')}</>}</span>
          {changed.length > 0 && <Button type="tertiary" theme="borderless" disabled={busy} icon={<RotateCcw size={15} />}
            onClick={() => confirmAction({ title: t('撤销本页修改？'), content: t('三个页签将恢复到上次保存的状态。'),
              okText: t('撤销修改'), onOk: () => setValues(saved) })}>{t('撤销修改')}</Button>}
          <Button type="primary" theme="solid" loading={saving} disabled={busy || !changed.length} onClick={save}>
            {t('保存设置')}
          </Button>
        </footer>
      </div>
      <Modal visible={guide} title={t('配置指南')} footer={null} width="min(510px, 94vw)" onCancel={() => setGuide(false)}>
        <div className="ops-guide">
          <h4>{t('标签验证')}</h4><p>{t('在站长平台选择 HTML 标签验证，将整段标签粘贴到对应平台。保存后，PC 端缓存更新可能需要 5 分钟。请回到站长平台点击验证。')}</p>
          <h4>{t('验证文件')}</h4><p>{t('如果平台要求上传文件，请导入原始验证文件并保存。用 PC 商城域名加上显示的访问路径检查文件。替换后，旧文件将停止托管。')}</p>
          <h4>{t('第三方代码')}</h4><p>{t('按服务商指引选择头部或底部，统计代码通常放在底部。后台只展示文本。清空并保存即可移除对应代码。')}</p>
        </div>
      </Modal>
      <Modal visible={preview} title={t('标签预览')} width="min(740px, 94vw)" onCancel={() => setPreview(false)}
        footer={<Button theme="solid" icon={<Copy size={15} />} onClick={() => copyText(tagLines.join('\n'), t)}>{t('复制全部')}</Button>}>
        <p>{t('根据当前填写内容生成，仅预览有效标签。验证结果以站长平台为准。')}</p>
        <pre className="ops-source">{tagLines.join('\n')}</pre>
      </Modal>
      <Modal visible={!!expanded} title={expanded ? t(def.labels[expanded]) : ''} width="min(980px, 94vw)"
        onCancel={() => setExpanded(null)} footer={<Button theme="solid" icon={<Check size={16} />} onClick={() => setExpanded(null)}>{t('完成编辑')}</Button>}>
        {expanded && <div className="ops-large">{renderEditor(expanded)}
          <div className="ops-meter"><span>{errors[expanded] ? t(errors[expanded]!) : t('编辑内容与本页同步，保存设置后生效。')}</span>
            <small>{lengthOf(values[expanded])} / 20000</small></div>
        </div>}
      </Modal>
    </div>
  );
}
