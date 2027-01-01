import { useEffect, useRef, useState, useMemo } from 'react';
import { Button, Input, Modal, Spin, Toast } from '@douyinfe/semi-ui';
import {
  GripVertical,
  RotateCcw,
  Truck,
  Receipt,
  Headphones,
  Tag,
  ArrowDown,
  ArrowUp,
  Check,
  Plus,
  ShieldCheck,
  Store,
  FileText,
  X,
  CalendarDays,
  ClipboardList,
  Package,
  Layers,
  Smartphone,
  Monitor,
  Clock,
} from 'lucide-react';
import { apiGet } from '../api';
import { useI18n } from '../i18n';
import ProductPickerModal, { type ProductRow } from './ProductPickerModal';

export type Entry = {
  value: number;
  label: string;
  description?: string;
  image?: string;
  defaultOn?: boolean;
};
type Selection = { value: number[]; onChange: (ids: number[]) => void };
export function Choices({
  value,
  change,
  choices,
}: {
  value: number;
  change: (n: number) => void;
  choices: string[][];
}) {
  const { t } = useI18n();
  return (
    <div className="pw-choices" role="radiogroup">
      {choices.map(([label, desc], i) => {
        const Icon = (choices.length === 3 ? [Layers, Smartphone, Monitor] : [Package, Clock])[i];
        return (
          <button
            type="button"
            role="radio"
            aria-checked={value === i}
            key={label}
            onClick={() => change(i)}
          >
            <Icon size={20} />
            <span>
              {t(label)}
              <small>{t(desc)}</small>
            </span>
            <i />
          </button>
        );
      })}
    </div>
  );
}

export function Rows({
  value,
  onChange,
  options,
  primary = false,
  service = false,
}: Selection & { options: Entry[]; primary?: boolean; service?: boolean }) {
  const { t } = useI18n();
  const drag = useRef<number | null>(null);
  function move(i: number, to: number) {
    const next = [...value];
    next.splice(to, 0, ...next.splice(i, 1));
    onChange(next);
  }
  return (
    <div className={'pw-rows' + (service ? ' pw-selected-services' : '')}>
      {value.map((id, i) => {
        const item = options.find((x) => x.value === id);
        return (
          <div
            key={id}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (drag.current !== null) move(drag.current, i);
              drag.current = null;
            }}
          >
            <span
              className="pw-grab"
              draggable
              title={t('拖动排序')}
              onDragStart={(e) => {
                drag.current = i;
                e.dataTransfer.setData('text/plain', String(id));
              }}
              onDragEnd={() => (drag.current = null)}
            >
              <GripVertical size={16} />
            </span>
            {service && !item?.image && <ServiceIcon label={item?.label || ''} />}
            {item?.image && <img src={item.image} alt="" />}
            <span>
              {item?.label || '#' + id}
              {item?.description && <small>{item.description}</small>}
            </span>
            {primary ? (
              i === 0 ? (
                <em>{t('主供应商')}</em>
              ) : (
                <Button size="small" theme="borderless" onClick={() => move(i, 0)}>
                  {t('设为主供')}
                </Button>
              )
            ) : (
              <>
                <Button
                  size="small"
                  theme="borderless"
                  disabled={!i}
                  aria-label={t('上移')}
                  icon={<ArrowUp size={15} />}
                  onClick={() => move(i, i - 1)}
                />
                <Button
                  size="small"
                  theme="borderless"
                  disabled={i === value.length - 1}
                  aria-label={t('下移')}
                  icon={<ArrowDown size={15} />}
                  onClick={() => move(i, i + 1)}
                />
              </>
            )}
            <Button
              size="small"
              type="tertiary"
              theme="borderless"
              aria-label={t('移除')}
              icon={<X size={15} />}
              onClick={() => onChange(value.filter((n) => n !== id))}
            />
          </div>
        );
      })}
    </div>
  );
}

export function ServiceIcon({ label }: { label: string }) {
  const Icon = /退货|换货/.test(label)
    ? RotateCcw
    : /配送|发货|运费/.test(label)
      ? Truck
      : /保修|联保/.test(label)
        ? Store
        : /发票/.test(label)
          ? Receipt
          : /售后|客服/.test(label)
            ? Headphones
            : /价格/.test(label)
              ? Tag
              : ShieldCheck;
  return (
    <i className="pw-svc-icon">
      <Icon size={18} />
    </i>
  );
}
export function ServiceLibrary({
  value,
  onChange,
  options,
  query,
}: Selection & { options?: Entry[]; query: string }) {
  const { t } = useI18n();
  if (!options) return <Spin />;
  const results = options.filter((x) =>
    (x.label + ' ' + (x.description || '') + ' ' + x.value)
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <div className="pw-catalog pw-library">
        {results.map((x) => {
          const checked = value.includes(x.value);
          return (
            <button
              type="button"
              key={x.value}
              aria-pressed={checked}
              onClick={() =>
                onChange(checked ? value.filter((id) => id !== x.value) : [...value, x.value])
              }
            >
              {x.image ? <img src={x.image} alt="" /> : <ServiceIcon label={x.label} />}
              <span>
                {x.label}
                <small>{x.description}</small>
              </span>
              {checked ? <Check size={16} /> : <Plus size={16} />}
            </button>
          );
        })}
      </div>
      {!results.length && <small>{t(query ? '未找到匹配的服务' : '暂无可选服务')}</small>}
      <p className="pe-muted">
        {t('服务说明用于展示承诺。退货与货到付款规则在「销售设置」中单独配置。')}
      </p>
    </>
  );
}
export function OrderedSelection({
  value,
  onChange,
  kind,
  name,
  options,
  loading,
}: Selection & { kind: 'vendor' | 'article'; name: string; options: Entry[]; loading: boolean }) {
  const { t } = useI18n();
  const [query, search] = useState('');
  const [draft, setDraft] = useState<number[]>();
  const Icon = kind === 'vendor' ? Store : FileText;
  const selected = draft ?? value;
  function toggle(id: number) {
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    if (kind === 'article' && next.length > 10) {
      Toast.warning(t('最多添加 10 篇文章'));
      return;
    }
    setDraft(next);
  }
  const found = options.filter((item) =>
    (item.label + ' ' + item.value).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const picker = (
    <div className="pw-picker">
      <Input showClear placeholder={t('搜索') + t(name)} value={query} onChange={search} />
      <div className="pw-catalog">
        {loading ? (
          <Spin />
        ) : !found.length ? (
          <small>{t(query ? '没有匹配结果' : '暂无可选内容')}</small>
        ) : (
          found.map((x) => (
            <button
              type="button"
              key={x.value}
              aria-pressed={selected.includes(x.value)}
              onClick={() => toggle(x.value)}
            >
              {x.image ? <img src={x.image} alt="" /> : <Icon size={19} />}
              <span>
                {x.label}
                <small>{x.description || '#' + x.value}</small>
              </span>
              {selected.includes(x.value) && <Check size={17} />}
            </button>
          ))
        )}
      </div>
    </div>
  );
  return (
    <>
      <div className="pe-between">
        <span className="pe-muted">
          {t('已选择')} {value.length}
          {kind === 'article' ? ' / 10' : ''}
        </span>
        <Button
          icon={<Plus size={15} />}
          onClick={() => {
            search('');
            setDraft([...value]);
          }}
        >
          {t('选择') + t(name)}
        </Button>
      </div>
      {!value.length && (
        <button
          className="pw-select-empty"
          type="button"
          onClick={() => {
            search('');
            setDraft([]);
          }}
        >
          <Icon size={20} />
          {t(kind === 'vendor' ? '从供应商名录选择，可多选' : '选择关联文章')}
        </button>
      )}
      <Modal
        width="min(620px,95vw)"
        title={t('选择') + t(name) + ' · ' + selected.length}
        visible={!!draft}
        onCancel={() => setDraft(undefined)}
        onOk={() => {
          onChange(selected);
          setDraft(undefined);
        }}
      >
        {picker}
      </Modal>
      <Rows value={value} onChange={onChange} primary={kind === 'vendor'} options={options} />
    </>
  );
}

export function useRelatedRows(ids: number[]) {
  const [rows, setRows] = useState<ProductRow[]>([]);
  useEffect(() => {
    let live = true;
    if (ids.length)
      void apiGet<{ records: ProductRow[] }>('/product/product/list', {
        ids: ids.join(','),
        page: 1,
        pageSize: 100,
      })
        .then((r) => {
          if (live) setRows(r.records || []);
        })
        .catch(() => {
          if (live) setRows([]);
        });
    return () => {
      live = false;
    };
  }, [ids]);
  return useMemo(
    () => ids.map((id) => rows.find((r) => r.productId === id)).filter((r): r is ProductRow => !!r),
    [ids, rows],
  );
}
export function RelatedProducts({
  productId,
  value,
  onChange,
}: Selection & { productId?: number }) {
  const { t } = useI18n();
  const [show, open] = useState(false);
  const rows = useRelatedRows(value);
  return (
    <>
      <div className="pe-between">
        <span className="pe-muted">
          {t('已选择')} {value.length} / 10
        </span>
        <Button icon={<Plus size={15} />} onClick={() => open(true)}>
          {t('选择商品')}
        </Button>
      </div>
      {!value.length && (
        <button className="pw-select-empty" type="button" onClick={() => open(true)}>
          <Package size={20} />
          {t('选择关联商品')}
        </button>
      )}
      <Rows
        value={value}
        onChange={onChange}
        options={rows.map((r) => ({
          value: r.productId,
          label: r.productName || '#' + r.productId,
          image: r.picThumb || r.picUrl,
          description: '¥ ' + (r.productPrice ?? '—'),
        }))}
      />
      <ProductPickerModal
        visible={show}
        selectedIds={value}
        max={10}
        onCancel={() => open(false)}
        onOk={(ids) => {
          if (productId && ids.includes(productId)) {
            Toast.warning(t('不能关联商品自身'));
            return;
          }
          onChange(ids);
          open(false);
        }}
      />
    </>
  );
}

export function InternalNote({
  value,
  onChange,
  suppliers,
  draft,
  edit,
}: {
  value: string;
  onChange: (s: string) => void;
  suppliers: string[];
  draft?: string;
  edit: (s?: string) => void;
}) {
  const { t } = useI18n(),
    ref = useRef<HTMLTextAreaElement>(null),
    touched = useRef(false);
  const saved = value;
  const locked = draft === undefined && !!value;
  value = draft ?? value;
  function insert(text: string) {
    const area = ref.current!;
    const pos = touched.current ? area.selectionStart : value.length;
    const prefix = value.slice(0, pos);
    const line = prefix && !prefix.endsWith('\n') ? '\n' : '';
    const suffix = value.slice(touched.current ? area.selectionEnd : value.length);
    edit(prefix + line + text + (suffix && !suffix.startsWith('\n') ? '\n' : '') + suffix);
    requestAnimationFrame(() => {
      area.focus();
      area.setSelectionRange(pos + line.length + text.length, pos + line.length + text.length);
    });
  }
  useEffect(() => {
    const el = ref.current!;
    el.style.height = 'auto';
    el.style.height = Math.max(108, el.scrollHeight) + 'px';
  }, [value]);
  return (
    <div className="pw-note">
      <textarea
        readOnly={locked}
        onFocus={() => {
          touched.current = true;
        }}
        aria-label={t('内部备注')}
        ref={ref}
        value={value}
        placeholder={t('记录采购进度、发货要求或下一位同事需要跟进的事项…')}
        onChange={(e) => edit(e.target.value)}
      />
      {locked ? (
        <div>
          <button className="pw-note-action" onClick={() => edit(value)}>
            {t('修改')}
          </button>
        </div>
      ) : (
        <div>
          <button onClick={() => insert(new Date().toLocaleDateString('sv-SE') + ' ')}>
            <CalendarDays size={14} />
            {t('日期')}
          </button>
          {suppliers.length > 0 && (
            <button onClick={() => insert(suppliers.join('、') + ' ')}>
              <Store size={14} />
              {t('供应商')}
            </button>
          )}
          {noteTemplates.map(([title, ...lines]) => (
            <button key={title} onClick={() => insert(lines.map((line) => t(line)).join('\n'))}>
              <ClipboardList size={14} />
              {t(title)}
            </button>
          ))}
          <small>
            {Array.from(value).length} / 255 {t('字')}
          </small>
          {draft !== undefined && <button onClick={() => edit(undefined)}>{t('取消')}</button>}
          <Button
            theme="solid"
            className="pw-note-action"
            disabled={Array.from(value).length > 255 || value === saved}
            onClick={() => {
              onChange(value);
              edit(undefined);
            }}
          >
            {t('保存')}
          </Button>
        </div>
      )}
      <small>{t('备注随商品一并提交，仅后台可见。')}</small>
    </div>
  );
}
export const saleChannels = [
  ['全渠道', '商城和门店均可下单'],
  ['仅线上', '仅在商城下单'],
  ['仅 POS 线下', '仅在门店收银台购买'],
];
const shipNames = ['快递发货', '门店自提', '同城配送'];
export const saleModes = [
  ['现货销售', '按现有库存销售'],
  ['预售模式', '先接单，按预售约定发货'],
];
export function DeliveryArt({ index }: { index: number }) {
  const tones = [
    ['#4876ef', '#9bc4ff', '#d6e9ff'],
    ['#259c85', '#73cfb5', '#d2f3e8'],
    ['#ec8547', '#ffc17d', '#ffe9cb'],
  ][index];
  const [base, mid, pale] = tones;
  const Wheel = ({ x, y }: { x: number; y: number }) => (
    <g>
      <circle cx={x} cy={y} r="5.8" fill="#384d68" />
      <circle cx={x} cy={y} r="2.6" fill="#d7e2ef" />
    </g>
  );
  return (
    <svg className="shipArt" aria-hidden="true" viewBox="0 0 104 68" fill="none" stroke="none">
      <ellipse cx="53" cy="57" rx="40" ry="4.4" fill="#4d6d9b" opacity=".105" />
      <path
        d="M10 48a17 17 0 0 1 14-18C31 7 65 1 77 25c13-2 21 8 19 23Z"
        fill={pale}
        opacity=".69"
      />
      {index === 0 ? (
        <g>
          <path d="M62 27h13l11 13v12H61Z" fill={base} />
          <rect x="20" y="18" width="45" height="32" rx="4" fill={mid} />
          <path d="M20 27q0-4 4-4h37v26H20Z" fill={base} />
          <path d="M67 30h7l8 10H67Z" fill="#e7f6ff" />
          <rect x="19" y="48" width="69" height="5" rx="2" fill="#415b87" />
          <path d="M10 33h19M15 40h10" stroke={mid} strokeWidth="2.5" strokeLinecap="round" />
          <path
            d="M37 35h14m-5-5 5 5-5 5"
            stroke="white"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Wheel x={34} y={52} />
          <Wheel x={74} y={52} />
        </g>
      ) : index === 1 ? (
        <g>
          <rect x="28" y="19" width="50" height="35" rx="3" fill={mid} />
          <path d="M32 26h42v27H32Z" fill="#fff" />
          <path d="M35 32h16v14H35Zm21 0h14v21H56Z" fill={base} opacity=".75" />
          <path d="M37 43l9-9m-3 10 6-6" stroke="#dbfff5" strokeWidth="2" />
          <path d="M28 15h50l6 12H22Z" fill={base} />
          {[0, 1, 2, 3, 4].map((i) => (
            <path
              key={i}
              fill={i % 2 ? '#f5fff9' : base}
              d={'M' + (28 + 10 * i) + ' 15h10l' + (-3.6 + 2.4 * i) + ' 12q-6.2 10-12.4 0Z'}
            />
          ))}
          <rect x="23" y="53" width="59" height="4" rx="2" fill="#3e766e" />
          <rect x="18" y="40" width="18" height="15" rx="2" fill="#e6ac68" />
          <path d="M27 40v7" stroke="#fff2d8" strokeWidth="4" />
        </g>
      ) : (
        <g>
          <Wheel x={31} y={51} />
          <Wheel x={74} y={51} />
          <path d="M51 50H22a11 11 0 0 1 12-12h16l3 6h5l10-15 6 3-9 18Z" fill={base} />
          <path
            d="M74 50l-7-26h-8"
            stroke="#405677"
            strokeWidth="3.5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <path d="M65 47q6-10 16-1" stroke={base} strokeWidth="4.5" strokeLinecap="round" />
          <rect x="26" y="18" width="22" height="19" rx="3" fill={mid} />
          <rect x="24" y="16" width="26" height="6" rx="2" fill={base} />
          <path d="M37 22v6" stroke="#fff2da" strokeWidth="5" />
          <rect x="32" y="35" width="23" height="5" rx="2.5" fill="#465977" />
          <circle cx="71" cy="28" r="4" fill={mid} />
          <path d="M14 27h7m-11 6h10" stroke={base} strokeLinecap="round" strokeWidth="2" />
        </g>
      )}
    </svg>
  );
}
const noteTemplates = [
  ['采购跟进', '跟进供应商：', '预计到货：', '待确认事项：'],
  ['发货提醒', '包装要求：', '随单配件：', '发货前核对：'],
  ['运营交接', '待办事项：', '跟进人：', '完成时间：'],
];
