export type Template = { type: string; module: Record<string, unknown> };
export const standard: Template = { type: 'productDetailA1', module: {} };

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
