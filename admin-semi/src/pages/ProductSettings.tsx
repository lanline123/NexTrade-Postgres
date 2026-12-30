import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Input, InputNumber, Switch } from '@douyinfe/semi-ui';
import { Check, Coins, Download, Eye, Images, MessageSquareText, Package, Settings2, Store } from 'lucide-react';
import { useI18n } from '../i18n';
import './product-settings.css';

const tabs = [
  ['基础与录入', Settings2, ['dollarSign', 'dollarSignCn', 'snPrefix', 'customProductNameLength', 'marketPriceRate', 'productEditStockModify', 'specImageMode']],
  ['展示与评价', Store, ['showSelledCount', 'showMarketprice', 'isEnquiry', 'bulkPurchase', 'enableAttributeFilter', 'productCommentEnabled', 'anonymousCommentEnabled']],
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

function CameraSample() {
  return <svg className="ps-art" viewBox="0 0 320 170" aria-hidden="true">
    <defs>
      <linearGradient id="ps-metal" x2="0.2" y2="1"><stop stopColor="#fff"/><stop offset=".5" stopColor="#d5deeb"/><stop offset="1" stopColor="#97a8bf"/></linearGradient>
      <linearGradient id="ps-case" x2="1" y2=".2"><stop stopColor="#344e85"/><stop offset=".3" stopColor="#5477bc"/><stop offset="1" stopColor="#233867"/></linearGradient>
      <radialGradient id="ps-lens" cx=".35" cy=".3"><stop stopColor="#79a2d9"/><stop offset=".38" stopColor="#314e80"/><stop offset=".73" stopColor="#101d3b"/><stop offset="1" stopColor="#334563"/></radialGradient>
      <filter id="ps-blur" x="-50%" y="-200%" width="200%" height="500%"><feGaussianBlur stdDeviation="6"/></filter>
    </defs>
    <ellipse cx="162" cy="142" rx="82" ry="6" filter="url(#ps-blur)" fill="#243a68" opacity=".28"/>
    <g transform="rotate(-9 160 85)">
      <rect x="97" y="32" width="28" height="12" rx="4" fill="url(#ps-metal)"/>
      <rect x="199" y="32" width="19" height="10" rx="3" fill="#334361"/>
      <path d="M133 45l10-17q2-4 7-4h28q5 0 7 4l10 17" fill="url(#ps-metal)"/>
      <rect x="81" y="39" width="158" height="92" rx="13" fill="url(#ps-metal)"/>
      <rect x="81" y="63" width="158" height="61" rx="6" fill="url(#ps-case)"/>
      <rect x="81" y="60" width="31" height="66" rx="9" fill="url(#ps-case)" stroke="#283c66" strokeWidth=".6"/>
      <rect x="149" y="30" width="30" height="8" rx="2" fill="#344361"/>
      <rect x="206" y="46" width="21" height="10" rx="3" fill="#fff"/>
      <circle cx="110" cy="51" r="4" fill="#e78d54"/>
      <circle cx="166" cy="86" r="46" fill="#142444" opacity=".4"/>
      <circle cx="169" cy="83" r="45" fill="url(#ps-metal)"/>
      <circle cx="169" cy="83" r="41" fill="#263651" stroke="#182037" strokeWidth="2"/>
      <circle cx="169" cy="83" r="37" fill="none" stroke="#8694af" strokeDasharray="1 2"/>
      <circle cx="169" cy="83" r="31" fill="url(#ps-lens)" stroke="#101a30" strokeWidth="4"/>
      <circle cx="169" cy="83" r="18" fill="#0e1a33" stroke="#50658b"/>
      <ellipse cx="160" cy="72" rx="10" ry="6" fill="#c6eaff" opacity=".42" transform="rotate(-32 160 72)"/>
      <circle cx="180" cy="94" r="4" fill="#73a7ec" opacity=".55"/>
    </g>
  </svg>;
}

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
        <h3><Eye/>{t('商品预览')}<small>{t('示例数据')}</small></h3>
        <div className="ps-sample">
          <CameraSample/>
          <div className="ps-details">
            <div className="ps-price"><b>{price(100)}</b>
              {on('showMarketprice') && market > 0 && <del>{price(market)}</del>}
              {on('showSelledCount') && <span>{t('已售 128 件')}</span>}
            </div>
            <strong>{t('复古数码相机 · 雾霾蓝')}</strong>
            <p>{t('货号')} {text('snPrefix')}000128</p>
            <div className="ps-tags">
              {on('isEnquiry') && <span>{t('询价')}</span>}
              {on('bulkPurchase') && <span>{t('批量采购')}</span>}
              {downloads && selected(channels).length > 0 && selected(scopes).length > 0 && <span>{t('下载原图')}</span>}
            </div>
          </div>
        </div>
        <dl>
          {active === 0 ? <>
            <dt>{t('货币单位')}</dt><dd>{text('dollarSignCn') || '—'}</dd>
            <dt>{t('换算市场价')}</dt><dd>{market > 0 ? price(market) : '—'}</dd>
            <dt>{t('规格图片')}</dt><dd>{t(on('specImageMode') ? '仅第一组' : '全部规格')}</dd>
          </> : active === 1 ? <>
            <dt>{t('属性筛选')}</dt><dd>{t(on('enableAttributeFilter') ? '显示' : '隐藏')}</dd>
            <dt>{t('商品评价')}</dt><dd>{t(!on('productCommentEnabled') ? '已关闭' : on('anonymousCommentEnabled') ? '可匿名评价' : '不允许匿名')}</dd>
          </> : <>
            <dt>{t('开放渠道')}</dt><dd>{downloads ? summary(channels) : t('已关闭')}</dd>
            <dt>{t('打包范围')}</dt><dd>{downloads ? summary(scopes) : '—'}</dd>
          </>}
        </dl>
      </aside>
    </div>
  </div>;
}
