import {readPaid,paidPayload} from './paidUnits';
import {presaleIssue,ruleOf} from './PresaleEditor';
import { readMatrix, matrixError, specAttributes } from './skuMatrix';
import { descHtmlToEditorHtml, editorHtmlToDescHtml } from '../utils/descHtml';
import { paidBlocks, prepareProductType } from './ProductTypeFields';

export type Fields = Record<string, any>;
export interface UpstreamBindingRow {
  _key: string;
  skuKey?: string;
  changed?: boolean;
  replaceSettings?: boolean;
  removed?: boolean;
  id?: number;
  skuId?: number;
  /** 绑定层级（2026-12-09 双层改造）：product 商品级 / sku SKU 级。 */
  scope: string;
  upstreamProductRef: number;
  localGroupId?: number;
  upstreamName?: string;
  displayName: string;
  salePrice: number;
  costPriceUsdt?: number | string;
  upstreamStock?: number;
  sort: number;
  enabled: boolean;
  fulfillmentType: string; // 'stock' | 'buff'
  formSchemaText: string;
  submitTemplateText: string;
  resultMappingText: string;
  fulfillmentMode: string; // 'immediate' | 'link'
  quotaField: string;
  quotaPerUnit: number;
  linkValidDays: number;
}

export interface UpstreamPickerProduct {
  id: number;
  sourceId?: number;
  upstreamProductId?: string | number;
  name?: string;
  nameZh?: string;
  priceUsdt?: number | string;
  stock?: number;
  status?: number;
  enabled?: boolean;
}

function jsonToText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return '';
  }
}

export function bindingFromApi(item: any, index: number): UpstreamBindingRow {
  return {
    _key: item.id ? `b-${item.id}` : `b-new-${index}-${item.upstreamProductRef || ''}`,
    id: item.id || undefined,
    skuId: item.skuId || undefined,
    scope: item.scope || (item.skuId ? 'sku' : 'product'),
    upstreamProductRef: Number(item.upstreamProductRef || 0),
    localGroupId: item.localGroupId || undefined,
    skuKey: item.skuId ? 'sku-' + item.skuId : undefined,
    upstreamName: item.upstreamName || '',
    displayName: item.displayName || '',
    salePrice: Number(item.salePrice || 0),
    costPriceUsdt: item.costPriceUsdt,
    upstreamStock: item.upstreamStock,
    sort: Number(item.sort || 0),
    enabled: item.enabled !== false,
    fulfillmentType: item.fulfillmentType || 'stock',
    formSchemaText: jsonToText(item.formSchema),
    submitTemplateText: jsonToText(item.submitTemplate),
    resultMappingText: jsonToText(item.resultMapping),
    // 履约链接模式四项（GET bindings 回显；缺失时用立即提交/quantity/1/不限兜底）
    fulfillmentMode: item.fulfillmentMode || 'immediate',
    quotaField: item.quotaField || 'quantity',
    quotaPerUnit: item.quotaPerUnit !== undefined && item.quotaPerUnit !== null ? Number(item.quotaPerUnit) : 1,
    linkValidDays: item.linkValidDays !== undefined && item.linkValidDays !== null ? Number(item.linkValidDays) : 0,
  };
}
export const emptyValues: Fields = {
  productType: 1,
  isDish: false,
  kitchenBatch: true,
  productName: '',
  productSn: '',
  productTsn: '',
  categoryId: undefined,
  brandId: undefined,
  productPrice: 0,
  marketPrice: 0,
  costPrice: 0,
  productStock: 0,
  productStatus: 1,
  productBrief: '',
  productVideo: '',
  transparentPicUrl: '',
  productDesc: '',
  remark: '',
  supplierIds: [],
  keywords: '',
  productWeight: 0,
  saleMode: 0,
  isInquiry: 0,
  limitNumber: 0,
  minBuyCount: 0,
  saleChannel: 0,
  isWeighing: 0,
  weighUnitGrams: 500,
  shippingTplId: undefined,
  freeShipping: true,
  isLogistics: true,
  isShopPickup: false,
  noShipping: false,
  isBest: false,
  isNew: false,
  isHot: false,
  virtualSales: 0,
  seoIdentification: '',
  seoTitle: '',
  seoDescription: '',
  isSupportReturn: true,
  isSupportCod: true,
  gallery: [],
  productUnit: '',
  productVolume: 0,
  fixedShippingFee: 0,
  freight: 'free',
  isShopDelivery: false,
  productArticleList: [],
  productRelated: [],
  productServiceIds: [],
  manualSaleStatus: 1,
  saleTime: 0,
  bindings: [],
  parameters: [],
  specImages: [],
  skuType: 1,
  skuRows: [],
};

const flags = ['isInquiry', 'isBest', 'isNew', 'isHot', 'isWeighing', 'isLogistics',
  'isShopPickup', 'isShopDelivery', 'noShipping', 'isSupportCod', 'isSupportReturn'];
const numbers = ['categoryId', 'brandId', 'suppliersId', 'shopCategoryId', 'shippingTplId', 'productStock',
  'limitNumber', 'minBuyCount', 'virtualSales', 'saleChannel', 'saleMode', 'productStatus', 'productType',
  'marketPrice', 'costPrice', 'productPrice', 'productWeight', 'productVolume', 'fixedShippingFee', 'weighUnitGrams'];

export function fromDetail(detail: Fields): Fields {
  const values = { ...emptyValues };
  for (const field of [...Object.keys(values), 'brandId', 'suppliersId', 'shopCategoryId', 'giftCardGroupsId',
    'reservationTplId', 'reservationTimes', 'virtualSample', 'attrList', 'productVideoInfo', 'imgList']) {
    if (detail[field] != null) values[field] = detail[field];
  }
  for (const field of numbers) if (values[field] != null) values[field] = Number(values[field]);
  for (const field of flags) values[field] = Number(values[field]) === 1;
  for (const field of ['brandId', 'suppliersId', 'categoryId', 'shopCategoryId', 'shippingTplId']) {
    if (!values[field]) values[field] = undefined;
  }
  values.supplierIds = [...new Set([values.suppliersId, ...(detail.supplierIds || [])].map(Number).filter(id => id > 0))];
  values.isDish = values.productType === 1 && detail.isDish === true;
  values.kitchenBatch = detail.kitchenBatch !== false;
  values.cardGroupId = Number(detail.cardGroupId || 0);
  values.presaleConfig = detail.presaleInfo || undefined;
  values.productVideo ||= detail.productVideoInfo?.[0]?.videoUrl || '';
  values.productDesc = descHtmlToEditorHtml(detail.productDesc || '');
  values.paidContent = paidBlocks(detail.paidContent);
  if(values.productType===4)Object.assign(values,readPaid(detail.paidContent));
  values.gallery = (detail.imgList || []).map((item: Fields) => item.picUrl).filter(Boolean);
  if (!values.gallery.length && detail.picUrl) values.gallery.push(detail.picUrl);
  values.freight = Number(detail.fixedShippingType) === 2 ? 'template'
    : Number(detail.fixedShippingType) === 1 ? (values.fixedShippingFee > 0 ? 'fixed' : 'free')
    : values.freeShipping ? 'free' : values.shippingTplId ? 'template' : 'fixed';
  values.specImages = detail.attrList?.specImages || [];
  values.parameters = (detail.attrList?.normal || []).flatMap((g: Fields) => g.attrList || []);
  values.skuRows = (detail.productList || []).map((row: Fields) => ({
    ...row, key: 'sku-' + row.skuId, skuValue: row.skuValue || '', originalValue: row.skuValue || '',
    skuPrice: Number(row.skuPrice || 0), marketPrice: Number(row.marketPrice || 0), costPrice: Number(row.costPrice || 0),
    skuStock: Number(row.skuStock || 0), isEnabled: Number(row.isEnabled ?? 1), isDefault: Number(row.isDefault || 0),
    isInquiry: Number(row.isInquiry || 0), cardGroupId: Number(row.cardGroupId || 0), giftCardGroupsId: Number(row.giftCardGroupsId || 0),
  }));
  // 旧详情接口将没有规格属性、只有一个 SKU 的上游商品也标为单规格。空列表会删除它。
  values.matrix = readMatrix(values.skuRows, values.attrList?.spe);
  values.skuType = values.skuRows.some((row: Fields) => row.isEnabled) ? 2 : 1;
  return values;
}

let nextKey = 0;
export function newSku(seed: Fields = {}) {
  return { key: 'new-' + ++nextKey, skuValue: '', skuSn: '', skuTsn: '', skuPrice: 0, marketPrice: 0,
    costPrice: 0, skuStock: 0, isEnabled: 1, isInquiry: 0, isDefault: 0, cardGroupId: 0, ...seed };
}

export function enabledSkus(v: Fields): Fields[] {
  return v.skuType === 2 ? v.skuRows.filter((r: Fields) => r.isEnabled) : [];
}

function sharedStock(v:Fields, rows:Fields[]) {
  const sources=new Map<string,number>();
  const bindings:UpstreamBindingRow[]=hasSupply(v)?v.bindings.filter((b:UpstreamBindingRow)=>!b.removed&&b.enabled):[];
  const defaults=bindings.filter(b=>!b.skuKey);
  for(const r of rows){
    const own=bindings.filter(b=>b.skuKey===r.key);
    const ids=(own.length?own:defaults).map(b=>b.localGroupId?'L'+b.localGroupId:'U'+b.upstreamProductRef).sort();
    const key=ids.length?ids.join(','):r.key;
    sources.set(key,Math.max(sources.get(key)||0,Number(r.skuStock)||0));
  }
  return [...sources.values()].reduce((a,b)=>a+b,0);
}

export function summary(v: Fields) {
  const rows = enabledSkus(v);
  return rows.length ? {
    price: Math.min(...rows.map(r => Number(r.skuPrice))),
    stock: sharedStock(v,rows),
  } : { price: Number(v.productPrice), stock: Number(v.productStock) };
}

export function hasSupply(v: Fields) {
  return [2, 3].includes(v.productType);
}

// 商品默认货源或所有启用规格已绑定时，不需要商家重复填写虚拟交付信息。
export function coveredBySupply(v: Fields) {
  if (v.productType !== 2) return false;
  const active = (v.bindings as UpstreamBindingRow[]).filter(row => row.enabled && !row.removed);
  const rows = enabledSkus(v);
  return active.some(b => b.scope === 'product') ||
    (!!rows.length && rows.every(r => active.some(b => b.skuKey === r.key)));
}

export function bindingPayload(row: UpstreamBindingRow) {
  const buff = row.fulfillmentType === 'buff';
  const parse = (value: string) => value.trim() ? JSON.parse(value) : undefined;
  return {
    id: row.id, scope: row.scope, upstreamProductRef: row.upstreamProductRef, localGroupId: row.localGroupId,
    displayName: row.displayName.trim(), salePrice: Number(row.salePrice), sort: row.sort,
    enabled: row.enabled, fulfillmentType: row.fulfillmentType, fulfillmentMode: row.fulfillmentMode,
    quotaField: row.quotaField.trim(), quotaPerUnit: row.quotaPerUnit, linkValidDays: row.linkValidDays,
    formSchema: buff ? parse(row.formSchemaText) : undefined,
    submitTemplate: buff ? parse(row.submitTemplateText) : undefined,
    resultMapping: buff ? parse(row.resultMappingText) : undefined,
  };
}

export function validateProduct(v: Fields) {
  const errors: Record<string, string> = {};
  if (!v.productName.trim()) errors.productName = '请填写商品名称';
  else if (Array.from(v.productName.trim()).length > 200) errors.productName = '商品名称最多 200 个字符';
  if (Array.from(v.productBrief).length > 255) errors.brief = '商品卖点合计最多 255 个字符';
  if (Array.from(v.remark).length > 255) errors.remark = '内部备注最多 255 个字符';
  if (!v.categoryId) errors.categoryId = '请选择商品类目';
  if (!v.gallery.length) errors.gallery = '请至少添加一张商品图片';
  if (v.productType === 3 && v.cardGroupId == null) errors.cardGroupId = '请选择电子卡券分组或上游货源';
  if (presaleIssue(v)) errors.presale = presaleIssue(v);
  const typeError = prepareProductType({ ...v }, coveredBySupply(v));
  if (typeError) errors[[5, 6, 7, 8].includes(v.productType) ? 'source' : 'content'] = typeError;
  if (v.specImages?.some((url: string) => !url.trim() || Array.from(url).length > 255)) errors.parameters = '规格参数图片地址为空或过长，请重新选择素材';
  if (v.parameters.some((p: Fields) => !p.attrName.trim() || !p.attrValue.trim())) errors.parameters = '请补全参数名称和参数值';
  if (v.limitNumber > 0 && v.minBuyCount > v.limitNumber) errors.limitNumber = '限购数量不能小于起售量';
  const rows = enabledSkus(v);
  if (v.skuType === 2) {
    const names = v.skuRows.map((r: Fields) => r.skuValue.trim());
    const invalid = matrixError(v.matrix);
    if (invalid) errors.sku = invalid;
    else if (!rows.length) errors.sku = '至少启用一个规格';
    else if (names.includes('')) errors.sku = '请填写完整的规格值';
    else if (new Set(names).size !== names.length) errors.sku = '规格值不能重复';
    else if (rows.some(r => !r.isInquiry && (r.skuPrice == null || r.skuPrice === '' || r.skuPrice < 0))) errors.sku = '请填写规格售价';
  } else if (!v.isInquiry && (v.productPrice == null || v.productPrice === '' || v.productPrice < 0)) errors.productPrice = '请填写销售价';
  if ([1, 7].includes(v.productType) && !(v.productType === 1 && v.noShipping)) {
    if (!v.isLogistics && !v.isShopPickup && !v.isShopDelivery) errors.shipping = '请选择配送方式';
    if (v.isLogistics && v.freight === 'template' && !v.shippingTplId) errors.shipping = '请选择运费模板';
    if (v.isLogistics && v.freight === 'fixed' && !(v.fixedShippingFee > 0)) errors.shipping = '请填写固定运费，免运费请选择包邮';
  }
  if (v.scheduleChanged && v.saleTime && v.saleTime <= Date.now() / 1000) errors.sale = '请选择未来的时间';
  if (v.productArticleList.length > 10) errors.productArticleList = '最多添加 10 篇文章';
  if (v.seoIdentification && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v.seoIdentification)) errors.seoIdentification = 'SEO 标识仅支持小写字母、数字和中划线';
  if (hasSupply(v)) {
    const active = new Set<string>();
    const sources = new Set<string>();
    for (const row of v.bindings as UpstreamBindingRow[]) {
      if (row.removed) continue;
      if (row.changed) {
        if (!row.displayName.trim() || !(row.salePrice > 0)) errors.bindings = '请填写规格名称及大于 0 的售价';
        if (row.fulfillmentType === 'buff' && row.fulfillmentMode === 'link' && (!row.quotaField.trim() || row.quotaPerUnit <= 0))
          errors.bindings = '请填写额度字段和大于 0 的每件额度';
        try { bindingPayload(row); } catch { errors.bindings = '货源履约配置的 JSON 格式有误'; }
      }
      if (!row.enabled) {
        if (!row.id && row.skuKey && (v.skuType !== 2 || !v.skuRows.some((r: Fields) => r.key === row.skuKey)))
          errors.bindings = '请移除没有对应规格的待保存货源';
        continue;
      }
      const key = row.skuKey || 'product';
      const target = v.skuType === 2 && v.skuRows.find((r: Fields) => r.key === key);
      const source = key + ':' + (row.localGroupId ? 'local-' + row.localGroupId : row.upstreamProductRef);
      if (sources.has(source)) errors.bindings = '同一规格不能重复选择同一来源';
      sources.add(source);
      if (row.localGroupId && row.fulfillmentType === 'buff') errors.bindings = '本地卡密仅支持自动发卡';
      if (row.fulfillmentType === 'buff' && !row.formSchemaText) errors.bindings = '请选择填单模板';
      if (row.skuKey && !target) errors.bindings = '请先停用已删除规格的货源';
      if (v.productType === 3 && (v.cardGroupId || (target ? target.cardGroupId : rows.some(r => r.cardGroupId))))
        errors.bindings = '卡券分组和上游货源不能同时发货，请检查商品及规格的分组';
      if (v.productType === 3 && v.saleMode && row.fulfillmentType !== 'stock')
        errors.bindings = '预售发卡仅支持库存型货源，请调整货源或切回现货';
      active.add(key);
    }
    if (v.productType === 3 && v.saleMode && (v.cardGroupId || rows.some(r => r.cardGroupId)))
      errors.bindings = '请在货源与交付中重新绑定旧卡券组后再开启预售';
    if (v.productType === 3 && v.productStatus && v.cardGroupId === 0 && !active.has('product') &&
        (!rows.length || rows.some(r => !r.cardGroupId && !active.has(r.key))))
      errors.bindings = '上架前请为商品或每个启用规格配置发卡来源，也可先下架保存';
  }
  return errors;
}

// 前台使用 attrList.spe 展示规格选项。沿用已有属性 ID、图片、颜色等元数据。
function specGroups(skus: Fields[], existing: Fields[]) {
  const groups = new Map<string, Map<string, Fields>>();
  for (const sku of skus) {
    if (!Array.isArray(sku.skuData)) return existing;
    for (const entry of sku.skuData) {
      if (!entry?.name || !entry.value) return existing;
      const { name, value } = entry;
      if (!groups.has(name)) groups.set(name, new Map());
      const old = existing.find(g => g.attrName === name)?.attrList.find((a: Fields) => a.attrValue === value);
      groups.get(name)!.set(value, old || { attrType: 1, attrName: name, attrValue: String(value) });
    }
  }
  return Array.from(groups, ([attrName, items]) => ({ attrName, attrList: [...items.values()] }));
}

function groupParams(params: Fields[]) {
  const groups = new Map<string, Fields[]>();
  for (const p of params) {
    const name = p.attrName.trim();
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push({ ...p, attrName: name, attrValue: p.attrValue.trim(), attrType: 0 });
  }
  return Array.from(groups, ([attrName, attrList]) => ({ attrName, attrList }));
}

export function productPayload(v: Fields, productId?: number) {
  const data: Fields = { productId, isDish: v.productType === 1 && !!v.isDish, kitchenBatch: v.kitchenBatch !== false };
  for (const key of numbers) data[key] = Number(v[key] || 0);
  for (const key of flags) data[key] = v[key] ? 1 : 0;
  for (const key of ['productSn', 'productTsn', 'keywords', 'productBrief', 'productUnit', 'remark', 'productVideo', 'transparentPicUrl',
    'seoIdentification', 'seoTitle', 'seoDescription', 'productArticleList', 'productRelated', 'productServiceIds',
    'virtualSample', 'paidContent', 'giftCardGroupsId', 'reservationTplId', 'reservationTimes', 'skuType']) data[key] = v[key];
  data.supplierIds = v.supplierIds;
  data.suppliersId = v.supplierIds[0] || 0;
  if([1,3].includes(v.productType)&&v.saleMode)data.presaleConfig=ruleOf(v);
  data.productName = v.productName.trim();
  data.weighUnitGrams = Number(v.weighUnitGrams) || 500;
  data.productDesc = editorHtmlToDescHtml(v.productDesc);
  data.imgList = v.gallery.map((picUrl: string) => {
    const old = v.imgList?.find((pic: Fields) => pic.picUrl === picUrl);
    return { picUrl, picThumb: old?.picThumb, picName: old?.picDesc };
  });
  data.picUrl = v.gallery[0];
  data.productVideoInfo = v.productVideo === v.productVideoInfo?.[0]?.videoUrl
    ? v.productVideoInfo : v.productVideo ? [{ videoUrl: v.productVideo }] : [];
  if (v.productType === 3) data.cardGroupId = v.cardGroupId;
  const shipping = [1, 7].includes(v.productType) && !(v.productType === 1 && v.noShipping);
  if (!shipping) Object.assign(data, { isShopDelivery: 0, isShopPickup: 0, isLogistics: 0, isSupportCod: 0 });
  const freight = data.isLogistics ? v.freight : 'free';
  data.fixedShippingType = freight === 'template' ? 2 : 1;
  if (freight !== 'fixed') data.fixedShippingFee = 0;
  if (freight !== 'template') data.shippingTplId = 0;
  data.freeShipping = freight === 'free' ? 1 : 0;

  const skus = enabledSkus(v);
  const preferred = skus.find(r => r.isDefault) || skus[0];
  data.productList = v.skuType === 2 ? v.skuRows.map((r: Fields) => {
    const skuValue = r.skuValue.trim();
    const old = r.skuData;
    const names = v.attrList?.spe?.map((g: Fields) => g.attrName) || [];
    const skuData = skuValue === r.originalValue && old != null
      ? old : [{ name: names.length === 1 ? names[0] : '规格', value: skuValue }];
    return {
      skuId: r.skuId, skuValue, skuData, skuSn: r.skuSn, skuTsn: r.skuTsn,
      skuPrice: Number(r.skuPrice || 0), marketPrice: Number(r.marketPrice || 0), costPrice: Number(r.costPrice || 0),
      skuStock: Number(r.skuStock || 0), skuWeight: r.skuWeight === '' ? undefined : r.skuWeight,
      skuVolume: r.skuVolume === '' ? undefined : r.skuVolume,
      isDefault: Number(r === preferred), isEnabled: r.isEnabled, isInquiry: r.isInquiry,
      cardGroupId: v.productType === 3 ? r.cardGroupId : 0,
      giftCardGroupsId: [7, 8].includes(v.productType) ? Number(r.giftCardGroupsId || 0) : 0,
    };
  }) : [];
  data.attrList = { specImages: v.specImages, normal: groupParams(v.parameters), extra: v.attrList?.extra || [],
    spe: v.skuType !== 2 ? [] : v.matrix ? specAttributes(v.matrix) : specGroups(data.productList, v.attrList?.spe || []) };
  const totals = summary(v);
  data.productPrice = totals.price || 0;
  data.productStock = totals.stock || 0;
  if(v.productType===4)data.paidContent=paidPayload(v);
  prepareProductType(data, coveredBySupply(v));
  return data;
}
