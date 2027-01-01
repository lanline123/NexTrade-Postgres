import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Input, InputNumber, Switch } from '@douyinfe/semi-ui';
import { Check, Coins, Download, Images, MessageSquareText, Package, Settings2, Store } from 'lucide-react';
import { useI18n } from '../i18n';
import ProductSettingsPreview from './ProductSettingsPreview';
import './product-settings.css';

const tabs = [
  ['基础与录入', Settings2, ['dollarSign', 'dollarSignCn', 'snPrefix', 'customProductNameLength', 'marketPriceRate', 'productEditStockModify', 'specImageMode']],
  ['展示与评价', Store, ['showSelledCount', 'showMarketprice', 'showSkuStock', 'isEnquiry', 'bulkPurchase', 'enableAttributeFilter', 'productCommentEnabled', 'anonymousCommentEnabled']],
  ['图片下载', Download, ['productRawImageDownloadEnabled', 'productRawImageDownloadChannels', 'productRawImageDownloadScopes']],
] as const;
const channels = 'productRawImageDownloadChannels';
const scopes = 'productRawImageDownloadScopes';
type Props = {
  values: Record<string, unknown>;
  changed: Set<string>;
  update: (key: string, value: unknown) => void;
  options?: Record<string, { label: string; value: number | string }[]>;
  normalizeNumber: (key: string, value: unknown) => number;
  resetVersion: number;
};

export default function ProductSettings({ values, changed, update, options, normalizeNumber, resetVersion }: Props) {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = root.current!;
    const reveal = (e: Event) => setActive(Number((e.target as HTMLElement).dataset.searchReveal));
    node.addEventListener('search-reveal', reveal);
    return () => node.removeEventListener('search-reveal', reveal);
  }, []);

  const on = (key: string) => Number(values[key]) === 1;
  const text = (key: string) => String(values[key] ?? '');
  const selected = (key: string) => Array.isArray(values[key]) ? values[key].map(String)
    : text(key).split(',').map(v => v.trim()).filter(Boolean);
  const stockPolicy = Number(values.showSkuStock ?? 2);
  const downloads = on('productRawImageDownloadEnabled');
  const price = (amount: number) => text('dollarSign') + amount.toFixed(2);
  const market = Number(values.marketPriceRate || 0) * 100;
  function row(key: string, label: string, hint: string, control?: ReactNode, disabled = false) {
    const multi = key === channels || key === scopes;
    const error = multi && downloads && !selected(key).length;
    return <div className={'ps-row' + (multi ? ' ps-multi' : '')} data-search-target={'config:' + key}
      data-changed={changed.has(key)} data-download-error={error} data-disabled={disabled}>
      <div><strong>{t(label)}</strong><p>{t(hint)}</p></div>
      {control ?? <Switch aria-label={t(label)} checked={on(key)} disabled={disabled}
        onChange={checked => update(key, Number(checked))} />}
      {error && <span role="alert">{t(key === channels ? '请至少选择一个渠道' : '请至少选择一种图片')}</span>}
    </div>;
  }
  function input(key: string, label: string, hint: string, placeholder: string) {
    return row(key, label, hint, <Input aria-label={t(label)} value={text(key)} placeholder={placeholder}
      onChange={value => update(key, value)} />);
  }
  function number(key: string, label: string, hint: string, unit: string, max?: number) {
    return row(key, label, hint, <InputNumber key={resetVersion} aria-label={t(label)} innerButtons
      min={0} max={max} precision={max ? 0 : 1} step={max ? 1 : 0.1} suffix={t(unit)}
      value={text(key)} onChange={v => update(key, normalizeNumber(key, v))} />);
  }
  function choices(key: string, label: string, hint: string) {
    const current = selected(key);
    return row(key, label, hint, <div className="ps-options" role="group" aria-label={t(label)}>
      {options?.[key]?.map(({ label: name, value }) => {
        const id = String(value);
        const checked = current.includes(id);
        return <button key={id} type="button" disabled={!downloads} aria-pressed={checked} onClick={() => {
          const next = checked ? current.filter(v => v !== id) : [...current, id];
          update(key, Array.isArray(values[key]) ? next : next.join(','));
        }}><span>{checked && <Check size={12} strokeWidth={3} />}</span>{t(name)}</button>;
      })}
    </div>, !downloads);
  }
  const summary = (key: string) => options?.[key]?.filter(o => selected(key).includes(String(o.value)))
    .map(o => t(o.label)).join('、') || t('未选择');
  return <div className="product-settings" ref={root}>
    <nav aria-label={t('商品设置')}>
      {tabs.map(([label, Icon, keys], i) => <button key={label} type="button" aria-pressed={active === i}
        onClick={() => setActive(i)}><Icon size={17}/>{t(label)}
        {keys.some(key => changed.has(key)) && <i aria-label={t('未保存')}/>}</button>)}
    </nav>
    <div className="ps-layout">
      <div data-search-reveal="0" hidden={active !== 0}>
        <section>
          <h3><Coins/>{t('货币与价格')}</h3>
          {input('dollarSign', '货币符号', '显示在商品价格前，如 ¥、$、€。', '¥')}
          {input('dollarSignCn', '货币中文名称', '填写货币单位，如元、美元或欧元。', t('元'))}
          {number('marketPriceRate', '市场价换算', '录入商品时，市场价按售价乘以此倍数计算。', '倍')}
        </section>
        <section>
          <h3><Package/>{t('商品录入与编辑')}</h3>
          {input('snPrefix', '商品货号前缀', '用于自动生成商品货号。', 'SN')}
          {number('customProductNameLength', '商品名称长度', '适用于新增和编辑商品，最多 750 个字。', '字', 750)}
          {row('productEditStockModify', '允许直接修改库存', '关闭后，已有商品只能通过库存调整修改库存。')}
          {row('specImageMode', '规格图片', '选择允许上传图片的规格组。', <div className="ps-segment" role="group" aria-label={t('规格图片')}>
            {options?.specImageMode?.map(({ value }) => <button key={value} type="button"
              aria-pressed={Number(values.specImageMode) === value} onClick={() => update('specImageMode', value)}>
              {t(value === 2 ? '全部规格' : '仅第一组')}</button>)}
          </div>)}
        </section>
      </div>
      <div data-search-reveal="1" hidden={active !== 1}>
        <section>
          <h3><Store/>{t('商城展示')}</h3>
          {row('showSelledCount', '显示销量', '在商品详情页展示已售数量。')}
          {row('showMarketprice', '显示市场价', '在售价旁显示划线市场价。')}
          {row('showSkuStock', '显示规格库存',
            stockPolicy === 0 ? '隐藏库存数量，仍提示缺货并限制购买数量。' : stockPolicy === 1 ? '在移动端购买和加购弹窗中显示所选规格的库存数量。' :
              '自动模式下，实物商品库存低于 10 件时显示，非实物商品始终显示。',
            <div className="ps-segment" role="group" aria-label={t('显示规格库存')}>
              {options?.showSkuStock?.map(({ label, value }) => <button key={value} type="button"
                aria-pressed={stockPolicy === Number(value)} onClick={() => update('showSkuStock', Number(value))}>
                {t(label)}</button>)}
            </div>)}
          {row('isEnquiry', '商品询价', '在商城展示询价入口。')}
          {row('bulkPurchase', '批量采购', '买家可以一次选择多个规格下单。')}
          {row('enableAttributeFilter', '属性筛选', '在商品列表中显示属性筛选条件。')}
        </section>
        <section>
          <h3><MessageSquareText/>{t('商品评价')}</h3>
          {row('productCommentEnabled', '允许商品评价', '关闭后隐藏评价入口，买家无法提交评价。')}
          {row('anonymousCommentEnabled', '允许匿名评价', on('productCommentEnabled') ? '买家发表评价时可选择隐藏身份。' : '请先开启商品评价。', undefined, !on('productCommentEnabled'))}
        </section>
      </div>
      <div data-search-reveal="2" hidden={active !== 2}>
        <section>
          <h3><Images/>{t('商品图片下载')}</h3>
          {row('productRawImageDownloadEnabled', '允许下载原图', '买家可在商品详情页下载原图压缩包。')}
          {choices(channels, '开放渠道', '选择显示下载入口的客户端。')}
          {choices(scopes, '自动打包范围', '选择每件商品压缩包中包含的图片类型。')}
        </section>
      </div>
      <aside>
        <ProductSettingsPreview draft={{
          dollarSign: text('dollarSign'), marketPriceRate: Number(values.marketPriceRate || 0),
          showMarketprice: on('showMarketprice'), showSelledCount: on('showSelledCount'),
          productCommentEnabled: on('productCommentEnabled'),
        }}/>
        <details className="ps-summary">
          <summary>{t("查看设置摘要")}</summary>
          <dl>
          {active === 0 ? <>
            <dt>{t('货币单位')}</dt><dd>{text('dollarSignCn') || '—'}</dd>
            <dt>{t('售价 100 时的市场价')}</dt><dd>{market > 0 ? price(market) : '—'}</dd>
            <dt>{t('货号示例')}</dt><dd>{text('snPrefix')}000128</dd>
            <dt>{t('规格图片')}</dt><dd>{t(on('specImageMode') ? '仅第一组' : '全部规格')}</dd>
          </> : active === 1 ? <>
            <dt>{t('商品询价')}</dt><dd>{t(on('isEnquiry') ? '已开启' : '已关闭')}</dd>
            <dt>{t('批量采购')}</dt><dd>{t(on('bulkPurchase') ? '已开启' : '已关闭')}</dd>
            <dt>{t('属性筛选')}</dt><dd>{t(on('enableAttributeFilter') ? '显示' : '隐藏')}</dd>
            <dt>{t('商品评价')}</dt><dd>{t(!on('productCommentEnabled') ? '已关闭' : on('anonymousCommentEnabled') ? '可匿名评价' : '不允许匿名')}</dd>
          </> : <>
            <dt>{t('开放渠道')}</dt><dd>{downloads ? summary(channels) : t('已关闭')}</dd>
            <dt>{t('打包范围')}</dt><dd>{downloads ? summary(scopes) : '—'}</dd>
          </>}
          </dl>
        </details>
      </aside>
    </div>
  </div>;
}
