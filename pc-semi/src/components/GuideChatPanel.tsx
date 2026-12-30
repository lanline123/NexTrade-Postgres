'use client';

/**
 * AI 导购聊天面板（我方新增）—— PC 端入口收编进全站右下角悬浮工具栏
 * GlobalSideTools 的第一位（用户 2026-11-21 指令），点击打开本抽屉。
 *
 * 与 H5 导购页（uniapp-react/src/pages/aiGuide）同一套后端接口与口径：
 * - 仅登录买家可用（未登录给登录引导，后端接口本身也在 require_auth 组）；
 *   登录态被后端拒绝（401）时同样切到引导态并带「去登录」入口，不只留一句提示；
 * - 打开时续接最近会话（无则首条消息由后端建会话），新会话按钮手动重开；
 * - 流式回复（SSE），工具产出的商品卡随消息渲染，价格走既有门控口径
 *   （卡数据已由后端按当前买家身份脱敏：priceVisible=false 时渲染
 *   gateCopyForPayload 文案，与全站列表/详情同一口径；可见时用
 *   formatDisplayPrice 渲染，与 PC 商品卡同一展示口径）；
 * - 商品卡点击跳 /product/{id}（新标签，与 PC 商品卡口径一致）。
 *
 * 弹层形态：Semi SideSheet 右侧抽屉（PC 站既有弹层体系 @douyinfe/semi-ui，
 * 与 InquiryFormModal 的 Modal 同系），zIndex 高于悬浮工具栏（1100）。
 */
import { productHref } from '@/lib/link';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Button, Input, SideSheet, Toast } from '@douyinfe/semi-ui';
import { useTranslation } from 'react-i18next';
import {
  createGuideConversation,
  getGuideConversations,
  getGuideMessages,
  kefuCancelDecide,
  kefuCancelPrepare,
  kefuHandoff,
  kefuRefundDecide,
  kefuStatus,
  kefuRefundPrepare,
  stopGuideChat,
  streamGuideChat,
  type KefuAgentCard,
  GUIDE_LOGIN_EXPIRED_MSG,
  type GuideCard,
  type GuideMessage,
} from '@/lib/guide-api';
import { gateCopyForPayload, hasAccessToken } from '@/lib/price-gate';
import { formatDisplayPrice } from '@/lib/currency';
import GuideMarkdown from './GuideMarkdown';
import '../../../shared/guide-bubbles.css';
import './guide-chat.scss';

interface DisplayMsg {
  key: string;
  /** 1 买家 / 2 助手 / 3 商品卡组 */
  role: 1 | 2 | 3;
  content: string;
  cards?: GuideCard[];
  pending?: boolean;
}

const SAMPLES = ['帮我推荐一款电池', '18650 电池多少钱？', '我的订单到哪了？'];

let seq = 0;
const nextKey = () => `m${Date.now()}-${seq++}`;

function toDisplay(rows: GuideMessage[]): DisplayMsg[] {
  const out: DisplayMsg[] = [];
  for (const r of rows) {
    if (r.role === 1) {
      out.push({ key: `h${r.msgId}`, role: 1, content: r.content });
    } else if (r.role === 2) {
      // 纯工具调用轮（无文本）不单独渲染，其商品卡由随后的工具行呈现
      if (r.content) out.push({ key: `h${r.msgId}`, role: 2, content: r.content });
    } else if (r.role === 3) {
      const cards = r.toolCalls?.cards || [];
      if (cards.length > 0) out.push({ key: `h${r.msgId}`, role: 3, content: '', cards });
    }
  }
  return out;
}

function GuideProductCard({ card }: { card: GuideCard }) {
  const { t } = useTranslation();
  const gated = card.priceVisible === false;
  const gate = gateCopyForPayload(card.priceGate);
  return (
    <div className="guide-card">
      <Link className="guide-card__main" href={productHref(card)} target="_blank">
        <img
          className="guide-card__img"
          src={card.picThumb || card.picUrl || ''}
          alt={card.productName}
        />
        <div className="guide-card__name">{card.productName}</div>
      </Link>
      {gated ? (
        <Link className="guide-card__gate" href={gate.href} target="_blank">
          {t(gate.text)}
        </Link>
      ) : (
        <div className="guide-card__price">{formatDisplayPrice(card.productPrice)}</div>
      )}
    </div>
  );
}

export interface GuideChatPanelProps {
  open: boolean;
  onClose: () => void;
}

export default function GuideChatPanel({ open, onClose }: GuideChatPanelProps) {
  const { t } = useTranslation();
  const [loggedIn, setLoggedIn] = useState(false);
  // 本地有令牌但被后端拒绝（401）：与未登录同形态切引导态，文案用过期提示
  const [authExpired, setAuthExpired] = useState(false);
  const [, setConvId] = useState<number | null>(null);
  const [messages, setMessages] = useState<DisplayMsg[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  // AI 智能客服（C2-A/AI3）：转人工 + 退款/取消订单代办确认卡（共用一张卡）
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [agentOrderId, setAgentOrderId] = useState('');
  const [agentCard, setAgentCard] = useState<KefuAgentCard | null>(null);
  const [agentBusy, setAgentBusy] = useState(false);
  // 成本守卫不可用原因（budgetExceeded/rateLimited/disabled/notConfigured）：
  // AI 不可用时明确提示转人工；转人工/退款/取消代办恒可用不置灰。
  const [aiUnavailableReason, setAiUnavailableReason] = useState('');
  const resumedRef = useRef(false);
  const streamRef = useRef<{ abort: () => void } | null>(null);
  const currentAssistantKey = useRef('');
  const convIdRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const setConv = (id: number | null) => {
    convIdRef.current = id;
    setConvId(id);
  };

  // 打开时刷新登录态；首次打开续接最近会话（与 H5 导购同口径）
  useEffect(() => {
    if (!open) return;
    const has = hasAccessToken();
    setLoggedIn(has);
    setAuthExpired(false);
    if (has) {
      kefuStatus()
        .then((s) => setAiUnavailableReason(s?.platformUnavailableReason || ''))
        .catch(() => setAiUnavailableReason(''));
    }
    if (!has || resumedRef.current) return;
    resumedRef.current = true;
    let cancelled = false;
    (async () => {
      try {
        const { list } = await getGuideConversations();
        if (cancelled || !list || list.length === 0) return;
        const latest = list[0];
        setConv(latest.convId);
        const res = await getGuideMessages(latest.convId);
        if (!cancelled && res?.list) setMessages(toDisplay(res.list));
      } catch {
        // 续接失败不阻塞：按新会话开始
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open ]);

  // 新消息自动滚到底
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, open]);

  const patchAssistant = (fn: (m: DisplayMsg) => DisplayMsg) => {
    const key = currentAssistantKey.current;
    setMessages((prev) => prev.map((m) => (m.key === key ? fn(m) : m)));
  };

  const send = (raw?: string) => {
    const content = (raw ?? input).trim();
    if (!content || sending) return;
    setInput('');
    const userMsg: DisplayMsg = { key: nextKey(), role: 1, content };
    const assistantMsg: DisplayMsg = { key: nextKey(), role: 2, content: '', pending: true };
    currentAssistantKey.current = assistantMsg.key;
    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setSending(true);
    streamRef.current = streamGuideChat(
      { convId: convIdRef.current ?? undefined, content },
      {
        onAssistant: (_msgId, newConvId) => {
          if (newConvId) setConv(newConvId);
        },
        onDelta: (delta) => {
          patchAssistant((m) => ({ ...m, content: m.content + delta }));
        },
        onTool: (_name, status, cards) => {
          if (status === 'done' && cards.length > 0) {
            const cardMsg: DisplayMsg = { key: nextKey(), role: 3, content: '', cards };
            setMessages((prev) => [...prev, cardMsg]);
          }
        },
        onError: (message) => {
          const text = t(message);
          patchAssistant((m) => (m.content ? m : { ...m, content: text }));
          Toast.error(text);
          // 令牌被拒：切到带「去登录」入口的引导态（与未登录同形态）
          if (message === GUIDE_LOGIN_EXPIRED_MSG) setAuthExpired(true);
        },
        onDone: () => {
          patchAssistant((m) => ({ ...m, pending: false }));
          setSending(false);
        },
      },
    );
  };

  const stop = async () => {
    streamRef.current?.abort();
    if (convIdRef.current) {
      try {
        await stopGuideChat(convIdRef.current);
      } catch {
        // 停止请求失败不阻塞本地收口
      }
    }
    patchAssistant((m) => ({ ...m, pending: false }));
    setSending(false);
  };

  const newChat = async () => {
    // 流式进行中点新会话：先停掉当前流再建，避免按钮在 sending 期间静默无反应。
    if (sending) {
      streamRef.current?.abort();
      streamRef.current = null;
      if (convIdRef.current) {
        void stopGuideChat(convIdRef.current).catch(() => undefined);
      }
      patchAssistant((m) => ({ ...m, pending: false }));
      setSending(false);
    }
    try {
      const { convId: id } = await createGuideConversation();
      setConv(id);
      setMessages([]);
    } catch {
      Toast.error(t('新建会话失败'));
    }
  };

  const handoff = async () => {
    if (handoffBusy) return;
    setHandoffBusy(true);
    try {
      const summary = messages
        .filter((m) => m.content)
        .slice(-6)
        .map((m) => `${m.role === 1 ? '买家' : 'AI'}：${m.content}`)
        .join('\n');
      const result = await kefuHandoff(0, summary || undefined);
      const text =
        result.reception === 'human'
          ? '已为您转接人工客服，请在客服窗口继续沟通。'
          : result.reception === 'queue'
            ? '已进入人工客服待接入队列，客服接入后会回复您。'
            : '当前无客服在线，已为您留言，客服上线后会回复您。';
      setMessages((prev) => [...prev, { key: nextKey(), role: 2, content: t(text) }]);
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('转人工失败'));
    } finally {
      setHandoffBusy(false);
    }
  };

  const prepareAgent = async (action: 'refund' | 'cancel') => {
    const orderId = Number(agentOrderId);
    if (!orderId || agentBusy) return;
    setAgentBusy(true);
    try {
      const { card } =
        action === 'cancel'
          ? await kefuCancelPrepare(0, orderId)
          : await kefuRefundPrepare(0, orderId);
      setAgentCard(card);
    } catch (error) {
      // 不可代办（已支付/已发货等）后端明确拒绝、不出卡，原因直接提示
      Toast.error(
        error instanceof Error
          ? error.message
          : t(action === 'cancel' ? '该订单现在不能取消' : '该订单暂无可申请退款的商品'),
      );
    } finally {
      setAgentBusy(false);
    }
  };

  const decideAgent = async (decision: 'confirm' | 'dismiss') => {
    if (!agentCard || agentBusy) return;
    setAgentBusy(true);
    try {
      const { card } =
        agentCard.action === 'cancel'
          ? await kefuCancelDecide(agentCard.confirmId, decision)
          : await kefuRefundDecide(agentCard.confirmId, decision);
      setAgentCard(card);
      setMessages((prev) => [...prev, { key: nextKey(), role: 2, content: card.text }]);
      if (card.status !== 'pending') setAgentOrderId('');
    } catch (error) {
      Toast.error(error instanceof Error ? error.message : t('提交失败'));
    } finally {
      setAgentBusy(false);
    }
  };

  return (
    <SideSheet
      visible={open}
      onCancel={onClose}
      width={420}
      placement="right"
      title={t('AI 导购')}
      closable
      zIndex={1200}
      className="guide-sheet"
      bodyStyle={{ padding: 0 }}
    >
      {!loggedIn || authExpired ? (
        <div className="guide-login">
          <div className="guide-login__title">{t('AI 导购')}</div>
          <div className="guide-login__desc">
            {t(authExpired ? GUIDE_LOGIN_EXPIRED_MSG : '登录后可使用导购：帮你挑商品、查订单')}
          </div>
          <Link href="/login">
            <Button theme="solid" type="primary">
              {t('去登录')}
            </Button>
          </Link>
        </div>
      ) : (
        <div className="guide-chat">
          <div className="guide-toolbar">
            <span className="guide-toolbar__hint">{t('平台导购 · 价格以商品页为准')}</span>
            <Button theme="borderless" size="small" loading={handoffBusy} onClick={handoff}>
              {t('转人工')}
            </Button>
            <Button theme="borderless" size="small" onClick={newChat}>
              {t('新会话')}
            </Button>
          </div>
          {aiUnavailableReason ? (
            <div
              className="guide-unavailable"
              style={{ padding: '8px 12px 0', fontSize: 13 }}
            >
              {t(
                aiUnavailableReason === 'budgetExceeded'
                  ? 'AI 服务用量已达上限，暂时不可用，请点击「转人工」由人工客服为您服务。'
                  : aiUnavailableReason === 'rateLimited'
                    ? '操作太频繁，请稍后再试；如需立即帮助，请点击「转人工」由人工客服为您服务。'
                    : 'AI 导购暂时不可用，如需帮助请点击「转人工」由人工客服为您服务。',
              )}
            </div>
          ) : null}
          <div className="guide-scroll" ref={scrollRef}>
            {messages.length === 0 ? (
              <div className="guide-empty">
                <div className="guide-empty__title">{t('你好，我是 AI 导购')}</div>
                <div className="guide-empty__desc">
                  {t('说说你想买什么，或问我价格、订单进度')}
                </div>
                <div className="guide-samples">
                  {SAMPLES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="guide-sample"
                      onClick={() => send(s)}
                    >
                      {t(s)}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {messages.map((m) =>
              m.role === 3 && m.cards ? (
                <div key={m.key} className="guide-cards">
                  {m.cards.map((c) => (
                    <GuideProductCard key={c.productId} card={c} />
                  ))}
                </div>
              ) : (
                <div
                  key={m.key}
                  className={`guide-row guide-row--${m.role === 1 ? 'user' : 'assistant'}`}
                >
                  <div className="guide-bubble">
                    {m.content ? (
                      m.role === 2 ? (
                        <GuideMarkdown text={m.content} />
                      ) : (
                        m.content
                      )
                    ) : m.pending ? (
                      <span className="guide-thinking">{t('正在为你查找…')}</span>
                    ) : null}
                  </div>
                </div>
              ),
            )}
          </div>
          <div className="guide-refundbar" style={{ display: 'flex', gap: 8, padding: '8px 12px 0' }}>
            <Input
              value={agentOrderId}
              placeholder={t('代办：输入订单ID')}
              onChange={(value) => setAgentOrderId(value.replace(/[^0-9]/g, ''))}
              onEnterPress={() => prepareAgent('refund')}
            />
            <Button loading={agentBusy} disabled={!agentOrderId} onClick={() => prepareAgent('refund')}>
              {t('申请退款')}
            </Button>
            <Button loading={agentBusy} disabled={!agentOrderId} onClick={() => prepareAgent('cancel')}>
              {t('取消订单')}
            </Button>
          </div>
          {agentCard && agentCard.status === 'pending' ? (
            <div className="guide-refundcard" style={{ margin: '8px 12px 0', padding: 12, border: '1px solid var(--semi-color-border)', borderRadius: 8 }}>
              <div>{agentCard.text}</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8, justifyContent: 'flex-end' }}>
                <Button loading={agentBusy} onClick={() => decideAgent('dismiss')}>
                  {t('再想想')}
                </Button>
                <Button theme="solid" type="primary" loading={agentBusy} onClick={() => decideAgent('confirm')}>
                  {t(agentCard.confirmText || (agentCard.action === 'cancel' ? '确认取消' : '确认申请'))}
                </Button>
              </div>
            </div>
          ) : null}
          <div className="guide-inputbar">
            <Input
              value={input}
              placeholder={t('想买什么？问我')}
              onChange={(value) => setInput(value)}
              onEnterPress={() => send()}
            />
            {sending ? (
              <Button theme="solid" type="danger" onClick={stop}>
                {t('停止')}
              </Button>
            ) : (
              <Button theme="solid" type="primary" onClick={() => send()}>
                {t('发送')}
              </Button>
            )}
          </div>
        </div>
      )}
    </SideSheet>
  );
}
