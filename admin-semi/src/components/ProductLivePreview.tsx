import { ruleOf, amountOf, timeText } from './PresaleEditor';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Spin, Toast } from '@douyinfe/semi-ui';
import { Maximize2, Minimize2, Smartphone, X, Check } from 'lucide-react';
import { EMBED_ORIGIN, EMBED_URL } from '../pages/decorateEditorH5/components/canvasBridge';
import { useI18n } from '../i18n';
import { enabledSkus, summary, type Fields } from './productEditorModel';
import { useRelatedRows, type Entry } from './ProductPanels';
import { previewBlocks } from './ProductStory';
import type { ProductRow } from './ProductPickerModal';

import { publishedTemplate, standard, type Template } from './productPreviewTemplate';

// Only buyer-facing fields cross the iframe boundary. Do not spread an admin DTO or SKU here.
export function buyerDraft(
  v: Fields,
  productId: number | undefined,
  services: Entry[],
  related: ProductRow[],
  trialKey?: string,
  description = previewBlocks(v.productDesc),
) {
  const { price, stock } = summary(v),
    skus = enabledSkus(v);
  const trial = skus.find((s) => s.key === trialKey);
  const selected = trial || skus.find((s) => s.isDefault) || skus[0];
  const trialPic = (v.matrix || [])
    .map(
      (axis: Fields, i: number) =>
        axis.choices.find((c: Fields) => c.id === trial?.choiceIds?.[i])?.meta?.attrPic,
    )
    .find(Boolean);
  const pictures: string[] = trialPic
    ? [trialPic, ...v.gallery.filter((url: string) => url !== trialPic)]
    : v.gallery;
  const productPrice = String(trial?.skuPrice ?? (price || 0));
  const rule = ruleOf(v);
  const presaleInfo =
    [1,3].includes(v.productType) && v.saleMode
      ? {
          ...rule,
          saleMode: v.saleMode,
          depositAmount: v.saleMode === 2 ? amountOf(rule, +productPrice) : 0,
          deliveryDate: timeText(rule.deliveryDate, true),
          finalPaymentStartTime: timeText(rule.finalPaymentStartTime),
          finalPaymentEndTime: timeText(rule.finalPaymentEndTime),
        }
      : undefined;
  const product = {
    presaleInfo,
    productId: productId || 0,
    productName: v.productName || '未命名商品',
    productBrief: v.productBrief,
    productType: v.productType,
    productStatus: v.productStatus,
    productPrice,
    productStock: presaleInfo && rule.deliveryType === 3 ? rule.restockLimit : trial?.skuStock ?? (stock || 0),
    marketPrice: String(selected?.marketPrice || v.marketPrice || 0),
    isInquiry: Number(!!(trial?.isInquiry ?? v.isInquiry)),
    virtualSales: Number(v.virtualSales) || 0,
    saleMode: v.saleMode,
    isBuy: 0,
    paidContent: [],
    fixedShippingType: v.freight === 'template' ? 2 : 1,
    fixedShippingFee: v.freight === 'fixed' ? String(v.fixedShippingFee) : '0',
  };
  return {
    detailLoaded: true,
    product,
    productPrice,
    productStock: product.productStock,
    picList: pictures.map((picUrl: string) => ({ picUrl, picLarge: picUrl })),
    videoList: v.productVideo ? [{ videoUrl: v.productVideo }] : [],
    descArr: description,
    skuLabel: selected?.skuValue || '',
    serviceList: v.productServiceIds.map((id: number) => {
      const entry = services.find((x) => x.value === id);
      return {
        productServiceId: id,
        productServiceName: entry?.label || '#' + id,
        productServiceDesc: entry?.description || '',
        icoImg: entry?.image || '',
      };
    }),
    attrList: {
      specImages: v.specImages,
      spe: [],
      normal: v.parameters
        .filter((p: Fields) => p.attrName && p.attrValue)
        .map(({ attrName, attrValue }: Fields, i: number) => ({
          attrName,
          attrList: [{ attrName, attrValue, attrType: 0, attributesId: i + 1 }],
        })),
    },
    related: related.map(({ productId, productName, picUrl, picThumb, productPrice }) => ({
      productId,
      productName,
      picUrl,
      picThumb,
      productPrice,
    })),
  };
}
const targets: Record<string, string> = {
  price: 'sku',
  fulfill: 'sku',
  detail: 'detail',
  service: 'service',
  related: 'related',
  sales: 'delivery',
};
export default function ProductLivePreview({
  v,
  productId,
  services,
  active,
  expanded,
  setExpanded,
  focusKey,
  request,
}: {
  request?: { target: string; index?: number };
  focusKey?: string;
  v: Fields;
  productId?: number;
  services?: Entry[];
  active: string;
  expanded: boolean;
  setExpanded: (b: boolean) => void;
}) {
  const { t } = useI18n(),
    frame = useRef<HTMLIFrameElement>(null),
    seq = useRef(0);
  const [ready, setReady] = useState(false),
    [shown, setShown] = useState(false),
    [failed, setFailed] = useState(false),
    [attempt, retry] = useState(0);
  const [template, setTemplate] = useState<Template>();
  const rows = useRelatedRows(v.productRelated);
  const [trial, setTrial] = useState<string>();
  const [choosing, choose] = useState(false);
  const handled = useRef<typeof request>(undefined);
  useEffect(() => {
    if (!shown || !request || request === handled.current) return;
    if (
      (request.target === 'services' && active !== 'service') ||
      (['paragraph','parameters'].includes(request.target) && active !== 'detail')
    )
      return;
    const timer = setTimeout(() => {
      handled.current = request;
      frame.current?.contentWindow?.postMessage({ type: 'product-editor-focus', ...request }, EMBED_ORIGIN);
    }, 220);
    return () => clearTimeout(timer);
  }, [request, shown, active]);
  const skus = enabledSkus(v);
  const description = useMemo(() => previewBlocks(v.productDesc), [v.productDesc]);

  function jump(target: string) {
    frame.current?.contentWindow?.postMessage({ type: 'product-editor-scroll', target }, EMBED_ORIGIN);
  }
  useEffect(() => {
    const c = new AbortController();
    const timeout = setTimeout(() => c.abort(), 5000);
    publishedTemplate(c.signal)
      .then(setTemplate)
      .catch(() => setTemplate(standard))
      .finally(() => clearTimeout(timeout));
    return () => {
      clearTimeout(timeout);
      c.abort();
    };
  }, []);
  useEffect(() => {
    function receive(e: MessageEvent) {
      if (e.origin !== EMBED_ORIGIN || e.source !== frame.current?.contentWindow) return;
      if (e.data?.type === 'product-editor-service-unavailable') {
        Toast.info(t('当前商城模板未展示服务入口'));
        return;
      }
      if (e.data?.type === 'product-editor-sku') {
        choose(true);
        return;
      }
      if (e.data?.type === 'decorate-ready') {
        if (!e.data.productEditor) {
          setFailed(true);
          return;
        }
        setReady(true);
      }
      if (e.data?.type === 'decorate-rendered' && e.data.seq === seq.current) {
        setShown(true);
        setFailed(false);
      }
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);
  useEffect(() => {
    if (!shown) {
      const timer = setTimeout(() => setFailed(true), 15000);
      return () => clearTimeout(timer);
    }
  }, [attempt, shown]);
  const serialized = useMemo(
    () => JSON.stringify(buyerDraft(v, productId, services || [], rows, focusKey ?? trial, description)),
    [v, services, productId, rows, trial, description, focusKey],
  );
  useEffect(() => {
    if (!ready || !template) return;
    const timer = setTimeout(
      () =>
        frame.current?.contentWindow?.postMessage(
          {
            type: 'decorate-data',
            seq: ++seq.current,
            pageType: 8,
            moduleList: [
              {
                type: template.type,
                isShow: true,
                module: { ...template.module, editorDraft: JSON.parse(serialized) },
              },
            ],
          },
          EMBED_ORIGIN,
        ),
      120,
    );
    return () => clearTimeout(timer);
  }, [serialized, ready, template]);
  useEffect(() => {
    choose(false);
    if (!shown) return;
    const target = targets[active] || 'image';
    jump(target);
    // The iframe receives updated SKU data after the tab switch.
    if (target !== 'detail') return;
    const timer = setTimeout(() => jump(target), 275);
    return () => clearTimeout(timer);
  }, [active, shown]);
  return (
    <aside className={'pw-preview' + (expanded ? ' pw-expanded' : '')}>
      <div>
        <header>
          <Smartphone size={17} />
          <strong>{t('商城预览')}</strong>
          <i data-ready={shown} />
          <small>H5 · {template === standard ? t('标准版') : template?.type.slice(-2)}</small>
          <Button
            type="tertiary"
            theme="borderless"
            aria-label={t(expanded ? '收起预览' : '放大预览')}
            icon={expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            onClick={() => setExpanded(!expanded)}
          />
        </header>
        <div className="pw-viewport">
          <iframe ref={frame} key={attempt} title={t('移动端商品详情预览')} src={EMBED_URL} />
          {choosing && skus.length > 0 && (
            <div className="pw-trial" onClick={() => choose(false)}>
              <div onClick={(e) => e.stopPropagation()}>
                <header>
                  <strong>{t('试选规格')}</strong>
                  <Button
                    theme="borderless"
                    type="tertiary"
                    icon={<X size={16} />}
                    aria-label={t('关闭')}
                    onClick={() => choose(false)}
                  />
                </header>
                {skus.map((s) => (
                  <button
                    type="button"
                    aria-pressed={s.key === trial}
                    key={s.key}
                    onClick={() => {
                      setTrial(s.key);
                      choose(false);
                      jump('price');
                    }}
                  >
                    <span>
                      {s.skuValue}
                      <small>
                        {t('库存')} {s.skuStock || 0}
                      </small>
                    </span>
                    {s.isInquiry ? t('询价') : '¥ ' + Number(s.skuPrice || 0).toFixed(2)}
                    {s.key === trial && <Check size={16} />}
                  </button>
                ))}
                <Button
                  theme="borderless"
                  onClick={() => {
                    setTrial(undefined);
                    choose(false);
                    jump('image');
                  }}
                >
                  {t('恢复默认展示')}
                </Button>
              </div>
            </div>
          )}
          {!shown && (
            <div>
              {failed ? (
                <>
                  <span>{t('商城预览暂不可用')}</span>
                  <Button
                    onClick={() => {
                      setFailed(false);
                      setReady(false);
                      retry((n) => n + 1);
                    }}
                  >
                    {t('重新加载')}
                  </Button>
                </>
              ) : (
                <Spin />
              )}
            </div>
          )}
        </div>
        <footer>
          {[
            ['image', '顶部'],
            ['sku', '规格'],
            ['service', '服务'],
            ['related', '推荐'],
            ['detail', '详情'],
          ].map(([key, title]) => (
            <button key={key} onClick={() => (key === 'sku' && skus.length ? choose(true) : jump(key))}>
              {t(title)}
            </button>
          ))}
        </footer>
      </div>
    </aside>
  );
}
