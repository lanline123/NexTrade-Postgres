import { apiGet, apiPost } from '@/lib/client-api';

/**
 * 上游货源规格（我方新增）：商家商品可绑上游货源作规格选项。
 * - 规格售价/库存来自绑定（库存 = 上游实时 stock，精确数字，0 = 售罄）
 * - 履约 A stock 型：付款后自动采购，交付账号内容（delivery.items）
 * - 履约 B buff 型：按 formSchema 填表，付款后异步处理；分 immediate（下单时必填）
 *   与 link（下单可留空，凭履约链接页填单消耗额度）两模式
 */

export interface UpstreamFormField {
  key: string;
  label: string;
  type: string; // 'text' | 'number' | …
  required?: boolean;
  min?: number;
  max?: number;
}

export interface UpstreamFormSchema {
  fields: UpstreamFormField[];
  multiRow?: boolean;
  timing?: 'before' | 'after' | 'link';
  modes?: ('before' | 'after' | 'link')[];
}

export interface UpstreamSpec {
  bindingId: number;
  skuId: number;
  /** 绑定层级（2026-12-09 双层改造）：product 商品级（skuId 恒 0）/ sku */
  scope?: string;
  displayName: string;
  salePrice: number | string;
  stock: number;
  /** 1 有货 / 2 无货 / 3 失效 */
  status: number;
  fulfillmentType: 'stock' | 'buff';
  /** buff 模式：immediate 下单时填表 / link 凭链接填单；stock 型可缺省 */
  fulfillmentMode?: 'immediate' | 'link';
  quotaField?: string;
  quotaPerUnit?: number;
  formSchema?: UpstreamFormSchema | string | null;
}

/** upstreamForms[].values：单行 = 字段对象；multiRow = { rows: [字段对象] } */
export type UpstreamFormValues = Record<string, unknown>;

export interface UpstreamFormEntry {
  skuId: number;
  /** 绑定 ID（2026-12-09 双层改造）：后端优先按此匹配表单（商品级绑定
   * skuId 恒 0、同单多商品时只能靠 bindingId 区分） */
  bindingId?: number;
  values: UpstreamFormValues;
}

export interface UpstreamDeliveryRow {
  orderItemId: number;
  bindingId: number;
  status: unknown;
  resultText?: string | null;
  items?: string[];
  errorZh?: string | null;
  /** link 模式行的履约链接（凭链接填单消耗额度） */
  afterPayment?: boolean;
    fulfillUrl?: string | null;
}

export interface FulfillSubmission {
  id: number;
  values?: UpstreamFormValues | null;
  quotaUsed?: number;
  status: unknown;
  submittedAt?: number | string | null;
  startedAt?: number | string | null;
  finishedAt?: number | string | null;
  resultText?: string | null;
  errorZh?: string | null;
}

export interface FulfillLinkData {
  productName: string;
  formSchema?: UpstreamFormSchema | string | null;
  quota: { total: number; used: number; remaining: number; progressPct: number };
  submissions: FulfillSubmission[];
  expiresAt?: number | string | null;
  closed?: boolean;
}

/** formSchema 后端可能下发对象或 JSON 字符串，统一解析；无有效字段返回 null */
export function parseFormSchema(raw: unknown): UpstreamFormSchema | null {
  let schema: any = raw;
  if (typeof raw === 'string') {
    try {
      schema = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!schema || !Array.isArray(schema.fields) || !schema.fields.length) return null;
  return schema as UpstreamFormSchema;
}

export function emptyRow(schema: UpstreamFormSchema): Record<string, string> {
  const row: Record<string, string> = {};
  schema.fields.forEach((field) => {
    row[field.key] = '';
  });
  return row;
}

export function emptyFormValues(schema: UpstreamFormSchema): UpstreamFormValues {
  return schema.multiRow ? { rows: [emptyRow(schema)] } : emptyRow(schema);
}

/** 取行数组（单行表单包装成一行） */
export function formRows(values: UpstreamFormValues | undefined, schema: UpstreamFormSchema): Array<Record<string, any>> {
  if (!values) return [emptyRow(schema)];
  if (schema.multiRow) {
    const rows = (values as any).rows;
    return Array.isArray(rows) && rows.length ? rows : [emptyRow(schema)];
  }
  return [values as Record<string, any>];
}

/** 整表是否全空（link 模式「稍后填」判定） */
export function isFormBlank(values: UpstreamFormValues | undefined, schema: UpstreamFormSchema): boolean {
  if (!values) return true;
  return formRows(values, schema).every((row) =>
    schema.fields.every((field) => String(row?.[field.key] ?? '').trim() === ''),
  );
}

/** 提交前规范化：multiRow 剔除全空行；数字字段转 number */
export function normalizeFormValues(values: UpstreamFormValues, schema: UpstreamFormSchema): UpstreamFormValues {
  const convert = (row: Record<string, any>) => {
    const out: Record<string, unknown> = {};
    schema.fields.forEach((field) => {
      const raw = row?.[field.key];
      if (field.type === 'number') {
        out[field.key] = raw === '' || raw === undefined || raw === null ? raw : Number(raw);
      } else {
        out[field.key] = typeof raw === 'string' ? raw.trim() : raw;
      }
    });
    return out;
  };
  if (schema.multiRow) {
    const rows = formRows(values, schema)
      .filter((row) => schema.fields.some((field) => String(row?.[field.key] ?? '').trim() !== ''))
      .map(convert);
    return { rows };
  }
  return convert(values as Record<string, any>);
}

/**
 * 本地校验。allowBlank=true（link 模式）：整表留空合法（稍后填）；
 * 一旦填了任何内容，则按必填/数字范围校验已填行。
 * 返回错误文案（带字段标签），合法返回 null。
 */
export function validateUpstreamForm(
  values: UpstreamFormValues | undefined,
  schema: UpstreamFormSchema,
  opts: { allowBlank?: boolean } = {},
): string | null {
  if (opts.allowBlank && isFormBlank(values, schema)) return null;
  const rows = formRows(values, schema);
  const filledRows = opts.allowBlank
    ? rows.filter((row) => schema.fields.some((field) => String(row?.[field.key] ?? '').trim() !== ''))
    : rows;
  if (!filledRows.length) return '请填写表单';
  for (let i = 0; i < filledRows.length; i += 1) {
    const row = filledRows[i];
    const rowPrefix = schema.multiRow ? `第 ${i + 1} 行：` : '';
    for (const field of schema.fields) {
      const raw = String(row?.[field.key] ?? '').trim();
      if (field.required && raw === '') return `${rowPrefix}请填写「${field.label}」`;
      if (raw === '') continue;
      if (field.type === 'number') {
        const num = Number(raw);
        if (!Number.isFinite(num)) return `${rowPrefix}「${field.label}」须为数字`;
        if (field.min !== undefined && num < field.min) return `${rowPrefix}「${field.label}」不能小于 ${field.min}`;
        if (field.max !== undefined && num > field.max) return `${rowPrefix}「${field.label}」不能大于 ${field.max}`;
      }
    }
  }
  return null;
}

/** 交付/提交状态归一：契约未定枚举，按字符串/数字/结果字段宽松判定 */
export function upstreamStatusKind(status: unknown, row?: { items?: string[]; resultText?: string | null; errorZh?: string | null }): 'processing' | 'done' | 'failed' {
  const text = String(status ?? '').toLowerCase();
  if (row?.errorZh || text.includes('fail') || text.includes('error') || text === '3' || text === '-1') return 'failed';
  if (
    text.includes('done') || text.includes('complete') || text.includes('success') || text.includes('finish') || text === '2'
    || (row && ((row.items && row.items.length > 0) || row.resultText))
  ) {
    // status 明确为处理中时不被结果字段覆盖
    if (text.includes('process') || text.includes('pending') || text === '0' || text === '1') return 'processing';
    return 'done';
  }
  return 'processing';
}

export async function fetchUpstreamSpecs(productId: number): Promise<UpstreamSpec[]> {
  if (!productId) return [];
  const rows = await apiGet<UpstreamSpec[]>('product/upstream/specs', { productId });
  return Array.isArray(rows) ? rows : [];
}

export async function upstreamStockCheck(
  skuIds: number[],
  bindingIds: number[] = [],
): Promise<Array<{ skuId: number; bindingId: number; stock: number; status: number }>> {
  if (!skuIds.length && !bindingIds.length) return [];
  const rows = await apiPost<Array<{ skuId: number; bindingId: number; stock: number; status: number }>>(
    'order/upstream/stockCheck',
    { skuIds, bindingIds },
  );
  return Array.isArray(rows) ? rows : [];
}

/** 所选上游规格下单前查库存：返回无货规格的展示名（空数组 = 全部可下单）。
 * 一律按 bindingId 查（商品级绑定 skuId 恒 0 无法按 sku 查），结果优先
 * 按 bindingId 对齐、回落 skuId（2026-12-09 双层改造）。 */
export async function findSoldOutSpecs(specs: UpstreamSpec[]): Promise<string[]> {
  if (!specs.length) return [];
  const rows = await upstreamStockCheck(
    specs.filter((spec) => Number(spec.skuId) > 0).map((spec) => Number(spec.skuId)),
    specs.map((spec) => Number(spec.bindingId)).filter(Boolean),
  );
  const byBinding = new Map(rows.map((row) => [Number(row.bindingId), row]));
  const bySku = new Map(rows.map((row) => [Number(row.skuId), row]));
  return specs
    .filter((spec) => {
      const row = byBinding.get(Number(spec.bindingId)) || bySku.get(Number(spec.skuId));
      return !row || Number(row.status) !== 1 || Number(row.stock) <= 0;
    })
    .map((spec) => spec.displayName || `规格 ${spec.bindingId}`);
}

export async function fetchUpstreamDelivery(orderId: number): Promise<UpstreamDeliveryRow[]> {
  if (!orderId) return [];
  const rows = await apiGet<UpstreamDeliveryRow[]>('order/upstream/delivery', { orderId });
  return Array.isArray(rows) ? rows : [];
}

export async function fetchFulfillLink(token: string): Promise<FulfillLinkData> {
  return apiGet<FulfillLinkData>('fulfill/link', { token });
}

export async function submitFulfillLink(token: string, values: UpstreamFormValues): Promise<{ ok: boolean; remaining: number }> {
  return apiPost<{ ok: boolean; remaining: number }>('fulfill/link/submit', { token, values });
}
