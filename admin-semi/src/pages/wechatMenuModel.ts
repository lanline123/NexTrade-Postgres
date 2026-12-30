export type Action = 'view' | 'click' | 'miniprogram';
export interface Rule {
  type: Action;
  url?: string;
  eventKey?: string;
  msgType?: number;
  content?: string;
  newsTitle?: string;
  newsDescription?: string;
  newsCoverUrl?: string;
  newsUrl?: string;
  appid?: string;
  pagepath?: string;
  miniprogramUrl?: string;
}
export interface MenuItem {
  id: string;
  name: string;
  children: MenuItem[];
  rule: Rule;
}
interface WireItem {
  id?: string;
  name?: string;
  children?: WireItem[];
  rule?: Rule | null;
}
export interface MenuResponse {
  tree: { buttons: WireItem[] };
  publishedAt?: string;
  updatedAt?: string;
}
export interface PublishResponse { published: boolean; errMsg?: string; publishedAt?: string }
export type Field = Exclude<keyof Rule, 'msgType' | 'type'> | 'name';
export type Issue = { id: string; field: Field; message: string };

let serial = 0;
export const newId = () => 'wx_' + Date.now().toString(36) + '_' + (++serial).toString(36);
export const makeItem = (name: string): MenuItem => ({ id: newId(), name, children: [], rule: { type: 'view' } });
export const nameSize = (value: string) => Array.from(value.trim()).reduce((n, char) => n + (char.charCodeAt(0) < 128 ? 1 : 2), 0);

export function readMenu(response: MenuResponse) {
  const ids = new Set<string>();
  function read(node: WireItem, depth: number): MenuItem {
    const id = node.id && !ids.has(node.id) ? node.id : newId();
    ids.add(id);
    const children = node.children ?? [];
    if (!Array.isArray(children) || children.length > (depth ? 0 : 5) ||
      (node.rule?.type && !['click', 'view', 'miniprogram'].includes(node.rule.type))) throw new Error();
    return {
      id, name: node.name ?? '', children: children.map(child => read(child, depth + 1)),
      rule: { ...node.rule, type: node.rule?.type || 'view' },
    };
  }
  const buttons = response?.tree?.buttons;
  if (!Array.isArray(buttons) || buttons.length > 3) throw new Error();
  return buttons.map(node => read(node, 0));
}

function cleanRule(rule: Rule): Rule {
  const { type, url, appid, pagepath, miniprogramUrl, eventKey, msgType, content, newsTitle, newsCoverUrl, newsDescription, newsUrl } = rule;
  if (type === 'view') return { type, url: url?.trim() };
  if (type === 'miniprogram') return { type, appid: appid?.trim(), pagepath: pagepath?.trim(), miniprogramUrl: miniprogramUrl?.trim() };
  const key = eventKey?.trim();
  return msgType === 2
    ? { type, eventKey: key, msgType, newsTitle, newsCoverUrl, newsDescription, newsUrl: newsUrl?.trim() }
    : { type, eventKey: key, msgType: 1, content };
}

export function payload(items: MenuItem[]) {
  function serialize(item: MenuItem, index: number): WireItem & { sortOrder: number } {
    return {
      id: item.id, name: item.name.trim(), sortOrder: index + 1,
      children: item.children.map(serialize), rule: item.children.length ? null : cleanRule(item.rule),
    };
  }
  return { tree: { buttons: items.map(serialize) } };
}

export function validUrl(url?: string) {
  return !!url && /^https?:\/\/[^/\s]/i.test(url.trim()) && URL.canParse(url.trim());
}

export function problem(item: MenuItem, child: boolean): Issue | undefined {
  const fail = (field: Field, message: string) => ({ id: item.id, field, message });
  if (!item.name.trim()) return fail('name', '请输入菜单名称');
  if (nameSize(item.name) > (child ? 16 : 8)) return fail('name', '菜单名称超出长度限制');
  if (item.children.length) return;
  const r = item.rule;
  if (r.type === 'view') {
    if (!validUrl(r.url)) return fail('url', '请输入有效的 http 或 https 链接');
  } else if (r.type === 'miniprogram') {
    if (!r.appid?.trim()) return fail('appid', '请输入小程序 AppID');
    if (!/^pages\/.+/.test(r.pagepath?.trim() || '')) return fail('pagepath', '小程序路径应以 pages/ 开头');
    if (r.miniprogramUrl?.trim() && !validUrl(r.miniprogramUrl)) return fail('miniprogramUrl', '请输入有效的 http 或 https 链接');
  } else {
    if (!r.eventKey?.trim()) return fail('eventKey', '请输入事件 Key');
    if (new TextEncoder().encode(r.eventKey.trim()).length > 128) return fail('eventKey', '事件 Key 不能超过 128 字节');
    if (r.msgType === 2) {
      if (!r.newsTitle?.trim() || Array.from(r.newsTitle).length > 64) return fail('newsTitle', '请填写图文标题，最多 64 个字符');
      if (!r.newsDescription?.trim() || Array.from(r.newsDescription).length > 120) return fail('newsDescription', '请填写图文摘要，最多 120 个字符');
      if (!r.newsCoverUrl?.trim()) return fail('newsCoverUrl', '请选择封面图片');
      if (!validUrl(r.newsUrl)) return fail('newsUrl', '请输入有效的 http 或 https 链接');
    } else if (!r.content?.trim() || Array.from(r.content).length > 600) return fail('content', '请填写消息内容，最多 600 个字符');
  }
}
