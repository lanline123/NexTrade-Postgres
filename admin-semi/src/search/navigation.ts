/**
* 功能检索直达定位：页签深链 + 设置项锚点闪烁。
*
* 对齐 v6.0.1 admin `src/search/navigation.ts` + `useSearchTab.ts`：
* - 跳转 URL 带 `?tab=<页签值>&search=<锚点>`；
* - 目标页用 useSearchTab 消费?tab= 切页签（同页跳转/前进后退也响应）；
* - 锚点定位等元素出现（MutationObserver，上限 5 秒），平滑滚到居中
* （reduced-motion 时瞬时），高亮闪烁 2.4 秒；找不到静默放弃，
* 绝不自动打开开关。
* - fallback（照 v6）：目标字段被开关 visibleWhen 隐藏时，登记表带
* `searchFallback=<开关锚点>`；锚点等待窗口内未出现则闪烁开关并
* Toast 提示先开启，绝不自动打开开关。
* 定位口径；锚点属性用 data-search-target。
*/

import { useEffect} from 'react';
import { Toast } from '@douyinfe/semi-ui';

export const SEARCH_ANCHOR_PARAM = 'search';
export const SEARCH_TAB_PARAM = 'tab';
export const SEARCH_FALLBACK_PARAM = 'searchFallback';
const FLASH_CLASS = 'search-target-flash';

/**
* 页签深链 hook：挂载与 URL 变化时读?tab=，命中合法页签集则切换。
* 页面用法：const [tab, setTab] = useState('list'); useSearchTab(setTab, ['list',...]);
*/
export function useSearchTab(
setTab: (tab: string) => void,
validTabs: readonly string[],
): void {
useEffect(() => {
const apply = () => {
const tab = new URLSearchParams(window.location.search).get(SEARCH_TAB_PARAM);
if (tab && validTabs.includes(tab)) setTab(tab);
};
apply();
window.addEventListener('popstate', apply);
return () => window.removeEventListener('popstate', apply);
// validTabs 为页面内常量集，setTab 为 useState setter，均稳定
// eslint-disable-next-line react-hooks/exhaustive-deps
}, []);
}

function flashElement(el: HTMLElement): void {
const panel = el.closest('[data-search-reveal][hidden]');
if (panel) {
panel.dispatchEvent(new CustomEvent('search-reveal', { bubbles: true }));
requestAnimationFrame(() => {
if (el.isConnected && !panel.hasAttribute('hidden')) flashElement(el);
});
return;
}
const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
el.scrollIntoView({ behavior: reduced? 'auto': 'smooth', block: 'center'});
el.classList.remove(FLASH_CLASS);
// 强制 reflow 后再加类，保证同元素重复定位也能重播动画
void el.offsetWidth;
el.classList.add(FLASH_CLASS);
window.setTimeout(() => el.classList.remove(FLASH_CLASS), 2400);
}

function findAnchor(anchor: string): HTMLElement | null {
return document.querySelector<HTMLElement>(`[data-search-target="${CSS.escape(anchor)}"]`);
}

/**
* 定位锚点元素并闪烁；元素未出现时观察 DOM 等待，上限 5 秒。
* 带 fallbackAnchor 时：等待 1.5 秒仍未出现（大概率被开关隐藏，
* 页面数据已加载完仍无此字段），改闪烁开关锚点并提示先开启，
* 绝不自动打开开关（v6 fallback 口径）。
*/
export function locateSearchAnchor(anchor: string, fallbackAnchor?: string): void {
const existing = findAnchor(anchor);
if (existing) {
flashElement(existing);
return;
}
let settled = false;
const observer = new MutationObserver(() => {
const el = findAnchor(anchor);
if (el && !settled) {
settled = true;
observer.disconnect();
flashElement(el);
}
});
observer.observe(document.body, { childList: true, subtree: true});
if (fallbackAnchor) {
window.setTimeout(() => {
if (settled) return;
const el = findAnchor(anchor);
if (el) {
settled = true;
observer.disconnect();
flashElement(el);
return;
}
const fallback = findAnchor(fallbackAnchor);
if (fallback) {
settled = true;
observer.disconnect();
flashElement(fallback);
Toast.info({ content: '该设置项当前被开关隐藏，请先开启高亮的开关' });
}
}, 1500);
}
window.setTimeout(() => observer.disconnect(), 5000);
}

/**
* 消费 URL 里的?search=<锚点>：定位闪烁后把参数从 URL 摘掉，
* 避免刷新/分享链接时重复闪烁。AdminLayout 切页后调用。
*/
export function consumeSearchAnchorFromUrl(): void {
const url = new URL(window.location.href);
const anchor = url.searchParams.get(SEARCH_ANCHOR_PARAM);
if (!anchor) return;
const fallbackAnchor = url.searchParams.get(SEARCH_FALLBACK_PARAM) || undefined;
url.searchParams.delete(SEARCH_ANCHOR_PARAM);
url.searchParams.delete(SEARCH_FALLBACK_PARAM);
window.history.replaceState(null, '', url);
locateSearchAnchor(anchor, fallbackAnchor);
}
