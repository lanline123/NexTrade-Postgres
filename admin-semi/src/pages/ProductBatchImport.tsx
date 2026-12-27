import { useRef, useState } from 'react';
import { Button, Switch } from '@douyinfe/semi-ui';
import {
  AlertCircle, ArrowUpFromLine, BookOpen, CheckCircle2, ChevronDown, CloudUpload,
  Download, FileSpreadsheet, FolderTree, Info, RotateCcw, X,
} from 'lucide-react';
import { apiUpload } from '../api';
import { formatFileSize } from '../components/DeliveryFilesField';
import { confirmAction } from '../framework/confirm';
import { useI18n } from '../i18n';
import './productBatchImport.css';

type ImportResult = {
  addNum: number;
  updateNum: number;
  failNum: number;
  errorMsg?: string;
  errorList?: string[];
};

const tips = [
  ['商品名称与编码', '商品名称必填。新增商品可留空编码，系统会自动生成。', '轻量保温杯 500 mL'],
  ['商品分类', '填写已有分类名称，多级分类用 > 分隔。系统按末级名称匹配。', '家用电器 > 电视 > 平板电视'],
  ['上架状态', '填写 1 表示上架，0 表示下架。新增商品留空时默认上架。'],
  ['商品图片', '填写一张主图的完整网址。更新已有商品时保留原图。'],
  ['搜索关键词', '多个关键词用空格分隔。', '保温杯 便携 不锈钢'],
  ['品牌与分类', '导入时不会自动创建品牌或分类。新增商品的品牌可在导入后设置。'],
];

function ImportGuide() {
  const { t } = useI18n();
  return (
    <aside className="pbi-card pbi-guide">
      <h2><BookOpen size={18} />{t('填写指南')}</h2>
      <p>{t('保留模板首行表头，数据填在第一个工作表。')}</p>
      {tips.map(([label, description, example], index) => (
        <details key={label} open={index < 2}>
          <summary>{t(label)}<ChevronDown size={16} /></summary>
          <p>{t(description)}</p>
          {example && <div className="pbi-example">{t(example)}</div>}
        </details>
      ))}
    </aside>
  );
}

function ImportSummary({ result, onReset }: { result: ImportResult; onReset: () => void }) {
  const { t } = useI18n();
  const changed = result.addNum + result.updateNum;
  const issues = result.errorList ?? [];
  const warning = result.failNum > 0 || !!result.errorMsg || !changed || issues.length > 0;
  return (
    <div className="pbi-summary">
      <h2 role="status">
        {warning ? <AlertCircle size={20} /> : <CheckCircle2 size={20} />}
        {t(!changed ? '没有导入商品' : warning ? '导入完成，请检查明细' : '导入成功')}
      </h2>
      <dl>
        <div><dt>{t('新增')}</dt><dd>{result.addNum}</dd></div>
        <div><dt>{t('更新')}</dt><dd>{result.updateNum}</dd></div>
        <div><dt>{t('失败')}</dt><dd className={result.failNum ? 'pbi-danger' : ''}>{result.failNum}</dd></div>
      </dl>
      {result.errorMsg && <p>{result.errorMsg}</p>}
      {issues.length > 0 && (
        <details open>
          <summary>{t('失败明细')} ({issues.length})<ChevronDown size={16} /></summary>
          <ul tabIndex={0}>{issues.map((issue, i) => <li key={i}>{issue}</li>)}</ul>
        </details>
      )}
      {result.failNum > 0 && changed > 0 && <p>{t('已成功的商品无需重复导入。请修正失败记录后单独上传。')}</p>}
      <Button theme="solid" icon={<RotateCcw size={16} />} onClick={onReset}>{t('继续上传')}</Button>
    </div>
  );
}

export default function ProductBatchImport({ downloading, onDownload }: {
  downloading: boolean;
  onDownload: () => Promise<void>;
}) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [allowUnmatched, setAllowUnmatched] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);

  function select(files: FileList) {
    if (busy || !files.length) return;
    const next = files[0];
    const message = files.length !== 1 ? t('一次只能上传一个文件，请重新选择。')
      : /\.csv$/i.test(next.name) ? t('请用 Excel 打开 CSV，另存为 .xlsx 文件后上传。')
      : !/\.xlsx?$/i.test(next.name) ? t('请选择 .xls 或 .xlsx 格式的 Excel 文件。')
      : !next.size ? t('文件为空，请填写商品数据后重新上传。') : '';
    setError(message);
    setFile(message ? null : next);
  }

  function reset() {
    setFile(null);
    setError('');
    setResult(null);
    setAllowUnmatched(false);
  }

  function submit() {
    if (!file || busy) return;
    confirmAction({
      title: t('确认导入商品？'),
      content: <div className="pbi-confirm">
        <strong>{file.name}</strong>
        <p>{t('如果商品编码已存在，将更新对应商品的名称、售价和库存。')}</p>
        {allowUnmatched && <p>{t('未匹配到分类的新增商品将以未分类状态导入。')}</p>}
      </div>,
      okText: t('确认导入'),
      cancelText: t('返回检查'),
      onOk: async () => {
        setBusy(true);
        setError('');
        try {
          const data = await apiUpload<ImportResult>('/product/productBatch/productBatchModify', file, {
            isAutoCat: allowUnmatched ? '1' : '0', isAutoBrand: '0', isChangePic: '0', isUpload: '1',
          });
          if (![data?.addNum, data?.updateNum, data?.failNum].every(Number.isFinite)) {
            throw new Error(t('无法确认导入结果，请核对商品列表后再操作。'));
          }
          setResult(data);
        } catch (e) {
          setError(e instanceof Error ? e.message : t('上传失败，请检查文件后重试。'));
        } finally {
          setBusy(false);
        }
      },
    });
  }

  return (
    <div className="pbi">
      <section className="pbi-card pbi-main">
        <div className="pbi-template">
          <span className="pbi-sheet"><FileSpreadsheet size={24} /></span>
          <div><h2>{t('商品导入模板')}</h2><p>{t('按模板填写商品信息，每次建议不超过 2,000 条。')}</p></div>
          <Button icon={<Download size={16} />} loading={downloading} onClick={onDownload}>{t('下载模板')}</Button>
        </div>
        {result ? <ImportSummary result={result} onReset={reset} /> : (
          <>
            <div className="pbi-body">
              <h2>{t('上传商品文件')}</h2>
              <input hidden type="file" accept=".xls,.xlsx" ref={input} disabled={busy}
                onChange={e => { if (e.target.files) select(e.target.files); e.target.value = ''; }} />
              <div className="pbi-drop" data-drag={dragging} data-ready={!!file}
                onDragOver={e => { e.preventDefault(); if (!busy) setDragging(true); }}
                onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
                onDrop={e => { e.preventDefault(); setDragging(false); select(e.dataTransfer.files); }}>
                {!file ? (
                  <button type="button" className="pbi-choose" onClick={() => input.current?.click()}>
                    <span><CloudUpload size={28} strokeWidth={1.7} /></span>
                    <strong>{dragging ? t('松开即可选择文件') : <>{t('拖放文件到这里，或')}<b>{t('点击选择')}</b></>}</strong>
                    <small>{t('支持 .xlsx 和 .xls，每次上传一个文件')}</small>
                  </button>
                ) : (
                  <div className="pbi-file">
                    <FileSpreadsheet size={30} />
                    <div><strong title={file.name}>{file.name}</strong><p>{formatFileSize(file.size)} · {busy ? t('正在导入…') : t('已选择')}</p></div>
                    <Button theme="borderless" disabled={busy} onClick={() => input.current?.click()}>{t('更换')}</Button>
                    <Button theme="borderless" type="tertiary" aria-label={t('移除文件')} disabled={busy}
                      icon={<X size={17} />} onClick={() => { setFile(null); setError(''); }} />
                  </div>
                )}
              </div>
              {error && <div role="alert" className="pbi-danger"><AlertCircle size={16} />{error}</div>}
              <div className="pbi-option">
                <FolderTree size={19} />
                <div className="pbi-category-copy"><strong>{t('允许导入未分类商品')}</strong>
                  <p>{allowUnmatched
                    ? t('找不到分类时，先导入商品，稍后可手动分配分类。')
                    : t('找不到分类时，跳过该商品并在结果中列出。')}</p></div>
                <Switch aria-label={t('允许导入未分类商品')} checked={allowUnmatched} disabled={busy} onChange={setAllowUnmatched} />
              </div>
            </div>
            <footer>
              <p><Info size={15} />{t('相同商品编码会更新已有商品。')}</p>
              <Button theme="solid" size="large" disabled={!file || busy} loading={busy}
                icon={<ArrowUpFromLine size={17} />} onClick={submit}>{t(busy ? '正在导入' : '开始导入')}</Button>
            </footer>
          </>
        )}
      </section>
      <ImportGuide />
    </div>
  );
}
