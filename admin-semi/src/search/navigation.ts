/**
* 功能检索直达定位：页签深链 + 设置项锚点闪烁。
*
* 对齐 v6.0.1 admin `src/search/navigation.ts` + `useSearchTab.ts`：
* - 跳转 URL 带 `?tab=<页签值>&search=<锚点>`；
* - 目标页用 useSearchTab 消费?tab= 切页签（同页跳转/前进后退也响应）；
* - 锚点定位等元素出现（MutationObserver，上限 5 秒），平滑滚到居中
* （reduced-motion 时瞬时），高亮闪烁 2.4 秒；找不到静默放弃，
* 绝不自动打开开关。
* 定位口径；锚点属性用 data-search-target。
*/

import { useEffect} from 'react';

export const SEARCH_ANCHOR_PARAM = 'search';
export const SEARCH_TAB_PARAM = 'tab';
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
const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
el.scrollIntoView({ behavior: reduced? 'auto': 'smooth', block: 'center'});
el.classList.remove(FLASH_CLASS);
// 强制 reflow 后再加类，保证同元素重复定位也能重播动画
void el.offsetWidth;
el.classList.add(FLASH_CLASS);
window.setTimeout(() => el.classList.remove(FLASH_CLASS), 2400);
}

/** 定位锚点元素并闪烁；元素未出现时观察 DOM 等待，上限 5 秒。 */
export function locateSearchAnchor(anchor: string): void {
const selector = `[data-search-target="${CSS.escape(anchor)}"]`;
const existing = document.querySelector<HTMLElement>(selector);
if (existing) {
flashElement(existing);
return;
}
const observer = new MutationObserver(() => {
const el = document.querySelector<HTMLElement>(selector);
if (el) {
observer.disconnect();
flashElement(el);
}
});
observer.observe(document.body, { childList: true, subtree: true});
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
url.searchParams.delete(SEARCH_ANCHOR_PARAM);
window.history.replaceState(null, '', url);
locateSearchAnchor(anchor);
}
