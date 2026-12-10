/**
 * Semi ColorPicker 的 value 必须是 ColorValue 对象 {hsva, rgba, hex}
 * （Semi 2.104 起；传 hex 字符串会在 renderPicker 读 hsva.h 时抛
 * TypeError、整页渲染崩溃——购买按钮样式页 2026-12-11 实报「进不去」
 * 即此因）。所有 ColorPicker 调用点喂值前必须经本模块转换。
 */

export interface ColorPickerValue {
  hsva: { h: number; s: number; v: number; a: number };
  rgba: { r: number; g: number; b: number; a: number };
  hex: string;
}

/** hex → Semi ColorPicker 的 ColorValue（原 AutoConfigPage 本地实现，逐字搬运至此共享）。 */
export function hexToColorValue(hex: string): ColorPickerValue {
  let clean = hex.replace('#', '');
  if (clean.length === 3 || clean.length === 4) {
    clean = clean.split('').map((c) => c + c).join('');
  }
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
  }
  h = Math.round((h < 0 ? h + 6 : h) * 60);
  const s = max === 0 ? 0 : Math.round((d / max) * 100);
  const v = Math.round(max * 100);
  return { hsva: { h, s, v, a: 1 }, rgba: { r, g, b, a: 1 }, hex };
}

/**
 * 任意存量颜色值 → ColorPicker 可安全消费的 ColorValue：
 * 合法 hex（3/4/6/8 位）原样转换，其余（空串、rgba()、色名等）
 * 回落白色，仅影响控件显示、不改表单原值。
 */
export function toColorPickerValue(value: unknown): ColorPickerValue {
  const text = typeof value === 'string' ? value.trim() : '';
  return hexToColorValue(/^#[0-9a-fA-F]{3,8}$/.test(text) ? text : '#ffffff');
}
