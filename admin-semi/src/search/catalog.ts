/**
* 功能检索目录与匹配（页面 / 页签 / 设置项三级）。
*
* 对齐 v6.0.1 admin `src/search/catalog.ts` + `match.ts`：
* - 页面目录由当前账号可见菜单生成（AdminLayout 已做角色/系统模式/
* 联邦/授权过滤后传入），无权限项不出现；
* - 页签/设置项来自登记表（registry.ts），所在页不在可见菜单里时
* 整条不出，权限跟菜单走；
* - 匹配：NFKC + 小写，多词分词须每词命中（标题/别名/路径），
* 打分 标题全等 500 / 词全等 100 / 前缀 80 / 包含 60 / 别名 40 /
* 路径 10，同分保持菜单序。
* 目录与匹配口径；Ctrl+K 唤起为我方增量（v6 无）。
*/

import type { NavGroup} from '../config/adminMenu';
import { SEARCH_REGISTRY} from './registry';

export type SearchKind = 'page' | 'tab' | 'setting';

export interface SearchResultItem {
id: string;
kind: SearchKind;
/** 标题（中文原文键，渲染时走 t()） */
title: string;
/** 路径段（中文原文键，渲染时走 t()） */
trail: string[];
keywords: string[];
/** 落点页面 key */
page: string;
/** 页签值（tab/setting 且目标页有页签时） */
tab?: string;
/** 设置项锚点（data-search-target 值） */
anchor?: string;
/** 被开关隐藏时闪烁的开关锚点 */
fallbackAnchor?: string;
/** 菜单序（同分排序用） */
order: number;
}

/** 归一化：NFKC + 小写 + 去空白。 */
export function normalizeSearchText(text: string): string {
return text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

function scoreToken(token: string, item: SearchResultItem): number {
const title = normalizeSearchText(item.title);
if (title === token) return 500;
if (title.startsWith(token)) return 80;
if (title.includes(token)) return 60;
if (item.keywords.some((kw) => normalizeSearchText(kw) === token)) return 100;
if (item.keywords.some((kw) => normalizeSearchText(kw).includes(token))) return 40;
if (item.trail.some((seg) => normalizeSearchText(seg).includes(token))) return 10;
return 0;
}

/** 多词匹配打分：每词都须命中，任一词不命中返回 0。 */
export function scoreSearchItem(query: string, item: SearchResultItem): number {
const tokens = query
.normalize('NFKC')
.toLowerCase()
.split(/\s+/)
.map((token) => token.replace(/\s+/g, ''))
.filter(Boolean);
if (!tokens.length) return 0;
let total = 0;
for (const token of tokens) {
const score = scoreToken(token, item);
if (score === 0) return 0;
total += score;
}
return total;
}

/**
* 由可见菜单 + 登记表建目录。
* 页面条目：组/二级/三级都入目录，落点按 AdminLayout 口径
* （父级落到组内第一个可用叶子页，blank 页跳过）。
*/
export function buildSearchCatalog(groups: NavGroup[]): SearchResultItem[] {
const items: SearchResultItem[] = [];
const pageTrail = new Map<string, string[]>();
let order = 0;

groups.forEach((group) => {
const first = group.items.find((item) =>!item.blank)?? group.items[0];
const groupPage = first? first.children?.[0]?.key || first.key: group.key;
items.push({
id: `page:${group.key}`,
kind: 'page',
title: group.label,
trail: [group.label],
keywords: [],
page: groupPage,
order: order++,
});
group.items.forEach((item) => {
const itemPage = item.children?.[0]?.key || item.key;
items.push({
id: `page:${item.key}`,
kind: 'page',
title: item.label,
trail: [group.label, item.label],
keywords: [],
page: itemPage,
order: order++,
});
if (!item.children?.length &&!item.blank) {
pageTrail.set(item.key, [group.label, item.label]);
}
(item.children || []).forEach((child) => {
items.push({
id: `page:${child.key}`,
kind: 'page',
title: child.label,
trail: [group.label, item.label, child.label],
keywords: [],
page: child.key,
order: order++,
});
pageTrail.set(child.key, [group.label, item.label, child.label]);
});
});
});

SEARCH_REGISTRY.forEach((entry) => {
const trail = pageTrail.get(entry.page);
// 所在页不在当前账号可见菜单里 → 不出现（权限跟菜单走）
if (!trail) return;
if (entry.kind === 'tab') {
items.push({
id: entry.id,
kind: 'tab',
title: entry.title,
trail: [...trail, entry.title],
keywords: entry.keywords?? [],
page: entry.page,
tab: entry.tab,
order: order++,
});
} else {
items.push({
id: entry.id,
kind: 'setting',
title: entry.title,
trail: entry.section? [...trail, entry.section, entry.title]: [...trail, entry.title],
keywords: entry.keywords?? [],
page: entry.page,
tab: entry.tab,
anchor: entry.anchor,
fallbackAnchor: entry.fallbackAnchor,
order: order++,
});
}
});

return items;
}

export interface GroupedSearchResults {
page: SearchResultItem[];
tab: SearchResultItem[];
setting: SearchResultItem[];
}

/** 检索：按组返回，每组按分数降序、同分菜单序，组内截断 limit 条。 */
export function searchCatalog(
catalog: SearchResultItem[],
query: string,
limitPerGroup = 8,
): GroupedSearchResults {
const grouped: GroupedSearchResults = { page: [], tab: [], setting: []};
if (!query.trim()) return grouped;
const scored = catalog
.map((item) => ({ item, score: scoreSearchItem(query, item)}))
.filter((entry) => entry.score > 0)
.sort((a, b) => b.score - a.score || a.item.order - b.item.order);
scored.forEach(({ item}) => {
if (grouped[item.kind].length < limitPerGroup) grouped[item.kind].push(item);
});
return grouped;
}
