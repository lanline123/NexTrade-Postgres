import { useEffect, useRef, useState } from 'react';
import { Button, Input, Select, Toast } from '@douyinfe/semi-ui';
import { ArrowUp, ChevronRight, Clock3, MessagesSquare, RotateCcw, UserRound } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';

type TrialSettings = {
  enabled: boolean;
  mode: string;
  botName: string;
  botAvatar: string;
  welcomeText: string;
  serviceTimeShow: boolean;
  humanHours: string;
};

function TrialAvatar({ url }: { url: string }) {
  const [failed, setFailed] = useState('');
  const [src, setSrc] = useState(url);
  useEffect(() => {
    const timer = window.setTimeout(() => setSrc(url.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [url]);
  return (
    <span className="ka-bot" aria-hidden>
      {src && src !== failed && <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailed(src)} />}
    </span>
  );
}

interface TrialBuyer {
  userId: number;
  nickname: string;
  avatar: string;
  mobileMasked: string;
}

interface TrialResult {
  reply: string;
  basis: Array<{ type: string; title?: string; code?: string }>;
  handoff?: { reasonCode: string; reasonText: string } | null;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export function TrialCard({ settings }: { settings: TrialSettings }) {
  const { t } = useI18n();
  const [question, setQuestion] = useState('');
  const [buyerId, setBuyerId] = useState<number>();
  const [buyers, setBuyers] = useState<TrialBuyer[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [history, setHistory] = useState<Array<{ role: string; text: string }>>([]);
  const [result, setResult] = useState<TrialResult | null>(null);
  const [sending, setSending] = useState('');
  const log = useRef<HTMLDivElement>(null);
  const enabled = settings.enabled && settings.mode !== 'humanOnly';
  const name = settings.botName?.trim() || t('AI 客服');

  useEffect(() => {
    apiGet<TrialBuyer[]>('/im/aiKefu/trial/buyers')
      .then((rows) => setBuyers(Array.isArray(rows) ? rows : []))
      .catch(() => setBuyers([]));
    apiGet<string[]>('/im/aiKefu/trial/suggestions')
      .then((rows) => setSuggestions(Array.isArray(rows) ? rows : []))
      .catch(() => setSuggestions([]));
  }, []);

  useEffect(() => {
    if (log.current) log.current.scrollTop = history.length || sending ? log.current.scrollHeight : 0;
  }, [history, sending]);

  const reset = () => {
    setHistory([]);
    setQuestion('');
    setResult(null);
  };

  const run = async (text: string) => {
    const q = text.trim();
    if (!q || sending || !enabled) return;
    setSending(q);
    try {
      const data = await apiPost<TrialResult>('/im/aiKefu/trial', {
        settings, buyerUserId: buyerId, history, question: q,
      });
      setResult(data);
      setHistory((current) => [
        ...current.slice(-18),
        { role: 'buyer', text: q },
        { role: 'ai', text: data.reply || data.handoff?.reasonText || '' },
      ]);
      if (q === question.trim()) setQuestion('');
    } catch (e) {
      Toast.error({ content: e instanceof Error ? e.message : t('试聊失败') });
    } finally {
      setSending('');
    }
  };

  return (
    <aside className="ka-trial ka-panel">
      <header className="ka-title">
        <MessagesSquare size={19} />
        <h2>{t('接待预览')}</h2>
        <Button type="tertiary" theme="borderless" size="small" icon={<RotateCcw size={14} />}
          disabled={!!sending || !(history.length || question)} onClick={reset}>{t('清空')}</Button>
      </header>
      <div className="ka-chat">
        <div className="ka-chat-profile">
          <TrialAvatar url={settings.botAvatar || ''} />
          <strong>{name}</strong>
          {settings.serviceTimeShow && settings.humanHours?.trim() &&
            <span><Clock3 size={13} />{t('人工服务时间')} {settings.humanHours}</span>}
        </div>
        <div className="ka-log" ref={log} role="log" aria-label={t('试聊记录')}>
          {enabled ? (
            <>
              <div className="ka-message">{settings.welcomeText?.trim() || t('请输入欢迎语')}</div>
              {!history.length && !sending && !!suggestions.length && (
                <div className="ka-suggestions">
                  <strong>{t('常见问题')}</strong>
                  {suggestions.map((s) => <button key={s} type="button" onClick={() => void run(s)}>
                    {s}<ChevronRight size={15} />
                  </button>)}
                </div>
              )}
            </>
          ) : <div className="ka-message">{settings.enabled ? t('当前仅由人工客服接待。') : t('AI 接待已关闭。开启后可在这里试聊。')}</div>}
          {history.map((entry, i) => (
            <div key={i} className="ka-message" data-role={entry.role}>{entry.text}</div>
          ))}
          {sending && <>
            <div className="ka-message" data-role="buyer">{sending}</div>
            <div className="ka-message">{t('正在回复…')}</div>
          </>}
          {result && !sending && <div className="ka-basis">
            {result.handoff && <span>{t('会转人工')} · {t(result.handoff.reasonText)}</span>}
            {!!result.basis?.length && <details>
              <summary>{t('回答依据')} · {result.basis.length}</summary>
              {result.basis.map((b, i) => <div key={i}>{b.title || b.code || b.type}</div>)}
            </details>}
            {result.model && <span>{result.model} · {result.inputTokens}/{result.outputTokens} tokens</span>}
          </div>}
        </div>
        <div className="ka-compose">
          <Select prefix={<UserRound size={15} />} placeholder={t('模拟买家（可选）')} value={buyerId}
            aria-label={t('模拟买家')} disabled={!!sending || !enabled} showClear
            onChange={(v) => {
              setBuyerId(v == null ? undefined : Number(v));
              reset();
            }}
            optionList={buyers.map((b) => ({
              label: [b.nickname, b.mobileMasked].filter(Boolean).join(' '), value: b.userId,
            }))} />
          <div>
            <Input placeholder={t('输入买家问题，按回车发送')} maxLength={500}
              aria-label={t('输入买家问题')} value={question} onChange={setQuestion} disabled={!enabled || !!sending}
              onEnterPress={(event) => { if (!event.nativeEvent.isComposing) void run(question); }} />
            <Button theme="solid" aria-label={t('发送试聊')} icon={<ArrowUp size={18} />}
              disabled={!enabled || !question.trim()} loading={!!sending} onClick={() => void run(question)} />
          </div>
        </div>
      </div>
      <p>{t('试聊使用当前设置，不产生正式会话或知识命中记录。查订单需先选择模拟买家。')}</p>
    </aside>
  );
}
