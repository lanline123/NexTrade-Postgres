import { useEffect, useState } from 'react';
import { Button, Checkbox, Input, InputNumber, Select, SideSheet, Switch, TextArea, Toast } from '@douyinfe/semi-ui';
import { BadgeCheck, Clock3, Globe2, Headset, Pencil, Plus, RefreshCw, RotateCcw, Search, Trash2, Truck } from 'lucide-react';
import { apiGet, apiPost, isDemo } from '../api';
import { useI18n } from '../i18n';
import type { ProductServiceRow as Service } from '../types';
import ImageUploader from '../components/ImageUploader';
import EmptyState from '../framework/EmptyState';
import LoadingSkeleton from '../framework/LoadingSkeleton';
import { ListPager, SelectionBar } from '../framework/ListControls';
import { confirmAction, confirmDelete } from '../framework/confirm';
import './product-services.css';

const api = '/product/productServices/';
const blank = { productServiceName: '', productServiceDesc: '', icoImg: '', sortOrder: 50, defaultOn: 0 };
type Draft = typeof blank;

function ServiceIcon({ name, src }: { name: string; src?: string }) {
  const [broken, setBroken] = useState('');
  const Icon = /全球|海外/.test(name) ? Globe2 : /退|换/.test(name) ? RotateCcw :
    /售后|客服/.test(name) ? Headset : /准时|时效/.test(name) ? Clock3 : /配送|发货|包邮/.test(name) ? Truck : BadgeCheck;
  return <span className="psvc-icon" data-image={!!src && broken !== src}>
    {src && broken !== src ? <img src={src} alt="" onError={() => setBroken(src)}/> : <Icon size={24} strokeWidth={1.7}/>}
  </span>;
}

function ServiceEditor({ id, close, saved }: { id: number; close: () => void; saved: () => void }) {
  const { t } = useI18n();
  const [initial, setInitial] = useState(blank);
  const [draft, setDraft] = useState(blank);
  const [loading, setLoading] = useState(!!id);
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const dirty = Object.keys(blank).some(key => draft[key as keyof Draft] !== initial[key as keyof Draft]);
  const patch = (fields: Partial<Draft>) => setDraft(prev => ({ ...prev, ...fields }));
  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    setError('');
    apiGet<Service>(api + 'detail', { id }).then(row => {
      if (!active) return;
      const data = { productServiceName: row.productServiceName, productServiceDesc: row.productServiceDesc ?? '',
        icoImg: row.icoImg ?? '', defaultOn: row.defaultOn ?? 0, sortOrder: row.sortOrder ?? 50 };
      setInitial(data);
      setDraft(data);
    }).catch(e => { if (active) setError(e.message || t('加载失败')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, attempt, t]);

  function cancel() {
    if (saving) return;
    if (!dirty) return close();
    confirmAction({ title: t('放弃未保存的修改？'), okText: t('放弃修改'), cancelText: t('继续编辑'), onOk: close });
  }
  async function save() {
    if (isDemo()) return Toast.warning(t('演示模式不支持操作'));
    const productServiceName = draft.productServiceName.trim();
    if (!productServiceName) { setInvalid(true); return; }
    setSaving(true);
    try {
      await apiPost(api + (id ? 'update' : 'create'), { ...draft, productServiceName, ...(id ? { productServiceId: id } : {}) });
      Toast.success(t(id ? '更新成功' : '创建成功'));
      saved();
    } catch (e) { Toast.error(e instanceof Error ? e.message : t('保存失败')); }
    finally { setSaving(false); }
  }
  return <SideSheet visible width="min(560px, 100vw)" title={t(id ? '编辑商品服务' : '添加商品服务')}
    onCancel={cancel} closable={!saving} closeOnEsc={!saving} maskClosable={!saving}
    footer={<div className="psvc-foot">
      <small>{dirty && t('有未保存的修改')}</small>
      <Button type="tertiary" disabled={saving} onClick={cancel}>{t('取消')}</Button>
      <Button theme="solid" loading={saving} disabled={loading || !!error || (!!id && !dirty)} onClick={save}>{t('保存')}</Button>
    </div>}>
    {loading ? <LoadingSkeleton rows={4}/> : error ? <EmptyState variant="error" description={error} onAction={() => retry(n => n + 1)}/> :
      <div className="psvc-editor">
        <div className="psvc-preview">
          <small>{t('服务预览')}</small>
          <div className="psvc-line">
            <ServiceIcon name={draft.productServiceName} src={draft.icoImg}/>
            <div><strong>{draft.productServiceName.trim() || t('服务名称')}</strong>
              <p>{draft.productServiceDesc || t('服务简介')}</p></div>
          </div>
        </div>
        <div><label htmlFor="psvc-name">{t('服务名称')} *</label>
          <Input id="psvc-name" maxLength={100} showClear placeholder={t('请输入服务名称')} value={draft.productServiceName}
            validateStatus={invalid ? 'error' : 'default'} onChange={productServiceName => { patch({ productServiceName }); setInvalid(false); }}/>
          {invalid && <span role="alert">{t('请输入服务名称')}</span>}
        </div>
        <div><label htmlFor="psvc-desc">{t('服务简介')}</label>
          <TextArea id="psvc-desc" rows={3} value={draft.productServiceDesc} placeholder={t('简要说明服务内容和适用条件')}
            onChange={productServiceDesc => patch({ productServiceDesc })}/>
        </div>
        <div><label>{t('服务图标')}</label>
          <ImageUploader single max={1} value={draft.icoImg ? [draft.icoImg] : []} onChange={urls => patch({ icoImg: urls[0] || '' })}/>
          <small>{t('建议上传 2:1 图片，宽 200px，高 100px')}</small>
        </div>
        <div className="psvc-setting"><span>{t('排序')}</span>
          <InputNumber aria-label={t('排序')} precision={0} value={draft.sortOrder} onChange={v => patch({ sortOrder: Number(v) || 0 })}/>
        </div>
        <div className="psvc-setting"><span>{t('默认显示')}</span>
          <Switch aria-label={t('默认显示')} checked={!!draft.defaultOn} onChange={v => patch({ defaultOn: Number(v) })}/>
        </div>
      </div>}
  </SideSheet>;
}

export default function ProductServices() {
  const { t } = useI18n();
  const [keyword, setKeyword] = useState('');
  const [query, setQuery] = useState({ keyword: '', page: 1, size: 10, sortField: 'productServiceId' });
  const [rows, setRows] = useState<Service[]>([]);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const [editor, setEditor] = useState<number>();
  const [pending, setPending] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  function change(fields: Partial<typeof query>) {
    setLoading(true);
    setSelected([]);
    setQuery(prev => ({ ...prev, ...fields }));
  }
  useEffect(() => {
    if (keyword.trim() === query.keyword) return;
    const timer = window.setTimeout(() => change({ keyword: keyword.trim(), page: 1 }), 300);
    return () => window.clearTimeout(timer);
  }, [keyword, query.keyword]);
  useEffect(() => {
    let active = true;
    setError('');
    apiGet<{ records: Service[]; total: number }>(api + 'list', { ...query, sortOrder: query.sortField === 'sortOrder' ? 'asc' : 'desc' })
      .then(data => {
        if (!active) return;
        const last = Math.max(1, Math.ceil(data.total / query.size));
        if (query.page > last) { change({ page: last }); return; }
        setRows(data.records || []);
        setTotal(data.total);
        setLoading(false);
      }).catch(e => {
        if (!active) return;
        setError(e.message || t('加载失败'));
        setLoading(false);
      });
    return () => { active = false; };
  }, [query, t]);

  async function toggle(id: number, checked: boolean) {
    if (isDemo()) return Toast.warning(t('演示模式不支持操作'));
    setPending(prev => [...prev, id]);
    try {
      await apiPost(api + 'updateField', { id, field: 'defaultOn', val: Number(checked) });
      setRows(prev => prev.map(row => row.productServiceId === id ? { ...row, defaultOn: Number(checked) } : row));
    } catch (e) { Toast.error(e instanceof Error ? e.message : t('更新失败')); }
    finally { setPending(prev => prev.filter(value => value !== id)); }
  }
  function remove(row?: Service) {
    if (isDemo()) return Toast.warning(t('演示模式不支持操作'));
    confirmDelete({
      title: t(row ? '删除商品服务' : '批量删除商品服务'),
      content: row ? t('确定删除「{name}」？', { name: row.productServiceName }) : t('确定删除选中的 {count} 项服务？', { count: selected.length }),
      onOk: async () => {
        try {
          if (row) await apiPost(api + 'del', { id: row.productServiceId });
          else await apiPost(api + 'batch', { ids: selected, type: 'del' });
          Toast.success(t('删除成功'));
          change({});
        } catch (e) { Toast.error(e instanceof Error ? e.message : t('删除失败')); }
      },
    });
  }
  return <div className="psvc-page">
    <section className="psvc-toolbar">
      <Input prefix={<Search size={17}/>} showClear aria-label={t('搜索服务名称')} placeholder={t('搜索服务名称')}
        value={keyword} onChange={setKeyword} onEnterPress={() => change({ keyword: keyword.trim(), page: 1 })}/>
      <Select aria-label={t('排序')} value={query.sortField} onChange={v => change({ sortField: String(v), page: 1 })}
        optionList={[{ label: t('最新添加'), value: 'productServiceId' }, { label: t('排序值从小到大'), value: 'sortOrder' }]}/>
      <Button type="tertiary" theme="borderless" aria-label={t('刷新')} title={t('刷新')} icon={<RefreshCw size={16}/>} onClick={() => change({})}/>
      <Button theme="solid" icon={<Plus size={17}/>} onClick={() => setEditor(0)}>{t('添加商品服务')}</Button>
    </section>
    {loading ? <LoadingSkeleton rows={5}/> : error ? <EmptyState variant="error" description={error} onAction={() => change({})}/>
      : !rows.length ? query.keyword ? <EmptyState variant="filtered" title={t('没有找到匹配的服务')} onAction={() => setKeyword('')}/>
        : <EmptyState title={t('暂无商品服务')} actionLabel={t('添加商品服务')} onAction={() => setEditor(0)}/>
      : <>
        <div className="psvc-meta">
          <Checkbox checked={selected.length === rows.length} indeterminate={!!selected.length && selected.length < rows.length}
            onChange={e => setSelected(e.target.checked ? rows.map(row => row.productServiceId) : [])}>{t('全选本页')}</Checkbox>
          {!selected.length && <span>{t('共 {count} 项服务', { count: total })}</span>}
          <SelectionBar count={selected.length} onClear={() => setSelected([])}>
            <Button type="danger" theme="borderless" size="small" disabled={selected.some(id => pending.includes(id))}
              icon={<Trash2 size={14}/>} onClick={() => remove()}>{t('批量删除')}</Button>
          </SelectionBar>
        </div>
        <div className="psvc-grid">{rows.map(row => {
          const { productServiceId: id, productServiceName: name } = row;
          const checked = selected.includes(id);
          const busy = pending.includes(id);
          return <article className="psvc-card" key={id} data-selected={checked}>
            <div className="psvc-line">
              <ServiceIcon name={name} src={row.icoImg}/>
              <div><strong>{name}</strong><small>{t('排序')} {row.sortOrder ?? 50}</small></div>
              <Checkbox aria-label={name} checked={checked} onChange={() => setSelected(prev => checked ? prev.filter(v => v !== id) : [...prev, id])}/>
            </div>
            <p>{row.productServiceDesc || t('暂无简介')}</p>
            <div className="psvc-actions">
              <Switch size="small" aria-label={name + ' ' + t('默认显示')} checked={!!row.defaultOn} loading={busy} disabled={busy}
                onChange={v => toggle(id, v)}/>
              <span>{t('默认显示')}</span>
              <Button theme="borderless" size="small" disabled={busy} icon={<Pencil size={14}/>} onClick={() => setEditor(id)}>{t('编辑')}</Button>
              <Button theme="borderless" size="small" type="tertiary" disabled={busy} aria-label={t('删除') + name} title={t('删除')}
                icon={<Trash2 size={15}/>} onClick={() => remove(row)}/>
            </div>
          </article>;
        })}</div>
        <ListPager page={query.page} pageSize={query.size} total={total}
          onChange={page => change({ page })} onSizeChange={size => change({ size, page: 1 })}/>
      </>}
    {editor !== undefined && <ServiceEditor id={editor} close={() => setEditor(undefined)} saved={() => {
      setEditor(undefined);
      if (!editor) { setKeyword(''); change({ page: 1, keyword: '', sortField: 'productServiceId' }); }
      else change({});
    }}/>}
  </div>;
}
