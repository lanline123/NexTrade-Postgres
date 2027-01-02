import { useEffect, useState, type ReactNode } from 'react';
import { Button, Checkbox, Input, Select, Spin, Toast } from '@douyinfe/semi-ui';
import {
  ArrowRight, Barcode, Check, ChevronLeft, ChevronRight, CircleDollarSign, FileSpreadsheet,
  FolderTree, Hash, Package, Search, SquarePen, Tag, ToggleRight, Type, X,
} from 'lucide-react';
import { apiGet, apiPost } from '../api';
import { confirmAction } from '../framework/confirm';
import { useI18n } from '../i18n';
import { loadOptions, type Option } from './productBatchOptions';
import './productBatchEdit.css';

const fields = [
  ['productStatus', '上下架状态', ToggleRight],
  ['productPrice', '商品售价', CircleDollarSign],
  ['productName', '商品名称', Type],
  ['categoryId', '商品分类', FolderTree],
  ['brandId', '商品品牌', Tag],
  ['productSn', '商品货号', Hash],
  ['productTsn', '条形编码', Barcode],
] as const;
type Field = typeof fields[number][0];
type Product = {
  productId: number;
  productName: string;
  productSn: string;
  productTsn?: string;
  picThumb?: string;
  picUrl?: string;
  productPrice: string | number;
  productStatus: number;
  categoryId: number;
  brandId: number;
};
const limit = 100;
const pageSize = 10;

export default function ProductBatchEdit({ upload }: { upload: ReactNode }) {
  const { t } = useI18n();
  const [excel, setExcel] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [rows, setRows] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Product[]>([]);
  const [onlySelected, setOnlySelected] = useState(false);
  const [field, setField] = useState<Field>('productStatus');
  const [value, setValue] = useState('');
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [options, setOptions] = useState<Option[]>([]);
  const [optionError, setOptionError] = useState(false);
  const [saving, setSaving] = useState(false);
  const individual = field === 'productName' || field === 'productSn' || field === 'productTsn';
  const label = t(fields.find(([key]) => key === field)![1]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (query !== keyword.trim()) {
        setPage(1);
        setQuery(keyword.trim());
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [keyword, query]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiGet<{ records: Product[]; total: number }>('/product/product/list', {
      page, pageSize, keyword: query || undefined, isDelete: 0,
    }).then(data => {
      if (!active) return;
      setRows(data.records);
      setTotal(data.total);
    }).catch(err => {
      if (active) setError(err.message || t('加载失败'));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, query, revision, t]);

  useEffect(() => {
    if (field !== 'categoryId' && field !== 'brandId') return;
    let active = true;
    setOptionError(false);
    setOptions([]);
    loadOptions(field === 'categoryId' ? 1 : 2)
      .then(items => { if (active) setOptions(items); })
      .catch(() => { if (active) setOptionError(true); });
    return () => { active = false; };
  }, [field, revision]);

  const ids = new Set(selected.map(row => row.productId));
  const visible = onlySelected ? selected : rows;
  const checked = visible.filter(row => ids.has(row.productId)).length;
  function toggle(items: Product[], add: boolean) {
    const remove = new Set(items.map(row => row.productId));
    const next = add ? [...selected, ...items.filter(row => !ids.has(row.productId))]
      : selected.filter(row => !remove.has(row.productId));
    if (next.length > limit) return Toast.warning(t('一次最多选择 100 件商品'));
    setSelected(next);
    if (!next.length) setOnlySelected(false);
    if (!add) setDrafts(prev => Object.fromEntries(Object.entries(prev).filter(([id]) => !remove.has(Number(id)))));
  }

  function changeField(next: Field) {
    if (next === field) return;
    const change = () => { setField(next); setValue(''); setDrafts({}); };
    if (individual && Object.values(drafts).some(Boolean)) {
      confirmAction({ title: t('切换修改项？'), content: t('已填写的内容将被清空，已选商品会保留。'), onOk: change });
    } else change();
  }

  const invalidPrice = field === 'productPrice' && value !== '' && !/^\d{1,10}(\.\d{1,2})?$/.test(value);
  const duplicate = field === 'productSn' && new Set(selected.map(row =>
    drafts[row.productId]?.trim() || row.productSn)).size !== selected.length;
  const changes = selected.flatMap(row => {
    const next = individual ? drafts[row.productId]?.trim() : value.trim();
    if (!next || invalidPrice) return [];
    const same = field === 'productPrice' ? Number(next) === Number(row[field]) : next === String(row[field]);
    if (same) return [];
    const target = individual || field === 'productPrice' ? next : Number(next);
    return [{ productId: row.productId, [field]: target }];
  });
  const destination = field === 'productStatus' ? t(value === '1' ? '上架' : '下架')
    : field === 'productPrice' ? '¥' + value : options.find(option => String(option.value) === value)?.label;

  function submit() {
    if (!changes.length || duplicate || saving) return;
    confirmAction({
      title: t('确认修改 {count} 件商品？', { count: changes.length }),
      content: <div className="pbed-review">{changes.map(item => (
        <div key={item.productId}>
          <span>{selected.find(row => row.productId === item.productId)?.productName} · #{item.productId}</span>
          <strong>{label} → {individual ? drafts[item.productId].trim() : destination}</strong>
        </div>
      ))}</div>,
      okText: t('确认修改'), cancelText: t('返回检查'),
      onOk: async () => {
        setSaving(true);
        try {
          const ok = await apiPost<boolean>('/product/productBatch/productBatchEdit', { editItems: changes });
          if (!ok) throw new Error(t('修改失败'));
          Toast.success(t('批量修改已提交'));
          setSelected([]);
          setOnlySelected(false);
          setValue('');
          setDrafts({});
          setRevision(r => r + 1);
        } catch (err) {
          Toast.error(err instanceof Error ? err.message : t('修改失败，请检查商品后重试'));
        } finally { setSaving(false); }
      },
    });
  }

  return <div className="pbed">
    <div className="pbed-tabs">
      <button aria-pressed={!excel} onClick={() => setExcel(false)}><SquarePen size={16} />{t('在线修改')}</button>
      <button aria-pressed={excel} onClick={() => setExcel(true)}><FileSpreadsheet size={16} />{t('Excel 导入')}</button>
    </div>
    <div hidden={!excel}>{upload}</div>
    <div hidden={excel}>
      <div className="pbed-layout">
        <section className="pbed-panel">
          <header><b>1</b><h2>{t('选择商品')}</h2><small>{t('已选')} {selected.length} / {limit}</small></header>
          <div className="pbed-tools">
            <Input prefix={<Search size={16} />} placeholder={t('搜索商品名称或货号')} showClear
              value={keyword} onChange={v => { setKeyword(v); setOnlySelected(false); }} />
            <Button theme={onlySelected ? 'solid' : 'light'} disabled={!selected.length}
              onClick={() => setOnlySelected(!onlySelected)}>{t(onlySelected ? '全部商品' : '只看已选')}</Button>
          </div>
          <div className="pbed-head">
            <Checkbox disabled={!visible.length || (!onlySelected && (!!error || loading))}
              checked={!!checked && checked === visible.length} indeterminate={!!checked && checked < visible.length}
              onChange={e => toggle(visible, !!e.target.checked)}>{t(onlySelected ? '全部已选' : '本页全选')}</Checkbox>
            {selected.length > 0 && <button onClick={() => toggle(selected, false)}>{t('清空已选')}</button>}
          </div>
          <div className="pbed-list">
            {!onlySelected && loading ? <div className="pbed-empty"><Spin /></div>
              : !onlySelected && error ? <div className="pbed-empty">{error}<Button onClick={() => setRevision(r => r + 1)}>{t('重试')}</Button></div>
              : !visible.length ? <div className="pbed-empty"><Package size={32} />{t(query ? '没有匹配的商品' : '暂无商品')}</div>
              : visible.map(row => {
                const active = ids.has(row.productId);
                const image = row.picThumb || row.picUrl;
                return <label key={row.productId} className="pbed-row" data-active={active}>
                  <input type="checkbox" checked={active} onChange={() => toggle([row], !active)} />
                  <span className="pbed-photo"><Package size={19} />{image && <img src={image} alt="" onError={e => { e.currentTarget.hidden = true; }} />}</span>
                  <span className="pbed-name"><strong title={row.productName}>{row.productName}</strong><small>{row.productSn || '#' + row.productId}</small></span>
                  <span className="pbed-price">¥{Number(row.productPrice).toFixed(2)}<small data-live={row.productStatus === 1}>{t(row.productStatus === 1 ? '已上架' : '已下架')}</small></span>
                </label>;
              })}
          </div>
          {!onlySelected && !error && <footer><small>{t('共 {count} 件商品', { count: total })}</small>
            <Button aria-label={t('上一页')} icon={<ChevronLeft size={16} />} disabled={loading || page <= 1} onClick={() => setPage(page - 1)} />
            {page} / {Math.max(1, Math.ceil(total / pageSize))}
            <Button aria-label={t('下一页')} icon={<ChevronRight size={16} />} disabled={loading || page * pageSize >= total} onClick={() => setPage(page + 1)} />
          </footer>}
        </section>
        <section className="pbed-panel pbed-settings">
          <header><b>2</b><h2>{t('设置修改内容')}</h2></header>
          <div className="pbed-fields">
            {fields.map(([key, title, Icon]) => <button key={key} aria-pressed={key === field} onClick={() => changeField(key)}>
              <Icon size={18} />{t(title)}{key === field && <Check className="pbed-check" size={16} />}
            </button>)}
          </div>
          <div className="pbed-value">
            <strong>{individual ? t('逐件填写，留空保留原值') : t('统一修改为')}</strong>
            {individual ? !selected.length ? <small>{t('选择商品后即可填写新值')}</small> :
              <div className="pbed-inputs">{selected.map(row => <div key={row.productId}>
                <span>{row.productName} · #{row.productId}</span>
                <Input aria-label={label + row.productId} value={drafts[row.productId] || ''} placeholder={row[field] || label}
                  onChange={v => setDrafts({ ...drafts, [row.productId]: v })}
                  suffix={<Button size="small" theme="borderless" type="tertiary" aria-label={t('移除商品')} icon={<X size={14} />} onClick={() => toggle([row], false)} />} />
              </div>)}</div>
              : field === 'productStatus' ? <div className="pbed-status">{['1', '0'].map(v =>
                <button key={v} aria-pressed={v === value} onClick={() => setValue(v)}><i />{t(v === '1' ? '上架' : '下架')}</button>)}</div>
              : field === 'productPrice' ? <Input prefix="¥" placeholder={t('输入新售价')} value={value} onChange={setValue} />
              : optionError ? <Button onClick={() => setRevision(r => r + 1)}>{t('加载失败，点击重试')}</Button>
              : <Select key={field} filter style={{ width: '100%' }} placeholder={t('搜索或选择')} optionList={options}
                  value={value ? Number(value) : undefined} onChange={v => setValue(String(v))} />}
            {(invalidPrice || duplicate) && <small role="alert">{t(duplicate ? '商品货号不能重复' : '请输入非负金额，整数最多 10 位，最多两位小数')}</small>}
          </div>
          <div className="pbed-summary" aria-live="polite">
            <span>{t('待修改')} <b>{changes.length}</b> {t('件商品')}</span>
            <small>{t(!selected.length ? '请先选择需要修改的商品' : '仅提交有变化的商品，其他字段保持不变')}</small>
            <Button block theme="solid" size="large" disabled={!changes.length || duplicate} loading={saving} onClick={submit}>
              {t('预览修改')} <ArrowRight size={16} />
            </Button>
          </div>
        </section>
      </div>
    </div>
  </div>;
}
