import LoadingSkeleton from './LoadingSkeleton';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Button,
  Card,
  DatePicker,
  Input,
  Popconfirm,
  Popover,
  Select,
  Space,
  Table,
  Toast,
} from '@douyinfe/semi-ui';
import { IconFilter, IconPlus, IconRefresh, IconSearch } from '@douyinfe/semi-icons';
import { apiGet, apiPost, isDemo } from '../api';
import { useI18n } from '../i18n';
import type { FilterConfig, ListPageProps } from './types';
import EmptyState from './EmptyState';
import { actionColumnPosition, FilterChip, ListPager, SelectionBar } from './ListControls';
import FormDrawer from './FormDrawer';
import TagFilter from './TagFilter';

function renderFilter(
  filter: FilterConfig,
  value: any,
  onChange: (value: any) => void,
  onSubmit: () => void,
  t: (key: string, params?: Record<string, string | number>) => string,
) {
  const style = { width: filter.width || 180, maxWidth: '100%' };
  const rawPlaceholder = filter.placeholder || filter.label;
  const translatePlaceholder = (): string => {
    const direct = t(rawPlaceholder);
    if (direct !== rawPlaceholder) return direct;
    const patterns: Array<[string, string]> = [
      ['请输入', '请输入{label}'],
      ['输入', '输入{label}'],
      ['请选择', '请选择{label}'],
      ['搜索', '搜索{label}'],
    ];
    for (const [prefix, key] of patterns) {
      if (rawPlaceholder.startsWith(prefix)) {
        return t(key, { label: t(rawPlaceholder.slice(prefix.length)) });
      }
    }
    return rawPlaceholder;
  };
  const placeholder = translatePlaceholder();
  if (filter.type === 'tags') {
    return <TagFilter value={value} onChange={onChange} width={Number(filter.width) || 220} />;
  }
  if (filter.type === 'select') {
    return (
      <Select
        showClear
        aria-label={t(filter.label)}
        placeholder={placeholder}
        value={value}
        optionList={(filter.options || []).map((option) => ({ ...option, label: t(String(option.label)) }))}
        onChange={onChange}
        style={style}
      />
    );
  }
  if (filter.type === 'date') {
    // 统一输出 YYYY-MM-DD 字符串（Date 对象 String() 后后端无法解析）
    return (
      <DatePicker
        showClear
        aria-label={t(filter.label)}
        placeholder={placeholder}
        value={value}
        onChange={(_date, dateString) =>
          onChange(Array.isArray(dateString) ? dateString[0] : dateString)
        }
        style={style}
      />
    );
  }
  if (filter.type === 'number') {
    return (
      <Input
        showClear
        aria-label={t(filter.label)}
        placeholder={placeholder}
        onEnterPress={onSubmit}
        value={value ?? ''}
        onChange={(next) => onChange(next)}
        style={style}
      />
    );
  }
  return (
    <Input
      showClear
      aria-label={t(filter.label)}
      placeholder={placeholder}
      value={value ?? ''}
      onChange={(next) => onChange(next)}
      onEnterPress={onSubmit}
      style={style}
    />
  );
}

export default function ListPage<T extends Record<string, any>>({
  api,
  listMethod = 'get',
  rowKey,
  columns,
  filters = [],
  initialFilters,
  query,
  pageSize = 10,
  drawer,
  showEdit = true,
  actionWidth = 160,
  selectable = false,
  rowSelectable,
  batchActions,
  filterLayout = 'inline',
  onDataLoaded,
  onFiltersChange,
  onFilterChange,
  onSelectionChange,
  onReset,
  editRequest,
  onEditRequestHandled,
  toolbarExtra,
  cardTitle,
  onRowClick,
  rowActions,
  rowActionsPosition = 'after',
  reloadVersion,
}: ListPageProps<T>) {
  const { t } = useI18n();
  const loadedQuery = useRef('');
  const [rows, setRows] = useState<T[]>([]);
  const resolvedRowKey =
    typeof rowKey === 'function' ? '__frameworkKey' : (rowKey as string);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(!isDemo());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [filterValues, setFilterValues] = useState<Record<string, any>>(initialFilters ?? {});
  const [inputs, setInputs] = useState(filterValues);
  const [advanced, setAdvanced] = useState<Record<string, any> | null>(null);
  const pendingSearch = useRef<number>();
  useEffect(() => () => window.clearTimeout(pendingSearch.current), []);

  // 筛选状态外露（导出等页外动作按当前筛选走）
  useEffect(() => {
    onFiltersChange?.(filterValues);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterValues]);
  const [selectedKeys, setSelectedKeys] = useState<Array<string | number>>([]);
  useEffect(() => {
    onFilterChange?.(filterValues);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterValues]);
  useEffect(() => {
    onSelectionChange?.(selectedKeys);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKeys]);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'create' | 'edit'>('create');
  const [drawerInitial, setDrawerInitial] = useState<Record<string, any>>({});
  const [editingRecord, setEditingRecord] = useState<T | null>(null);
  const [saving, setSaving] = useState(false);

  const filterMap = useMemo(
    () => Object.fromEntries(filters.map((item) => [item.field, item])),
    [filters],
  );

  const tableRows = useMemo(
    () =>
      rows.map((row, index) => ({
        ...(row as Record<string, any>),
        __frameworkKey:
          typeof rowKey === 'function'
            ? (rowKey as (row: T) => string)(row)
            : String((row as Record<string, any>)[rowKey as string] ?? index),
      })),
    [rows, rowKey],
  );

  // ===== 每页条数按浏览器高度自适应（我方新增，原版为固定条数）=====
  // 口径：pageSize prop 只作首帧量测前与量测失败时的兜底；量测完成后一律按
  // 「表格可用高度 ÷ 真实行高」取条数，下限 5（用户口径）、上限 50（防超大页拖垮接口与渲染）。
  // 可用高度 = 滚动容器（.page-content）可视底边 − 表格顶 − 表头 − 分页器 − 卡片底部留白。
  const ADAPTIVE_MIN_SIZE = 5;
  const ADAPTIVE_MAX_SIZE = 50;
  const FALLBACK_ROW_HEIGHT = 48; // 单元格上下 padding 12+12 + 内容行高约 21 + 边框 1 ≈ 46~48
  const FALLBACK_HEAD_HEIGHT = 41;
  const FALLBACK_PAGINATION_HEIGHT = 56;
  const [adaptiveSize, setAdaptiveSize] = useState<number | null>(null);
  const [sizeReady, setSizeReady] = useState(false);
  const adaptiveSizeRef = useRef<number | null>(null);
  const rowsCountRef = useRef(0);
  rowsCountRef.current = tableRows.length; // 量测函数只读 ref，保证首帧注册的监听回调永远量到最新行数/行高
  const rowHeightRef = useRef(0);
  const tableWrapRef = useRef<HTMLDivElement | null>(null);
  const measureTimerRef = useRef<number | null>(null);
  const effectivePageSize = adaptiveSize ?? pageSize;

  const computeAdaptiveSize = (): number | null => {
    const wrap = tableWrapRef.current;
    if (!wrap || typeof window === 'undefined') return null;
    const wrapRect = wrap.getBoundingClientRect();
    if (wrapRect.width === 0) return null; // 隐藏态（未激活页签等）不量测，可见时由 ResizeObserver 补量
    const container = wrap.closest('.page-content') as HTMLElement | null;
    let visibleBottom: number;
    let wrapTop: number;
    if (container) {
      const containerRect = container.getBoundingClientRect();
      wrapTop = wrapRect.top - containerRect.top + container.scrollTop;
      visibleBottom = container.scrollTop + container.clientHeight - 20; // 内容区底部 padding 20
    } else {
      wrapTop = wrapRect.top + window.scrollY;
      visibleBottom = window.scrollY + window.innerHeight;
    }
    // 批量栏是勾选后的临时内容，不能触发重新分页并把用户带回第一页。
    const selection = wrap.previousElementSibling;
    if (selection?.classList.contains('list-selection')) {
      wrapTop -= selection.getBoundingClientRect().height + 12;
    }
    const headEl = wrap.querySelector('.semi-table-thead');
    const headHeight = headEl?.getBoundingClientRect().height || FALLBACK_HEAD_HEIGHT;
    const paginationEl = wrap.querySelector('.list-pager');
    const paginationHeight = paginationEl
      ? paginationEl.getBoundingClientRect().height + 16
      : FALLBACK_PAGINATION_HEIGHT;
    // 行高以真实首行为准（带图行更高，按本页实际行高算）；量不到沿用上次量测/兜底常量
    if (rowsCountRef.current > 0) {
      const firstRow = wrap.querySelector('.semi-table-tbody .semi-table-row');
      const measured = firstRow?.getBoundingClientRect().height || 0;
      if (measured >= 24 && measured <= 240) rowHeightRef.current = measured;
    }
    const rowHeight = rowHeightRef.current || FALLBACK_ROW_HEIGHT;
    const bodyHeight = visibleBottom - wrapTop - headHeight - paginationHeight - 26; // 26 = 卡片底部 padding 18 + 安全余量 8
    if (bodyHeight <= 0) return null;
    const size = Math.floor(bodyHeight / rowHeight);
    return Math.min(ADAPTIVE_MAX_SIZE, Math.max(ADAPTIVE_MIN_SIZE, size));
  };

  const applyMeasure = () => {
    const next = computeAdaptiveSize();
    setSizeReady(true);
    if (next != null && next !== adaptiveSizeRef.current) {
      adaptiveSizeRef.current = next;
      setAdaptiveSize(next);
      setPage(1); // 条数变化回到第 1 页重拉
    }
  };

  const scheduleMeasure = () => {
    if (typeof window === 'undefined') return;
    if (measureTimerRef.current != null) window.clearTimeout(measureTimerRef.current);
    measureTimerRef.current = window.setTimeout(applyMeasure, 120);
  };

  // 首帧量测赶在绘制前（layout effect 先于 fetch 的 passive effect），
  // fetch 以 sizeReady 为门：首拉即带自适应条数，不先按兜底值白拉一遍。
  useLayoutEffect(() => {
    applyMeasure();
  }, []);

  useEffect(() => {
    const onResize = () => scheduleMeasure();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // 数据渲染后按真实行高复量（带图行与普通行行高不同，首帧只能用兜底行高）
  useEffect(() => {
    scheduleMeasure();
  }, [rows]);

  useEffect(() => {
    if (isDemo()) return;
    if (!sizeReady) return;
    let alive = true;
    setLoading(true);
    setLoadError(null);
    const params = {
      page,
      size: effectivePageSize,
      ...query,
      ...filterValues,
    };
    const requestKey = JSON.stringify([api, listMethod, params]);
    if (requestKey !== loadedQuery.current) {
      setSelectedKeys(current => current.length ? [] : current);
      setRows(current => current.length ? [] : current);
    }
    const request =
      listMethod === 'post'
        ? apiPost<{ records: T[]; total: number }>(api, params)
        : apiGet<{ records: T[]; total: number }>(api, params);
    request
      .then((result) => {
        if (!alive) return;
        // 信封兜底：个别后端列表接口直接返回裸数组（如 /wholesale/grade/list 的
        // ApiResult<Vec<VO>>），原先 result.records 恒 undefined、列表恒空——
        // 数组时以数组为 rows、长度为 total；标准 {records,total} 信封行为不变。
        const rows = result.records ?? (Array.isArray(result) ? result : []);
        const total = result.total ?? rows.length;
        if (page > 1 && !rows.length && total <= (page - 1) * effectivePageSize) {
          setPage(Math.max(1, Math.ceil(total / effectivePageSize)));
          return;
        }
        loadedQuery.current = requestKey;
        const available = new Set<string | number>(rows.filter((row: T) => !rowSelectable || rowSelectable(row))
          .map((row: T) => typeof rowKey === 'function' ? rowKey(row) : row[resolvedRowKey]));
        setSelectedKeys(current => current.every(key => available.has(key))
          ? current : current.filter(key => available.has(key)));
        setRows(rows);
        setTotal(total);
        onDataLoaded?.({ total, rows });
      })
      .catch((error) => {
        if (!alive) return;
        // 有存量数据时错误只是刷新失败，沿用 Toast 提示、不清空表格；
        // 无数据时把错误落到空状态区（带重试），避免「加载失败」与「暂无数据」混为一谈
        if (loadedQuery.current === requestKey && rowsCountRef.current > 0) {
          Toast.error({ content: error.message });
        } else {
          setTotal(0);
          setLoadError(error instanceof Error ? error.message : t('加载失败'));
        }
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [api, listMethod, page, effectivePageSize, sizeReady, query, filterValues, reloadKey, reloadVersion]);

  // 查询、导出和条件标签只读已提交值，输入中和弹层内的草稿相互独立。
  const applyFilters = (values: Record<string, any>) => {
    window.clearTimeout(pendingSearch.current);
    setInputs(values);
    setFilterValues(values);
    setPage(1);
    setSelectedKeys([]);
    setReloadKey((key) => key + 1);
  };

  const editFilter = (filter: FilterConfig, value: any) => {
    const next = { ...inputs, [filter.field]: value };
    window.clearTimeout(pendingSearch.current);
    if (value && (!filter.type || filter.type === 'input' || filter.type === 'number')) {
      setInputs(next);
      pendingSearch.current = window.setTimeout(() => applyFilters(next), 400);
    } else {
      applyFilters(next);
    }
  };

  const applyAdvanced = () => {
    applyFilters({ ...inputs, ...advanced });
    setAdvanced(null);
  };

  const reset = () => {
    setAdvanced(null);
    applyFilters({});
    // 外部持有的筛选（如店铺）同步回全部，保证「重置」语义一致
    onReset?.();
  };

  const openCreate = () => {
    if (!drawer) return;
    setDrawerMode('create');
    setEditingRecord(null);
    setDrawerInitial(drawer.sections.reduce<Record<string, any>>((acc, section) => {
      section.fields.forEach((field) => {
        if (field.initValue !== undefined) {
          acc[field.field] = field.initValue;
        } else if (field.type === 'switch') {
          acc[field.field] = false;
        }
      });
      return acc;
    }, {}));
    setDrawerVisible(true);
  };

  const openEdit = async (record: T) => {
    if (!drawer) return;
    setDrawerMode('edit');
    setEditingRecord(record);
    if (drawer.detailApi && drawer.idField) {
      try {
        const detail = await apiGet<Record<string, any>>(drawer.detailApi, {
          id: (record as Record<string, any>)[resolvedRowKey],
        });
        setDrawerInitial(detail || record);
      } catch {
        setDrawerInitial(record);
      }
    } else {
      setDrawerInitial(record);
    }
    setDrawerVisible(true);
  };

  useEffect(() => {
    if (!editRequest) return;
    void openEdit(editRequest);
    onEditRequestHandled?.();
  }, [editRequest]);

  const save = async (payload: Record<string, any>) => {
    if (!drawer) return;
    setSaving(true);
    try {
      const targetApi =
        drawerMode === 'create' ? drawer.createApi : drawer.updateApi || drawer.createApi;
      const body =
        drawerMode === 'edit' && drawer.idField
          ? { ...payload, [drawer.idField]: (editingRecord as Record<string, any>)?.[resolvedRowKey] }
          : payload;
      await apiPost(targetApi, body);
      Toast.success({ content: drawerMode === 'create' ? t('创建成功') : t('更新成功') });
      setDrawerVisible(false);
      setPage(1);
      setReloadKey((key) => key + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (record: T) => {
    if (!drawer?.deleteApi) return;
    try {
      await apiPost(drawer.deleteApi, { id: (record as Record<string, any>)[resolvedRowKey] });
      Toast.success({ content: t('删除成功') });
      setReloadKey((key) => key + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('删除失败') });
    }
  };

  useEffect(() => {
    const element = cardRef.current;
    if (!(element instanceof Element)) return;
    const observer = new ResizeObserver((entries) => {
      setContainerWidth(entries[0]?.contentRect.width || 0);
      // 卡片尺寸变化（窗口缩放、筛选 chip 行增减、页签由隐藏转可见）都可能改变可用高度，防抖复量条数
      scheduleMeasure();
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      window.clearTimeout(measureTimerRef.current ?? undefined);
    };
  }, []);

  const hasActions = Boolean(drawer || rowActions);
  const selectedRows = rows.filter((row, index) =>
    selectedKeys.includes(typeof rowKey === 'function' ? tableRows[index].__frameworkKey : row[resolvedRowKey]),
  );
  const activeEntries = Object.entries(filterValues).filter(
    ([, value]) => value !== '' && value !== undefined && value !== null && (!Array.isArray(value) || value.length > 0),
  );
  const displayFilterValue = (field: string, value: any) => {
    const config = filterMap[field];
    const option = config?.options?.find((item) => item.value === value);
    return option ? `：${t(String(option.label))}` : `：${value}`;
  };
  // 勾选列不在 columns 内（Semi rowSelection 另加一列，默认宽 60），必须计入
  // 总宽：漏算时临界宽度下 scroll 判断偏小，表格溢出会漏到页面层冒出横向滚动条
  const scrollX =
    columns.reduce((sum, column) => sum + (column.width || 150), 0) +
    (hasActions ? actionWidth : 0) +
    (selectable ? 60 : 0);
  const localizedColumns = columns.map((column) => ({
    ...column,
    title: typeof column.title === 'string' ? t(column.title) : column.title,
  }));
  const tableColumns = [
    ...localizedColumns,
    ...(hasActions
      ? [
          {
            title: t('操作'),
            width: actionWidth,
            fixed: actionColumnPosition(containerWidth - 36, actionWidth),
            render: (_: unknown, record: T) => (
              <Space spacing={2}>
                {rowActionsPosition === 'before' && rowActions?.(record as T)}
                {drawer && showEdit && (
                  <Button theme="borderless" size="small" onClick={() => openEdit(record)}>
                    {t('编辑')}
                  </Button>
                )}
                {drawer?.deleteApi && (
                  <Popconfirm title={t('确定删除？')} okType="danger" onConfirm={() => remove(record)}>
                    <Button theme="borderless" type="danger" size="small">
                      {t('删除')}
                    </Button>
                  </Popconfirm>
                )}
                {rowActionsPosition === 'after' && rowActions?.(record as T)}
              </Space>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <div ref={cardRef}>
        <Card className="table-card framework-list">
        {cardTitle && filters.length > 0 && <h3 className="framework-list-title">{cardTitle}</h3>}
        <div className="table-toolbar">
          {cardTitle && !filters.length && <h3 className="framework-list-title">{cardTitle}</h3>}
          {filters.length > 0 && (
            <div className="framework-query">
              {(filterLayout === 'popover' ? filters.slice(0, 1) : filters).map((filter) => (
                <span key={filter.field} className="framework-filter">
                  {renderFilter(filter, inputs[filter.field], (value) => editFilter(filter, value), () => applyFilters(inputs), t)}
                </span>
              ))}
              <div className="framework-query-buttons">
                <Button theme="solid" type="primary" icon={<IconSearch />} onClick={() => applyFilters(inputs)}>
                  {t('搜索')}
                </Button>
                {filterLayout === 'popover' && filters.length > 1 ? (
                  <Popover
                    trigger="custom"
                    visible={advanced !== null}
                    onClickOutSide={() => setAdvanced(null)}
                    onEscKeyDown={() => setAdvanced(null)}
                    position="bottomLeft"
                    content={
                      <div className="framework-filter-popover">
                        <div className="framework-filter-fields">
                          {filters.slice(1).map((filter) => (
                            <div className="framework-filter-row" key={filter.field}>
                              <label>{t(filter.label)}</label>
                              {renderFilter(filter, advanced?.[filter.field], (value) =>
                                setAdvanced((current) => current && { ...current, [filter.field]: value }),
                              applyAdvanced, t)}
                            </div>
                          ))}
                        </div>
                        <div className="framework-filter-actions">
                          <Button type="tertiary" theme="borderless" onClick={reset}>{t('重置')}</Button>
                          <Button theme="solid" type="primary" onClick={applyAdvanced}>{t('应用筛选')}</Button>
                        </div>
                      </div>
                    }
                  >
                    <Button
                      icon={<IconFilter />}
                      aria-expanded={advanced !== null}
                      onClick={() => setAdvanced(advanced ? null : Object.fromEntries(
                        filters.slice(1).map(({ field }) => [field, inputs[field]]),
                      ))}
                    >
                      {t('筛选')}
                    </Button>
                  </Popover>
                ) : (
                  <Button type="tertiary" theme="borderless" onClick={reset}>{t('重置')}</Button>
                )}
              </div>
            </div>
          )}
          <Space wrap className="framework-tools">
            {toolbarExtra}
            <Button type="tertiary" theme="outline" icon={<IconRefresh />} loading={loading} onClick={() => setReloadKey((key) => key + 1)}>
              {t('刷新')}
            </Button>
            {drawer && (
              <Button theme="solid" type="primary" icon={<IconPlus />} onClick={drawer.onCreateClick ?? openCreate}>
                {t(drawer.addText || '新增')}
              </Button>
            )}
          </Space>
        </div>

        {filterLayout === 'popover' && activeEntries.length > 0 && (
          <div className="framework-active-filters">
            <span className="framework-active-label">{t('已选条件')}</span>
            {activeEntries.map(([field, value]) => (
              <FilterChip key={field} onRemove={() => {
                const next = { ...inputs };
                delete next[field];
                applyFilters(next);
              }}>
                {t(filterMap[field]?.label || field) + displayFilterValue(field, value)}
              </FilterChip>
            ))}
            <button type="button" onClick={reset}>
              {t('清空')}
            </button>
          </div>
        )}

        {batchActions && selectedRows.length > 0 && (
          <SelectionBar count={selectedRows.length} onClear={() => setSelectedKeys([])}>
            {batchActions(selectedRows, () => setSelectedKeys([]))}
          </SelectionBar>
        )}

        <div ref={tableWrapRef} className="framework-results" aria-busy={loading}>
          {/* 首次量测后再挂载表格，避免 StrictMode 下 Semi 在首帧重复更新列状态。 */}
          {sizeReady && <Table
            loading={loading && rows.length > 0}
            empty={
              loading ? <LoadingSkeleton /> : loadError ? (
                <EmptyState variant="error" description={loadError} onAction={() => setReloadKey((key) => key + 1)} />
              ) : activeEntries.length > 0 ? (
                <EmptyState variant="filtered" onAction={reset} />
              ) : (
                <EmptyState />
              )
            }
            dataSource={tableRows}
            rowKey={resolvedRowKey}
            rowSelection={
              selectable
                ? {
                    selectedRowKeys: selectedKeys,
                    onChange: (keys) => setSelectedKeys((keys || []) as Array<string | number>),
                    // 逐行禁用勾选（如默认页不可批删）：rowSelectable 返回 false 的行
                    // 勾选框禁用、全选亦不纳入（Semi getCheckboxProps 口径）
                    ...(rowSelectable
                      ? {
                          getCheckboxProps: (record: Record<string, any>) => ({
                            disabled: !rowSelectable(record as T),
                          }),
                        }
                      : {}),
                  }
                : undefined
            }
            onRow={onRowClick ? (record) => ({ onClick: () => onRowClick(record as unknown as T) }) : undefined}
            scroll={containerWidth > 0 && scrollX > containerWidth - 48 ? { x: scrollX } : undefined}
            pagination={false}
            columns={tableColumns as any}
          />}
          <ListPager page={page} pageSize={effectivePageSize} total={total}
            onChange={(next) => { setSelectedKeys([]); setPage(next); }} />
        </div>
      </Card>
      </div>

      {drawer && (
        <FormDrawer
          visible={drawerVisible}
          mode={drawerMode}
          initialValues={drawerInitial}
          config={drawer}
          saving={saving}
          onCancel={() => setDrawerVisible(false)}
          onSubmit={save}
        />
      )}
    </>
  );
}
