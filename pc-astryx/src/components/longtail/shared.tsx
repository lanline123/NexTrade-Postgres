import Link from 'next/link';

// 长尾页共享小件（尾巴线D 新增）：分页 / 页签 / 日期。样式只用现有 pc2- 类 + 内联，
// 不改 globals.css（现有文件不动约束）。
export function Pager({ page, total, size, href }: { page: number; total: number; size: number; href: (p: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return null;
  return (
    <div style={{ display: 'flex', gap: 16, justifyContent: 'center', marginTop: 24, fontSize: 14 }}>
      {page > 1 ? <Link href={href(page - 1)}>上一页</Link> : <span style={{ color: '#ccc' }}>上一页</span>}
      <span>第 {page} / {pages} 页（共 {total}）</span>
      {page < pages ? <Link href={href(page + 1)}>下一页</Link> : <span style={{ color: '#ccc' }}>下一页</span>}
    </div>
  );
}

export function Tabs({ items }: { items: { label: string; href: string; on?: boolean }[] }) {
  return (
    <div className="pc2-tabs">
      {items.map((t) => (
        <Link key={t.href + t.label} href={t.href} className={t.on ? 'on' : undefined}>{t.label}</Link>
      ))}
    </div>
  );
}

export function fmtDate(v: unknown): string {
  if (!v) return '';
  if (typeof v === 'number') return new Date(v * (v < 1e12 ? 1000 : 1)).toLocaleDateString('zh-CN');
  return String(v).slice(0, 10);
}

export function recordsOf(data: any): any[] {
  if (Array.isArray(data)) return data;
  const v = data?.records || data?.list || data?.data;
  return Array.isArray(v) ? v : [];
}
export function totalOf(data: any, fallback: number): number {
  return Number(data?.total ?? fallback) || fallback;
}
