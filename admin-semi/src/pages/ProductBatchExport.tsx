import { useEffect, useState } from 'react';
import { Button, Select, Toast } from '@douyinfe/semi-ui';
import { Boxes, ChevronDown, Download, FolderTree, Info, PackageCheck, PackageMinus, RotateCcw, Tags } from 'lucide-react';
import { apiGet, getContextHeaders, getToken } from '../api';
import ProductPicker from '../components/ProductPicker';
import { useI18n } from '../i18n';
import './productBatchExport.css';

const scopes = [
  { icon: Boxes, label: '全部商品', detail: '导出所有审核通过且已上架的商品' },
  { icon: FolderTree, label: '指定分类', detail: '包含所选分类及其全部子分类' },
  { icon: Tags, label: '指定品牌', detail: '仅导出所选品牌的商品' },
  { icon: PackageCheck, label: '指定商品', detail: '手动选择需要导出的商品' },
  { icon: PackageMinus, label: '排除商品', detail: '导出除所选商品以外的其他商品' },
];

// 与 product_batch_deal 生成的工作表列序一致。
const fields = [
  '商品编码', '商品名称', '商品图片', '商品分类', '配送方式', '快递运费模板', '是否上架（默认1）',
  '商品规格', '商品规格图', '规格编码', '规格条码', '商品详情图', '商品售价', '库存', '市场价',
  '商品条码', '搜索关键词', '商品描述', '成本价',
];

type Category = { categoryId: number; categoryName: string; children?: Category[] };
type Brand = { brandId: number; brandName: string };
type Option = { label: string; value: number };

async function loadOptions(scope: number) {
  if (scope === 1) {
    const data = await apiGet<Category[] | { records: Category[] }>('/product/category/getAllCategory');
    const options: Option[] = [];
    function walk(nodes: Category[], prefix = '') {
      for (const node of nodes) {
        const label = prefix + node.categoryName;
        options.push({ label, value: node.categoryId });
        if (node.children?.length) walk(node.children, label + ' / ');
      }
    }
    walk(Array.isArray(data) ? data : data.records);
    return options;
  }
  const data = await apiGet<{ records?: Brand[]; list?: Brand[] }>('/product/brand/list', { page: 1, size: 200 });
  return (data.records || data.list || []).map(({ brandId, brandName }) => ({ label: brandName, value: brandId }));
}

function SpreadsheetArt() {
  return (
    <svg className="pbe-art" width="180" height="112" viewBox="0 0 180 112" fill="none" aria-hidden="true">
      <g transform="rotate(10 100 52)">
        <rect x="67" y="14" width="70" height="85" rx="9" fill="#A9E5CE" />
      </g>
      <rect x="48" y="9" width="75" height="91" rx="9" fill="white" stroke="#A2D9C5" />
      <rect x="60" y="22" width="33" height="5" rx="2.5" fill="#24AB7D" />
      <rect x="60" y="34" width="51" height="50" rx="3" fill="#E2F6EF" />
      <path d="M60 38q0-4 4-4h43q4 0 4 4v7H60Z" fill="#59C39F" />
      <path d="M60 55h51M60 65h51M60 75h51M77 45v39M94 45v39" stroke="white" strokeWidth="2" />
      <rect x="31" y="48" width="38" height="38" rx="7" fill="#108760" />
      <path d="m43 58 14 18m0-18L43 76" stroke="white" strokeWidth="4" strokeLinecap="round" />
      <circle cx="123" cy="83" r="19" fill="#20B785" stroke="white" strokeWidth="3" />
      <path d="M123 74v17m-7-7 7 7 7-7" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M27 23v10m-5-5h10m119 12v12m-6-6h12" stroke="#65CBA9" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export default function ProductBatchExport({ downloadBlob }: {
  downloadBlob: (response: Response, filename: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const [scope, setScope] = useState(0);
  const [ids, setIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [options, setOptions] = useState<Option[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const filename = t('商品批量导出.xlsx');
  const ready = !busy && (scope === 0 || ids.length > 0);

  useEffect(() => {
    if (scope !== 1 && scope !== 2) return;
    let active = true;
    setLoadState('loading');
    loadOptions(scope).then((items) => {
      if (!active) return;
      setOptions(items);
      setLoadState('ready');
    }).catch(() => { if (active) setLoadState('error'); });
    return () => { active = false; };
  }, [scope, retry]);

  const changeScope = (next: number) => {
    setScope(next);
    setOptions([]);
    setIds([]);
    setLoadState('loading');
  };

  async function submit() {
    if (!ready) return;
    setBusy(true);
    try {
      const params = new URLSearchParams({ dealRange: String(scope) });
      if (scope) params.set('rangeIds', ids.join(','));
      const response = await fetch('/adminapi/product/productBatch/productBatchDeal?' + params, {
        headers: { ...getContextHeaders(), Authorization: `Bearer ${getToken()}` },
      });
      await downloadBlob(response, filename);
      Toast.success({ content: t('文件已生成，下载已开始') });
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('导出失败') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pbe">
      <div className="pbe-layout">
        <section className="pbe-panel pbe-config">
          <div className="pbe-heading">
            <h2>{t('导出范围')}</h2>
            <Button theme="borderless" type="tertiary" icon={<RotateCcw size={15} />}
              disabled={busy || scope === 0} onClick={() => changeScope(0)}>{t('重置')}</Button>
          </div>
          <div role="radiogroup" aria-label={t('导出范围')} className="pbe-choices">
            {scopes.map(({ icon: Icon, label, detail }, index) => (
              <div className="pbe-choice" key={label} data-active={scope === index}>
                <label>
                  <span className="pbe-icon"><Icon size={21} strokeWidth={1.8} /></span>
                  <span><strong>{t(label)}</strong><small>{t(detail)}</small></span>
                  <input type="radio" name="product-export-range" checked={scope === index} disabled={busy}
                    onChange={() => changeScope(index)} />
                </label>
                {scope === index && scope !== 0 && (
                  <div className="pbe-selection">
                    {scope >= 3 ? (
                      <ProductPicker value={ids} onChange={setIds} max={500} allowSelectAll disabled={busy} />
                    ) : loadState === 'error' ? (
                      <div role="alert">{t('选项加载失败')} <Button onClick={() => setRetry(n => n + 1)}>{t('重试')}</Button></div>
                    ) : (
                      <Select style={{ width: '100%' }} multiple filter showClear maxTagCount={3}
                        loading={loadState === 'loading'} disabled={busy || loadState !== 'ready'}
                        placeholder={scope === 1 ? t('选择分类') : t('选择品牌')}
                        value={ids} optionList={options}
                        onChange={value => setIds(Array.isArray(value) ? value.map(Number) : [])} />
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
        <aside className="pbe-panel pbe-summary">
          <div className="pbe-preview">
            <SpreadsheetArt />
            <strong>{filename}</strong>
          </div>
          <div className="pbe-body">
            <dl aria-live="polite">
              <div><dt>{t('导出范围')}</dt><dd>{t(scopes[scope].label)}{scope !== 0 && ` (${ids.length})`}</dd></div>
              <div><dt>{t('文件格式')}</dt><dd>Excel (.xlsx)</dd></div>
            </dl>
            <details>
              <summary><span>{t('导出字段')}</span><b>{t('共 {count} 列', { count: fields.length })}<ChevronDown size={15} /></b></summary>
              <ol>{fields.map(name => <li key={name}>{t(name)}</li>)}</ol>
            </details>
            <Button block theme="solid" size="large" icon={<Download size={18} />} disabled={!ready}
              loading={busy} onClick={submit}>{busy ? t('正在导出…') : t('导出 Excel')}</Button>
            <div className="pbe-tip"><Info size={16} /><span>{t('仅导出审核通过且已上架的商品。多规格商品按规格分行显示。')}</span></div>
          </div>
        </aside>
      </div>
    </div>
  );
}
