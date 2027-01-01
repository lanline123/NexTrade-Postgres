import type { Fields } from './productEditorModel';

export function validPaidLink(url: string) {
  try {
    return /^https?:\/\/[^\s]+$/i.test(url) && !!new URL(url).hostname;
  } catch {
    return false;
  }
}

export function attachmentParts(units: Fields[] = []): Fields[] {
  return units.flatMap((u) =>
    u.k === 2 ? [u] : (u.parts || []).filter((p: Fields) => p.kind === 'file'),
  );
}

export function readPaid(raw: unknown) {
  const blocks: Fields[] = Array.isArray(raw)
    ? raw
    : typeof raw === 'string' && raw
      ? [{ type: 'text', html: raw }]
      : [];
  const units = blocks.map((b, i) => {
    if (b.type === 'unit')
      return {
        ...b,
        scope:
          b.split === false
            ? (b.savedScope ?? null)
            : b.scope === null
              ? null
              : Array.isArray(b.scope)
                ? b.scope
                : [],
      };
    // Keep original rich text and video intact until explicitly edited.
    const parsed = new DOMParser().parseFromString(b.html || '', 'text/html');
    return {
      id: 'legacy-' + i,
      title: '内容 ' + (i + 1),
      k: b.pic ? 1 : 0,
      scope: null,
      legacy: b,
      image: b.pic,
      body: parsed.body.textContent || '',
    };
  });
  return { units, split: blocks.find((b) => b.type === 'unit')?.split ?? true };
}
export function paidPayload(v: Fields) {
  if (!Array.isArray(v.units)) return v.paidContent;
  const keys = new Map<string, string>();
  v.skuRows.forEach((s: Fields, i: number) =>
    keys.set(s.key, s.skuId ? 'sku-' + s.skuId : 'pending:' + i),
  );
  const split = v.skuType === 2 && v.split !== false;
  return v.units.map((unit: Fields) => {
    const { pendingFile, fileId, scope, ...fields } = unit;
    if (fields.parts)
      fields.parts = fields.parts.map(({ pendingFile, fileId, ...part }: Fields) => part);
    const ids = scope == null ? null : scope.map((key: string) => keys.get(key)).filter(Boolean);
    return {
      ...fields,
      type: 'unit',
      split,
      scope: split ? ids : null,
      savedScope: split ? undefined : ids,
    };
  });
}
export function paidIssue(v: Fields) {
  const specs: Fields[] =
    v.skuType === 2 ? v.skuRows.filter((s: Fields) => s.isEnabled) : [{ key: 'single' }];
  const visible = (u: Fields, s: Fields) =>
    v.skuType !== 2 || v.split === false || u.scope === null || u.scope?.includes(s.key);
  if (
    v.units.reduce(
      (size: number, u: Fields) =>
        size + (u.parts || []).reduce((n: number, p: Fields) => n + (p.src?.length || 0), 0),
      0,
    ) > 30000000
  )
    return '付费图文超过 30 MB，请压缩图片或改用附件';
  if (!v.units.length) return '请添加付费内容';
  for (const u of v.units) {
    if (!u.title?.trim()) return '请填写付费内容标题';
    if (!specs.some((s) => visible(u, s))) return '请为「' + u.title + '」选择可见规格';
    if (u.legacy) continue;
    if (u.k === 2) {
      if (!u.fileRef || !u.file) return '请添加交付附件';
      continue;
    }
    const parts: Fields[] =
      u.parts ?? (u.k === 1 ? [{ pic: true, src: u.image }] : [{ text: u.body }]);
    if (parts.some((p) => p.kind === 'link' && !validPaidLink(p.url)))
      return '请检查「' + u.title + '」中的链接地址';
    if (parts.some((p) => p.kind === 'file' && (!p.file || !p.fileRef)))
      return '请补全「' + u.title + '」中的附件';
    if (
      !parts.some(
        (p) => p.kind === 'link' || p.kind === 'file' || (p.pic ? p.src : p.text?.trim()),
      ) ||
      parts.some((p) => p.pic && !p.src)
    )
      return '请补全「' + u.title + '」的图文内容';
  }
  if (specs.some((s) => !v.units.some((u: Fields) => visible(u, s))))
    return '请为每个在售规格至少分配一项内容';
  if (attachmentParts(v.units).length > 10) return '每件商品最多添加 10 个附件';
}
