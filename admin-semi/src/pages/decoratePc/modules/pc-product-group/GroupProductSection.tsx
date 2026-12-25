import { productGroupColumns, selectedIds } from '../../../../../../shared/pc-product-group/products';
import { Section } from '../../../../components/decorate/Section';
import ProductSourceField from '../../../../components/decorate/ProductSourceField';
import { useI18n } from '../../../../i18n';
import './groupProductSection.css';

type Data = Record<string, any>;
const sources = ['', 'products', 'category', 'tag', 'all', 'productGroup'];

export default function GroupProductSection({ group, data, excluded, update }: {
  group: Data;
  data: Data;
  excluded: number[];
  update: (patch: Data) => void;
}) {
  const { t } = useI18n();
  const columns = productGroupColumns(data);
  // PC 保留来源名、末级分类 ID 和商品快照，H5 使用编号和完整分类路径。
  const apply = ({ productSelectType, ...patch }: Data) => {
    if (productSelectType) patch.sourceType = sources[productSelectType];
    if (Array.isArray(patch.productCategoryId)) {
      patch.productCategoryId = patch.productCategoryId.slice(-1)[0] || 0;
      patch.productCategoryName = undefined;
    }
    update(patch);
  };
  return (
    <Section title="商品来源">
      <div className="pg-source">
        <ProductSourceField
          pagedFeed saveSnapshots excluded={excluded}
          value={{ ...group, productSelectType: Math.max(1, sources.indexOf(group.sourceType)),
            productIds: selectedIds(group), productTag: group.productTag || 'best' }}
          limitHint={t('{cols} 列 × 3 行，最多 {n} 件', { cols: columns, n: columns * 3 })}
          onChange={apply}
        />
      </div>
    </Section>
  );
}
