import { ProductGroupPickerModal } from "../../pages/decorateEditorH5/shared/ProductGroupSelect";
import { ChoiceGroup } from "../../pages/decorateEditorH5/shared/ChoiceGroup";
import './ProductSourceField.css';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Cascader, InputNumber, Select, Spin } from '@douyinfe/semi-ui';
import { apiGet } from '../../api';
import { useI18n } from '../../i18n';
import ProductPickGrid, { mergePickedItems } from '../ProductPickGrid';
import ProductPickerModal from '../ProductPickerModal';

interface CategoryNode {
    label: string;
    value: number;
    children?: CategoryNode[];
}

function toCategoryTree(nodes: any[]): CategoryNode[] {
    return (Array.isArray(nodes) ? nodes : []).map((node) => ({
        label: node.categoryName,
        value: Number(node.categoryId),
        children:
            Array.isArray(node.children) && node.children.length ? toCategoryTree(node.children) : undefined,
    }));
}

/** 在分类树中反查某分类 id 的完整路径（存量标量数据兼容显示用） */
function findCategoryPath(nodes: CategoryNode[], target: number, trail: number[] = []): number[] | null {
    for (const node of nodes) {
        const next = [...trail, node.value];
        if (node.value === target) return next;
        if (node.children) {
            const hit = findCategoryPath(node.children, target, next);
            if (hit) return hit;
        }
    }
    return null;
}

/**
 * 存储值 → 级联路径数组：
 * - 数组（原版口径）原样归一化为 number[]；
 * - 标量（存量旧数据）→ 在分类树中反查路径，查不到时退回 [标量] 本身（不丢值、不报错）；
 * - 空/0/非法 → []。
 */
function toCategoryPath(raw: any, tree: CategoryNode[]): number[] {
    if (Array.isArray(raw)) {
        return raw.map(Number).filter((n) => Number.isFinite(n) && n !== 0);
    }
    if (raw === undefined || raw === null || raw === '') return [];
    const scalar = Number(raw);
    if (!Number.isFinite(scalar) || scalar === 0) return [];
    return findCategoryPath(tree, scalar) ?? [scalar];
}

/** 两端共享选品交互，外层适配各自的装修存储格式。 */
export default function ProductSourceField({
    value: products, onChange: set, pagedFeed = false, allowGroup = pagedFeed, manualPicker, limitHint, excluded = [], saveSnapshots = false,
}: {
    value: Record<string, any>;
    onChange: (patch: Record<string, any>) => void;
    pagedFeed?: boolean;
    allowGroup?: boolean;
    manualPicker?: ReactNode;
    limitHint?: string;
    excluded?: number[];
    saveSnapshots?: boolean;
}) {
    const { t } = useI18n();
    const type = Number(products.productSelectType || 1);
    const [categoryTree, setCategoryTree] = useState<CategoryNode[]>([]);
    const [loadingCategory, setLoadingCategory] = useState(false);
    const [pickerVisible, setPickerVisible] = useState(false);
    // 展示信息本地缓存（仅供 ProductPickGrid 渲染卡片，不写回模块数据）
    const [itemsCache, setItemsCache] = useState<any[]>([]);

    const ids = Array.isArray(products.productIds) ? products.productIds.map(Number) : [];
    const items = saveSnapshots ? products.productList || [] : itemsCache;
    const applySelection = (productIds: number[], productList: any[]) => {
        if (saveSnapshots) {
            set({ productIds, productList });
        } else {
            setItemsCache(productList);
            if (productIds.join(',') !== ids.join(',')) set({ productIds });
        }
    };

    useEffect(() => {
        if (type !== 2) return;
        setLoadingCategory(true);
        apiGet<any[]>('/product/category/getAllCategory')
            .then((tree) => setCategoryTree(toCategoryTree(Array.isArray(tree) ? tree : [])))
            .catch(() => undefined)
            .finally(() => setLoadingCategory(false));
    }, [type]);

    const categoryPath = useMemo(
        () => toCategoryPath(products.productCategoryId, categoryTree),
        [products.productCategoryId, categoryTree],
    );

    // 按标签：原版 ProductTagSelect 固定枚举；存量非枚举值附加原样选项兼容显示
    const rawTag = String(products.productTag ?? '');
    const tagOptions = useMemo(() => {
        const base = [
            { label: t('请选择'), value: '' },
            { label: t('热销商品'), value: 'hot' },
            { label: t('推荐商品'), value: 'best' },
            { label: t('新品商品'), value: 'new' },
        ];
        if (rawTag && !base.some((o) => o.value === rawTag)) {
            base.push({ label: rawTag, value: rawTag });
        }
        return base;
    }, [rawTag, t]);

    const productNumber = Number(products.productNumber);
    const numberRow = limitHint ? <small className="dec-source-hint">{limitHint}</small> : (
        <>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
            <span style={{ color: '#646a73', fontSize: 12 }}>{t('商品数量')}</span>
            <InputNumber
                min={pagedFeed ? 0 : 1}
                step={1}
                value={Number.isFinite(productNumber) ? productNumber : undefined}
                onChange={(v) => set({ productNumber: typeof v === 'number' ? Math.round(v) : 0 })}
                style={{ width: 100 }}
            />
        </div>
        {pagedFeed && <div style={{ fontSize: 12, color: 'var(--semi-color-text-2)', lineHeight: 1.6 }}>
            {t('设置为 0 时自动加载全部商品，每次加载 20 件。')}
        </div>}
        </>
    );

    return (
        <div className="dec-source-field">
            <ChoiceGroup label="商品来源" value={type}
                options={[
                    { label: "选商品", value: 1 }, { label: "按分类", value: 2 }, { label: "按标签", value: 3 },
                    ...(allowGroup ? [{ label: "按分组", value: 5 }] : []), { label: "全部商品", value: 4 }
                ]}
                onChange={nextType => {
                    if (nextType === type) return;
                    if (nextType === 5 && excluded.includes(Number(products.productGroupId))) {
                        set({ productSelectType: 5, productGroupId: undefined, productGroupName: undefined });
                        return;
                    }
                    // 切到「全部商品」且数量未配（0/未填）时播种默认 20，避免店面 size=0 被后端 clamp 成 1 件
                    if (!pagedFeed && nextType === 4 && !(Number(products.productNumber) > 0)) {
                        set({ productSelectType: nextType, productNumber: 20 });
                    } else {
                        set({ productSelectType: nextType });
                    }
                }}
            />
            {type === 1 ? manualPicker ?? (
                <>
                    <ProductPickGrid
                        ids={ids}
                        items={items}
                        showShop={saveSnapshots || pagedFeed}
                        onChange={applySelection}
                        onRequestPick={() => setPickerVisible(true)}
                    />
                    {pickerVisible && (
                        <ProductPickerModal
                            visible
                            selectedIds={ids}
                            showShop={saveSnapshots || pagedFeed}
                            max={saveSnapshots ? undefined : 50}
                            onOk={(nextIds, rows) => {
                                applySelection(nextIds, mergePickedItems(nextIds, rows, items));
                                setPickerVisible(false);
                            }}
                            onCancel={() => setPickerVisible(false)}
                        />
                    )}
                </>
            ) : null}
            {type === 2 ? (
                <Spin spinning={loadingCategory}>
                    <Cascader
                        treeData={categoryTree}
                        value={categoryPath.length ? categoryPath : undefined}
                        placeholder={t('选择分类')}
                        showClear
                        changeOnSelect
                        style={{ width: '100%' }}
                        onChange={(next) =>
                            set({
                                productCategoryId: Array.isArray(next)
                                    ? next.map(Number).filter((n) => Number.isFinite(n))
                                    : [],
                            })
                        }
                    />
                    {numberRow}
                </Spin>
            ) : null}
            {type === 3 ? (
                <>
                    <Select
                        value={rawTag}
                        placeholder={t('请选择')}
                        style={{ width: '100%' }}
                        optionList={tagOptions}
                        onChange={(next) => set({ productTag: String(next ?? '') })}
                    />
                    {numberRow}
                </>
            ) : null}
            {allowGroup && type === 5 && <>
                <button type="button" className="dec-source-group" onClick={() => setPickerVisible(true)}>
                    <span>{products.productGroupName || (products.productGroupId ? '#' + products.productGroupId : t('选择商品分组'))}</span>
                    <span>{products.productGroupId ? t('更换') : '›'}</span>
                </button>
                {!!products.productGroupId && <button type="button" className="dec-source-remove"
                    onClick={() => set({ productGroupId: undefined, productGroupName: undefined })}>{t('移除分组')}</button>}
                {pickerVisible && <ProductGroupPickerModal visible multiple={false} lockedIds={excluded}
                    seedId={Number(products.productGroupId) || undefined}
                    onCancel={() => setPickerVisible(false)}
                    onOk={([id], rows) => {
                        if (id && !excluded.includes(id) && id !== Number(products.productGroupId)) set({ productGroupId: id, productGroupName: rows.find(r => Number(r.productGroupId) === id)?.productGroupName || String(id) });
                        setPickerVisible(false);
                    }} />}
                {numberRow}
            </>}
            {type === 4 ? (
                <>
                    <div style={{ color: '#646a73', fontSize: 12, lineHeight: 1.6 }}>
                        {t('自动展示全站上架商品（含门店商品），无需逐个挑选；新上架商品会自动进入。')}
                    </div>
                    {numberRow}
                </>
            ) : null}
        </div>
    );
}
