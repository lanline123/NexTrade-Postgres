import { useEffect, useState } from 'react';
import { Image, Input, Modal, Pagination, Select, Spin, Toast } from '@douyinfe/semi-ui';
import { CircleAlert, PencilLine, Radio, RefreshCw, Search, Video } from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import './WechatLives.css';

interface LiveRow {
  wechatLiveId: number;
  roomId?: number;
  wechatLiveTitle?: string;
  startTime?: string;
  endTime?: string;
  liveStatus?: number;
  liveStatusText?: string;
  coverImg?: string;
  actRangeText?: string;
  anchorName?: string;
  orderCount?: number;
}

const statuses = ['全部', '直播中', '未开始', '已结束', '禁播', '暂停', '异常', '已过期'];
const initial = { page: 1, keyword: '', liveStatus: 0 };
const api = '/promotion/wechatLive';
const pageSize = 10;

function EmptyStudio() {
  return <svg width="178" height="122" viewBox="0 0 178 122" fill="none" aria-hidden="true">
    <ellipse cx="89" cy="108" rx="68" ry="6" fill="currentColor" opacity=".09"/>
    <circle cx="90" cy="58" r="55" fill="currentColor" opacity=".07"/>
    <path d="M32 25v12m-6-6h12m109 40v10m-5-5h10M131 10v8m-4-4h8" stroke="currentColor" opacity=".48" strokeWidth="2.5" strokeLinecap="round"/>
    <path d="M88 82v24m-21 0h42" stroke="#76baae" strokeWidth="6" strokeLinecap="round"/>
    <rect x="39" y="30" width="102" height="64" rx="12" fill="#83cabc"/>
    <rect x="37" y="26" width="102" height="64" rx="12" fill="#effff9" stroke="#a3dfd3" strokeWidth="2"/>
    <rect x="43" y="32" width="90" height="52" rx="8" fill="#cff5e8"/>
    <path d="M43 74l58-42h20L50 84q-7 0-7-10" fill="white" opacity=".38"/>
    <circle cx="88" cy="58" r="18" fill="#13aa85"/>
    <path d="M84 50l12 8-12 8z" fill="white" stroke="white" strokeLinejoin="round" strokeWidth="2"/>
    <g stroke="#13aa85" strokeWidth="3" strokeLinecap="round"><path d="M138 21q7 1 8 8m-7-15q12 2 14 14"/></g>
  </svg>;
}

export default function WechatLives() {
  const { t } = useI18n();
  const [query, setQuery] = useState(initial);
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<{ list: LiveRow[]; total: number }>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<LiveRow>();
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const showRange = result?.list.some(row => row.actRangeText);
  const filtered = !!(query.liveStatus || query.keyword);

  useEffect(() => {
    const timer = setTimeout(() => {
      const keyword = search.trim();
      setQuery(q => q.keyword === keyword ? q : { ...q, keyword, page: 1 });
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    apiGet<{ list: LiveRow[]; total: number }>(api + '/list', {
      ...query, liveStatus: query.liveStatus || undefined, pageSize,
    }).then(data => {
      if (!current) return;
      if (!data.list.length && query.page > 1) {
        setQuery({ ...query, page: Math.max(1, Math.ceil(data.total / pageSize)) });
        return;
      }
      setResult(data);
    }).catch(err => {
      if (current) setError(err.message || '加载失败');
    }).finally(() => {
      if (current) setLoading(false);
    });
    return () => { current = false; };
  }, [query]);

  const refresh = () => setQuery(q => ({ ...q }));
  const filter = (liveStatus: number) => setQuery({ liveStatus, keyword: search.trim(), page: 1 });
  const reset = () => { setSearch(''); setQuery(initial); };
  const invalid = !title.trim() || title.trim() === editing?.wechatLiveTitle;

  async function save() {
    if (!editing || saving || invalid) return;
    setSaving(true);
    setSaveError('');
    try {
      await apiPost(api + '/update', { wechatLiveId: editing.wechatLiveId, wechatLiveTitle: title.trim() });
      setEditing(undefined);
      Toast.success(t('直播名称已修改'));
      refresh();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : t('修改失败'));
    } finally {
      setSaving(false);
    }
  }

  const options = statuses.map((label, i) => ({ label: t(label), value: i ? 100 + i : 0 }));
  const selectStatus = (more: boolean) => <Select
    aria-label={t('直播状态')} placeholder={t('更多状态')}
    value={more && query.liveStatus < 104 ? undefined : query.liveStatus}
    optionList={more ? options.slice(4) : options}
    onChange={value => filter(Number(value))}
  />;

  return <section className="wx-live">
    <header>
      <span className="wx-live-icon"><Radio size={23}/></span>
      <h2>{t('小程序直播')}</h2>
      <button className="wx-live-refresh" disabled={loading} onClick={refresh}>
        <RefreshCw size={15}/>{t(loading ? '刷新中' : '刷新列表')}
      </button>
    </header>
    <div className="wx-live-tools">
      <div className="wx-live-tabs">
        {options.slice(0, 4).map(({ value, label }) =>
          <button key={value} aria-pressed={query.liveStatus === value} onClick={() => filter(value)}>{label}</button>)}
        {selectStatus(true)}
      </div>
      <div className="wx-live-select">{selectStatus(false)}</div>
      <Input prefix={<Search size={16}/>} placeholder={t('搜索直播名称')} aria-label={t('搜索直播名称')}
        value={search} showClear onChange={setSearch} onEnterPress={() => filter(query.liveStatus)}/>
    </div>
    <div aria-busy={loading} className="wx-live-body" data-range={!!showRange}>
      {error ? <div className="wx-live-empty" role="alert">
        <CircleAlert size={32}/><strong>{t('直播间加载失败')}</strong><span>{t(error)}</span>
        <button onClick={refresh}>{t('重新加载')}</button>
      </div> : !result ? <div className="wx-live-empty"><Spin size="large"/></div>
      : !result.list.length ? <div className="wx-live-empty">
        {filtered ? <Search size={36}/> : <EmptyStudio/>}
        <strong>{t(filtered ? '没有符合条件的直播间' : '暂无直播间')}</strong>
        <span>{t(filtered ? '试试其他名称或直播状态' : '直播间数据同步后，将在这里显示')}</span>
        {filtered && <button onClick={reset}>{t('清空筛选')}</button>}
      </div> : <>
        <div className="wx-live-grid wx-live-head">
          {['直播间', '直播状态', '直播时间', ...(showRange ? ['商品显示范围'] : []), '关联订单', '操作'].map(label => <span key={label}>{t(label)}</span>)}
        </div>
        {result.list.map(row => {
          const name = row.wechatLiveTitle || t('未命名直播间');
          const edit = () => { setEditing(row); setTitle(row.wechatLiveTitle || ''); setSaveError(''); };
          return <article className="wx-live-grid" key={row.wechatLiveId}>
            <div className="wx-live-room">
              {row.coverImg ? <Image src={row.coverImg} alt={name} width={76} height={48} style={{ objectFit: 'cover' }}/> :
                <span className="wx-live-cover"><Video size={20}/></span>}
              <div><button title={name} onClick={edit}>{name}</button>
                <small>{t('房间ID')} {row.roomId || '—'}{row.anchorName && ' · ' + row.anchorName}</small>
              </div>
            </div>
            <span className="wx-live-status" data-status={row.liveStatus}>
              {t(row.liveStatusText || statuses[(row.liveStatus || 0) - 100] || '未知')}
            </span>
            <div className="wx-live-time">
              <span>{t('开始')}　{row.startTime || '—'}</span>
              <span>{t('结束')}　{row.endTime || '—'}</span>
            </div>
            {showRange && <span data-label={t('商品显示范围')}>{row.actRangeText || '—'}</span>}
            <span data-label={t('关联订单')}>{row.orderCount ?? '—'}</span>
            <button className="wx-live-edit" onClick={edit}><PencilLine size={15}/>{t('改名')}</button>
          </article>;
        })}
        <footer><span>{t('共')} {result.total} {t('个直播间')}</span>
          {result.total > pageSize && <Pagination total={result.total} pageSize={pageSize} currentPage={query.page}
            size="small" onPageChange={page => setQuery({ ...query, page })}/>}
        </footer>
      </>}
    </div>
    <Modal title={t('修改直播名称')} visible={!!editing} width="min(420px, 92vw)"
      okText={t('保存')} okButtonProps={{ disabled: invalid }} confirmLoading={saving}
      onOk={save} onCancel={() => { if (!saving) setEditing(undefined); }} maskClosable={false}>
      <p>{t('仅修改后台名称，不会同步到微信。')}</p>
      <Input autoFocus aria-label={t('直播名称')} value={title} disabled={saving}
        onChange={value => { setTitle(value); setSaveError(''); }}
        onEnterPress={event => { if (!event.nativeEvent.isComposing) void save(); }}/>
      {(saveError || !title.trim()) && <p role="alert" style={{color:'var(--semi-color-danger)'}}>{saveError || t('请输入直播名称')}</p>}
    </Modal>
  </section>;
}
