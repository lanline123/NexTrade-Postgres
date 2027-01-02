import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Input, Pagination, Toast, Tooltip } from '@douyinfe/semi-ui';
import { Gavel, Pencil, Plus, RefreshCw, Search, SearchX, Trash2 } from 'lucide-react';
import './auction-sessions.css';
import { apiGet, apiPost } from '../api';
import { useI18n } from '../i18n';
import FormDrawer from '../framework/FormDrawer';
import type { FormDrawerConfig } from '../framework/types';
import { confirmDelete } from '../framework/confirm';

interface SessionRow {
  sessionId: number;
  sessionName: string;
  coverPic?: string;
  startTime?: number;
  endTime?: number;
  startTimeText?: string;
  endTimeText?: string;
  itemCount?: number;
  sort?: number;
  status?: number;
  statusName?: string;
}

const stampToText = (stamp?: number) => {
  if (!stamp) return '';
  const d = new Date(stamp * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const pageSize = 12;

function Cover({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="as-cover">
      {src && !failed ? <img alt="" src={src} loading="lazy" onError={() => setFailed(true)} /> : <Gavel size={21} />}
    </span>
  );
}

/** 拍卖场次管理（商品 → 拍卖 → 拍卖场次）。场次仅作组织/展示分组，接口返回全量数组。 */
export default function AuctionSessions() {
  const { t } = useI18n();
  const [rows, setRows] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const keyword = query.trim().toLowerCase();
  const matches = rows.filter(row => !keyword || row.sessionName?.toLowerCase().includes(keyword)
    || String(row.sessionId).includes(keyword));
  const enabled = matches.filter(row => row.status === 1).length;
  const filtered = status === null ? matches : matches.filter(row => row.status === status);
  const current = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));
  const visible = filtered.slice((current - 1) * pageSize, current * pageSize);
  const filters = [
    { value: null, label: t('全部'), count: matches.length },
    { value: 1, label: t('启用'), count: enabled },
    { value: 0, label: t('停用'), count: matches.filter(row => row.status === 0).length },
  ];
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'create' | 'edit'>('create');
  const [drawerInitial, setDrawerInitial] = useState<Record<string, any>>({});
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    try {
      const data = await apiGet<SessionRow[]>('/promotion/auction/session/list');
      if (id !== request.current) return;
      setFailed(false);
      setRows(Array.isArray(data) ? data : []);
    } catch (error) {
      if (id !== request.current) return;
      setFailed(true);
      Toast.error({ content: error instanceof Error ? error.message : t('加载失败') });
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setDrawerMode('create');
    setEditingId(null);
    setDrawerInitial({ sessionName: '', coverPic: '', startText: '', endText: '', sort: 0, status: true });
    setDrawerOpen(true);
  };

  const openEdit = (row: SessionRow) => {
    setDrawerMode('edit');
    setEditingId(row.sessionId);
    setDrawerInitial({
      sessionName: row.sessionName || '',
      coverPic: row.coverPic || '',
      startText: stampToText(row.startTime),
      endText: stampToText(row.endTime),
      sort: row.sort ?? 0,
      status: (row.status ?? 1) === 1,
    });
    setDrawerOpen(true);
  };

  const save = async (payload: Record<string, any>) => {
    if (!String(payload.sessionName || '').trim()) {
      Toast.error({ content: t('场次名称不能为空') });
      return;
    }
    const startTime = payload.startText ? Date.parse(payload.startText.replace(' ', 'T')) / 1000 : undefined;
    const endTime = payload.endText ? Date.parse(payload.endText.replace(' ', 'T')) / 1000 : undefined;
    if (Number.isNaN(startTime) || Number.isNaN(endTime)) {
      Toast.error({ content: t('请选择有效的场次时间') });
      return;
    }
    if (startTime != null && endTime != null && endTime <= startTime) {
      Toast.error({ content: t('结束时间必须晚于开始时间') });
      return;
    }
    setSaving(true);
    try {
      await apiPost('/promotion/auction/session/save', {
        sessionId: drawerMode === 'edit' ? editingId : undefined,
        sessionName: payload.sessionName.trim(),
        coverPic: payload.coverPic || '',
        startTime,
        endTime,
        sort: Number(payload.sort ?? 0),
        status: payload.status ? 1 : 0,
      });
      Toast.success({ content: t('保存成功') });
      setDrawerOpen(false);
      void load();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  const remove = (row: SessionRow) => {
    confirmDelete({
      title: t('确认删除场次') + '「' + row.sessionName + '」？',
      onOk: async () => {
        try {
          await apiPost('/promotion/auction/session/del', { sessionId: row.sessionId });
          Toast.success({ content: t('删除成功') });
          void load();
        } catch (error) {
          Toast.error({ content: error instanceof Error ? error.message : t('删除失败') });
        }
      },
    });
  };

  const drawerConfig: FormDrawerConfig = {
    createApi: '/promotion/auction/session/save',
    title: t('拍卖场次'),
    width: 560,
    labelWidth: 100,
    sections: [
      {
        key: 'basic',
        title: t('场次信息'),
        fields: [
          { field: 'sessionName', label: t('场次名称'), type: 'input', required: true },
          { field: 'coverPic', label: t('封面图地址'), type: 'input', placeholder: t('图片 URL') },
          {
            field: 'timeRange',
            label: t('场次时间'),
            type: 'custom',
            render: ({ formApi, values }) => (
              <div className="as-dates">
                {(['startText', 'endText'] as const).map(field => (
                  <label key={field}>
                    {field === 'startText' ? t('开始时间') : t('结束时间')}
                    <input type="datetime-local" step="1" value={(values[field] || '').replace(' ', 'T')}
                      onChange={event => formApi?.setValue(field, event.target.value)} />
                  </label>
                ))}
              </div>
            ),
          },
          { field: 'sort', label: t('排序'), type: 'number' },
          { field: 'status', label: t('启用'), type: 'switch', checkedText: t('启用'), uncheckedText: t('停用') },
        ],
      },
    ],
  };

  return (
    <div className="auction-sessions">
      <section className="as-panel" aria-label={t('拍卖场次')}>
        <header className="as-tools">
          <div className="as-tabs">
            {filters.map(filter => (
              <button key={filter.label} aria-pressed={status === filter.value}
                onClick={() => { setStatus(filter.value); setPage(1); }}>
                {filter.label}<span>{filter.count}</span>
              </button>
            ))}
          </div>
          <div className="as-controls">
            <Input prefix={<Search size={16} />} placeholder={t('搜索场次名称或 ID')} showClear
              value={query} onChange={value => { setQuery(value); setPage(1); }} />
            <Button icon={<RefreshCw size={16} />} aria-label={t('刷新')} title={t('刷新')}
              loading={loading} theme="light" type="tertiary" onClick={load} />
            <Button theme="solid" icon={<Plus size={16} />} onClick={openCreate}>{t('新建场次')}</Button>
          </div>
        </header>
        {failed && <div className="as-error" role="alert">
          {t('场次加载失败')} <Button theme="borderless" loading={loading} onClick={load}>{t('重试')}</Button>
        </div>}
        <div aria-busy={loading}>
          {visible.length > 0 ? (
            <table>
              <thead><tr>
                {['场次名称', '场次时间', '拍品数', '排序', '状态', '操作'].map(label =>
                  <th scope="col" key={label}>{t(label)}</th>)}
              </tr></thead>
              <tbody>
                {visible.map(row => {
                  const locked = (row.itemCount ?? 0) > 0;
                  return (
                    <tr key={row.sessionId}>
                      <td><div className="as-name">
                        <Cover key={row.coverPic} src={row.coverPic} />
                        <div>
                          <button onClick={() => openEdit(row)}>{row.sessionName}</button>
                          <small>ID {row.sessionId}</small>
                        </div>
                      </div></td>
                      <td className="as-time">
                        <div><span>{t('开始')}</span>{row.startTimeText || stampToText(row.startTime) || '—'}</div>
                        <div><span>{t('结束')}</span>{row.endTimeText || stampToText(row.endTime) || '—'}</div>
                      </td>
                      <td data-label={t('拍品数')}>{row.itemCount ?? '—'}</td>
                      <td data-label={t('排序')}>{row.sort ?? '—'}</td>
                      <td><span className="as-state" data-on={row.status === 1}>
                        {t(row.statusName || (row.status === 1 ? '启用' : row.status === 0 ? '停用' : '未知'))}
                      </span></td>
                      <td><div className="as-actions">
                        <Button theme="borderless" size="small" icon={<Pencil size={14} />}
                          onClick={() => openEdit(row)}>{t('编辑')}</Button>
                        <Tooltip content={locked ? t('场次下已有拍品，不可删除') : t('删除场次')}>
                          <span tabIndex={locked ? 0 : undefined}>
                            <Button theme="borderless" size="small" type="danger" icon={<Trash2 size={14} />}
                              disabled={locked} onClick={() => remove(row)}>{t('删除')}</Button>
                          </span>
                        </Tooltip>
                      </div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : !failed && (
            <div className="as-empty" role="status">
              {loading ? t('加载中…') : rows.length ? (
                <>
                  <SearchX size={32} />{t('没有符合条件的场次')}
                  <Button onClick={() => { setQuery(''); setStatus(null); setPage(1); }}>{t('清空筛选')}</Button>
                </>
              ) : (
                <>
                  <Gavel size={34} />{t('暂无拍卖场次')}
                  <Button onClick={openCreate}>{t('新建场次')}</Button>
                </>
              )}
            </div>
          )}
        </div>
        {filtered.length > pageSize && <footer>
          <Pagination total={filtered.length} currentPage={current} pageSize={pageSize}
            onPageChange={setPage} showTotal />
        </footer>}
      </section>
      <FormDrawer
        visible={drawerOpen}
        mode={drawerMode}
        initialValues={drawerInitial}
        config={drawerConfig}
        saving={saving}
        onCancel={() => setDrawerOpen(false)}
        onSubmit={save}
      />
    </div>
  );
}
