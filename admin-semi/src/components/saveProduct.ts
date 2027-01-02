import { attachmentParts } from './paidUnits';
import { apiGet, apiPost, apiUpload } from '../api';
import { bindingPayload, hasSupply, productPayload, type Fields, type UpstreamBindingRow } from './productEditorModel';

export interface SaveStep {
  label: string;
  run: () => Promise<unknown>;
}

export interface SavedProduct {
  id: number;
  steps: SaveStep[];
  held: boolean;
}

// 商品主表先生成真实的商品、规格 ID。后续独立操作失败时只重试未完成的步骤。
export async function saveProduct(v: Fields, productId?: number): Promise<SavedProduct> {
  const changes = hasSupply(v) ? (v.bindings as UpstreamBindingRow[]).filter(row => row.changed) : [];
  const payload = productPayload(v, productId);
  const files:Fields[]=v.productType===4?attachmentParts(v.units).filter((u:Fields)=>u.pendingFile):[];
  const held = !!v.productStatus && (files.length>0 || changes.length > 0 || (!productId && v.scheduleChanged));
  if (held) payload.productStatus = 0;
  const recipeRows = v.skuType === 2 ? (v.skuRows as Fields[]).filter(row => row.recipeChanged || row.kitchenGrams) : [];
  const saveRecipes = v.productType === 1 && v.isDish && !v.kitchenUnavailable && (v.recipesChanged || recipeRows.length > 0);
  const needsId = saveRecipes || files.length>0 || changes.length > 0 || !!v.scheduleChanged;
  const url = productId ? '/product/product/update' : '/product/product/create' + (needsId ? '?returnProductId=true' : '');
  const response = await apiPost<string>(url, payload);
  const id = productId || Number(response) || 0;
  const steps: SaveStep[] = [];
  if (!id && needsId) return { id: 0, steps, held };

  if (saveRecipes) steps.push({
    label: '菜品净重',
    run: async () => {
      const rows = [{ skuId: 0, grams: Number(v.kitchenGrams) || null, station: v.kitchenStation || '' }];
      if (recipeRows.length) {
        const detail = await apiGet<Fields>('/product/product/detail', { id });
        for (const row of recipeRows) {
          const sku = detail.productList.find((item: Fields) => item.skuValue === row.skuValue.trim());
          if (!sku?.skuId) throw new Error('请核对菜品规格');
          rows.push({ skuId: sku.skuId, grams: Number(row.kitchenGrams) || null, station: '' });
        }
      }
      return apiPost('/order/kitchen/saveRecipes', { productId:id, rows });
    },
  });
  for(const unit of files) steps.push({label:unit.file,run:()=>apiUpload('/product/product/uploadDeliveryFile',unit.pendingFile,{productId:String(id),unitRef:unit.fileRef})});
  // 用户尚未保存的规格没有 skuId。按唯一规格值核对回读数据，不依赖返回顺序。
  const skuIds = new Map<string, number>();
  for (const sku of v.skuRows) if (sku.skuId) skuIds.set(sku.key, sku.skuId);
  const newKeys = changes.filter(b => b.skuKey && !skuIds.has(b.skuKey));
  if (newKeys.length) steps.push({
    label: '读取新规格',
    run: async () => {
      const detail = await apiGet<Fields>('/product/product/detail', { id });
      for (const b of newKeys) {
        const sku = v.skuRows.find((r: Fields) => r.key === b.skuKey);
        const matches = detail.productList.filter((r: Fields) => r.skuValue === sku.skuValue.trim());
        if (matches.length !== 1 || !matches[0].skuId) throw new Error('无法唯一确定新规格，请重新打开商品核对');
        skuIds.set(sku.key, matches[0].skuId);
      }
    },
  });
  // 同一规格切换模板时先停用待替换的旧配置，避免新旧表单同时生效。
  for (const b of changes) {
    if (!b.id || b.removed || !b.enabled || !b.replaceSettings) continue;
    steps.push({ label: b.displayName, run: () => apiPost('/product/upstream/binding/save', {
      ...bindingPayload(b), productId: id, skuId: b.skuId, enabled: false,
    }) });
  }
  changes.sort((a, b) => Number(a.enabled && !a.removed) - Number(b.enabled && !b.removed));
  for (const b of changes) steps.push({
    label: b.displayName,
    run: async () => {
      if (b.removed) return apiPost('/product/upstream/binding/del', { id: b.id });
      const skuId = b.skuKey ? skuIds.get(b.skuKey) : undefined;
      if (b.scope === 'sku' && !skuId) throw new Error('请核对货源对应的规格');
      return apiPost('/product/upstream/binding/save', { ...bindingPayload(b), productId: id, skuId });
    },
  });
  if (v.scheduleChanged) steps.push({
    label: '可售设置',
    run: () => apiPost('/product/product/saleStatus', {
      productId: id,
      saleStatus: v.manualSaleStatus,
      saleBanTime: v.manualSaleStatus === 1 ? v.saleTime : 0,
      saleRecoverTime: v.manualSaleStatus === 0 ? v.saleTime : 0,
    }),
  });
  if (held) steps.push({
    label: '上架商品',
    run: () => apiPost('/product/product/batch', { ids: [id], type: 'up' }),
  });
  return { id, steps, held };
}
