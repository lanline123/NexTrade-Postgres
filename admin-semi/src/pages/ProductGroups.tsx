import { useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, Input, Select, SideSheet, TextArea, Toast } from '@douyinfe/semi-ui';
import { CalendarDays, FolderOpen, Grid2X2, List, Package, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { apiGet, apiPost, isDemo } from '../api';
import { useI18n } from '../i18n';
import ProductPickerModal, { type ProductRow } from '../components/ProductPickerModal';
import EmptyState from '../framework/EmptyState';
import LoadingSkeleton from '../framework/LoadingSkeleton';
import { ListPager, SelectionBar } from '../framework/ListControls';
import { formatDateTimeSec, formatListAmount } from '../framework/valueFormat';
import { confirmAction, confirmDelete } from '../framework/confirm';
import './product-groups.css';

const api = '/product/productGroup/';
const blank = { productGroupName: '', productGroupSn: '', productGroupDescription: '', productIds: [] as number[] };
type Group = typeof blank & { productGroupId: number; addTime?: string | number };
const sorts = [
  ['productGroupId', 'desc', '默认排序'], ['addTime', 'desc', '最新添加'],
  ['addTime', 'asc', '最早添加'], ['productGroupName', 'asc', '名称升序'],
];
const pageLength = 8;

function useProducts(ids: number[]) {
  const [products, setProducts] = useState(new Map<number, ProductRow>());
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setFailed(false);
    const unique = [...new Set(ids)];
    // 列表只请求当前页的封面商品，按 ID 合并，保留分组内原有顺序。
    for (let i = 0; i < unique.length; i += 100) {
      const batch = unique.slice(i, i + 100);
      apiGet<{ records: ProductRow[] }>('/product/product/list', { ids: batch.join(','), page: 1, size: batch.length })
        .then(data => {
          if (!active) return;
          setProducts(prev => {
            const next = new Map(prev);
            for (const product of data.records || []) next.set(product.productId, product);
            return next;
          });
        }).catch(() => { if (active) setFailed(true); });
    }
    return () => { active = false; };
  }, [ids]);
  return { products, failed };
}

function Thumb({ product }: { product?: ProductRow }) {
  const src = product?.picThumb || product?.picUrl;
  const [broken, setBroken] = useState('');
  return <span className="pg-thumb" title={product?.productName}>
    {src && src !== broken ? <img src={src} alt="" loading="lazy" onError={() => setBroken(src)} /> : <Package size={18}/>}
  </span>;
}

function GroupEditor({ id, close, saved }: { id: number; close: () => void; saved: () => void }) {
  const { t } = useI18n();
  const [initial, setInitial] = useState(blank);
  const [draft, setDraft] = useState(blank);
  const [loading, setLoading] = useState(!!id);
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [page, setPage] = useState(1);
  const ids = draft.productIds;
  const current = Math.min(page, Math.max(1, Math.ceil(ids.length / pageLength)));
  const visible = useMemo(() => ids.slice((current - 1) * pageLength, current * pageLength), [ids, current]);
  const { products, failed } = useProducts(visible);
  const dirty = JSON.stringify(initial) !== JSON.stringify(draft);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    setError('');
    apiGet<Group>(api + 'detail', { id }).then(group => {
      if (!active) return;
      if (!Array.isArray(group?.productIds)) throw new Error(t('无法读取分组商品，请重试'));
      const value = { productGroupName: group.productGroupName || '', productGroupSn: group.productGroupSn || '',
        productGroupDescription: group.productGroupDescription || '', productIds: group.productIds };
      setInitial(value);
      setDraft(value);
    }).catch(e => { if (active) setError(e.message || t('加载失败')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, attempt, t]);

  function cancel() {
    if (saving || picker) return;
    if (!dirty) return close();
    confirmAction({ title: t('放弃未保存的修改？'), content: t('分组信息和商品选择将恢复到编辑前的状态。'),
      okText: t('放弃修改'), cancelText: t('继续编辑'), danger: true, onOk: close });
  }
  async function save() {
    if (saving || error || loading) return;
    if (!draft.productGroupName.trim()) {
      setInvalid(true);
      document.getElementById('pg-name')?.focus();
      return;
    }
    if (isDemo()) return Toast.warning(t('演示模式不支持操作'));
    setSaving(true);
    try {
      await apiPost(api + (id ? 'update' : 'create'), { ...draft, productGroupName: draft.productGroupName.trim(),
        productGroupSn: draft.productGroupSn.trim(), ...(id ? { productGroupId: id } : {}) });
      Toast.success(t(id ? '分组已保存' : '分组已添加'));
      saved();
    } catch (e) { Toast.error((e as Error).message || t('保存失败')); }
    finally { setSaving(false); }
  }
  return <SideSheet visible width="min(600px, 100vw)" title={t(id ? '编辑商品分组' : '添加分组')}
    onCancel={cancel} closeOnEsc={!picker && !saving} closable={!saving} maskClosable={!saving && !picker}
    footer={<div className="pg-footer">
      <span>{dirty && t('有未保存的修改')}</span>
      <Button type="tertiary" onClick={cancel} disabled={saving}>{t('取消')}</Button>
      <Button theme="solid" loading={saving} disabled={!!error || loading || (!!id && !dirty)} onClick={save}>{t('保存')}</Button>
    </div>}>
    {loading ? <LoadingSkeleton rows={4}/> : error ? <EmptyState variant="error" description={error} onAction={() => retry(n => n + 1)}/> :
      <div className="pg-editor">
        <div><label htmlFor="pg-name">{t('分组名称')} <em>*</em></label>
          <Input id="pg-name" autoFocus={!id} disabled={saving} placeholder={t('请输入分组名称')} maxLength={255}
            validateStatus={invalid ? 'error' : 'default'} value={draft.productGroupName}
            onChange={productGroupName => { setDraft({ ...draft, productGroupName }); setInvalid(false); }}/>
          {invalid && <small role="alert">{t('请输入分组名称')}</small>}
        </div>
        <div><label htmlFor="pg-sn">{t('分组别名')}</label>
          <Input id="pg-sn" disabled={saving} placeholder={t('选填')} maxLength={255} value={draft.productGroupSn}
            onChange={productGroupSn => setDraft({ ...draft, productGroupSn })}/></div>
        <div><label htmlFor="pg-desc">{t('分组描述')}</label>
          <TextArea id="pg-desc" disabled={saving} placeholder={t('简要说明这个分组的用途或选品标准')} maxCount={255} maxLength={255}
            rows={3} value={draft.productGroupDescription} onChange={productGroupDescription => setDraft({ ...draft, productGroupDescription })}/></div>
        <div className="pg-section">
          <div className="pg-section-title"><strong>{t('分组商品')}</strong><b>{ids.length}</b>
            <Button icon={<Plus size={15}/>} disabled={saving} onClick={() => setPicker(true)}>{t('选择商品')}</Button>
          </div>
          {failed && <p role="status">{t('部分商品信息加载失败，已保留原商品编号。')}</p>}
          {!ids.length && <button className="pg-empty" type="button" disabled={saving} onClick={() => setPicker(true)}>
            <Package size={26}/>{t('还没有商品，点击选择')}</button>}
          {visible.map((key, index) => {
            const product = products.get(key);
            return <div className="pg-product" key={key + '-' + index}><Thumb product={product}/>
              <div><strong>{product?.productName || t('商品编号 {id}', { id: key })}</strong>
                <small>#{key} {product?.productPrice != null && ' · ' + formatListAmount(product.productPrice)}</small></div>
              <Button type="tertiary" theme="borderless" aria-label={t('移出分组') + ' ' + key} title={t('移出分组')}
                disabled={saving} icon={<X size={16}/>} onClick={() => setDraft({ ...draft, productIds: ids.filter(v => v !== key) })}/>
            </div>;
          })}
          {ids.length > pageLength && <ListPager page={current} pageSize={pageLength} total={ids.length} onChange={setPage}/>}
        </div>
        {picker && <ProductPickerModal visible showShop selectedIds={ids} onCancel={() => setPicker(false)}
          onOk={productIds => { setDraft({ ...draft, productIds }); setPage(1); setPicker(false); }}/>}
      </div>}
  </SideSheet>;
}

export default function ProductGroups() {
  const { t } = useI18n();
  const [query, setQuery] = useState({ keyword: '', sort: 0, page: 1, size: 10, revision: 0 });
  const [keyword, setKeyword] = useState('');
  const [list, setList] = useState(false);
  const [rows, setRows] = useState<Group[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [editor, setEditor] = useState<number>();
  const previews = useMemo(() => rows.flatMap(row => row.productIds.slice(0, 4)), [rows]);
  const { products } = useProducts(previews);
  const change = (patch: Partial<typeof query>) => {
    setSelected([]);
    setLoading(true);
    setQuery(prev => ({ ...prev, ...patch, revision: prev.revision + 1 }));
  };
  useEffect(() => {
    let active = true;
    const { keyword, sort, page, size } = query;
    const [sortField, sortOrder] = sorts[sort];
    setError('');
    apiGet<{ records: Group[]; total: number }>(api + 'list', { keyword, sortField, sortOrder, page, size })
      .then(data => {
        if (!active) return;
        const last = Math.max(1, Math.ceil(data.total / size));
        if (page > last) { change({ page: last }); return; }
        setRows((data.records || []).map(row => ({ ...row, productIds: row.productIds || [] })));
        setTotal(data.total);
        setLoading(false);
      }).catch(e => {
        if (!active) return;
        setError(e.message || t('加载失败'));
        setLoading(false);
      });
    return () => { active = false; };
  }, [query, t]);

  const search = (value: string) => {
    setKeyword(value);
    change({ keyword: value.trim(), page: 1 });
  };
  function remove(row?: Group) {
    if (isDemo()) return Toast.warning(t('演示模式不支持操作'));
    confirmDelete({
      title: row ? t('删除分组「{name}」？', { name: row.productGroupName }) : t('删除选中的 {count} 个分组？', { count: selected.length }),
      content: t('删除分组会解除商品关联，商品仍保留在商品库中。使用这些分组的装修模块可能会受到影响。'),
      okText: t('删除'), cancelText: t('取消'),
      onOk: async () => {
        try {
          if (row) await apiPost(api + 'del', { id: row.productGroupId });
          else await apiPost(api + 'batch', { ids: selected, type: 'del' });
          Toast.success(t('删除成功'));
          change({});
        } catch (e) { Toast.error((e as Error).message || t('删除失败')); }
      },
    });
  }
  return <div className="pg-page">
    <section className="pg-toolbar">
      <div className="pg-search">
        <Input prefix={<Search size={16}/>} showClear aria-label={t('分组名称')} placeholder={t('输入分组名称')}
          value={keyword} onChange={setKeyword} onEnterPress={() => search(keyword)} onClear={() => search('')}/>
        <Button onClick={() => search(keyword)}>{t('搜索')}</Button>
      </div>
      <Select aria-label={t('排序')} value={query.sort} onChange={value => change({ sort: Number(value), page: 1 })}
        optionList={sorts.map(([, , label], value) => ({ value, label: t(label) }))}/>
      <div className="pg-view">
        {[Grid2X2, List].map((Icon, index) => {
          const label = t(index ? '列表视图' : '卡片视图');
          return <button type="button" key={index} aria-label={label} title={label} aria-pressed={list === !!index}
            onClick={() => setList(!!index)}><Icon size={16}/></button>;
        })}
      </div>
      <Button theme="borderless" type="tertiary" icon={<RefreshCw size={16}/>} aria-label={t('刷新')} title={t('刷新')}
        loading={loading} onClick={() => change({})}/>
      <Button theme="solid" icon={<Plus size={16}/>} onClick={() => setEditor(0)}>{t('添加分组')}</Button>
    </section>
    {loading ? <LoadingSkeleton rows={5}/> : error ? <EmptyState variant="error" description={error} onAction={() => change({})}/>
      : !rows.length ? query.keyword ? <EmptyState variant="filtered" title={t('没有找到匹配的分组')} onAction={() => search('')}/>
        : <EmptyState title={t('暂无商品分组')} description={t('将商品按主题或用途分组，方便在店铺装修中使用。')}
          actionLabel={t('添加分组')} onAction={() => setEditor(0)}/>
      : <>
        <div className="pg-meta">
          <Checkbox checked={selected.length === rows.length} indeterminate={!!selected.length && selected.length < rows.length}
            onChange={e => setSelected(e.target.checked ? rows.map(row => row.productGroupId) : [])}>{t('全选本页')}</Checkbox>
          {!selected.length && <span>{t('共 {count} 个分组', { count: total })}</span>}
          <SelectionBar count={selected.length} onClear={() => setSelected([])}>
            <Button size="small" type="danger" theme="borderless" icon={<Trash2 size={14}/>} onClick={() => remove()}>{t('批量删除')}</Button>
          </SelectionBar>
        </div>
        <div className="pg-groups" data-list={list}>
          {rows.map(row => {
            const { productGroupId: id, productGroupName: name, productIds: ids, addTime } = row;
            const checked = selected.includes(id);
            const date = typeof addTime === 'number' ? formatDateTimeSec(addTime) : addTime || '';
            return <article className="pg-group" key={id} data-selected={checked}>
              <Checkbox checked={checked} aria-label={t('选择分组') + ' ' + name}
                onChange={e => setSelected(old => e.target.checked ? [...old, id] : old.filter(v => v !== id))}/>
              <button type="button" className="pg-title" onClick={() => setEditor(id)}>
                <span className="pg-folder" data-tone={id % 4}><FolderOpen size={21}/></span>
                <span><strong title={name}>{name || t('未命名分组')}</strong>
                  <small title={row.productGroupSn || undefined}>{row.productGroupSn || '#' + id}</small></span>
              </button>
              <p title={row.productGroupDescription || undefined}>{row.productGroupDescription || t('暂无描述')}</p>
              <button className="pg-preview" type="button" onClick={() => setEditor(id)} aria-label={t('管理分组商品') + ' ' + name}>
                {ids.slice(0, 4).map((key, index) => <Thumb key={index} product={products.get(key)}/>)}
                {!ids.length && <><Plus size={16}/>{t('添加商品')}</>}
                {!!ids.length && <span>{t('{count} 件商品', { count: ids.length })}</span>}
              </button>
              <time title={date}><CalendarDays size={13}/>{date.slice(0, 10) || '—'}</time>
              <div className="pg-actions">
                <Button theme="borderless" size="small" icon={<Pencil size={14}/>} onClick={() => setEditor(id)}>{t('编辑')}</Button>
                <Button theme="borderless" type="tertiary" size="small" title={t('删除')} aria-label={t('删除') + ' ' + name}
                  icon={<Trash2 size={15}/>} onClick={() => remove(row)}/>
              </div>
            </article>;
          })}
        </div>
        <ListPager page={query.page} pageSize={query.size} total={total}
          onChange={page => change({ page })} onSizeChange={size => change({ size, page: 1 })}/>
      </>}
    {editor !== undefined && <GroupEditor id={editor} close={() => setEditor(undefined)} saved={() => {
      setEditor(undefined);
      if (!editor) { setKeyword(''); change({ page: 1, keyword: '', sort: 0 }); }
      else change({});
    }}/>}
  </div>;
}
