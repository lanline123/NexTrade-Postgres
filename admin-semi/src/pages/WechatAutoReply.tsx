import { useEffect, useRef, useState } from 'react';
import { Button, Spin, Toast } from '@douyinfe/semi-ui';
import {
  CalendarDays, Check, ChevronLeft, ChevronRight, CirclePlus, Ellipsis, Image as Picture,
  Info, LogIn, MessageCircle, MessageSquareText, Plus, RotateCcw, Save, Smile,
  Store, Type, UserPlus, UserRound, AudioLines, Smartphone, SquarePen,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import ImageUploader from '../components/ImageUploader';
import { useI18n } from '../i18n';
import './WechatAutoReply.css';

const scenes = [
  { id: 'subscribe', title: '被关注回复', hint: '用户关注公众号时', event: '你已关注该公众号', Icon: UserPlus },
  { id: 'loginSuccess', title: '登录成功回复', hint: '用户通过公众号登录成功时', event: '登录成功', Icon: LogIn },
  { id: 'default', title: '收到消息回复', hint: '用户向公众号发送消息时', event: '你好', Icon: MessageSquareText },
] as const;
type Scene = typeof scenes[number]['id'];
const variables = [
  ['{nickname}', '用户昵称', UserRound],
  ['{shopName}', '店铺名称', Store],
  ['{date}', '当前日期', CalendarDays],
] as const;
const empty = { msgType: 1, content: '', newsTitle: '', newsDescription: '', newsCoverUrl: '', newsUrl: '' };
type Reply = typeof empty;
type Entry = { draft: Reply; saved: Reply };
type Field = 'content' | 'newsTitle' | 'newsDescription';
const limits = { content: 600, newsTitle: 64, newsDescription: 120 };

function payload(r: Reply) {
  const { msgType, content, newsTitle, newsDescription, newsCoverUrl, newsUrl } = r;
  return msgType === 1 ? { msgType, content } : { msgType, newsTitle, newsDescription, newsCoverUrl, newsUrl };
}

function changed(entry?: Entry) {
  return entry && JSON.stringify(payload(entry.draft)) !== JSON.stringify(payload(entry.saved));
}

function validLink(value: string) {
  return value.length <= 500 && /^https?:\/\/[^/\s]/i.test(value) && URL.canParse(value);
}

export function WechatAutoReply() {
  const { t } = useI18n();
  const [scene, setScene] = useState<typeof scenes[number]>(scenes[0]);
  const { id } = scene;
  const [entries, setEntries] = useState<Partial<Record<Scene, Entry>>>({});
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fields = useRef<Partial<Record<Field, HTMLInputElement | HTMLTextAreaElement | null>>>({});
  const entry = entries[id];
  const reply = entry?.draft ?? empty;
  const news = reply.msgType === 2;
  const dirty = Object.values(entries).some(changed);

  useEffect(() => {
    if (entry) return;
    let cancelled = false;
    apiGet<Partial<Reply>>('/wechat/autoReply/' + id).then(data => {
      if (cancelled) return;
      const saved = {
        msgType: id !== 'loginSuccess' && Number(data?.msgType) === 2 ? 2 : 1,
        content: data?.content || '', newsTitle: data?.newsTitle || '',
        newsDescription: data?.newsDescription || '', newsCoverUrl: data?.newsCoverUrl || '',
        newsUrl: data?.newsUrl || '',
      };
      setEntries(prev => ({ ...prev, [id]: { draft: saved, saved } }));
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [id, entry, retry]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function update(patch: Partial<Reply>) {
    setError('');
    setEntries(prev => {
      const item = prev[id];
      return item ? { ...prev, [id]: { ...item, draft: { ...item.draft, ...patch } } } : prev;
    });
  }

  async function save() {
    if (!entry || saving) return;
    const issue = !news ? (!reply.content.trim() && '请输入回复内容')
      : !reply.newsTitle.trim() ? '请输入图文标题'
      : !reply.newsDescription.trim() ? '请输入图文摘要'
      : !validLink(reply.newsCoverUrl) ? '请选择带有有效 HTTP 或 HTTPS 地址的封面图'
      : !validLink(reply.newsUrl) ? '请输入有效的 HTTP 或 HTTPS 跳转链接' : '';
    if (issue) { setError(issue); return; }
    setSaving(true);
    try {
      await apiPost('/wechat/autoReply/' + id + '/save', payload(reply));
      const saved = { ...empty, ...payload(reply) };
      setEntries(prev => ({ ...prev, [id]: { draft: prev[id]!.draft, saved } }));
      Toast.success(t('保存成功'));
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败，请重试');
    } finally { setSaving(false); }
  }

  function insert(field: Field, token: string) {
    const el = fields.current[field];
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    const value = el.value.slice(0, start) + token + el.value.slice(end);
    if (value.length > limits[field]) return Toast.warning(t('剩余字数不足，无法插入变量'));
    update({ [field]: value });
    el.focus();
    requestAnimationFrame(() => el.setSelectionRange(start + token.length, start + token.length));
  }

  function editor(field: Field, label: string, placeholder: string) {
    const props = {
      id: 'wr-' + field, value: reply[field], maxLength: limits[field], placeholder: t(placeholder),
      ref: (el: HTMLInputElement | HTMLTextAreaElement | null) => { fields.current[field] = el; },
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => update({ [field]: e.target.value }),
    };
    return <div className="wr-field">
      <label htmlFor={props.id}>{t(label)}</label>
      <div className="wr-box">
        {field === 'newsTitle' ? <input {...props} /> : <textarea {...props} rows={news ? 3 : 8} />}
        <div className="wr-tools">
          {variables.map(([token, name, Icon]) => (
            <button key={token} title={t('插入') + token} onMouseDown={e => e.preventDefault()} onClick={() => insert(field, token)}>
              <Icon size={14} />{t(name)}<Plus size={12} />
            </button>
          ))}
          <span>{reply[field].length} / {limits[field]}</span>
        </div>
      </div>
    </div>;
  }

  const preview = (value: string) => value.replace(/\{nickname\}/g, t('小林'))
    .replace(/\{shopName\}/g, t('示例店铺')).replace(/\{date\}/g, new Date().toLocaleDateString());

  return <div className="wr-page">
    <div className="wr-scenes" role="group" aria-label={t('回复场景')}>
      {scenes.map(item => <button key={item.id} aria-pressed={id === item.id} disabled={saving}
        onClick={() => { if (id === item.id) return; setScene(item); setFailed(false); setError(''); }}>
        <span className="wr-icon"><item.Icon size={21} /></span>
        <span><strong>{t(item.title)}{changed(entries[item.id]) && <i title={t('未保存')} />}</strong>
          <small>{t(item.hint)}</small></span>
        {id === item.id && <Check className="wr-check" size={16} />}
      </button>)}
    </div>
    {!entry ? <div className="wr-loading">{failed ? <>
      {t('回复设置加载失败')} <Button onClick={() => { setFailed(false); setRetry(n => n + 1); }}>{t('重新加载')}</Button>
    </> : <Spin />}</div> :
    <div className="wr-layout">
      <section className="wr-panel">
        <h3><SquarePen size={18} />{t('编辑回复')}</h3>
        <div className="wr-form" key={id}>
          <div className="wr-type"><strong>{t('消息类型')}</strong>
            {id === 'loginSuccess' ? <small>{t('登录成功后仅支持文字回复')}</small> :
              <div>{[Type, Picture].map((Icon, i) => <button key={i} aria-pressed={reply.msgType === i + 1}
                onClick={() => update({ msgType: i + 1 })}><Icon size={16} />{t(i ? '图文' : '文字')}</button>)}</div>}
          </div>
          {!news ? editor('content', '回复内容', '请输入回复内容，可在下方插入变量…') : <>
            {editor('newsTitle', '图文标题', '请输入图文标题')}
            {editor('newsDescription', '图文摘要', '请输入图文摘要')}
            <div className="wr-field"><strong>{t('封面图')}</strong>
              <ImageUploader single value={reply.newsCoverUrl ? [reply.newsCoverUrl] : []}
                onChange={next => update({ newsCoverUrl: next[0] || '' })} />
              <small>{t('建议尺寸 900 × 383 像素')}</small>
            </div>
            <div className="wr-field"><label htmlFor="wr-link">{t('跳转链接')}</label>
              <input id="wr-link" className="wr-box" value={reply.newsUrl} maxLength={500} placeholder="https://"
                onChange={e => update({ newsUrl: e.target.value })} />
            </div>
          </>}
          <small className="wr-tip"><Info size={15} />{t('发送时会自动替换变量，请保留完整的花括号和变量名。')}</small>
        </div>
        <div className="wr-actions">
          {error ? <span role="alert">{t(error)}</span> : changed(entry) && <small>{t('当前回复尚未保存')}</small>}
          <Button disabled={!changed(entry) || saving} icon={<RotateCcw size={15} />} onClick={() => update(entry.saved)}>{t('还原')}</Button>
          <Button theme="solid" icon={<Save size={15} />} loading={saving} onClick={save}>{t('保存回复')}</Button>
        </div>
      </section>
      <section className="wr-panel wr-preview">
        <h3><Smartphone size={18} />{t('实时预览')}<small>{t('变量使用示例值')}</small></h3>
        <div className="wr-chat">
          <div className="wr-head"><ChevronLeft size={19} />{t('公众号')}<Ellipsis size={19} /></div>
          <div className="wr-body" key={id + reply.msgType}>
            <div className={id === 'default' ? 'wr-user' : 'wr-event'}>{t(scene.event)}</div>
            <div className="wr-message">
              <span className="wr-avatar"><MessageCircle size={23} fill="white" strokeWidth={0} /></span>
              {news ? <div className="wr-news">
                {reply.newsCoverUrl ? <img src={reply.newsCoverUrl} alt="" /> : <div><Picture size={28} /></div>}
                <strong>{preview(reply.newsTitle) || t('图文标题')}</strong>
                <p>{preview(reply.newsDescription) || t('图文摘要')}</p>
                <footer>{t('阅读全文')}<ChevronRight size={15} /></footer>
              </div> : <div className="wr-bubble">{preview(reply.content) || <span>{t('回复内容将在这里显示')}</span>}</div>}
            </div>
          </div>
          <div className="wr-keyboard" aria-hidden="true"><AudioLines size={20} /><div /><Smile size={21} /><CirclePlus size={21} /></div>
        </div>
      </section>
    </div>}
  </div>;
}
