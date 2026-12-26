import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Input, Switch } from '@douyinfe/semi-ui';
import { IconChevronDown, IconImageStroked, IconPlus } from '@douyinfe/semi-icons';
import DeleteIcon from '../../../../components/DeleteIcon';
import { useI18n } from '../../../../i18n';
import { Section } from '../../../../components/decorate/Section';
import { ColorPairField } from '../../../../components/ColorField';
import { LinkField } from '../../../../components/LinkPicker';
import ProductPickerModal, { type ProductRow } from '../../../../components/ProductPickerModal';
import ProductShopTag, { productShopTitle } from '../../../../components/ProductShopTag';
import { ChoiceGroup } from '../../../decorateEditorH5/shared/ChoiceGroup';
import { ProductCategoryField, ProductTagField } from '../../../../components/decorate/ProductSourceSelect';
import './heroCardsEditor.css';

type Data = Record<string, any>;
export interface HeroSelection {
  index: number;
  open: boolean;
  select: (index: number, open?: boolean) => void;
}
type Props = {
  items: unknown;
  selection: HeroSelection;
  onChange: (items: Data[], separateStep?: boolean) => void;
  groupPicker: (current: Data, confirm: (group: Data) => void, cancel: () => void) => ReactNode;
};
const sources = [
  { value: 'custom', label: '手动选品' },
  { value: 'productGroup', label: '商品分组' },
  { value: 'category', label: '按分类' },
  { value: 'tag', label: '按标签' },
  { value: 'all', label: '全部商品' },
];
const directions = [
  { value: 'leftRight', label: '左右' },
  { value: 'upDown', label: '上下' },
  { value: 'diagonal', label: '斜向' },
];
const emptyProduct = () => ({
  productId: 0, productName: '', pic: { picUrl: '', picThumb: '' }, price: '',
  label: '', labelBgColorA: '', labelBgColorB: '',
});
const hasProduct = (p: Data) => !!(p?.productId || p?.productName || p?.pic?.picUrl || p?.pic?.picThumb);
const positionNames = ['轮播右侧第 1 格', '轮播右侧第 2 格', '底部第 1 格', '底部第 2 格', '底部第 3 格', '底部第 4 格'];
const gradientDirection = (type?: string) => type === 'upDown' ? 'to bottom' : type === 'diagonal' ? 'to bottom right' : 'to right';

function pickedProduct(prev: Data, row: ProductRow) {
  return {
    label: prev.label, labelBgColorA: prev.labelBgColorA, labelBgColorB: prev.labelBgColorB, labelBgType: prev.labelBgType,
    productId: row.productId, productName: row.productName || '',
    shopId: row.shopId ?? row.shop?.shopId, shopTitle: productShopTitle(row),
    pic: { picUrl: row.picUrl || row.picThumb || '', picThumb: row.picThumb || row.picUrl || '' },
    price: row.productPrice == null ? '' : '¥' + row.productPrice,
  };
}

function ProductSlot({ product, index, pick, change }: {
  product: Data; index: number; pick: () => void; change: (next: Data) => void;
}) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const img = product.pic?.picThumb || product.pic?.picUrl;
  const a = product.labelBgColorA || '#ff4e4e';
  const b = product.labelBgColorB || '#e1251b';
  const name = product.productName || (product.productId ? '#' + product.productId : t('示例商品'));
  const patch = (values: Data) => change({ ...product, ...values });
  if (!hasProduct(product)) return (
    <button type="button" className="hc-empty" onClick={pick}>
      <IconPlus />{t('选择商品 {n}', { n: index + 1 })}
    </button>
  );
  return <div className="hc-product">
    <div className="hc-product-line">
      <button type="button" className="hc-thumb" title={t('更换商品')} onClick={pick}>
        {img ? <img src={img} alt={name} /> : <IconImageStroked />}
      </button>
      <div className="hc-product-info">
        <strong title={name}>{name}</strong>
        <div><span>{product.price}</span><ProductShopTag product={product} /></div>
      </div>
      <Button theme="borderless" size="small" onClick={pick}>{t('更换')}</Button>
      <Button theme="borderless" type="tertiary" size="small" icon={<DeleteIcon />}
        aria-label={t('移除商品') + name} title={t('移除商品')} onClick={() => change(emptyProduct())} />
    </div>
    <button type="button" className="hc-toggle" aria-expanded={editing} onClick={() => setEditing(!editing)}>
      {product.label ? <span className="hc-badge" style={{ background:
        'linear-gradient(' + gradientDirection(product.labelBgType) + ', ' + a + ', ' + b + ')' }}>{product.label}</span> : null}
      {t(product.label ? '编辑标签' : '添加标签')}<IconChevronDown size="small" />
    </button>
    {editing && <div className="hc-stack">
      <Input value={product.label || ''} placeholder={t('标签文案')} showClear onChange={label => patch({ label })} />
      <ColorPairField value={a} secondValue={b}
        onChange={labelBgColorA => patch({ labelBgColorA, labelBgColorB: b })}
        onSecondChange={labelBgColorB => patch({ labelBgColorA: a, labelBgColorB })}
        onReset={() => patch({ labelBgColorA: '#ff4e4e', labelBgColorB: '#e1251b' })} />
    </div>}
  </div>;
}

function CardFields({ card, patch, groupPicker }: {
  card: Data; patch: (values: Data) => void; groupPicker: Props['groupPicker'];
}) {
  const { t } = useI18n();
  const [styleOpen, setStyleOpen] = useState(false);
  const [picker, setPicker] = useState<number | 'group' | null>(null);
  const source = card.productSource || 'custom';
  // 固定两个商品位，移除第一件不移动第二件，保留标签与位置的对应关系。
  const products: Data[] = [0, 1].map(i => card.products?.[i] || emptyProduct());
  const change = (index: number, product: Data) => patch({ products: products.map((p, i) => index === i ? product : p) });
  const pickTwo = picker === 0 && !products.some(hasProduct);
  const a = card.moduleSubTitleBgColorA || '#ff4e4e';
  const b = card.moduleSubTitleBgColorB || '#e1251b';
  const direction = card.moduleSubTitleBgType || 'leftRight';
  const angle = gradientDirection(direction);
  return <>
    <Section title="卡位内容" action={<label className="hc-price">{t('显示价格')}
      <Switch size="small" checked={String(card.showPrice) !== '0'} onChange={v => patch({ showPrice: v ? 1 : 0 })} />
    </label>}>
      <div className="hc-stack">
        <div className="hc-line"><span>{t('标题')}</span>
          <Input placeholder={t('请输入标题')} value={card.moduleTitle || ''} onChange={moduleTitle => patch({ moduleTitle })} />
        </div>
        <div className="hc-line"><span>{t('子标题')}</span>
          <Input placeholder={t('留空则不显示')} value={card.moduleSubTitle || ''} showClear onChange={moduleSubTitle => patch({ moduleSubTitle })} />
          <button type="button" className="hc-toggle hc-style" aria-expanded={styleOpen} onClick={() => setStyleOpen(!styleOpen)}>
            <i style={{ background: 'linear-gradient(' + angle + ', ' + a + ', ' + b + ')' }} />
            {t('样式')}<IconChevronDown size="small" />
          </button>
        </div>
        {styleOpen && <div className="hc-style-panel hc-stack">
          <ColorPairField value={a} secondValue={b}
            onChange={moduleSubTitleBgColorA => patch({ moduleSubTitleBgColorA, moduleSubTitleBgColorB: b })}
            onSecondChange={moduleSubTitleBgColorB => patch({ moduleSubTitleBgColorA: a, moduleSubTitleBgColorB })}
            onReset={() => patch({ moduleSubTitleBgColorA: '#ff4e4e', moduleSubTitleBgColorB: '#e1251b' })} />
          <ChoiceGroup label="渐变方向" value={direction} options={directions}
            onChange={moduleSubTitleBgType => patch({ moduleSubTitleBgType, moduleSubTitleBgColorA: a, moduleSubTitleBgColorB: b })} />
        </div>}
        <div className="hc-line"><span>{t('链接')}</span>
          <div className="hc-link"><LinkField value={card.link} onChange={link => patch({ link })} /></div>
        </div>
      </div>
    </Section>
    <Section title="商品来源" action={source === 'custom' && <span className="ad-count">{products.filter(hasProduct).length} / 2</span>}>
      <div className="hc-stack">
        {/* 切换来源保留各来源之前的选择（同商品分组 GroupProductSection 口径）；
            首次切到按标签时把默认标签 best 写实，避免存量数据里 productTag 缺席靠各端兜底 */}
        <ChoiceGroup label="商品来源" value={source} options={sources} onChange={productSource => patch({
          productSource,
          ...(productSource === 'tag' && !card.productTag ? { productTag: 'best' } : {}),
        })} />
        {source === 'custom' ? products.map((product, i) =>
          <ProductSlot key={i + '-' + product.productId} index={i} product={product}
            pick={() => setPicker(i)} change={next => change(i, next)} />)
          : source === 'productGroup' ? <>
            {card.productGroupId ? <div className="hc-group">
              <strong>{card.productGroupName || '#' + card.productGroupId}</strong>
              <Button size="small" theme="borderless" onClick={() => setPicker('group')}>{t('更换')}</Button>
              <Button size="small" theme="borderless" type="tertiary"
                onClick={() => patch({ productGroupName: undefined, productGroupId: undefined })}>{t('移除')}</Button>
            </div> : <button type="button" className="hc-empty" onClick={() => setPicker('group')}><IconPlus />{t('选择商品分组')}</button>}
            <small>{t('自动展示所选分组中的前 2 件上架商品。')}</small>
          </> : source === 'category' ? <>
            <ProductCategoryField value={card} onChange={patch} showNumber={false} />
            <small>{t('自动展示所选分类中的前 2 件上架商品。')}</small>
          </> : source === 'tag' ? <>
            <ProductTagField value={card} onChange={patch} showNumber={false} />
            <small>{t('自动展示所选标签中的前 2 件上架商品。')}</small>
          </> : <small>{t('自动展示全站上架商品中的前 2 件，包含店铺商品。')}</small>}
      </div>
    </Section>
    {picker === 'group' && groupPicker(card, group => { patch(group); setPicker(null); }, () => setPicker(null))}
    {typeof picker === 'number' && <ProductPickerModal visible showShop multiple={pickTwo} max={pickTwo ? 2 : 1} selectedIds={[]}
      onCancel={() => setPicker(null)}
      onOk={(_, rows) => {
        if (rows.length) {
          const next = [...products];
          rows.slice(0, pickTwo ? 2 : 1).forEach((row, offset) => {
            next[picker + offset] = pickedProduct(products[picker + offset], row);
          });
          patch({ products: next });
        }
        setPicker(null);
      }} />}
  </>;
}

export default function HeroCardsEditor({ items, selection, onChange, groupPicker }: Props) {
  const { t } = useI18n();
  const { index, select } = selection;
  const [swapping, setSwapping] = useState(false);
  const map = useRef<HTMLDivElement>(null);
  const cards: Data[] = Array.isArray(items) ? [...items] : [];
  for (let i = 0; i < 6; i++) cards[i] ??= {};
  const card = cards[index];
  useEffect(() => {
    setSwapping(false);
    map.current?.closest('.dec-shell__props')?.scrollTo({ top: 0 });
  }, [index]);
  const choose = (target: number) => {
    if (swapping && index !== target) {
      [cards[index], cards[target]] = [cards[target], cards[index]];
      onChange(cards, true);
    }
    setSwapping(false);
    select(target);
  };
  return <>
    <Section title="卡位布局" action={<Button size="small" theme="borderless" onClick={() => setSwapping(!swapping)}>
      {t(swapping ? '取消交换' : '交换位置')}
    </Button>}>
      <div ref={map} className="hc-layout">
        <div className="hc-banner"><IconImageStroked size="large" />{t('轮播广告')}</div>
        {cards.slice(0, 6).map((item, i) => {
          const name = item.moduleTitle || t('未命名');
          const position = t(positionNames[i]);
          return <button type="button" key={i} aria-pressed={index === i} title={position + ' · ' + name}
            aria-label={position + ' · ' + name} onClick={() => choose(i)}>
            <span>{i + 1}</span><strong>{name}</strong>
          </button>;
        })}
      </div>
      <div className="hc-caption" aria-live="polite">{swapping
        ? t('点击另一个卡位，与第 {n} 个卡位交换全部内容', { n: index + 1 })
        : <><b>{t(positionNames[index])}</b> · {t(sources.find(s => s.value === card.productSource)?.label || '手动选品')}</>}
      </div>
    </Section>
    <CardFields key={index} card={card} groupPicker={groupPicker}
      patch={values => onChange(cards.map((item, i) => index === i ? { ...item, ...values } : item))} />
  </>;
}
