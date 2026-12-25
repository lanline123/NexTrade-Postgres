import ProductSourceField from '../../../components/decorate/ProductSourceField';

export default function ProductsSourceField({ data, onChange, field = 'products', pagedFeed = false }: {
    data: Record<string, any>;
    onChange: (patch: Record<string, any>) => void;
    field?: string;
    pagedFeed?: boolean;
}) {
    const products = data?.[field] || {};
    return <ProductSourceField value={products} pagedFeed={pagedFeed}
        onChange={patch => onChange({ [field]: { ...products, ...patch } })} />;
}
