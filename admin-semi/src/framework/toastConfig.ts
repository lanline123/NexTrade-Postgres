import { Toast } from '@douyinfe/semi-ui';

/**
 * Toast 全局标准配置（2026-12-12 样式收敛，唯一收口处）。
 *
 * 全站 2000+ 处 Toast.success/error/warning/info 调用此前无任何全局
 * 配置，位置/时长/层级全靠 Semi 默认值散落生效。此处在入口（main.tsx）
 * 一次性收口，存量调用不逐个改：
 * - top: 72 —— 避开 60px 固定顶栏，提示不压顶栏；
 * - duration: 3 —— 与 Semi 默认一致，显式钉住防版本漂移；
 * - zIndex: 1100 —— 与 tokens.css 的 --z-toast 同值，高于 Modal/Drawer。
 *
 * 叠放（stack）说明：Semi 的 ToastConfig 不含 stack 字段，stack 是
 * 单次调用的 Options（默认 false，true 时超过 3 条叠放、悬停展开）。
 * 全局叠放无法经 Toast.config 设置，故不在此伪造；需要叠放的高频
 * 场景在调用处传 { stack: true }。成功/失败文案口径不在本文件管辖。
 */
export function setupToast() {
  Toast.config({
    top: 72,
    duration: 3,
    zIndex: 1100,
  });
}
