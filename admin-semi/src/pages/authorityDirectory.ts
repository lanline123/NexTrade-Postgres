import { apiGet } from '../api';

export interface Authority {
  authorityId: number;
  authorityName: string;
  authoritySn: string;
  parentId: number;
  sortOrder: number;
  isShow: number;
  authorityIco?: string;
  hasChildren?: number;
  adminType: string;
  isSystem?: number;
  routeLink?: string | null;
  childAuth: { authName: string; authSn: string }[];
}

type RawAuthority = Omit<Authority, 'childAuth'> & {
  childAuth?: { authName?: string; authSn?: string; auth_name?: string; auth_sn?: string }[] | null;
};

function normalize(row: RawAuthority): Authority {
  return {
    ...row,
    childAuth: (row.childAuth ?? []).map((item) => ({
      authName: item.authName ?? item.auth_name ?? '',
      authSn: item.authSn ?? item.auth_sn ?? '',
    })),
  };
}

export async function detail(id: number) {
  return normalize(await apiGet<RawAuthority>('/authority/authority/detail', { id }));
}

// 不传 parentId 时返回整个后台的平铺目录。后端在分页后过滤停用模块，
// 短页、空页也可能有下一页，必须按原始 total 和页码推进。
export async function directory(adminType: string, signal: AbortSignal) {
  const rows = new Map<number, Authority>();
  const size = 100;
  for (let page = 1; !signal.aborted; page++) {
    const result = await apiGet<{ records: RawAuthority[]; total: number }>(
      '/authority/authority/list',
      {
        adminType,
        page,
        size,
        sortField: 'authorityId',
        sortOrder: 'asc',
      },
    );
    for (const item of result.records) rows.set(item.authorityId, normalize(item));
    if (page * size >= result.total) break;
  }
  return Array.from(rows.values());
}

export type Sort = { field: 'sortOrder' | 'isShow'; direction: number };

export function indexDirectory(data: Authority[], sort: Sort) {
  const byId = new Map(data.map((row) => [row.authorityId, row]));
  const branches = new Map<number, Authority[]>();
  const compare = (a: Authority, b: Authority) =>
    (a[sort.field] - b[sort.field]) * sort.direction ||
    a.sortOrder - b.sortOrder ||
    a.authorityId - b.authorityId;
  const sorted = [...data].sort(compare);
  for (const row of sorted) {
    const list = branches.get(row.parentId) ?? [];
    list.push(row);
    branches.set(row.parentId, list);
  }
  function path(id: number) {
    const seen = new Set<number>();
    const ancestors: Authority[] = [];
    let current = byId.get(id);
    while (current && !seen.has(current.authorityId)) {
      seen.add(current.authorityId);
      ancestors.unshift(current);
      current = byId.get(current.parentId);
    }
    return ancestors;
  }
  const children = (id: number) => branches.get(id) ?? [];
  function linearize(roots: Authority[], expanded?: Set<number>) {
    const visited = new Set<number>();
    const result: { row: Authority; depth: number; last: boolean }[] = [];
    function walk(items: Authority[], depth: number) {
      items.forEach((row, index) => {
        if (visited.has(row.authorityId)) return;
        visited.add(row.authorityId);
        result.push({ row, depth, last: index === items.length - 1 });
        if (!expanded || expanded.has(row.authorityId)) walk(children(row.authorityId), depth + 1);
      });
    }
    walk(roots, 0);
    return result;
  }
  return { byId, children, path, linearize, sorted };
}
export type Directory = ReturnType<typeof indexDirectory>;

export function validationError(row: Authority, data: Authority[], original?: Authority) {
  if (!row.authorityName.trim() || Array.from(row.authorityName.trim()).length > 30)
    return '权限名称长度为1-30位';
  // 历史系统编码可能包含数字，未修改编码时允许保留。
  if (row.authoritySn !== original?.authoritySn) {
    if (!/^[a-zA-Z]+$/.test(row.authoritySn)) return '只能输入英文字母';
    if (
      data.some(
        (item) =>
          item.authorityId !== row.authorityId &&
          item.authoritySn.toLowerCase() === row.authoritySn.toLowerCase(),
      )
    )
      return '唯一编码已存在';
  }
  return '';
}
