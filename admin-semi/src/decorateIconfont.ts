/**
 * 装修专用 iconfont 按需加载（2026-12-10 首屏治理）。
 *
 * iconfont-pc（font_4389188）与 ico-decorate（font_3378474）两份阿里云字体 CSS
 * 只被装修预览/编辑器消费（PC/H5 装修预览的图标字形），主框架（导航/顶栏）
 * 与普通业务页完全不用。此前它们与菜单家族两份一起在 index.html 里 preload，
 * 冷启动时白占 preload 名额并多开跨域连接；现移出 index.html，改为首次进入
 * 装修相关路由时由 App 的 page effect 调用本函数注入 <link rel="stylesheet">，
 * 注入一次后整个会话有效（后续切页不再重复注入）。
 *
 * 与 index.html 头部注释的历史坑区分：被 Vite/构建器丢弃的是「CSS 文件内的
 * 远程 @import」；这里是 JS 在运行时往 document.head 插入真实 <link> 元素，
 * 不受该坑影响。菜单家族两份（lyecs-defined-iconfont：font_400590 + 生产
 * icoDefinedCss 配置值 font_4761676）服务菜单图标字段/IcoPicker、侧栏首绘
 * 就要用，仍留在 index.html 预加载，不要挪到这里。
 */

const DECORATE_ICONFONT_URLS: string[] = [
  // iconfont-pc（PC 装修预览图标字形）
  'https://at.alicdn.com/t/c/font_4389188_6kr776u0szi.css',
  // ico-decorate（装修编辑器图标字形）
  'https://at.alicdn.com/t/c/font_3378474_nv3pk6rxn7f.css',
];

/**
 * 消费装修字体的页面 key：与 App.tsx 的 PAGE_CHUNK_LOADERS 中指向
 * DecorateMobilePages / DecoratePcPages / PcDecorateEditor / decorateEditorH5
 * 的条目一一对应；新增装修页时同步往这里加 key。
 */
const DECORATE_PAGE_KEYS = new Set<string>([
  'classifyManage',
  'decorate0',
  'h5DecorateEditor',
  'mobileDecorateEditor',
  'mobileDecorateManage',
  'mobileCatNavManage',
  'mobileNavManage',
  'mobileSearchStyleManage',
  'mobileSplashAdManage',
  'mobileSplashAdManage2',
  'mobileUserManage',
  'mobileuserUserOverseasManage',
  'pcCatFloorManage',
  'pcDecorateEditor',
  'pcDecorateOtherManage',
  'pcLoginDecorateManage',
  'pcDecorateCustomManage',
  'pcDecorateManage',
  'pcNavigationManage',
  'pcProductStyleManage',
  'pcSearchDecorateManage',
  'pcSearchStyleManage',
]);

let injected = false;

/** 当前页面是装修相关页时注入装修字体 CSS（整个会话只注入一次）。 */
export function ensureDecorateIconfonts(page: string): void {
  if (injected || !DECORATE_PAGE_KEYS.has(page)) return;
  injected = true;
  for (const href of DECORATE_ICONFONT_URLS) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.setAttribute('data-decorate-iconfont', '');
    document.head.appendChild(link);
  }
}
