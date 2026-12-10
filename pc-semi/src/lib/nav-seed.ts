/**
 * PC 头部导航种子（会员中心性能专项阶段 1）：getNav 的 mainNav / topBarNav
 * 由 RootLayout 服务端预取（300s 缓存，与 PcFooter bottomNav 同一份 getNav、
 * 同一新鲜度口径），经 context prop 注入 PcHeader / PcHeaderSimple /
 * PcHeaderTopBar，SSR 首帧即真实导航，客户端挂载不再 fetch getNav。
 * 种子为 null（服务端取数失败/超时）时头部才回落客户端 fetch 降级。
 * 多语言口径：getNav 不带语言参数、返回不随 locale cookie 本地化（现网实测），
 * 服务端取与原客户端取同口径；装修头部与普通头部共用同一 context。
 */
export interface PcNavSeed {
  mainNav: Array<Record<string, any>>;
  topBarNav: Array<Record<string, any>>;
  /** 侧边导航（GlobalSideTools 用）：同 getNav 一次取全，客户端不再重取 */
  sidebarNav: Array<Record<string, any>>;
}
