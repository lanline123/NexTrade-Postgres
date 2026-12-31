import { useEffect, useRef, useState } from 'react';
import { Button, Input, Modal, Select, Spin, Toast } from '@douyinfe/semi-ui';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Check, ChevronDown, ClipboardList, Columns3, CreditCard, Download, Eye, FileSpreadsheet,
  GripVertical, ListOrdered, Package, RotateCcw, Save, Search, SlidersHorizontal, Truck,
  Undo2, UserRound, X,
} from 'lucide-react';
import { apiGet, apiPost, getToken } from '../api';
import DateRangeFilter from '../framework/DateRangeFilter';
import { useI18n } from '../i18n';
import './order-export.css';
interface ExportItem {
  key: string;
  value: string;
}

const ORDER_STATUS_OPTIONS = [
  { label: '待付款', value: 0 },
  { label: '待发货', value: 1 },
  { label: '已发货', value: 2 },
  { label: '已取消', value: 3 },
  { label: '无效', value: 4 },
  { label: '已完成', value: 5 },
];

const PAY_STATUS_OPTIONS = [
  { label: '未付款', value: 0 },
  { label: '支付中', value: 1 },
  { label: '已付款', value: 2 },
  { label: '退货中', value: 3 },
  { label: '已退款', value: 4 },
];

const SHIPPING_STATUS_OPTIONS = [
  { label: '待发货', value: 0 },
  { label: '已发货', value: 1 },
  { label: '已收货', value: 2 },
  // 后端 ShippingStatus：3=配送失败、4=配送中（原列表两项对调，按「配送中」导出实际导的是配送失败单）
  { label: '配送失败', value: 3 },
  { label: '配送中', value: 4 },
  { label: '已发货，待配送', value: 5 },
];

/** 按本地时区拼 yyyy-MM-dd（原 toISOString 是 UTC，CST 清晨会把默认结束日期算成昨天） */
const formatDate = (date: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};


type ExportValue = string | { key?: string; label?: string; value?: string };
type ExportSource = Record<string, ExportValue> | ExportValue[];

function toExportItems(source: ExportSource): ExportItem[] {
  const fields = new Map<string, string>();
  for (const [id, raw] of Object.entries(source || {})) {
    const key = typeof raw === 'string' ? (Array.isArray(source) ? raw : id) : raw?.key || id;
    const label = typeof raw === 'string' ? raw : raw?.label || raw?.value || key;
    if (key && !/^\d+$/.test(key)) fields.set(key, label);
  }
  return Array.from(fields, ([key, value]) => ({ key, value }));
}

const groups = [
  { title: '订单信息', icon: ClipboardList, keys: ['orderSn', 'addTime', 'orderStatusName', 'shopName', 'buyerNote', 'adminNote'] },
  { title: '客户与收件人', icon: UserRound, keys: ['username', 'consignee', 'mobile', 'address', 'postcode'] },
  { title: '金额与支付', icon: CreditCard, keys: ['totalAmount', 'paidAmount', 'payStatusName', 'payTime', 'payTypeId', 'payCode', 'outTradeNo', 'balance', 'discountAmount', 'pointsAmount', 'couponAmount', 'usePoints'] },
  { title: '物流配送', icon: Truck, keys: ['shippingStatusName', 'shippingTime', 'shippingFee', 'logisticsName', 'trackingNo', 'productWeight'] },
  { title: '商品信息', icon: Package, keys: ['productInfo', 'vendorProductSupplyPrice', 'vendorProductSupplyTotal'] },
];
const statuses = [
  { key: 'orderStatus', label: '订单状态', options: ORDER_STATUS_OPTIONS },
  { key: 'payStatus', label: '支付状态', options: PAY_STATUS_OPTIONS },
  { key: 'shippingStatus', label: '发货状态', options: SHIPPING_STATUS_OPTIONS },
] as const;
const extraFields = [
  ['address', '详细地址'], ['mobile', '手机号'], ['email', '邮箱'],
] as const;

function defaults() {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 15);
  return {
    keyword: '', address: '', mobile: '', email: '',
    orderStatus: undefined as number | undefined, payStatus: undefined as number | undefined,
    shippingStatus: undefined as number | undefined,
    addStartTime: formatDate(start), addEndTime: formatDate(end),
  };
}

// 与后端 expand_export_columns 保持一致，按实际工作表中的列数编号。
function headers(field: ExportItem) {
  if (field.key === 'productInfo') return ['商品名称', '商品规格', '商品编号', '购买数量', '购买价格', '小计'];
  if (field.key === 'payTypeId') return [field.value, '支付类型'];
  return [field.value];
}

function columnName(index: number): string {
  return (index >= 26 ? columnName(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + index % 26);
}

function SortableField({ field, start, remove }: { field: ExportItem; start: number; remove: () => void }) {
  const { t } = useI18n();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: field.key });
  const count = headers(field).length;
  return (
    <li ref={setNodeRef} className={'oe-column' + (isDragging ? ' is-moving' : '')}
      style={{ transform: CSS.Transform.toString(transform), transition }}>
      <button type="button" className="oe-handle" ref={setActivatorNodeRef} {...attributes} {...listeners}
        aria-label={t('调整顺序') + ' ' + t(field.value)} title={t('拖动排序，或按空格键后使用方向键移动')}>
        <GripVertical size={17}/>
      </button>
      <span className="oe-letter">{columnName(start)}{count > 1 && '–' + columnName(start + count - 1)}</span>
      <span>{t(field.value)}</span>
      <button type="button" className="oe-remove" aria-label={t('移除') + ' ' + t(field.value)} onClick={remove}><X size={15}/></button>
    </li>
  );
}

export default function OrderExport() {
  const { t } = useI18n();
  const [fields, setFields] = useState<ExportItem[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [undo, setUndo] = useState<string[]>([]);
  const [filters, setFilters] = useState(defaults);
  const [more, setMore] = useState(false);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [preview, setPreview] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const download = useRef<AbortController | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError('');
    Promise.all([
      apiGet<ExportSource>('/order/order/getExportItemList'),
      apiGet<ExportSource>('/order/order/exportItemInfo'),
    ]).then(([all, info]) => {
      if (!alive) return;
      const available = toExportItems(all);
      if (!available.length) throw new Error(t('当前账号没有可用的导出字段'));
      const keys = toExportItems(info).map(item => item.key).filter(key => available.some(f => f.key === key));
      setFields(available);
      setSelected(keys);
      setSaved(keys);
    }).catch(e => {
      if (alive) setLoadError(e instanceof Error ? e.message : t('加载字段失败'));
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [retry]);
  useEffect(() => () => download.current?.abort(), []);

  const byKey = new Map(fields.map(item => [item.key, item]));
  const matches = (key: string) => {
    const field = byKey.get(key);
    return field && [t(field.value), field.value, key].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  };
  const sections = [...groups, {
    title: '其他字段', icon: Columns3,
    keys: fields.map(f => f.key).filter(key => !groups.some(group => group.keys.includes(key))),
  }].map(group => ({ ...group, keys: group.keys.filter(matches) })).filter(group => group.keys.length);
  const visible = sections.flatMap(group => group.keys);
  const columns: string[] = [];
  const rows = selected.map(key => {
    const field = byKey.get(key)!;
    const start = columns.length;
    columns.push(...headers(field));
    return { field, start };
  });
  const dirty = saved.join(',') !== selected.join(',');
  const extraCount = extraFields.filter(([key]) => filters[key].trim()).length;
  const setSelection = (keys: string[]) => {
    setUndo(keys.length ? [] : selected);
    setSelected(keys);
  };
  const toggle = (keys: string[]) => {
    setSelection(keys.every(k => selected.includes(k))
      ? selected.filter(k => !keys.includes(k)) : [...new Set([...selected, ...keys])]);
  };

  async function saveFields() {
    if (!selected.length || saving) return;
    setSaving(true);
    try {
      await apiPost('/order/order/saveExportItem', { exportItem: selected.join(',') });
      setSaved(selected);
      Toast.success(t('已保存常用字段和列顺序'));
    } catch (e) {
      Toast.error(e instanceof Error ? e.message : t('保存失败'));
    } finally {
      setSaving(false);
    }
  }

  async function exportFile() {
    if (download.current || !selected.length) return;
    const controller = new AbortController();
    download.current = controller;
    setDownloadError('');
    setExporting(true);
    try {
      const params = new URLSearchParams({ exportItem: selected.join(',') });
      Object.entries(filters).forEach(([key, value]) => {
        if (value != null && String(value).trim()) params.set(key, String(value).trim());
      });
      const res = await fetch('/adminapi/order/order/orderExport?' + params, {
        headers: { Authorization: 'Bearer ' + getToken() }, signal: controller.signal,
      });
      const type = res.headers.get('content-type') || '';
      if (!res.ok || type.includes('json') || type.includes('text/')) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.msg || data?.message || t('导出失败，请检查登录状态或缩小日期范围后重试'));
      }
      const blob = await res.blob();
      if (!blob.size) throw new Error(t('文件为空，请重试'));
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = t('导出订单.xlsx');
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      Toast.success(t('Excel 已生成，已发起下载'));
    } catch (e) {
      if (!controller.signal.aborted) setDownloadError(e instanceof Error ? e.message : t('导出失败'));
    } finally {
      download.current = null;
      setExporting(false);
    }
  }
  const allVisible = visible.length > 0 && visible.every(key => selected.includes(key));
  const summary = t('已选 {count} 项', { count: selected.length }) + ' · ' + t('共 {count} 列', { count: columns.length });
  return (
    <div className="oe-page">
      <section className="oe-panel">
        <div className="oe-between">
          <h3><SlidersHorizontal/>{t('订单筛选')}</h3>
          <div className="oe-line">
            <Button theme="borderless" type="tertiary" icon={<RotateCcw size={14}/>}
              onClick={() => { setFilters(defaults()); setMore(false); }}>{t('重置筛选')}</Button>
            <Button theme="borderless" aria-expanded={more} onClick={() => setMore(!more)}
              icon={<ChevronDown size={15} className={more ? 'oe-flip' : ''}/>} iconPosition="right">
              {more ? t('收起筛选') : t('更多筛选')}{extraCount ? ' (' + extraCount + ')' : ''}
            </Button>
          </div>
        </div>
        <div className="oe-filters">
          <div><span>{t('下单日期')}</span>
            <DateRangeFilter value={[filters.addStartTime, filters.addEndTime]} style={{ width: '100%' }}
              onChange={([start, end]) => setFilters(prev => ({ ...prev, addStartTime: start || '', addEndTime: end || '' }))}/>
          </div>
          <div><span>{t('关键词')}</span>
            <Input prefix={<Search size={15}/>} showClear placeholder={t('订单号 / 收货人 / 商品名称')}
              value={filters.keyword} onChange={keyword => setFilters(prev => ({ ...prev, keyword }))}/>
          </div>
          {statuses.map(({ key, label, options }) => <div key={key}><span>{t(label)}</span>
            <Select aria-label={t(label)} style={{ width: '100%' }} placeholder={t('全部')} showClear value={filters[key]}
              optionList={options.map(item => ({ ...item, label: t(item.label) }))}
              onChange={value => setFilters(prev => ({ ...prev, [key]: value }))}/>
          </div>)}
        </div>
        {more && <div className="oe-filters oe-extra">
          {extraFields.map(([key, title]) => <div key={key}><span>{t(title)}</span>
            <Input showClear placeholder={t(title)} value={filters[key]}
              onChange={value => setFilters(prev => ({ ...prev, [key]: value }))}/>
          </div>)}
        </div>}
      </section>
      {loading || loadError ? <section className="oe-panel oe-empty" role="status">
        {loading ? <Spin tip={t('加载导出字段')}/> : <>{loadError}<Button onClick={() => setRetry(v => v + 1)}>{t('重新加载')}</Button></>}
      </section> : <>
        <div className="oe-layout">
          <section className="oe-panel oe-library">
            <div className="oe-between">
              <h3><Columns3/>{t('选择导出字段')}<small>{fields.length}</small></h3>
              <Button theme="borderless" disabled={!visible.length} onClick={() => toggle(visible)}>
                {query.trim() ? (allVisible ? t('取消选择搜索结果') : t('全选搜索结果')) : (allVisible ? t('取消全选') : t('全选字段'))}
              </Button>
            </div>
            <Input className="oe-search" showClear prefix={<Search size={16}/>} placeholder={t('搜索字段名称')}
              value={query} onChange={setQuery}/>
            {sections.map(({ title, icon: Icon, keys }) => {
              const count = keys.filter(k => selected.includes(k)).length;
              return <div key={title} className="oe-group">
                <div className="oe-between">
                  <h4><Icon size={16}/>{t(title)}<small>{count} / {keys.length}</small></h4>
                  <button className="oe-text" onClick={() => toggle(keys)}>
                    {count === keys.length ? t('取消全选') : t('全选')}
                  </button>
                </div>
                <div className="oe-options">
                  {keys.map(key => <button key={key} type="button" aria-pressed={selected.includes(key)}
                    onClick={() => toggle([key])}>
                    <span>{selected.includes(key) && <Check size={12} strokeWidth={3}/>}</span>{t(byKey.get(key)!.value)}
                  </button>)}
                </div>
              </div>;
            })}
            {!visible.length && <div className="oe-empty"><Search/>{t('没有匹配的字段')}
              <Button theme="borderless" onClick={() => setQuery('')}>{t('清除搜索')}</Button></div>}
          </section>

          <section className="oe-panel oe-picked">
            <div className="oe-between">
              <h3><ListOrdered/>{t('导出列顺序')}</h3>
              <Button type="tertiary" theme="borderless" disabled={!selected.length}
                onClick={() => { setUndo(selected); setSelected([]); }}>{t('清空')}</Button>
            </div>
            <p>{t('拖动左侧手柄排序，字母对应 Excel 列号。')}</p>
            {selected.length ? <DndContext sensors={sensors} collisionDetection={closestCenter}
              onDragEnd={({ active, over }) => {
                if (over && active.id !== over.id) setSelection(arrayMove(selected, selected.indexOf(String(active.id)), selected.indexOf(String(over.id))));
              }}>
              <SortableContext items={selected} strategy={verticalListSortingStrategy}>
                <ol className="oe-list">
                  {rows.map(({ field, start }) => <SortableField key={field.key} field={field} start={start} remove={() => toggle([field.key])}/>)}
                </ol>
              </SortableContext>
            </DndContext> : <div className="oe-empty">
              <FileSpreadsheet size={38} strokeWidth={1.4}/>
              <b>{t('尚未选择字段')}</b>
              <span>{t('勾选字段后，在这里调整列顺序。')}</span>
              {!!undo.length && <Button theme="light" icon={<Undo2 size={15}/>} onClick={() => setSelection(undo)}>{t('撤销清空')}</Button>}
            </div>}
            <div className="oe-presets">
              <Button theme="borderless" type="tertiary" disabled={!dirty || !saved.length || saving}
                onClick={() => setSelection(saved)}>{t('恢复常用字段')}</Button>
              <Button icon={<Save size={14}/>} loading={saving} disabled={!dirty || !selected.length || saving}
                onClick={saveFields}>{t('保存为常用')}</Button>
            </div>
          </section>
        </div>

        <div className="oe-panel oe-footer">
          {downloadError && <div role="alert">{downloadError}</div>}
          <div className="oe-between">
            <div className="oe-line">
              <span className="oe-excel"><FileSpreadsheet size={22}/></span>
              <div><b aria-live="polite">{summary}</b><p>{t('同一订单的不同商品分行显示。数据量较大时，建议分时段导出。')}</p></div>
            </div>
            <div className="oe-line">
              {exporting ? <Button onClick={() => download.current?.abort()}>{t('取消下载')}</Button> :
                <Button theme="light" disabled={!columns.length} icon={<Eye size={16}/>} onClick={() => setPreview(true)}>{t('预览表头')}</Button>}
              <Button theme="solid" icon={<Download size={16}/>} loading={exporting} disabled={!selected.length || exporting}
                onClick={exportFile}>{exporting ? t('正在生成') : t('导出 Excel')}</Button>
            </div>
          </div>
        </div>
        <Modal visible={preview} title={t('Excel 表头预览')} width="min(900px, 94vw)" footer={null} onCancel={() => setPreview(false)}>
          <div className="oe-preview">
            <p>{summary}{selected.includes('productInfo') && ' · ' + t('商品信息展开为 6 列')}{selected.includes('payTypeId') && ' · ' + t('支付类型包含编号和名称两列')}</p>
            <div tabIndex={0}><table>
              <thead><tr>{columns.map((_, i) => <th key={i}>{columnName(i)}</th>)}</tr></thead>
              <tbody><tr>{columns.map((name, i) => <td key={i}>{t(name)}</td>)}</tr></tbody>
            </table></div>
          </div>
        </Modal>
      </>}
    </div>
  );
}
