import { useEffect, useState } from 'react';
import { Button, Dropdown, Switch, TextArea, Toast } from '@douyinfe/semi-ui';
import { Check, ChevronDown, Clock3, Hand, Headphones, Image as ImageIcon, MessageSquareText, Moon, RotateCcw, UserRound } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import ImageUploader from '../components/ImageUploader';
import EmptyState from '../framework/EmptyState';
import LoadingSkeleton from '../framework/LoadingSkeleton';
import { useI18n } from '../i18n';
import './kefu-quick-replies.css';

const scenes = [
  {
    code: 'welcome', legacy: '', label: '首句欢迎语', icon: Hand, trigger: '客服接入新会话时发送',
    sample: '你好，想咨询一下商品。', examples: ['你好，欢迎光临！', '您好，欢迎光临！请问有什么可以帮您？'],
  },
  {
    code: 'waiting', legacy: 'queue', label: '忙碌提醒', icon: Clock3, trigger: '客服忙碌，客户进入排队时发送',
    sample: '请问现在有客服可以接待吗？', examples: ['客服繁忙，请稍候', '您好，客服正在接待其他客户。请先留下您的问题，感谢耐心等待。'],
  },
  {
    code: 'off_work', legacy: 'end', label: '离线提醒', icon: Moon, trigger: '没有客服在线时发送',
    sample: '你好，请问有人在吗？', examples: ['客服当前不在线', '您好，客服暂时不在线。请留下您的问题，我们上线后会尽快回复。'],
  },
] as const;

type Scene = typeof scenes[number];
type Code = Scene['code'];
interface Reply {
  activate: boolean;
  sendText: boolean;
  replyContent: string;
  sendWechat: boolean;
  wechatImage: string;
}
interface Draft {
  saved: Reply;
  value: Reply;
  configured: boolean;
  error?: string;
}

const changed = ({ saved, value }: Draft) =>
  (Object.keys(saved) as (keyof Reply)[]).some(key => saved[key] !== value[key]);

async function readReply(scene: Scene): Promise<Draft> {
  const read = (code: string) => apiGet<Partial<Reply> | null>('/im/config/config/detail', { code });
  const current = await read(scene.code);
  // 旧编辑器保存的 queue / end 仅作回填。用户确认保存后才写入消息服务实际读取的配置。
  const data = current ?? (scene.legacy ? await read(scene.legacy) : null);
  const value = {
    activate: data?.activate ?? true,
    sendText: data?.sendText ?? true,
    replyContent: data?.replyContent ?? (data ? '' : scene.examples[0]),
    sendWechat: data?.sendWechat ?? false,
    wechatImage: data?.wechatImage ?? '',
  };
  return { value, saved: value, configured: current != null };
}

export default function KefuQuickReplies() {
  const { t } = useI18n();
  const [scene, setScene] = useState<Scene>(scenes[0]);
  const [drafts, setDrafts] = useState<Partial<Record<Code, Draft>>>({});
  const [errors, setErrors] = useState<Partial<Record<Code, string>>>({});
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState<Code | null>(null);
  const { code } = scene;
  const draft = drafts[code];
  const reply = draft?.value;
  const dirty = !!draft && changed(draft);
  const hasChanges = Object.values(drafts).some(changed);
  const busy = saving === code;

  useEffect(() => {
    let active = true;
    for (const item of scenes) {
      if (drafts[item.code]) continue;
      readReply(item).then(result => {
        if (active) setDrafts(prev => ({ ...prev, [item.code]: result }));
      }).catch(error => {
        if (active) setErrors(prev => ({ ...prev, [item.code]: error.message || t('加载失败') }));
      });
    }
    return () => { active = false; };
    // 仅重试未成功加载的场景，避免覆盖已编辑的草稿。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retry]);

  useEffect(() => {
    if (!hasChanges) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasChanges]);

  const update = (patch: Partial<Reply>) => {
    if (!draft || busy) return;
    setDrafts(prev => ({ ...prev, [code]: { ...draft, value: { ...draft.value, ...patch }, error: undefined } }));
  };
  const validation = !reply?.activate ? '' :
    !reply.sendText && !reply.sendWechat ? t('请选择文字或图片作为回复内容') :
    reply.sendText && !reply.replyContent.trim() ? t('请输入回复内容') :
    reply.sendWechat && !reply.wechatImage ? t('请选择回复图片') : '';

  const save = async () => {
    if (!draft || saving || validation) return;
    setSaving(code);
    try {
      await apiPost('/im/config/config/save', { code, data: draft.value });
      setDrafts(prev => ({ ...prev, [code]: { ...draft, saved: draft.value, configured: true, error: undefined } }));
      Toast.success({ content: t(scene.label) + ' · ' + t('已保存') });
    } catch (error) {
      const message = error instanceof Error ? error.message : t('保存失败');
      setDrafts(prev => ({ ...prev, [code]: { ...draft, error: message } }));
    } finally {
      setSaving(null);
    }
  };

  return (
    <section className="qr-settings">
      <nav className="qr-scenes" aria-label={t('回复场景')}>
        {scenes.map(item => {
          const entry = drafts[item.code];
          const Icon = item.icon;
          const status = !entry ? (errors[item.code] ? '加载失败' : '加载中…') :
            saving === item.code ? '保存中…' : changed(entry) ? '未保存' : !entry.configured ? '待配置' :
              entry.saved.activate ? '已启用' : '已关闭';
          return <button key={item.code} type="button" aria-pressed={code === item.code}
            onClick={() => setScene(item)}>
            <span className="qr-scene-icon"><Icon size={19} /></span>
            <strong>{t(item.label)}</strong>
            <small data-state={status}>{t(status)}</small>
          </button>;
        })}
      </nav>
      {!draft || !reply ? errors[code] ?
        <EmptyState variant="error" description={errors[code]} onAction={() => { setErrors({}); setRetry(n => n + 1); }} /> :
        <LoadingSkeleton rows={5} /> :
        <div className="qr-layout">
          <div className="qr-editor">
            <div className="qr-row qr-title">
              <div><h3>{t(scene.label)}</h3><p>{t(scene.trigger)}</p></div>
              <Switch aria-label={t('启用自动回复')} checked={reply.activate} disabled={busy}
                onChange={activate => update({ activate })} />
            </div>
            <div className="qr-compose">
              <div className="qr-row">
                <label htmlFor="qr-text"><MessageSquareText size={16} />{t('文字回复')}</label>
                <Switch size="small" aria-label={t('文字回复')} checked={reply.sendText} disabled={busy}
                  onChange={sendText => update({ sendText })} />
              </div>
              {reply.sendText && <div className="qr-input">
                <TextArea id="qr-text" aria-label={t('快捷回复内容')} value={reply.replyContent}
                  disabled={busy} onChange={replyContent => update({ replyContent })}
                  autosize={{ minRows: 6, maxRows: 12 }} placeholder={t('请输入回复内容')} />
                <div className="qr-row">
                  <Dropdown trigger="click" position="bottomLeft" render={
                    <Dropdown.Menu>
                      {scene.examples.map(text => <Dropdown.Item key={text} onClick={() => update({ replyContent: t(text) })}>
                        <span className="qr-example">{t(text)}</span>
                      </Dropdown.Item>)}
                    </Dropdown.Menu>
                  }>
                    <Button size="small" theme="borderless" disabled={busy}>{t('使用示例')}<ChevronDown size={13} /></Button>
                  </Dropdown>
                  <small>{t('{count} 字', { count: Array.from(reply.replyContent).length })}</small>
                </div>
              </div>}
            </div>
            <div className="qr-attachment">
              <div className="qr-row">
                <strong><ImageIcon size={16} />{t('图片回复')}</strong>
                <Switch size="small" aria-label={t('图片回复')} checked={reply.sendWechat} disabled={busy}
                  onChange={sendWechat => update({ sendWechat })} />
              </div>
              {reply.sendWechat && <ImageUploader key={code} single disabled={busy}
                value={reply.wechatImage ? [reply.wechatImage] : []}
                onChange={urls => update({ wechatImage: urls[0] || '' })} />}
            </div>
            {(validation || draft.error) && <div className="qr-error" role="alert">{validation || draft.error}</div>}
            <footer>
              <Button theme="borderless" type="tertiary" disabled={!dirty || busy}
                icon={<RotateCcw size={14} />} onClick={() => update(draft.saved)}>{t('撤销更改')}</Button>
              <Button theme="solid" type="primary" loading={busy}
                disabled={!!validation || !!saving || (draft.configured && !dirty)}
                icon={draft.configured && !dirty ? <Check size={15} /> : undefined}
                onClick={save}>{t(draft.configured && !dirty ? '已保存' : '保存')}</Button>
            </footer>
          </div>
          <aside className="qr-preview">
            <h4>{t('客户视角预览')}</h4>
            <div className="qr-chat">
              <div className="qr-customer"><span><UserRound size={17} /></span><div>{t(scene.sample)}</div></div>
              {reply.activate && ((reply.sendText && reply.replyContent.trim()) || (reply.sendWechat && reply.wechatImage)) ?
                <div className="qr-agent"><span><Headphones size={17} /></span>
                  <div><small>{t('客服')}</small>
                    {reply.sendText && !!reply.replyContent.trim() && <div className="qr-bubble">{reply.replyContent}</div>}
                    {reply.sendWechat && reply.wechatImage && <img src={reply.wechatImage} alt={t('图片回复')} />}
                  </div>
                </div> :
                <p>{t(reply.activate ? '添加内容后可预览回复' : '已关闭自动回复')}</p>}
            </div>
          </aside>
        </div>}
    </section>
  );
}
