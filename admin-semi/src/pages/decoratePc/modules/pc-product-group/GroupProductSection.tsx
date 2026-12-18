import { useState, type ReactNode } from 'react';
import { Button } from '@douyinfe/semi-ui';
import { IconChevronRight, IconFolderStroked, IconGridStroked, IconPlus, IconShoppingBagStroked } from '@douyinfe/semi-icons';
import { productGroupColumns, selectedIds } from '../../../../../../shared/pc-product-group/products';
import { Section } from '../../../../components/decorate/Section';
import ProductPickGrid, { mergePickedItems } from '../../../../components/ProductPickGrid';
import ProductPickerModal from '../../../../components/ProductPickerModal';
import { useI18n } from '../../../../i18n';
import { ChoiceGroup } from '../../../decorateEditorH5/shared/ChoiceGroup';
import { ProductCategoryField, ProductTagField } from '../../../../components/decorate/ProductSourceSelect';
import './groupProductSection.css';

type Data = Record<string, any>;
export type GroupPicker = (group: Data, excluded: number[], confirm: (patch: Data) => void, cancel: () => void) => ReactNode;

const sources = [
  { value: 'products', label: '手动选品', icon: <IconShoppingBagStroked /> },
  { value: 'productGroup', label: '商品分组', icon: <IconFolderStroked /> },
  { value: 'category', label: '按分类', icon: <IconFolderStroked /> },
  { value: 'tag', label: '按标签', icon: <IconShoppingBagStroked /> },
  { value: 'all', label: '全部商品', icon: <IconGridStroked /> },
];

const unbound = { productGroupId: undefined, productGroupName: undefined };

export default function GroupProductSection({ group, data, excluded, update, groupPicker }: {
  group: Data;
  data: Data;
  excluded: number[];
  update: (patch: Data) => void;
  groupPicker: GroupPicker;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const source = group.sourceType || 'products';
  const manual = source === 'products';
  const ids = selectedIds(group);
  const columns = productGroupColumns(data);
  const limit = t('{cols} 列 × 3 行，最多 {n} 件', { cols: columns, n: columns * 3 });
  const changeSource = (sourceType: string) => {
    if (sourceType === source) return;
    // 切换来源保留之前的选择，已被其他组占用的绑定需重新选择。
    const occupied = sourceType === 'productGroup' && excluded.includes(Number(group.productGroupId));
    update(occupied ? { sourceType, ...unbound } : { sourceType });
  };

  return (
    <Section title="选择商品" action={manual && ids.length > 0 && (
      <Button size="small" theme="light" icon={<IconPlus />} onClick={() => setOpen(true)}>{t('添加商品')}</Button>
    )}>
      <div className="pg-source">
        <ChoiceGroup label="商品来源" options={sources} value={source} onChange={changeSource} render={item => item.icon} />
        {source === 'category' ? (
          <>
            <ProductCategoryField value={group} showNumber={false} onChange={update} />
            <small>{limit}</small>
          </>
        ) : source === 'tag' ? (
          <>
            <ProductTagField value={group} showNumber={false} onChange={update} />
            <small>{limit}</small>
          </>
        ) : manual && ids.length > 0 ? (
          <ProductPickGrid showShop ids={ids} items={group.productList}
            onChange={(productIds, productList) => update({ productIds, productList })} />
        ) : source === 'all' ? (
          <div className="pg-source-info">
            <IconGridStroked size="large" />
            <span className="pg-source-label">{t('自动展示全站商品')}<small>{limit}</small></span>
          </div>
        ) : !manual && Number(group.productGroupId) > 0 ? (
          <div className="pg-source-info">
            <IconFolderStroked size="large" />
            <span className="pg-source-label">
              <strong title={group.productGroupName}>{group.productGroupName || '#' + group.productGroupId}</strong>
              <small>{limit}</small>
            </span>
            <Button size="small" theme="borderless" onClick={() => setOpen(true)}>{t('更换')}</Button>
            <Button size="small" theme="borderless" type="tertiary" onClick={() => update(unbound)}>{t('移除')}</Button>
          </div>
        ) : (
          <button type="button" className="pg-source-pick" onClick={() => setOpen(true)}>
            <IconPlus />
            <span className="pg-source-label">{manual ? t('选择商品') : t('选择商品分组')}
              <small>{manual ? t('支持搜索和多选') : limit}</small>
            </span>
            <IconChevronRight />
          </button>
        )}
      </div>
      {open && manual && <ProductPickerModal visible showShop selectedIds={ids} onCancel={() => setOpen(false)}
        onOk={(productIds, rows) => {
          update({ productIds, productList: mergePickedItems(productIds, rows, group.productList || []) });
          setOpen(false);
        }} />}
      {open && source === 'productGroup' && groupPicker(group, excluded,
        patch => { update(patch); setOpen(false); }, () => setOpen(false))}
    </Section>
  );
}
