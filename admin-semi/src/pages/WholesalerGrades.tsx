import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Modal, Toast, Tooltip } from '@douyinfe/semi-ui';
import {
  ArrowDown, ArrowUp, ArrowUpDown, CheckCircle2, ChevronLeft, ChevronRight, Crown,
  Gem, Layers3, PencilLine, Plus, RefreshCw, Search, ShieldCheck, Star, Trash2, Users, X,
} from 'lucide-react';
import { apiGet, apiPost, isDemo } from '../api';
import { useI18n } from '../i18n';
import { confirmDelete } from '../framework/confirm';
import './wholesaler-grades.css';

interface GradeRow {
  gradeId: number;
  gradeName: string;
  isDefault?: boolean | number;
  userCount?: number;
  status: 0 | 1;
  addTime?: string;
  createTime?: string;
}

const pageSize = 10;
const badges = [
  ['#65b6ff', '#285be7', Star], ['#b0c4d8', '#657d9b', ShieldCheck],
  ['#ffce64', '#ed8513', Crown], ['#b79aff', '#7141da', Gem],
  ['#51dccc', '#009b93', Layers3], ['#ffa78b', '#ed6454', Star],
] as const;

function GradeMark({ id }: { id: number }) {
  const key = useId();
  const [light, dark, Icon] = badges[Math.abs(id - 1) % badges.length];
  return (
    <svg className="wg-mark" viewBox="0 0 40 42" aria-hidden="true">
      <defs>
        <linearGradient id={key} x1=".2" x2=".8" y2="1">
          <stop stopColor={light} /><stop offset="1" stopColor={dark} />
        </linearGradient>
      </defs>
      <path fill={dark} d="M17 2Q20 0 23 2L36 9Q39 11 39 14V28Q39 31 36 33L23 40Q20 42 17 40L4 33Q1 31 1 28V14Q1 11 4 9Z" />
      <path fill={`url(#${key})`} d="M17 2Q20 0 23 2L36 9Q39 11 39 14V26Q39 29 36 31L23 38Q20 40 17 38L4 31Q1 29 1 26V14Q1 11 4 9Z" />
      <path fill="white" opacity=".18" d="M1 14L20 21L39 14Q39 11 36 9L23 2Q20 0 17 2L4 9Q1 11 1 14" />
      <path stroke="white" strokeOpacity=".48" fill="none" d="M20 4.5L35.5 13V28L20 36L4.5 28V13Z" />
      <Icon x="10.5" y="10.5" width="19" height="19" color="white" fill={Icon === Star || Icon === Crown ? 'white' : 'none'} strokeWidth={2} />
    </svg>
  );
}

function OverviewArt() {
  const key = useId();
  return (
    <svg aria-hidden="true" className="wg-art" viewBox="0 0 310 116" fill="none">
      <defs>
        <linearGradient id={key} x2=".95" y2=".5">
          <stop stopColor="#91caff" /><stop offset=".55" stopColor="#528bff" /><stop offset="1" stopColor="#2856e8" />
        </linearGradient>
        <linearGradient id={key + 'g'} x2=".8" y2="1">
          <stop stopColor="white" /><stop offset="1" stopColor="#9cc6ff" />
        </linearGradient>
      </defs>
      {Array.from({ length: 12 }, (_, i) => (
        <path key={i} d={`M0 ${101 + i * 4} Q82 ${14 + i * 5} 162 ${60 + i * 3} T335 ${4 + i * 5}`} stroke="#679eff" opacity=".18" strokeWidth=".8" />
      ))}
      <g transform="translate(205 39)">
        {[36, 18, 0].map((y, i) => (
          <g key={y} transform={`translate(0 ${y})`} opacity={.52 + i * .24}>
            <path d="M-53 0v6q0 4 6 7l39 18q8 4 16 0l39-18q6-3 6-7V0Z" fill={`url(#${key})`} />
            <path d="M-48 -6q-10 6 0 11l40 19q8 4 16 0L48 5q10-5 0-11L8-24q-8-4-16 0Z" stroke="white" strokeWidth="1.6" fill={`url(#${key}${i === 2 ? '' : 'g'})`} />
          </g>
        ))}
        <path fill="white" d="M-22 -7L-8 -3 0 -13 8 -3 22 -7 14 6H-14Z M-14 9H14L12 12H-12Z" />
      </g>
      <path fill="#7aaaff" d="M131 19q1 9 9 10-8 1-9 10-1-9-9-10 8-1 9-10M273 61q1 6 6 7-5 1-6 7-1-6-6-7 5-1 6-7" />
    </svg>
  );
}

const count = (row: GradeRow) => Number(row.userCount ?? 0);
const date = (row: GradeRow) => row.addTime || row.createTime || '';
const active = (row: GradeRow) => Number(row.status) === 1;
type SortKey = 'userCount' | 'addTime';
type Filter = 'all' | 'enabled' | 'disabled';

export function WholesalerGrades() {
  const { t, locale } = useI18n();
  const [rows, setRows] = useState<GradeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<number | null>(null);
  const [editor, setEditor] = useState<GradeRow | 'new' | null>(null);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<{ key: SortKey; direction: 1 | -1 } | null>(null);
  const [page, setPage] = useState(1);
  const request = useRef(0);
  const inputId = useId();
  const busy = loading || pending !== null || saving;

  const load = useCallback(async (focusId?: number) => {
    if (isDemo()) {
      setLoading(false);
      return;
    }
    const ticket = ++request.current;
    setLoading(true);
    setError('');
    try {
      const data = await apiGet<GradeRow[] | { records: GradeRow[] }>('/wholesale/grade/list', { withUserCount: true });
      if (request.current !== ticket) return;
      const next = Array.isArray(data) ? data : data?.records;
      if (!Array.isArray(next)) throw new Error(t('加载失败'));
      setRows(next);
      if (focusId != null) {
        setQuery('');
        setFilter('all');
        setSort(null);
        setPage(Math.max(1, Math.floor(next.findIndex(row => row.gradeId === focusId) / pageSize) + 1));
      }
    } catch (e) {
      if (request.current === ticket) setError(e instanceof Error ? e.message : t('加载失败'));
    } finally {
      if (request.current === ticket) setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
    return () => { request.current++; };
  }, [load]);

  const enabled = rows.filter(active).length;
  const total = rows.reduce((sum, row) => sum + count(row), 0);
  const matches = rows.filter(row => row.gradeName.toLowerCase().includes(query.trim().toLowerCase()));
  const running = matches.filter(active).length;
  const filtered = matches.filter(row => filter === 'all' || active(row) === (filter === 'enabled'));
  if (sort) {
    filtered.sort((a, b) => sort.direction * (sort.key === 'userCount'
      ? count(a) - count(b) : date(a).localeCompare(date(b))));
  }
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(pages, page);
  const visible = filtered.slice((current - 1) * pageSize, current * pageSize);
  const tabs = [
    ['all', t('全部'), matches.length],
    ['enabled', t('已启用'), running],
    ['disabled', t('已停用'), matches.length - running],
  ] as const;
  const metrics = [
    [Layers3, t('等级总数'), rows.length],
    [CheckCircle2, t('已启用等级'), enabled],
    [Users, t('已绑定客户'), total],
  ] as const;

  function openEditor(row?: GradeRow) {
    if (isDemo()) {
      Toast.warning(t('演示模式不支持操作'));
      return;
    }
    setFormError('');
    setName(row?.gradeName ?? '');
    setEditor(row ?? 'new');
  }

  async function save() {
    if (!editor || busy) return;
    const gradeName = name.trim();
    const gradeId = editor === 'new' ? undefined : editor.gradeId;
    if (!gradeName) return setFormError(t('请输入等级名称'));
    if (rows.some(row => row.gradeId !== gradeId && row.gradeName === gradeName)) {
      return setFormError(t('等级名称已存在'));
    }
    setSaving(true);
    try {
      const result = await apiPost<{ gradeId: number }>('/wholesale/grade/save', { gradeId, gradeName });
      setEditor(null);
      Toast.success(t('保存成功'));
      await load(gradeId == null ? result?.gradeId : undefined);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : t('保存失败'));
    } finally {
      setSaving(false);
    }
  }

  async function toggle(row: GradeRow) {
    if (busy) return;
    const status = active(row) ? 0 : 1;
    setPending(row.gradeId);
    try {
      const result = await apiPost<{ warning?: string } | null>(
        `/wholesale/grade/setStatus?gradeId=${row.gradeId}&status=${status}`,
      );
      if (result?.warning) Toast.warning(result.warning);
      else Toast.success(status ? t('等级已启用') : t('等级已停用'));
      await load();
    } catch (e) {
      Toast.error(e instanceof Error ? e.message : t('状态修改失败'));
    } finally {
      setPending(null);
    }
  }

  function remove(row: GradeRow) {
    if (busy) return;
    if (deleteReason(row)) {
      Toast.info(deleteReason(row));
      return;
    }
    confirmDelete({
      title: t('删除批发商等级'),
      content: t('确定删除等级「{name}」？删除后不可恢复。', { name: row.gradeName }),
      okText: t('确认删除'),
      cancelText: t('取消'),
      onOk: async () => {
        setPending(row.gradeId);
        try {
          await apiPost(`/wholesale/grade/delete?gradeId=${row.gradeId}`);
          Toast.success(t('删除成功'));
          await load();
        } catch (e) {
          Toast.error(e instanceof Error ? e.message : t('删除失败'));
        } finally {
          setPending(null);
        }
      },
    });
  }

  function deleteReason(row: GradeRow) {
    if (row.isDefault) return t('默认等级不可删除，请先在批发设置中更改默认等级。');
    if (count(row) > 0) return t('已绑定 {count} 位客户，请先调整这些客户的等级。', { count: count(row) });
    return '';
  }

  function sortHeader(key: SortKey, title: string) {
    const direction = sort?.key === key ? sort.direction : null;
    const Icon = !direction ? ArrowUpDown : direction === 1 ? ArrowUp : ArrowDown;
    return (
      <th aria-sort={!direction ? 'none' : direction === 1 ? 'ascending' : 'descending'}>
        <button className="wg-sort" onClick={() => {
          setPage(1);
          setSort(direction === 1 ? null : { key, direction: direction === -1 ? 1 : -1 });
        }}>{title}<Icon size={14} /></button>
      </th>
    );
  }

  return (
    <section className="wg" aria-label={t('批发商等级管理')}>
      <div className="wg-overview wg-panel">
        <OverviewArt />
        {metrics.map(([Icon, label, value]) => (
          <div className="wg-metric" key={label}>
            <span className="wg-symbol"><Icon size={23} strokeWidth={1.9} /></span>
            <div><span>{label}</span><strong>{!rows.length && (loading || error) ? '—' : value.toLocaleString(locale)}</strong></div>
          </div>
        ))}
      </div>
      <div className="wg-panel wg-list">
        <div className="wg-toolbar">
          <div className="wg-tabs" role="group" aria-label={t('等级状态')}>
            {tabs.map(([key, label, num]) => (
              <button key={key} aria-pressed={filter === key} onClick={() => { setFilter(key); setPage(1); }}>
                {label}<span>{num}</span>
              </button>
            ))}
          </div>
          <div className="wg-tools">
            <div className="wg-search">
              <Search size={16} />
              <input value={query} placeholder={t('搜索等级名称')} aria-label={t('搜索等级名称')}
                onChange={e => { setQuery(e.target.value); setPage(1); }}
                onKeyDown={e => { if (e.key === 'Escape') setQuery(''); }} />
              {query && <button aria-label={t('清空搜索')} onClick={() => setQuery('')}><X size={15} /></button>}
            </div>
            <button className="wg-refresh" title={t('刷新')} aria-label={t('刷新')} disabled={busy} onClick={() => load()}>
              <RefreshCw size={16} className={loading ? 'wg-spin' : ''} />
            </button>
            <button className="wg-add" disabled={busy || !!error} onClick={() => openEditor()}><Plus size={18} />{t('新增等级')}</button>
          </div>
        </div>

        {error && <div role="alert" className="wg-empty">{error}<button onClick={() => load()}>{t('重新加载')}</button></div>}
        {!error && !visible.length && (
          <div className="wg-empty" role="status">
            {loading ? <RefreshCw className="wg-spin" /> : rows.length ? (
              <><Search size={26} />{t('没有匹配的等级')}<button onClick={() => { setFilter('all'); setQuery(''); setPage(1); }}>{t('清除筛选')}</button></>
            ) : <><Layers3 size={30} />{t('暂无批发商等级')}<button onClick={() => openEditor()}>{t('新增等级')}</button></>}
          </div>
        )}
        {!error && !!visible.length && (
          <table className="wg-table" aria-busy={loading}>
            <thead><tr>
              <th>{t('批发商等级')}</th>
              {sortHeader('userCount', t('已绑定客户数'))}
              <th>{t('状态')}</th>
              {sortHeader('addTime', t('创建时间'))}
              <th>{t('操作')}</th>
            </tr></thead>
            <tbody>
              {visible.map(row => {
                const on = active(row);
                const reason = deleteReason(row);
                const percent = total ? count(row) / total * 100 : 0;
                return (
                  <tr key={row.gradeId}>
                    <td><div className="wg-name">
                      <GradeMark id={row.gradeId} />
                      <strong>{row.gradeName}</strong>
                      {!!row.isDefault && <span className="wg-default">{t('默认')}</span>}
                    </div></td>
                    <td>
                      <div className="wg-count" title={t('占全部绑定客户的 {percent}%', { percent: +percent.toFixed(1) })}>
                        <span className="wg-small-label">{t('已绑定客户数')}</span>
                        <b>{count(row).toLocaleString(locale)}</b>
                        <span className="wg-bar"><i style={{ width: percent + '%' }} /></span>
                      </div>
                    </td>
                    <td><button role="switch" aria-checked={on} aria-label={t('启用等级「{name}」', { name: row.gradeName })}
                      className="wg-status" disabled={busy} onClick={() => toggle(row)}>
                      <span className="wg-track" />{on ? t('已启用') : t('已停用')}
                    </button></td>
                    <td><div className="wg-date"><span className="wg-small-label">{t('创建时间')}</span>{date(row) || '—'}</div></td>
                    <td><div className="wg-actions">
                      <button disabled={busy} onClick={() => openEditor(row)}><PencilLine size={15} />{t('编辑')}</button>
                      <Tooltip content={reason || t('删除')} position="topRight">
                        <button disabled={busy} aria-disabled={!!reason} aria-label={reason || t('删除')} className="wg-delete"
                          onClick={() => remove(row)}><Trash2 size={16} /></button>
                      </Tooltip>
                    </div></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {!error && !!visible.length && (
          <div className="wg-footer">
            <span>{t('共 {count} 个等级', { count: filtered.length })}</span>
            {pages > 1 && <div>
              <button disabled={current <= 1} onClick={() => setPage(current - 1)} aria-label={t('上一页')}><ChevronLeft size={16} /></button>
              {current} / {pages}
              <button disabled={current >= pages} onClick={() => setPage(current + 1)} aria-label={t('下一页')}><ChevronRight size={16} /></button>
            </div>}
          </div>
        )}
      </div>

      <Modal className="wg-editor" visible={!!editor} width="min(440px, calc(100vw - 32px))" centered
        title={editor === 'new' ? t('新增批发商等级') : t('编辑批发商等级')}
        onCancel={() => { if (!saving) setEditor(null); }} maskClosable={false}
        onOk={save} confirmLoading={saving} okText={t('保存')} cancelText={t('取消')}>
        {editor && <div className="wg-field">
          <label htmlFor={inputId}>{t('等级名称')}</label>
          <div>
            <input id={inputId} maxLength={50} autoFocus disabled={saving} value={name}
              aria-invalid={!!formError} placeholder={t('请输入等级名称')}
              onChange={e => { setName(e.target.value); setFormError(''); }}
              onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void save(); } }} />
            <span>{name.length}/50</span>
          </div>
          {formError && <small role="alert">{formError}</small>}
        </div>}
      </Modal>
    </section>
  );
}
