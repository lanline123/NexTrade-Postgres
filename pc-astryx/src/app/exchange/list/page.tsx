/**
 * /exchange/list 兼容路由（原版有 · 对照 pc-semi）：列表实现在 /exchange，
 * 静态路由优先于 /exchange/[id]，避免 "list" 被当兑换 ID。
 */
export { default, metadata, dynamic } from '../page';
