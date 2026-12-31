import { detailPresets, makeBlocks } from '../../../shared/product-detail/layout';
export type Template = { type: string; module: Record<string, unknown> };
// Use the same standard preset as the H5 editor when no published template is available.
export const standard: Template = {
  type: 'productDetailA1',
  module: { cardLayout: true, detailBlocks: makeBlocks(detailPresets[0].keys) },
};

export async function publishedTemplate(signal: AbortSignal): Promise<Template> {
  const response = await fetch('/api/home/home/h5ProductDetail', { signal });
  if (!response.ok) throw new Error();
  const body = await response.json();
  const list = body.data?.moduleList ?? body.moduleList;
  const item = Array.isArray(list) && list.find((m) => /^productDetailA[123]$/.test(m?.type));
  if (!item) return standard;
  const module = typeof item.module === 'string' ? JSON.parse(item.module) : item.module;
  return { type: item.type, module: module ?? {} };
}
