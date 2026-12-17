'use client';

/**
 * 站内消息中心
 * 源码对照：java-b2b2c-overseas-v5.8.61/view/pc/pages/member/usermessage/List.vue
 * - 左侧「消息中心 / 账户信息」导航
 * - 工具栏：只看未读、全部标记为已读
 * - 消息卡：系统通知 + 未读圆点 + 日期 + 标题 + 正文 + 删除
 * 接口：GET  /api/user/message/list
 *       POST /api/user/message/updateAllRead
 *       POST /api/user/message/del
 *       POST /api/user/message/updateMessageRead（单条已读）
 */
import { productHref } from '@/lib/link';
import { useCallback, useEffect, useState } from 'react';
import { Toast } from '@douyinfe/semi-ui';
import { apiGet, apiPost } from '@/lib/client-api';

import { useTranslation } from 'react-i18next';
interface MessageItem {
  messageId?: number;
  title?: string;
  content?: string;
  addTime?: string;
  addTimeDate?: string;
  isRead?: number | boolean;
  type?: number;
  /** 后端下发：JSON 对象 {path,id,productId?} 或站内路径字符串，解析失败为 null */
  link?: string | { path?: string; id?: number | string; productId?: number | string; data?: { id?: number | string } } | null;
}

/** 站内信 link → PC 真实路由（FIX2-C 核全生产者）：
 *  - {path:"inquiry",id,productId} 询价回复：买家端无询价页，落商品详情；
 *    存量信无 productId 时不跳（正文已含回复提示，留在消息中心）。
 *  - {path:"order",id} 订单通知 → /member/order/info?id=
 *  - {path:"product",id|data.id} → /product/<id>
 *  - 字符串站内路径：礼品卡 /member/giftcard/list 原样；发货信旧形态
 *    /order/detail?id= → /member/order/info?id=；发票信 /order/invoice?id=
 *    → /member/orderinvoice/detail?id=（核 MemberFrame 路由表）。
 *  其余/外链一律不跳，防死路由与开放重定向。 */
export function messageLinkHref(link: MessageItem['link']): string | null {
  if (!link) return null;
  if (typeof link === 'string') {
    const raw = link.trim();
    if (raw.startsWith('/member/')) return raw;
    const order = raw.match(/^\/order\/detail\?id=(\d+)$/);
    if (order) return `/member/order/info?id=${order[1]}`;
    const invoice = raw.match(/^\/order\/invoice\?id=(\d+)$/);
    if (invoice) return `/member/orderinvoice/detail?id=${invoice[1]}`;
    return null;
  }
  const id = Number(link.id ?? link.data?.id);
  if (link.path === 'inquiry') {
    const productId = Number(link.productId);
    return productId > 0 ? productHref({ productId }) : null;
  }
  if (link.path === 'order' && id > 0) return `/member/order/info?id=${id}`;
  if (link.path === 'product' && id > 0) return productHref({ productId: id });
  return null;
}

export default function UserMessageCenter() {
    const { t } = useTranslation();
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  /** 源码 unreadReadFn：只看未读 */
  const [onlyUnread, setOnlyUnread] = useState(false);
  const size = 10;

  const load = useCallback(async (nextPage: number, unread: boolean) => {
    setLoading(true);
    try {
      const data = await apiGet<{ records?: MessageItem[]; list?: MessageItem[]; total?: number } | MessageItem[]>(
        'user/message/list',
        { page: nextPage, size, ...(unread ? { isRead: 0 } : {}) },
      );
      const list = Array.isArray(data) ? data : (data?.records || data?.list || []);
      const filtered = unread ? list.filter((item) => !item.isRead) : list;
      setMessages(filtered);
      setTotal(Array.isArray(data) ? filtered.length : Number(data?.total || filtered.length));
      setPage(nextPage);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : '消息加载失败' });
      setMessages([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(1, onlyUnread);
  }, [load, onlyUnread]);

  const markAllRead = async () => {
    try {
      await apiPost('user/message/updateAllRead', {});
      Toast.success({ content: '已全部标记为已读' });
      await load(page, onlyUnread);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : '操作失败' });
    }
  };

  const readItem = async (item: MessageItem) => {
    const href = messageLinkHref(item.link);
    if (item.isRead || !item.messageId) {
      if (href) window.location.href = href;
      return;
    }
    try {
      // 后端 UserMessageIdDTO 的字段是 `id`（crates/core/src/models/member/user_message.rs），
      // 传 `messageId` 会被忽略导致「单条已读」不生效。
      await apiPost('user/message/updateMessageRead', { id: item.messageId });
      setMessages((current) => current.map((row) => (row.messageId === item.messageId ? { ...row, isRead: 1 } : row)));
    } catch {
      /* 单条已读失败不打断浏览 */
    }
    if (href) window.location.href = href;
  };

  const remove = async (messageId?: number) => {
    if (!messageId) return;
    try {
      await apiPost('user/message/del', { id: messageId });
      Toast.success({ content: '已删除' });
      await load(page, onlyUnread);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : '删除失败' });
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / size));

  return (
    <div className="mp-usermessage-list">
      <div className="message_center">
        <div className="mc_side_bar">
          <div className="nav_card">
            <div className="nav_group__title">{t('消息中心')}</div>
            <div className="nav_item active">
              <span className="nav_item__name">{t('账户信息')}</span>
            </div>
          </div>
        </div>

        <div className="msg_list">
          <div className="flex justify-end msg_list__toolbar">
            <button type="button" className="mp-el-button" onClick={() => setOnlyUnread((value) => !value)}>{t('只看未读')}</button>
            <button type="button" className="mp-el-button" onClick={() => void markAllRead()}>{t('全部标记为已读')}</button>
          </div>
          <div className="list">

            {loading ? <div className="no-result">{t('加载中...')}</div> : null}

            {!loading && !messages.length ? <div className="no-result">{t('暂无消息')}</div> : null}

            {!loading && messages.map((item) => (
              <div className={`item ${item.isRead ? 'is-read' : 'is-unread'}`} key={item.messageId} onClick={() => void readItem(item)}>
                <div className="msg_card">
                  <div className="msg_card__head">
                    <div className="msg_card__source">
                      <span className="msg_card__icon"><i className="iconfont-pc icon-xiaoxi" /></span>
                      <span className="msg_card__label">{t('系统通知')}</span>
                      {!item.isRead ? <span className="msg_card__dot" /> : null}
                    </div>
                    <div className="msg_card__date">{item.addTimeDate || item.addTime || ''}</div>
                  </div>
                  <h3 className="msg_card__title">{item.title || t('消息')}</h3>
                  <p className="msg_card__txt">{item.content || ''}</p>
                  <button
                    type="button"
                    className="msg_card__del"
                    aria-label={t('删除')}
                    onClick={(event) => { event.stopPropagation(); void remove(item.messageId); }}
                  >×</button>
                </div>
              </div>
            ))}

            {totalPages > 1 ? (
              <div className="el-page flex justify-end">
                <div className="pagination">
                  <button type="button" aria-label={t('上一页')} disabled={page <= 1} onClick={() => void load(page - 1, onlyUnread)}>{'<'}</button>
                  <span className="total">{page} / {totalPages}</span>
                  <button type="button" aria-label={t('下一页')} disabled={page >= totalPages} onClick={() => void load(page + 1, onlyUnread)}>{'>'}</button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
