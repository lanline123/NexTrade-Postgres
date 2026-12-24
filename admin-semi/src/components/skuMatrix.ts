import type { Fields } from './productEditorModel';

export type Choice = { id: string; value: string; meta: Fields };
export type Axis = { id: string; name: string; choices: Choice[] };
let serial = 0;
export const choice = (value = '', meta: Fields = {}): Choice => ({ id: 'v' + ++serial, value, meta });
export const axis = (name = ''): Axis => ({ id: 'g' + ++serial, name, choices: [choice()] });

// 仅在读入时按原始名称匹配。编辑期间用规格值的稳定标识，避免排序或改名串货源。
export function readMatrix(rows: Fields[], specs: Fields[] = []): Axis[] | undefined {
  if (!rows.length) return undefined;
  const data = rows.map(r => Array.isArray(r.skuData) && r.skuData.length ? r.skuData :
    [{ name: specs.length === 1 ? specs[0].attrName : '规格', value: r.skuValue }]);
  const names: string[] = data[0].map((item: Fields) => item?.name);
  if (names.some(n => !n) || new Set(names).size !== names.length) return undefined;
  const groups = names.map(name => ({ ...axis(name), choices: [] as Choice[] }));
  const keys: string[][] = [];
  for (const entries of data) {
    if (entries.length !== names.length) return undefined;
    const ids = [];
    for (const g of groups) {
      const entry = entries.find((d: Fields) => d?.name === g.name);
      if (entry?.value == null) return undefined;
      const value = String(entry.value);
      let item = g.choices.find(c => c.value === value);
      if (!item) {
        const meta = specs.find(s => s.attrName === g.name)?.attrList?.find((a: Fields) => a.attrValue === value);
        item = choice(value, meta);
        g.choices.push(item);
      }
      ids.push(item.id);
    }
    keys.push(ids);
  }
  if (new Set(keys.map(k => k.join())).size !== rows.length) return undefined;
  for (const g of groups) {
    const order = specs.find(s => s.attrName === g.name)?.attrList || [];
    const rank = (c: Choice) => { const i = order.indexOf(c.meta); return i < 0 ? order.length : i; };
    g.choices.sort((a, b) => rank(a) - rank(b));
  }
  rows.forEach((r, i) => { r.choiceIds = keys[i]; });
  return groups;
}

export function matrixError(groups?: Axis[]) {
  if (!groups) return '';
  const invalid = (values: string[]) => values.some(v => !v.trim()) ||
    new Set(values.map(v => v.trim())).size !== values.length;
  if (invalid(groups.map(g => g.name))) return '请补全规格名，规格名不能重复';
  if (groups.some(g => invalid(g.choices.map(c => c.value)))) return '请补全规格值，同组规格值不能重复';
  return '';
}

export function specAttributes(groups: Axis[]) {
  return groups.map(g => ({
    attrName: g.name.trim(),
    attrList: g.choices.map(c => ({ ...c.meta, attrType: 1, attrName: g.name.trim(), attrValue: c.value.trim() })),
  }));
}

export function rebuild(rows: Fields[], previous: Axis[], groups: Axis[], create: () => Fields) {
  const size = groups.reduce((n, g) => n * g.choices.length, 1);
  if (size > 500 && size > rows.length) throw new Error('最多支持 500 个规格组合');
  const indices = groups.map(g => previous.findIndex(old => old.id === g.id));
  const existing = new Map(rows.map(row => [
    groups.map((group, i) => indices[i] < 0 ? group.choices[0].id : row.choiceIds[indices[i]]).join(), row,
  ]));
  const known = new Set(previous.flatMap(g => g.choices.map(c => c.id)));
  const combinations = groups.reduce<Choice[][]>((all, g) =>
    all.flatMap(prefix => g.choices.map(c => [...prefix, c])), [[]]);
  const result: Fields[] = [];
  for (const combo of combinations) {
    const choiceIds = combo.map(c => c.id);
    const old = existing.get(choiceIds.join());
    // 历史商品可能只销售部分组合。改名和排序不会重新启用缺失组合。
    if (!old && choiceIds.every((id, i) => indices[i] < 0 || known.has(id))) continue;
    const skuData = combo.map((c, i) => ({ name: groups[i].name.trim(), value: c.value.trim() }));
    const skuValue = skuData.map(d => d.value).join(' / ');
    result.push({ ...(old || create()), choiceIds, skuData, skuValue, originalValue: skuValue });
  }
  return result;
}
