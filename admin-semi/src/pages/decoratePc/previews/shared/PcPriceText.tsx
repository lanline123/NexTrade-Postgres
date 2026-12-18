import './pcPriceText.css';

/**
 * PC 装修预览共享价格文本（对齐商品分组基准）：
 * 符号 + 整数随宿主价格字号/字重（符号保持各模块现有口径），
 * 小数 .XX 与「万/亿/K/M/B/起」后缀固定 14px / font-weight 400
 * （.dec-pc-price-dec，见 pcPriceText.css）。
 * 只做展示分段，不改变各模块既有的价格格式化与数据口径
 * （.00 是否省略、缩写阶梯等仍由调用方决定）。
 */
export function PcPriceText({ text }: { text: string }) {
  const m = String(text ?? '').match(/^([^\d]*\d[\d,]*)(\.\d+)?([万亿KMB起]+)?(.*)$/s);
  if (!m) return <>{text}</>;
  const [, head, dec, suffix, rest] = m;
  return (
    <>
      {head}
      {dec ? <span className="dec-pc-price-dec">{dec}</span> : null}
      {suffix ? <span className="dec-pc-price-dec">{suffix}</span> : null}
      {rest || null}
    </>
  );
}
