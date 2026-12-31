import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Image, Input, InputNumber, SideSheet, Pagination, Select, Spin, Switch, TextArea, Toast } from '@douyinfe/semi-ui';
import { IconStar, IconStarStroked, IconChevronDown, IconDeleteStroked, IconEditStroked, IconGridView, IconList, IconPlus, IconRefresh, IconSearch, IconTick } from '@douyinfe/semi-icons';
import { apiGet, apiPost, isDemo } from '../api';
import { useI18n } from '../i18n';
import { useSearchTab } from '../search/navigation';
import type { BrandRow } from '../types';
import ImageUploader from '../components/ImageUploader';
import { confirmAction, confirmDelete } from '../framework/confirm';
import './brands.css';

const endpoint = '/product/brand/';
const initialFilters = { keyword: '', firstWord: '', isShow: '', brandIsHot: '', status: '', page: 1, size: 12 };
const blank: BrandRow = { brandId: 0, brandName: '', firstWord: '', sortOrder: 50, isShow: 1, brandIsHot: 0 };
const alphabet = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
const statusNames = ['待审核', '审核通过', '已拒绝'];
type Flag = 'isShow' | 'brandIsHot';
type Filters = typeof initialFilters;
type Page = { records: BrandRow[]; total: number };

// Decorative artwork stays in the admin gallery and never becomes the uploaded logo.
function Cover({ row }: { row: BrandRow }) {
  const shape = row.brandId % 3;
  return <div className="bm-cover" aria-hidden="true">
    <svg viewBox="0 0 320 96" preserveAspectRatio="none" fill="none">
      {Array.from({ length: 19 }, (_, i) => <path key={i} stroke="currentColor" strokeWidth="0.85"
        d={shape === 0 ? `M-8 ${30+i*4} Q70 ${-45+i*6} 165 ${58+i*2} T330 ${-5+i*4}` :
          shape === 1 ? `M-5 ${-36+i*5} C85 ${94+i*2} 135 ${-65+i*8} 210 ${47+i*3} S305 ${92-i*6} 330 ${36-i*4}` :
            `M-8 ${50+i*3} C86 ${170-i*4} 170 ${-80+i*7} 330 ${26+i*4}`} />)}
    </svg>
  </div>;
}

function Logo({ row }: { row: BrandRow }) {
  const [failed, setFailed] = useState('');
  const letter = Array.from(row.brandName?.trim() || row.firstWord || '?')[0].toUpperCase();
  return row.brandLogo && failed !== row.brandLogo
    ? <div className="bm-logo"><Image src={row.brandLogo} alt={row.brandName} onError={() => setFailed(row.brandLogo!)} /></div>
    : <div className="bm-logo bm-letter" aria-hidden="true" data-tint={letter.codePointAt(0)! % 5}>{letter}</div>;
}

function Identity({ row, onOpen }: { row: BrandRow; onOpen?: () => void }) {
  return <div className="bm-identity">
    <Logo key={row.brandLogo} row={row} />
    <div>{onOpen ? <button className="bm-name" type="button" onClick={onOpen} title={row.brandName}>{row.brandName}</button>
      : <strong title={row.brandName}>{row.brandName}</strong>}
      <small title={row.shop?.shopTitle}>{row.shop?.shopTitle || (row.brandId ? 'ID ' + row.brandId : '')}</small>
    </div>
  </div>;
}

export default function Brands() {
  const { t } = useI18n();
  const [tab, setTab] = useState('manage');
  useSearchTab(setTab, ['manage', 'audit']);
  const [count, setCount] = useState<number>();
  const [revision, setRevision] = useState(0);
  const [grid, setGrid] = useState(() => localStorage.getItem('admin.brand.view') !== 'list');
  const [views, setViews] = useState({ manage: initialFilters, audit: initialFilters });
  const audit = tab === 'audit';
  const key = audit ? 'audit' : 'manage';
  const filters = views[key];
  useEffect(() => {
    if (isDemo()) return;
    let active = true;
    apiGet<number | { count: number }>(endpoint + 'auditWaitNum')
      .then(data => { if (active) setCount(Number(typeof data === 'object' ? data?.count : data)); })
      .catch(() => { if (active) setCount(undefined); });
    return () => { active = false; };
  }, [revision]);
  return <div className="bm-page">
    <nav className="bm-tabs" aria-label={t('品牌管理')}>
      {['manage', 'audit'].map(item => <button key={item} type="button" aria-pressed={tab === item}
        onClick={() => {
          setTab(item);
          const url = new URL(location.href);
          url.searchParams.set('tab', item);
          history.replaceState(history.state, '', url);
        }}>
        {t(item === 'manage' ? '品牌管理' : '品牌审核')}
        {item === 'audit' && !!count && <span aria-label={t('待审核') + count}>{count > 99 ? '99+' : count}</span>}
      </button>)}
    </nav>
    <BrandList key={key} audit={audit} grid={grid} setGrid={value => {
        setGrid(value);
        localStorage.setItem('admin.brand.view', value ? 'grid' : 'list');
      }} filters={filters}
      change={patch => setViews(prev => ({ ...prev, [key]: { ...prev[key], page: 1, ...patch } }))}
      revision={revision} refresh={() => setRevision(v => v + 1)} />
  </div>;
}

interface Props {
  audit: boolean;
  grid: boolean;
  setGrid: (value: boolean) => void;
  filters: Filters;
  change: (patch: Partial<Filters>) => void;
  revision: number;
  refresh: () => void;
}

function BrandList({ audit, grid, setGrid, filters, change, revision, refresh }: Props) {
  const { t } = useI18n();
  const [input, setInput] = useState(filters.keyword);
  const [rows, setRows] = useState<BrandRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [pending, setPending] = useState<number[]>([]);
  const [editor, setEditor] = useState<BrandRow>();
  const [detailLoading, setDetailLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [decision, setDecision] = useState(1);
  const [reason, setReason] = useState('');
  const [indexOpen, setIndexOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const search = useRef<HTMLDivElement>(null);
  const detailRequest = useRef(0);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (editor || event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLElement &&
        (event.target.isContentEditable || event.target.closest('input, textarea, [role=dialog]'))) return;
      if (event.key === '/') {
        event.preventDefault();
        search.current?.querySelector('input')?.focus();
      } else if (event.key === 'Escape') setIndexOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [editor]);
  const { page, size, keyword, firstWord, isShow, brandIsHot, status } = filters;
  const filtered = !!(keyword || firstWord || isShow || brandIsHot || status);
  const update = useRef(change);
  update.current = change;

  useEffect(() => {
    if (input.trim() === keyword) return;
    const handle = window.setTimeout(() => update.current({ keyword: input.trim() }), 280);
    return () => window.clearTimeout(handle);
  }, [input, keyword]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setSelected([]);
    if (isDemo()) { setLoading(false); return; }
    const query = { page, size, keyword, firstWord, ...(audit ? { status } : { status: 1, brandIsHot, isShow }) };
    apiGet<Page>(endpoint + (audit ? 'auditList' : 'list'), query).then(data => {
      if (!active) return;
      const n = Number(data.total ?? data.records.length);
      const last = Math.max(1, Math.ceil(n / size));
      if (page > last) { update.current({ page: last }); return; }
      setRows(data.records);
      setTotal(n);
    }).catch(e => {
      if (active) { setRows([]); setTotal(0); setError(e instanceof Error ? e.message : t('加载失败')); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [audit, page, size, keyword, firstWord, status, brandIsHot, isShow, revision, t]);

  const reset = () => { setInput(''); change({ ...initialFilters, size }); };
  const demo = () => {
    if (!isDemo()) return false;
    Toast.warning(t('演示模式不支持操作'));
    return true;
  };
  async function post(action: string, payload: Record<string, unknown>, success: string) {
    try {
      const result = await apiPost(endpoint + action, payload);
      if (result === false) throw new Error(t('操作失败'));
      Toast.success(t(success));
      refresh();
      return true;
    } catch (e) {
      Toast.error(e instanceof Error ? e.message : t('操作失败'));
      return false;
    }
  }
  async function toggle(row: BrandRow & { shopId?: number }, field: Flag, checked: boolean, confirmed = false) {
    if (demo() || pending.includes(row.brandId)) return;
    const shopBrand = Number(row.shopId || row.shop?.shopId) > 0;
    if (shopBrand && !confirmed) {
      confirmAction({
        title: t('修改店铺品牌状态？'),
        content: t('修改后，该品牌将重新进入待审核列表。'),
        onOk: () => toggle(row, field, checked, true),
      });
      return;
    }
    setPending(prev => [...prev, row.brandId]);
    try {
      const val = checked ? 1 : 0;
      const result = await apiPost(endpoint + 'updateField', { id: row.brandId, field, val });
      if (result === false) throw new Error(t('更新失败'));
      setRows(prev => prev.map(item => item.brandId === row.brandId ? { ...item, [field]: val } : item));
      if (shopBrand || filters[field]) refresh();
      Toast.success(t('已更新'));
    } catch (e) { Toast.error(e instanceof Error ? e.message : t('更新失败')); }
    finally { setPending(prev => prev.filter(id => id !== row.brandId)); }
  }
  function remove(row?: BrandRow) {
    if (demo()) return;
    const names = rows.filter(r => selected.includes(r.brandId)).map(r => r.brandName);
    confirmDelete({
      title: row ? t('删除品牌') : t('批量删除品牌'),
      content: row ? t('确定删除品牌「{name}」？', { name: row.brandName }) :
        <>{t('确定删除选中的 {count} 个品牌？', { count: selected.length })}<p>{names.slice(0, 5).join('、')}{names.length > 5 && '…'}</p></>,
      okText: t('删除'), onOk: async () => {
        if (row) await post('del', { id: row.brandId }, '删除成功');
        else await post('batch', { ids: selected, type: 'del' }, '批量删除成功');
      },
    });
  }
  function regenerate() {
    if (demo()) return;
    confirmAction({ title: t('更新品牌首字母'), content: t('将根据品牌名称重新计算所有品牌首字母，是否继续？'),
      okText: t('更新全部'), onOk: async () => { await post('updateFirstWord', {}, '首字母已更新'); } });
  }
  async function open(row: BrandRow) {
    const seq = ++detailRequest.current;
    setDirty(false);
    setEditor(row);
    setDecision(1);
    setReason('');
    if (!row.brandId || audit) return;
    setDetailLoading(true);
    try {
      const data = await apiGet<BrandRow>(endpoint + 'detail', { id: row.brandId });
      if (seq === detailRequest.current) setEditor({ ...row, ...data, brandId: row.brandId });
    } catch (e) {
      if (seq === detailRequest.current) { setEditor(undefined); Toast.error(e instanceof Error ? e.message : t('加载失败')); }
    } finally { if (seq === detailRequest.current) setDetailLoading(false); }
  }
  function close() {
    if (saving) return;
    if (dirty) {
      confirmAction({ title: t('放弃未保存的更改？'), content: t('关闭后，本次填写的内容将丢失。'),
        okText: t('放弃更改'), cancelText: t('继续编辑'), onOk: () => setEditor(undefined) });
      return;
    }
    detailRequest.current++;
    setDetailLoading(false);
    setEditor(undefined);
  }
  function patchDraft(patch: Partial<BrandRow>) {
    setDirty(true);
    setEditor(prev => prev && { ...prev, ...patch });
  }
  async function submit() {
    if (!editor || detailLoading || saving || demo()) return;
    const { brandId, brandName, brandDesc, brandLogo, sortOrder, firstWord, isShow, brandIsHot } = editor;
    if (!audit && !brandName?.trim()) { Toast.warning(t('请输入品牌名称')); return; }
    if (audit && decision === 2 && !reason.trim()) { Toast.warning(t('拒绝时请填写审核备注')); return; }
    setSaving(true);
    try {
      const ok = audit ? await post('audit', { brandId, status: decision, rejectRemark: decision === 2 ? reason.trim() : undefined }, '审核完成')
        : await post(brandId ? 'update' : 'create', { brandId: brandId || undefined, brandName: brandName.trim(),
          brandLogo: brandLogo || '', brandDesc: brandDesc || '', sortOrder: sortOrder ?? 50, firstWord: firstWord?.trim() || '',
          isShow: Number(isShow ?? 1), brandIsHot: Number(brandIsHot ?? 0) }, brandId ? '更新成功' : '创建成功');
      if (ok) setEditor(undefined);
    } finally { setSaving(false); }
  }

  const select = (field: 'isShow' | 'brandIsHot' | 'status', title: string, labels: string[]) =>
    <Select aria-label={t(title)} value={filters[field]} onChange={v => change({ [field]: String(v) })}
      optionList={[{ label: t(title), value: '' }, ...labels.map((label, i) => ({ label: t(label), value: String(i) }))]} />;
  const all = rows.length > 0 && selected.length === rows.length;
  const selectPage = <Checkbox aria-label={t('全选本页')} checked={all} disabled={!rows.length || loading}
    indeterminate={!!selected.length && !all} onChange={e => setSelected(e.target.checked ? rows.map(row => row.brandId) : [])} />;
  return <section className="bm-panel">
    <div className="bm-tools" ref={search}>
      <Input prefix={<IconSearch />} aria-label={t('搜索品牌')} placeholder={t('输入品牌名称')} showClear value={input}
        suffix={!input && <kbd>/</kbd>} onKeyDown={e => { if (e.key === 'Escape') { setInput(''); e.currentTarget.blur(); } }}
        onChange={setInput} onEnterPress={() => change({ keyword: input.trim() })} />
      {audit ? select('status', '全部状态', statusNames) : <>
        {select('isShow', '显示状态', ['隐藏', '显示'])}
        {select('brandIsHot', '热门状态', ['非热门', '热门'])}
      </>}
      <button type="button" className="bm-index-toggle" aria-expanded={indexOpen} aria-controls="bm-letters"
        onClick={() => setIndexOpen(v => !v)}>{t('首字母')}{firstWord && ' · ' + firstWord} <IconChevronDown size="small" /></button>
      {filtered && <Button theme="borderless" onClick={reset}>{t('重置')}</Button>}
      <div className="bm-view">
        {[false, true].map(mode => <button key={String(mode)} type="button" aria-pressed={grid === mode}
          aria-label={t(mode ? '卡片视图' : '列表视图')} title={t(mode ? '卡片视图' : '列表视图')} onClick={() => setGrid(mode)}>
          {mode ? <IconGridView /> : <IconList />}</button>)}
      </div>
      {!audit && <Button theme="solid" icon={<IconPlus />} onClick={() => open(blank)}>{t('添加品牌')}</Button>}
    </div>
    <div id="bm-letters" hidden={!indexOpen} className="bm-index" aria-label={t('首字母')}>
      {['', ...alphabet, '#'].map(char => <button type="button" key={char} aria-pressed={firstWord === char}
        onClick={() => { change({ firstWord: firstWord === char ? '' : char }); setIndexOpen(false); }}>{char || t('全部')}</button>)}
    </div>
    <div className="bm-summary" data-selected={!!selected.length}>
      {!audit && selectPage}
      {selected.length ? <><b>{t('已选')} {selected.length} {t('项')}</b>
        <Button size="small" type="danger" onClick={() => remove()}>{t('批量删除')}</Button>
        <Button theme="borderless" size="small" onClick={() => setSelected([])}>{t('取消选择')}</Button></>
        : <span aria-live="polite">{t(filtered ? '筛选结果' : audit ? '审核记录' : '全部品牌')} <b>{total}</b></span>}
      {!audit && !selected.length && <Button theme="borderless" type="tertiary" size="small" icon={<IconRefresh />} onClick={regenerate}>{t('更新全部首字母')}</Button>}
    </div>
    <div aria-busy={loading} className={grid ? 'bm-items bm-grid' : 'bm-items'}>
      {loading && !rows.length ? <div className="bm-empty"><Spin /></div> : error ?
        <div className="bm-empty">{error}<Button onClick={refresh}>{t('重试')}</Button></div> : !rows.length ?
        <div className="bm-empty"><IconSearch size="extra-large" />{t(filtered ? '未找到匹配的品牌' : audit ? '暂无审核记录' : '暂无品牌')}
          {filtered && <Button onClick={reset}>{t('清空筛选')}</Button>}</div> :
        <>
          <div className="bm-line bm-caption" data-audit={audit}>
            <span>{t('品牌信息')}</span><span>{t('首字母')}</span>
            {audit ? <><span>{t('审核状态')}</span><span>{t('审核备注')}</span></> : <><span>{t('排序')}</span><span>{t('热门品牌')}</span><span>{t('前台显示')}</span></>}
            <span>{t('操作')}</span>
          </div>
          {rows.map(row => {
            const id = row.brandId;
            const busy = pending.includes(id);
            const checked = selected.includes(id);
            const flag = (field: Flag, title: string) => <label className="bm-flag"><small>{t(title)}</small>
              <Switch size="small" aria-label={row.brandName + t(title)} checked={Number(row[field]) === 1}
                disabled={busy} onChange={next => toggle(row, field, next)} /></label>;
            return <article className={'bm-line bm-row' + (checked ? ' bm-picked' : '')} key={id} data-audit={audit} data-theme={row.brandId % 7}>
              {grid && <Cover row={row} />}
              <div className="bm-brand">
                {!audit && <Checkbox aria-label={row.brandName} checked={checked} onChange={e => setSelected(prev =>
                  e.target.checked ? [...prev, id] : prev.filter(n => n !== id))} />}
                <Identity row={row} onOpen={busy ? undefined : () => open(row)} />
              </div>
              <div className="bm-initial"><small>{t('首字母')}</small><b>{row.firstWord || '—'}</b></div>
              {audit ? <>
                <span className="bm-state" data-status={row.status}>{row.statusText || t(statusNames[row.status ?? -1] || '未知')}</span>
                <span className="bm-remark" title={row.rejectRemark || ''}>{row.rejectRemark || '—'}</span>
              </> : <>
                <span className="bm-order"><small>{t('排序')}</small>{row.sortOrder ?? '—'}</span>
                {grid ? <button type="button" className="bm-star" disabled={busy} aria-pressed={Number(row.brandIsHot) === 1}
                  title={t(Number(row.brandIsHot) === 1 ? '取消热门' : '设为热门')} aria-label={row.brandName + t('热门品牌')}
                  onClick={() => toggle(row, 'brandIsHot', Number(row.brandIsHot) !== 1)}>
                  {Number(row.brandIsHot) === 1 ? <IconStar /> : <IconStarStroked />}</button> : flag('brandIsHot', '热门品牌')}
                {flag('isShow', '前台显示')}
              </>}
              <div className="bm-actions">
                <Button theme="borderless" size="small" disabled={busy} icon={audit ? undefined : <IconEditStroked />}
                  onClick={() => open(row)}>{t(audit ? '审核' : '编辑')}</Button>
                <Button theme="borderless" type="tertiary" size="small" disabled={busy} icon={<IconDeleteStroked />}
                  title={t('删除')} aria-label={t('删除') + row.brandName} onClick={() => remove(row)} />
              </div>
            </article>;
          })}
        </>}
    </div>
    {total > 0 && <Pagination currentPage={page} total={total} pageSize={size} showSizeChanger pageSizeOpts={[12, 24, 48, 96]}
      onChange={(p, s) => change({ page: s !== size ? 1 : p, size: s })} />}
    <SideSheet className="bm-sheet" width="min(460px, 100vw)" visible={!!editor}
      title={t(audit ? '品牌审核' : editor?.brandId ? '编辑品牌' : '添加品牌')} onCancel={close}
      maskStyle={{ backgroundColor: 'rgba(20,33,58,.23)' }} closeOnEsc={!saving}
      footer={<div className="bm-footer">
        {dirty && <small>{t('有未保存的更改')}</small>}
        <Button onClick={close} disabled={saving}>{t('取消')}</Button>
        <Button theme="solid" loading={saving} disabled={detailLoading} onClick={submit}>{t(audit ? '提交审核' : '保存')}</Button>
      </div>}>
      {detailLoading ? <div className="bm-empty"><Spin /></div> : editor && (audit ?
        <div className="bm-form">
          <Identity row={editor} />
          {editor.brandDesc && <p>{editor.brandDesc}</p>}
          {editor.rejectRemark && <p>{t('审核备注')} · {editor.rejectRemark}</p>}
          <div className="bm-decisions">{[1, 2].map(n => <button type="button" key={n} aria-pressed={decision === n}
            onClick={() => { setDirty(true); setDecision(n); }}>{decision === n && <IconTick />}{t(n === 1 ? '审核通过' : '审核拒绝')}</button>)}</div>
          {decision === 2 && <TextArea placeholder={t('请输入拒绝原因')} value={reason} onChange={value => { setDirty(true); setReason(value); }} rows={3} />}
        </div> :
        <div className="bm-form">
          <div className="bm-sample" data-theme={editor.brandId % 7}>
            <Cover row={editor} />
            <Identity row={{ ...editor, brandName: editor.brandName || t('品牌名称') }} />
            <span>{t(editor.isShow ? '前台显示' : '已隐藏')}</span>
          </div>
          <label>{t('品牌名称')} *<Input maxLength={30} showClear placeholder={t('请输入品牌名称')} value={editor.brandName}
            onChange={brandName => patchDraft({ brandName })} /></label>
          <div className="bm-upload"><ImageUploader single value={editor.brandLogo ? [editor.brandLogo] : []}
            onChange={urls => patchDraft({ brandLogo: urls[0] || '' })} max={1} />
            <div>{t('品牌标志')}<small>{t('建议上传 2:1 图片，宽 200px，高 100px')}</small></div></div>
          <label>{t('品牌描述')}<TextArea rows={3} value={editor.brandDesc || ''} placeholder={t('填写品牌简介')}
            onChange={brandDesc => patchDraft({ brandDesc })} /></label>
          <div className="bm-pair"><label>{t('首字母')}<Input maxLength={1} placeholder={t('不填则自动生成')} value={editor.firstWord || ''}
            onChange={v => patchDraft({ firstWord: v.toUpperCase() })} /></label>
            <label>{t('排序')}<InputNumber precision={0} value={editor.sortOrder ?? 50} onChange={v => patchDraft({ sortOrder: Number(v) })} /></label></div>
          <div className="bm-pair">{(['brandIsHot', 'isShow'] as const).map(field => <div key={field}>
            {t(field === 'isShow' ? '前台显示' : '热门品牌')}<Switch checked={!!Number(editor[field])}
              onChange={value => patchDraft({ [field]: Number(value) })} /></div>)}</div>
        </div>)}
    </SideSheet>
  </section>;
}
