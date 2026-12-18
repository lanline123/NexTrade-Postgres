type Group = Record<string, any>;

export function productGroupColumns(module: Group): number {
  const style = Number(module.listStyle);
  return style === 6 ? 5 : style === 7 ? 6 : 4;
}

// 旧版只有 productList；新版 productIds 记录拖排顺序，快照可能只补齐了一部分。
export function selectedIds(group?: Group): number[] {
  if (!group || group.sourceType !== undefined && group.sourceType !== 'products') return [];
  const ids = Array.isArray(group.productIds) && group.productIds.length
    ? group.productIds
    : Array.isArray(group.productList) ? group.productList.map((row: Group) => row?.productId ?? row?.id) : [];
  return [...new Set<number>(ids.map(Number).filter((id: number) => Number.isSafeInteger(id) && id > 0))];
}

export function productGroupTabQuery(group: Group | undefined, columns: number): string | null {
  if (!group) return null;
  if (group.sourceType === 'all' || group.sourceType === 'productGroup' || group.sourceType === 'category' || group.sourceType === 'tag') {
    const params = new URLSearchParams({ page: '1', size: String(columns * 3) });
    if (group.sourceType === 'productGroup') {
      if (!(Number(group.productGroupId) > 0)) return null;
      params.set('productGroupId', String(group.productGroupId));
    } else if (group.sourceType === 'category') {
      if (!(Number(group.productCategoryId) > 0)) return null;
      params.set('categoryId', String(group.productCategoryId));
    } else if (group.sourceType === 'tag') {
      params.set('introType', group.productTag || 'best');
    }
    return params.toString();
  }
  const ids = selectedIds(group);
  return ids.length ? new URLSearchParams({ ids: ids.join(','), size: String(ids.length) }).toString() : null;
}

// 接口可能按上架时间排序。按手选顺序重排，只保留接口实际返回的商品。
export function orderedProducts<T extends Group>(group: Group, rows: T[]): T[] {
  if (group.sourceType && group.sourceType !== 'products') return rows;
  const byId = new Map(rows.map(row => [Number(row.productId ?? row.id), row]));
  return selectedIds(group).flatMap(id => {
    const row = byId.get(id);
    return row ? [row] : [];
  });
}
