import { useEffect, useMemo, useState } from 'react';
import {
  Button,
  Dropdown,
  Modal,
  Select,
  Space,
  Switch,
  Checkbox,
  Input,
  Popconfirm,
  Toast,
  Typography,
} from '@douyinfe/semi-ui';
import { IconPlus, IconRefresh, IconSearch } from '@douyinfe/semi-icons';
import { ChevronRight, ChevronsDownUp, ChevronsUpDown, Ellipsis, FileText, Folder, FolderOpen, ImagePlus, Layers3, PanelLeft, X } from 'lucide-react';
import { apiGet, apiPost, isDemo } from '../api';
import { useI18n } from '../i18n';
import FormDrawer from '../framework/FormDrawer';
import ImageUploader from '../components/ImageUploader';
import GalleryPickerModal from '../components/GalleryPickerModal';
import type { CategoryRow } from '../types';
import { confirmDelete } from '../framework/confirm';

import { SelectionBar } from '../framework/ListControls';
import LoadingSkeleton from '../framework/LoadingSkeleton';
import EmptyState from '../framework/EmptyState';
import './categories.css';

const { Text } = Typography;

function buildTree(list: CategoryRow[]): CategoryRow[] {
  const map = new Map<number, CategoryRow>();
  list.forEach((item) => map.set(item.categoryId, { ...item, children: [] }));
  const roots: CategoryRow[] = [];
  map.forEach((item) => {
    const parent = item.parentId ? map.get(item.parentId) : undefined;
    if (parent) parent.children!.push(item);
    else roots.push(item);
  });
  const sort = (items: CategoryRow[]) => {
    items.sort((a, b) => (a.sortOrder ?? 50) - (b.sortOrder ?? 50) || a.categoryId - b.categoryId);
    items.forEach((item) => sort(item.children || []));
  };
  sort(roots);
  return roots;
}

type CategoryEntry = { row: CategoryRow; ancestors: CategoryRow[] };

function indexTree(tree: CategoryRow[]) {
  const entries: CategoryEntry[] = [];
  const visit = (nodes: CategoryRow[], ancestors: CategoryRow[]) => {
    for (const row of nodes) {
      entries.push({ row, ancestors });
      if (row.children?.length) visit(row.children, [...ancestors, row]);
    }
  };
  visit(tree, []);
  return entries;
}

function CategorySwitch({
  row,
  field,
  value,
  onChange,
}: {
  row: CategoryRow;
  field: 'isShow' | 'isHot';
  value?: number;
  onChange: (id: number, field: 'isShow' | 'isHot', value: number) => void;
}) {
  const { t } = useI18n();
  const [pending, setPending] = useState(false);

  const toggle = async (next: boolean) => {
    if (isDemo()) {
      Toast.warning({ content: t('演示模式不支持操作') });
      return;
    }
    setPending(true);
    try {
      await apiPost('/product/category/updateField', {
        id: row.categoryId,
        // 后端 updateField 白名单是数据库列名（is_hot/is_show），前端字段名是驼峰，需映射
        field: field === 'isHot' ? 'is_hot' : 'is_show',
        val: next ? 1 : 0,
      });
      onChange(row.categoryId, field, next ? 1 : 0);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('更新失败') });
    } finally {
      setPending(false);
    }
  };

  return <Switch aria-label={row.categoryName + ' · ' + t(field === 'isHot' ? '热门' : '显示')}
    loading={pending} disabled={pending} checked={value === 1} onChange={toggle} size="small" />;
}

function CategoryPicCell({
  row,
  value,
  onChange,
}: {
  row: CategoryRow;
  value?: string;
  onChange: () => void;
}) {
  const { t } = useI18n();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const savePic = async (url: string) => {
    if (isDemo()) {
      Toast.warning({ content: t('演示模式不支持操作') });
      return;
    }
    setSaving(true);
    try {
      await apiPost('/product/category/updateField', {
        id: row.categoryId,
        field: 'category_pic',
        val: url,
      });
      Toast.success({ content: url ? t('分类图片已更新') : t('分类图片已删除') });
      setPickerOpen(false);
      onChange();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('更新失败') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="cat-picture">
      <button type="button" className="cat-photo" disabled={saving}
        title={t(value ? '更换图片' : '选择图片')}
        aria-label={row.categoryName + ' · ' + t(value ? '更换图片' : '选择图片')}
        onClick={() => setPickerOpen(true)}>
        {value ? <img src={value} loading="lazy" alt="" /> : <ImagePlus size={17} />}
      </button>
      {value && <Popconfirm title={t('删除图片')} content={row.categoryName} onConfirm={() => savePic('')}>
        <button type="button" className="cat-remove" aria-label={t('删除图片')} disabled={saving}><X size={12} /></button>
      </Popconfirm>}
      {pickerOpen && <GalleryPickerModal visible multiple={false} limit={1}
        onCancel={() => setPickerOpen(false)} onConfirm={urls => { if (urls[0]) void savePic(urls[0]); }} />}
    </div>
  );
}

export default function Categories() {
  const { t } = useI18n();
  const [tree, setTree] = useState<CategoryRow[]>([]);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [scopeId, setScopeId] = useState(0);
  const [navOpen, setNavOpen] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<number[]>([]);
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState('all');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!isDemo());
  const [reloadKey, setReloadKey] = useState(0);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'create' | 'edit'>('create');
  const [drawerValues, setDrawerValues] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);
  const [moveRow, setMoveRow] = useState<CategoryRow | null>(null);
  const [targetCategoryId, setTargetCategoryId] = useState<number | undefined>(undefined);

  useEffect(() => {
    if (isDemo()) return;
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const all = new Map<number, CategoryRow>();
        for (let page = 1; active; page++) {
          const result = await apiGet<{ records?: CategoryRow[]; list?: CategoryRow[]; total: number }>(
            '/product/category/list', { page, pageSize: 100 },
          );
          if (!active) return;
          const before = all.size;
          for (const row of result.records ?? result.list ?? []) all.set(row.categoryId, row);
          if (all.size >= (result.total || 0)) break;
          if (before === all.size) throw new Error(t('分类加载失败'));
        }
        setTree(buildTree([...all.values()]));
        setScopeId(id => all.has(id) ? id : 0);
        setSelectedKeys(keys => keys.filter(id => all.has(id)));
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : t('分类加载失败'));
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [reloadKey]);

  const entries = useMemo(() => indexTree(tree), [tree]);
  const branches = useMemo(() => entries.filter(({ row }) => row.children?.length).map(({ row }) => row.categoryId), [entries]);
  const allOpen = branches.length > 0 && branches.every(id => expanded.has(id));
  const scope = useMemo(() => entries.find(({ row }) => row.categoryId === scopeId), [entries, scopeId]);
  const navRows = entries.filter(({ ancestors }) => ancestors.every(parent => expanded.has(parent.categoryId)));
  const query = keyword.trim().toLowerCase();
  const filtered = !!query || status !== 'all';
  const matches = useMemo(() => entries.filter(({ row }) =>
    !query || [row.categoryName, row.shortName, row.categoryId].some(v => String(v ?? '').toLowerCase().includes(query))
  ), [entries, query]);
  const statuses = [
    { value: 'all', label: t('全部分类'), test: (_: CategoryRow) => true },
    { value: 'visible', label: t('已显示'), test: (r: CategoryRow) => r.isShow === 1 },
    { value: 'hidden', label: t('已隐藏'), test: (r: CategoryRow) => r.isShow !== 1 },
    { value: 'hot', label: t('热门'), test: (r: CategoryRow) => r.isHot === 1 },
  ];
  const activeStatus = statuses.find(option => option.value === status)!;
  const rows = filtered ? matches.filter(({ row }) => activeStatus.test(row))
    : entries.filter(({ ancestors }) => (ancestors[ancestors.length - 1]?.categoryId ?? 0) === scopeId);
  const visibleIds = new Set(rows.map(({ row }) => row.categoryId));
  const selected = new Set(selectedKeys.filter(id => visibleIds.has(id)));
  const reset = () => { setKeyword(''); setStatus('all'); setSelectedKeys([]); };
  const navigate = (id: number) => {
    reset();
    setScopeId(id);
    setNavOpen(false);
    const entry = entries.find(({ row }) => row.categoryId === id);
    if (entry) setExpanded(current => new Set([...current, ...entry.ancestors.map(row => row.categoryId), id]));
  };
  const toggle = (id: number) => {
    setExpanded(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const categoryOptions = (excludeId?: number, excludeChildren = false) =>
    [{ label: t('顶级分类'), value: 0 }].concat(
      entries
        .filter(({ row, ancestors }) => row.categoryId !== excludeId &&
          (!excludeChildren || !ancestors.some(parent => parent.categoryId === excludeId)))
        .map(({ row: item, ancestors }) => ({
          label: `${'　'.repeat(ancestors.length)}${item.categoryName}`,
          value: item.categoryId,
        })),
    );

  const refresh = () => setReloadKey((key) => key + 1);

  const updateFlag = (id: number, field: 'isShow' | 'isHot', value: number) => {
    setTree(current => {
      const update = (nodes: CategoryRow[]): CategoryRow[] => nodes.map(row => {
        if (row.categoryId === id) return { ...row, [field]: value };
        return row.children?.length ? { ...row, children: update(row.children) } : row;
      });
      return update(current);
    });
    const changesFilter = status === 'hot' ? field === 'isHot' : status !== 'all' && field === 'isShow';
    if (changesFilter) setSelectedKeys(keys => keys.filter(key => key !== id));
  };

  const openCreate = (parentId = 0) => {
    setDrawerMode('create');
    setDrawerValues({ parentId, isShow: 1, isHot: 0, sortOrder: 50 });
    setDrawerVisible(true);
  };

  const openEdit = (record: CategoryRow) => {
    setDrawerMode('edit');
    setDrawerValues({ ...record, children: undefined });
    setDrawerVisible(true);
  };

  const save = async (payload: Record<string, any>) => {
    setSaving(true);
    try {
      await apiPost(
        drawerMode === 'create' ? '/product/category/create' : '/product/category/update',
        {
          ...payload,
          categoryId: drawerMode === 'create' ? undefined : drawerValues.categoryId,
          parentId: Number(payload.parentId ?? 0),
          sortOrder: Number(payload.sortOrder ?? 50),
          isShow: payload.isShow ? 1 : 0,
          isHot: payload.isHot ? 1 : 0,
        },
      );
      Toast.success({ content: drawerMode === 'create' ? t('分类已创建') : t('分类已更新') });
      if (drawerMode === 'create') navigate(Number(payload.parentId || 0));
      setDrawerVisible(false);
      refresh();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存分类失败') });
      throw error;
    } finally {
      setSaving(false);
    }
  };

  const removeCategory = (record: CategoryRow) => {
    confirmDelete({
      title: t('删除商品分类'),
      content: t('确定删除分类「{name}」？有子分类或商品时可能无法删除。', {
        name: record.categoryName,
      }),
      onOk: async () => {
        try {
          await apiPost('/product/category/del', { id: record.categoryId });
          Toast.success({ content: t('删除成功') });
          refresh();
        } catch (error) {
          Toast.error({ content: error instanceof Error ? error.message : t('删除失败') });
        }
      },
    });
  };

  const moveCategory = async () => {
    // 目标可选「顶级分类」(0=商品改为无分类，后端 moveCat 接受 targetCatId=0)，
    // 故只拦未选择（undefined），不能用 !targetCategoryId 把 0 一并拦掉。
    if (!moveRow || targetCategoryId === undefined) {
      Toast.warning({ content: t('请选择目标分类') });
      return;
    }
    try {
      await apiPost('/product/category/moveCat', {
        id: moveRow.categoryId,
        targetCatId: targetCategoryId,
      });
      Toast.success({ content: t('商品转移成功') });
      setMoveRow(null);
      setTargetCategoryId(undefined);
      refresh();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('商品转移失败') });
    }
  };

  const batchDelete = () => {
    if (!selected.size) return;
    confirmDelete({
      title: t('批量删除商品分类'),
      content: t('确定删除选中的 {count} 个分类？', { count: selected.size }),
      onOk: async () => {
        try {
          await apiPost('/product/category/batch', {
            ids: [...selected],
            type: 'del',
          });
          Toast.success({ content: t('批量删除成功') });
          setSelectedKeys([]);
          refresh();
        } catch (error) {
          Toast.error({ content: error instanceof Error ? error.message : t('批量删除失败') });
        }
      },
    });
  };

  return (
    <>
      <div className="cat-manager">
        <div className="cat-workspace">
          <nav className="cat-nav" aria-label={t('分类目录')} data-open={navOpen}>
            <header>
              <strong>{t('分类目录')}</strong>
              <button type="button" title={t(allOpen ? '全部收起' : '全部展开')}
                aria-label={t(allOpen ? '全部收起' : '全部展开')} disabled={!branches.length}
                onClick={() => setExpanded(new Set(allOpen ? [] : branches))}>
                {allOpen ? <ChevronsDownUp size={16} /> : <ChevronsUpDown size={16} />}
              </button>
              <button className="cat-nav-close" type="button" aria-label={t('关闭')} onClick={() => setNavOpen(false)}><X size={16} /></button>
            </header>
            <div className="cat-nav-items">
              <button type="button" className="cat-root" aria-current={!scope && !filtered ? 'page' : undefined}
                onClick={() => navigate(0)}><Layers3 size={16} />{t('顶级分类')}<small>{tree.length}</small></button>
              {navRows.map(({ row, ancestors }) => {
                const id = row.categoryId;
                const open = expanded.has(id);
                const count = row.children?.length ?? 0;
                return <div key={id} className="cat-node" data-active={id === scopeId && !filtered}
                  style={{ paddingInlineStart: 4 + Math.min(ancestors.length, 6) * 16 }}>
                  {count > 0 ? <button type="button" className="cat-caret" aria-expanded={open}
                    aria-label={t(open ? '收起' : '展开') + row.categoryName} onClick={() => toggle(id)}>
                    <ChevronRight size={15} />
                  </button> : <span className="cat-dot" />}
                  <button type="button" className="cat-node-name" aria-current={id === scopeId && !filtered ? 'page' : undefined}
                    title={count ? row.categoryName : t('编辑') + ' · ' + row.categoryName}
                    onClick={() => count ? navigate(id) : openEdit(row)}>
                    {!count ? <FileText size={15} /> : open ? <FolderOpen size={16} /> : <Folder size={16} />}
                    <span>{row.categoryName}</span>{count > 0 && <small>{count}</small>}
                  </button>
                </div>;
              })}
            </div>
          </nav>
          <section className="cat-main">
            <div className="cat-toolbar">
              <button type="button" className="cat-nav-trigger" aria-label={t('分类目录')} aria-expanded={navOpen}
                onClick={() => setNavOpen(!navOpen)}><PanelLeft size={18} /></button>
              <div className="cat-breadcrumb">
                {filtered ? <strong>{t('筛选结果')}</strong> : <>
                  {scope && <button type="button" onClick={() => navigate(0)}>{t('顶级分类')}</button>}
                  {scope && scope.ancestors.map(parent => <span key={parent.categoryId}>
                    <ChevronRight size={14} /><button type="button" title={parent.categoryName}
                      onClick={() => navigate(parent.categoryId)}>{parent.categoryName}</button>
                  </span>)}
                  {scope && <ChevronRight size={14} />}
                  <strong title={scope?.row.categoryName}>{scope?.row.categoryName ?? t('顶级分类')}</strong>
                </>}
                <small aria-live="polite">{rows.length}</small>
              </div>
              <div className="cat-tools">
                <Input className="cat-search" prefix={<IconSearch />} showClear
                  placeholder={t('搜索全部分类')} aria-label={t('搜索分类')} title={t('搜索分类名称、短名或 ID')}
                  value={keyword} onChange={value => { setKeyword(value); setSelectedKeys([]); }} />
                <Select className="cat-status" aria-label={t('分类状态')} value={status}
                  optionList={statuses.map(({ value, label }) => ({ value, label: value === 'all' ? t('全部状态') : label }))}
                  onChange={value => { setStatus(String(value)); setSelectedKeys([]); }} />
                {filtered ? <Button icon={<X size={16} />} title={t('清空筛选')} aria-label={t('清空筛选')}
                  theme="borderless" type="tertiary" onClick={reset} /> :
                  <Button icon={<IconRefresh />} aria-label={t('刷新')} title={t('刷新')}
                    type="tertiary" theme="borderless" loading={loading} onClick={refresh} />}
              </div>
              <Button className="cat-add" theme="solid" icon={<IconPlus />} onClick={() => openCreate(filtered ? 0 : scopeId)}>
                {t(scope && !filtered ? '添加子分类' : '添加分类')}
              </Button>
            </div>
            <SelectionBar count={selected.size} onClear={() => setSelectedKeys([])}>
              <Button type="danger" size="small" onClick={batchDelete}>{t('批量删除')}</Button>
            </SelectionBar>
            {loading && !entries.length ? <LoadingSkeleton rows={7} /> : error ?
              <EmptyState variant="error" description={error} onAction={refresh} /> :
              !rows.length ? filtered ? <EmptyState variant="filtered" onAction={reset} /> :
                <EmptyState title={t('暂无分类')} actionLabel={t(scope ? '添加子分类' : '添加分类')} onAction={() => openCreate(scopeId)} /> :
              <table className="cat-tree" aria-label={t('商品类目')} aria-busy={loading}>
                <thead><tr>
                  <th><Checkbox aria-label={t('全选当前列表')} checked={selected.size === rows.length}
                    indeterminate={selected.size > 0 && selected.size < rows.length}
                    onChange={e => setSelectedKeys(e.target.checked ? [...visibleIds] : [])} /></th>
                  <th>{t('分类名称')}</th><th>{t('分类图片')}</th><th>{t('单位')}</th><th>{t('排序')}</th>
                  <th>{t('热门')}</th><th>{t('显示')}</th><th>{t('操作')}</th>
                </tr></thead>
                <tbody>{rows.map(({ row, ancestors }) => {
                  const { categoryId: id, categoryName, children = [] } = row;
                  const path = ancestors.map(parent => parent.categoryName).join(' / ');
                  return <tr key={id} data-selected={selected.has(id)}>
                    <td><Checkbox aria-label={categoryName} checked={selected.has(id)} onChange={e => {
                      const next = new Set(selected);
                      if (e.target.checked) next.add(id);
                      else next.delete(id);
                      setSelectedKeys([...next]);
                    }} /></td>
                    <td>
                      <div className="cat-copy">
                        <button type="button" className="cat-name" title={categoryName + ' · ID ' + id}
                          onClick={() => children.length ? navigate(id) : openEdit(row)}>
                          <span>{categoryName}</span>{!!children.length && <ChevronRight size={14} />}
                        </button>
                        {filtered && <small title={path}>{path || t('顶级分类')} · ID {id}</small>}
                      </div>
                    </td>
                    <td><CategoryPicCell row={row} value={row.categoryPic} onChange={refresh} /></td>
                    <td data-label={t('单位')}>{row.measureUnit || '—'}</td>
                    <td data-label={t('排序')}>{row.sortOrder ?? 50}</td>
                    <td data-label={t('热门')}><CategorySwitch row={row} field="isHot" value={row.isHot} onChange={updateFlag} /></td>
                    <td data-label={t('显示')}><CategorySwitch row={row} field="isShow" value={row.isShow} onChange={updateFlag} /></td>
                    <td><div className="cat-actions">
                      <Button theme="borderless" size="small" onClick={() => openEdit(row)}>{t('编辑')}</Button>
                      <Button theme="borderless" size="small" onClick={() => openCreate(id)}>{t('添加子分类')}</Button>
                      <Dropdown trigger="click" position="bottomRight" menu={[
                        { node: 'item', name: t('商品转移'), onClick: () => { setMoveRow(row); setTargetCategoryId(undefined); } },
                        { node: 'item', name: t('删除'), type: 'danger', onClick: () => removeCategory(row) },
                      ]}>
                        <Button type="tertiary" theme="borderless" size="small" icon={<Ellipsis size={17} />}
                          aria-label={categoryName + ' · ' + t('更多')} title={t('更多')} />
                      </Dropdown>
                    </div></td>
                  </tr>;
                })}</tbody>
              </table>}
          </section>
        </div>
      </div>

      <FormDrawer
        visible={drawerVisible}
        mode={drawerMode}
        initialValues={drawerValues}
        saving={saving}
        onCancel={() => setDrawerVisible(false)}
        onSubmit={save}
        config={{
          title: '商品分类',
          addText: '添加分类',
          width: 600,
          labelWidth: 'auto',
          inputWidth: 420,
          createApi: '/product/category/create',
          updateApi: '/product/category/update',
          idField: 'categoryId',
          sections: [
            {
              key: 'basic',
              title: '分类信息',
              fields: [
                {
                  field: 'categoryName',
                  label: t('分类名称'),
                  required: true,
                  placeholder: t('请输入分类名称'),
                },
                { field: 'shortName', label: t('分类短名') },
                {
                  field: 'parentId',
                  label: t('上级分类'),
                  type: 'select',
                  options: categoryOptions(drawerValues.categoryId, true),
                },
                {
                  field: 'categoryPic',
                  label: t('分类图片'),
                  type: 'custom',
                  render: ({ formApi, values }) => (
                    <div>
                      <ImageUploader
                        value={values.categoryPic ? [values.categoryPic] : []}
                        onChange={(urls) => formApi?.setValue('categoryPic', urls[0] || '')}
                        max={1}
                      />
                      <Text type="tertiary" size="small" style={{ display: 'block', marginTop: 6 }}>
                        {t('建议上传 2:1 图片，宽 200px，高 100px')}
                      </Text>
                    </div>
                  ),
                },
                { field: 'measureUnit', label: t('数量单位'), placeholder: t('如：件') },
                { field: 'categoryDesc', label: t('分类描述'), type: 'textarea' },
                {
                  field: 'sortOrder',
                  label: t('排序'),
                  type: 'number',
                  initValue: 50,
                },
                {
                  field: 'isHot',
                  label: t('是否热门'),
                  type: 'switch',
                  initValue: 0,
                  checkedText: t('热门'),
                  uncheckedText: t('不热门'),
                },
                {
                  field: 'isShow',
                  label: t('是否显示'),
                  type: 'switch',
                  initValue: 1,
                  checkedText: t('显示'),
                  uncheckedText: t('隐藏'),
                },
              ],
            },
            {
              key: 'seo',
              title: '搜索优化',
              fields: [
                { field: 'seoTitle', label: t('SEO标题'), placeholder: t('留空时使用分类名称') },
                {
                  field: 'seoDescription',
                  label: t('SEO描述'),
                  type: 'textarea',
                  placeholder: t('留空时使用分类描述（最多 400 个字符）'),
                },
                {
                  field: 'seoIdentification',
                  label: t('SEO标识'),
                  placeholder: t('小写字母、数字与中划线，留空清除'),
                },
                { field: 'keywords', label: t('关键字') },
              ],
            },
          ],
          toPayload: (values) => ({
            ...values,
            parentId: Number(values.parentId ?? 0),
            sortOrder: Number(values.sortOrder ?? 50),
            isHot: values.isHot ? 1 : 0,
            isShow: values.isShow ? 1 : 0,
          }),
        }}
      />

      <Modal
        title={t('商品转移')}
        visible={Boolean(moveRow)}
        onCancel={() => setMoveRow(null)}
        width={520}
        footer={
          <Space>
            <Button onClick={() => setMoveRow(null)}>{t('取消')}</Button>
            <Button theme="solid" type="primary" onClick={moveCategory}>
              {t('确认转移')}
            </Button>
          </Space>
        }
      >
        <div style={{ marginBottom: 12 }}>
          <strong>{moveRow?.categoryName}</strong>
          <div><Text type="tertiary">{t('将当前分类下的商品转移到目标分类：')}</Text></div>
        </div>
        <Select
          filter
          value={targetCategoryId}
          onChange={(value) => setTargetCategoryId(Number(value))}
          optionList={categoryOptions(moveRow?.categoryId)}
          placeholder={t('请选择目标分类')}
          style={{ width: '100%' }}
        />
      </Modal>
    </>
  );
}
