import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Spin } from '@douyinfe/semi-ui';
import { Eye } from 'lucide-react';
import { useI18n } from '../i18n';
import ProductPickerModal from '../components/ProductPickerModal';
import { EMBED_ORIGIN, EMBED_URL } from './decorateEditorH5/components/canvasBridge';
import type { ProductPreviewSettings } from '../../../shared/product-detail/previewSettings';

type Template = { type: string; module: Record<string, unknown> };
const standard: Template = { type: 'productDetailA1', module: {} };

async function publishedTemplate(signal: AbortSignal): Promise<Template> {
  const response = await fetch('/api/home/home/h5ProductDetail', { signal });
  if (!response.ok) throw new Error();
  const body = await response.json();
  const list = body.data?.moduleList ?? body.moduleList;
  const item = Array.isArray(list) && list.find(m => /^productDetailA[123]$/.test(m?.type));
  if (!item) return standard;
  const module = typeof item.module === 'string' ? JSON.parse(item.module) : item.module;
  return { type: item.type, module: module ?? {} };
}

function PreviewFrame({ productId, draft }: { productId: number; draft: ProductPreviewSettings }) {
  const { t } = useI18n();
  const frame = useRef<HTMLIFrameElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(300);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<'loading' | 'shown' | 'failed'>('loading');
  const [template, setTemplate] = useState<Template>();
  const seq = useRef(0);

  useLayoutEffect(() => {
    const controller = new AbortController();
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(viewport.current!);
    const receive = (event: MessageEvent) => {
      if (event.origin !== EMBED_ORIGIN || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === 'decorate-ready') setReady(true);
      if (event.data?.type === 'decorate-rendered' && event.data.seq === seq.current) setStatus('shown');
    };
    window.addEventListener('message', receive);
    const timer = window.setTimeout(() => {
      setStatus(current => current === 'loading' ? 'failed' : current);
      controller.abort();
    }, 15000);
    const templateTimer = window.setTimeout(() => controller.abort(), 6000);
    publishedTemplate(controller.signal).then(setTemplate).catch(() => setTemplate(standard))
      .finally(() => window.clearTimeout(templateTimer));
    return () => {
      controller.abort();
      window.clearTimeout(templateTimer);
      observer.disconnect();
      window.clearTimeout(timer);
      window.removeEventListener('message', receive);
    };
  }, []);

  const { dollarSign, marketPriceRate, showMarketprice, showSelledCount, productCommentEnabled } = draft;
  useEffect(() => {
    if (!ready || !template) return;
    const settingsPreview = { dollarSign, marketPriceRate, showMarketprice, showSelledCount, productCommentEnabled };
    frame.current?.contentWindow?.postMessage({
      type: 'decorate-data', seq: ++seq.current, pageType: 8, previewProductId: productId,
      moduleList: [{ type: template.type, isShow: true, module: { ...template.module, settingsPreview } }],
    }, EMBED_ORIGIN);
  }, [ready, template, productId, dollarSign, marketPriceRate, showMarketprice, showSelledCount, productCommentEnabled]);

  return <div className="ps-viewport" ref={viewport} style={{ height: width * 680 / 390 }}>
    <iframe ref={frame} title={t('移动端商品详情预览')} src={EMBED_URL}
      style={{ transform: 'scale(' + width / 390 + ')' }} />
    {status !== 'shown' && <div className="ps-loading" role="status">
      {status === 'loading' ? <><Spin/>{t('正在加载商品详情…')}</> : t('暂时无法加载预览，请重试。')}
    </div>}
  </div>;
}

export default function ProductSettingsPreview({ draft }: { draft: ProductPreviewSettings }) {
  const { t } = useI18n();
  const [productId, setProductId] = useState(0);
  const [picker, setPicker] = useState(false);
  const [version, setVersion] = useState(0);
  return <>
    <h3><Eye/>{t('商品详情预览')}<button type="button" onClick={() => setPicker(true)}>
      {t(productId ? '更换商品' : '选择商品')}</button></h3>
    <PreviewFrame key={version + '-' + productId} productId={productId} draft={draft}/>
    <div className="ps-caption">
      {productId ? <button type="button" onClick={() => setProductId(0)}>{t('恢复示例')}</button> : t('示例商品')}
      <button type="button" onClick={() => setVersion(v => v + 1)}>{t('刷新预览')}</button>
    </div>
    {picker && <ProductPickerModal visible selectedIds={productId ? [productId] : []} multiple={false} max={1}
      onOk={ids => { if (ids[0]) setProductId(ids[0]); setPicker(false); }} onCancel={() => setPicker(false)} />}
  </>;
}
