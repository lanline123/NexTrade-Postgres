'use client';

/** 客户服务：站内信 / 留言咨询 / 询价单（原版有，接口照 pc-semi
 * UserMessageCenter / FeedbackClient / inquiry 页 + InquiryReplyClient）。 */

import Link from 'next/link';
import { useEffect, useState } from 'react';
import MemberShell from '@/components/MemberShell';
import { apiPost } from '@/lib/api';
import { Field, GoodsCell, Kv, Msg, Pager, Section, State, Tabs, fmtTime, money, qs, useData, useMsg, usePaged } from './kit';

export function UserMessagePage() {
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [msg, show] = useMsg();
  const list = usePaged('user/message/list', onlyUnread ? { isRead: 0 } : {}, 15);
  const rows = onlyUnread ? list.rows.filter((r: any) => !r.isRead) : list.rows;
  const act = async (path: string, body: any, ok: string) => {
    try { await apiPost(path, body); show(ok); list.reload(); }
    catch (e: any) { show(e?.message || '操作失败'); }
  };
  const open = async (item: any) => {
    if (!item.isRead) {
      try { await apiPost('user/message/updateMessageRead', { id: item.messageId }); list.reload(); } catch { /* 不打断浏览 */ }
    }
    let href = '';
    try {
      const link = typeof item.link === 'string' ? JSON.parse(item.link) : item.link;
      if (link?.path) href = link.id ? `${link.path}?id=${link.id}` : link.path;
    } catch { /* 无跳转 */ }
    if (href) window.location.href = href;
  };
  return (
    <MemberShell>
      <Section title="站内信" extra={
        <span className="pc2-mem-row">
          <label className="pc2-mem-row"><input type="checkbox" checked={onlyUnread} onChange={(e) => { setOnlyUnread(e.target.checked); list.setPage(1); }} /> 只看未读</label>
          <button className="pc2-btn pc2-btn-ghost" style={{ padding: '6px 18px' }} onClick={() => act('user/message/updateAllRead', {}, '已全部标记为已读')}>全部已读</button>
        </span>
      }>
        <Msg msg={msg} />
        <State err={list.err} loading={list.loading} empty={!rows.length} emptyText="暂无站内信" />
        {rows.map((m: any) => (
          <div key={m.messageId} className="pc2-mem-card">
            <div className="pc2-mem-row" style={{ justifyContent: 'space-between' }}>
              <span>
                {!m.isRead && <i className="pc2-mem-dot" style={{ marginRight: 8 }} />}
                <b style={{ fontWeight: m.isRead ? 400 : 700 }}>{m.title || '系统消息'}</b>
                <span className="pc2-mem-muted" style={{ marginLeft: 10 }}>{fmtTime(m.addTime || m.addTimeDate)}</span>
              </span>
              <span className="pc2-mem-ops">
                <button onClick={() => open(m)}>查看</button>
                <button className="danger" onClick={() => { if (window.confirm('确认删除该消息？')) act('user/message/del', { id: m.messageId }, '已删除'); }}>删除</button>
              </span>
            </div>
            {m.content && <div className="pc2-mem-muted" style={{ marginTop: 8 }}>{m.content}</div>}
          </div>
        ))}
        <Pager page={list.page} total={list.total} size={15} onPage={list.setPage} />
      </Section>
    </MemberShell>
  );
}

export function FeedbackPage() {
  const [tab, setTab] = useState('1');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [msg, show] = useMsg();
  const list = usePaged('user/feedback/list', { type: Number(tab) }, 10);
  const submit = async () => {
    if (!content.trim()) return show('请输入留言内容');
    try {
      await apiPost('user/feedback/submit', {
        type: Number(tab), title: title.trim() || content.trim().slice(0, 20), content: content.trim(),
      });
      show('提交成功'); setTitle(''); setContent(''); list.setPage(1); list.reload();
    } catch (e: any) { show(e?.message || '提交失败'); }
  };
  return (
    <MemberShell>
      <Section title="留言/咨询">
        <Msg msg={msg} />
        <Tabs value={tab} onChange={(k) => { setTab(k); list.setPage(1); }}
          items={[{ key: '1', name: '我的留言' }, { key: '2', name: '订单咨询' }]} />
        <div className="pc2-mem-form" style={{ marginBottom: 20 }}>
          <Field label="标题"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="留言标题（可空）" /></Field>
          <Field label="内容"><textarea rows={3} value={content} onChange={(e) => setContent(e.target.value)} placeholder="请输入留言内容" /></Field>
          <button className="pc2-btn" onClick={submit}>添加新留言</button>
        </div>
        <State err={list.err} loading={list.loading} empty={!list.rows.length} emptyText="暂无留言" />
        {list.rows.map((item: any) => (
          <div key={item.id} className="pc2-mem-card">
            <div><b>{item.typeName || (tab === '2' ? '订单咨询' : '我的留言')}：</b>{Number(item.type) === 2 ? item.product?.productName || item.title : item.title}</div>
            <div style={{ marginTop: 6 }}>{item.content}</div>
            <div className="pc2-mem-muted" style={{ marginTop: 6 }}>{fmtTime(item.addTime)}　{item.statusText || ''}</div>
            {(item.reply?.content || item.replyContent) && (
              <div className="pc2-mem-muted" style={{ marginTop: 8, background: '#f7f8ff', borderRadius: 8, padding: 10 }}>
                商家回复：{item.reply?.content || item.replyContent}
              </div>
            )}
          </div>
        ))}
        <Pager page={list.page} total={list.total} size={10} onPage={list.setPage} />
      </Section>
    </MemberShell>
  );
}

export function InquiryList() {
  const [status, setStatus] = useState('');
  const list = usePaged('user/priceInquiry/list', status === '' ? {} : { status: Number(status) }, 10);
  return (
    <MemberShell>
      <Section title="我的询价单">
        <Tabs value={status} onChange={(k) => { setStatus(k); list.setPage(1); }}
          items={[{ key: '', name: '全部' }, { key: '1', name: '已回复' }, { key: '0', name: '未回复' }]} />
        <State err={list.err} loading={list.loading} empty={!list.rows.length} emptyText="暂无咨询" />
        {list.rows.length > 0 && (
          <table className="pc2-table">
            <thead><tr><th>商品</th><th>咨询内容</th><th>状态</th><th>时间</th><th>操作</th></tr></thead>
            <tbody>{list.rows.map((item: any) => (
              <tr key={item.id}>
                <td><GoodsCell it={item.product || {}} /></td>
                <td>{item.content || '-'}</td>
                <td>{Number(item.status) === 1 ? '已回复' : Number(item.status) === 2 ? '已关闭' : '未回复'}</td>
                <td>{fmtTime(item.createTime)}</td>
                <td><Link href={`/member/inquiry/info?id=${item.id}`}>查看</Link></td>
              </tr>
            ))}</tbody>
          </table>
        )}
        <Pager page={list.page} total={list.total} size={10} onPage={list.setPage} />
      </Section>
    </MemberShell>
  );
}

export function InquiryInfo() {
  const [id, setId] = useState('');
  const [content, setContent] = useState('');
  const [msg, show] = useMsg();
  useEffect(() => { setId(qs('id')); }, []);
  const detail = useData('user/priceInquiry/detail', id ? { id: Number(id) } : {});
  const item: any = detail.data?.item || detail.data || {};
  const replies: any[] = detail.data?.replies || item.replies || item.replyRecords || [];
  const status = Number(item.status ?? 0);
  const reply = async () => {
    if (!content.trim()) return show('请输入回复内容');
    try { await apiPost('user/priceInquiry/reply', { id: Number(id), remark: content.trim() }); show('回复成功'); setContent(''); detail.reload(); }
    catch (e: any) { show(e?.message || '回复失败'); }
  };
  const remove = async () => {
    if (!window.confirm('确认删除这条咨询吗？')) return;
    try { await apiPost('user/priceInquiry/del', { id: Number(id) }); window.location.href = '/member/inquiry/list'; }
    catch (e: any) { show(e?.message || '删除失败'); }
  };
  return (
    <MemberShell>
      <Section title="咨询详情">
        <Msg msg={msg} />
        <State err={detail.err} loading={detail.loading || !id} empty={!item.id && !detail.loading} emptyText="咨询不存在" />
        {item.id && (<>
          <div style={{ marginBottom: 14 }}><span className="pc2-mem-tag">{status === 1 ? '商家已回复' : status === 2 ? '已关闭' : '等待商家回复'}</span></div>
          <GoodsCell it={item.product || {}} />
          <Kv rows={[
            ['询价内容', item.content], ['询价时间', fmtTime(item.createTime)],
            ['联系人', item.contactName], ['联系方式', item.mobile],
            ['市场价', Number(item.product?.marketPrice || 0) > 0 ? `¥${money(item.product.marketPrice)}` : ''],
            ['本店价', Number(item.product?.productPrice || 0) > 0 ? `¥${money(item.product.productPrice)}` : ''],
          ]} />
          <h3 style={{ margin: '18px 0 10px' }}>回复</h3>
          {replies.length ? replies.map((r: any, i: number) => (
            <div key={i} className="pc2-mem-card"><div>{r.content}</div>
              <div className="pc2-mem-muted">{fmtTime(r.createTime)}</div></div>
          )) : <div className="pc2-mem-muted">暂无回复</div>}
          <div className="pc2-mem-form" style={{ marginTop: 16 }}>
            <Field label="回复咨询"><textarea rows={3} value={content} onChange={(e) => setContent(e.target.value)} placeholder="请输入回复内容" /></Field>
            <div className="pc2-mem-row">
              <button className="pc2-btn" onClick={reply}>回复咨询</button>
              <button className="pc2-btn pc2-btn-ghost" onClick={remove}>删除咨询</button>
            </div>
          </div>
        </>)}
      </Section>
    </MemberShell>
  );
}
