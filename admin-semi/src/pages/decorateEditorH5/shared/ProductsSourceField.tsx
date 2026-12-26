import ProductSourceField from '../../../components/decorate/ProductSourceField';

import ProductInfoSelect from './ProductInfoSelect';

export default function ProductsSourceField({ data, onChange, field = 'products', pagedFeed = false, snapshotGroup = false }: {
    data: Record<string, any>;
    onChange: (patch: Record<string, any>) => void;
    field?: string;
    pagedFeed?: boolean;
    snapshotGroup?: boolean;
}) {
    // 分组滑动按组保存商品快照，演示商品可有多个相同的零 ID。
    if (snapshotGroup) {
        return <ProductSourceField value={data} allowGroup onChange={onChange}
            manualPicker={<ProductInfoSelect compact={false} value={data.productList}
                onChange={productList => onChange({ productList })} />} />;
    }
    const products = data?.[field] || {};
    return <ProductSourceField value={products} pagedFeed={pagedFeed}
        onChange={patch => onChange({ [field]: { ...products, ...patch } })} />;
}
