// Stored pages can contain string values. Never pass an unchecked column count to a paging loop.
export function adColumns(value: unknown, variant: 1 | 2) {
    const n = Number(value);
    return Number.isInteger(n) && n > 0 && n <= (variant === 1 ? 3 : 4) ? n : 1;
}

export function adPages<T>(pictures: T[], columns: number) {
    const pages: T[][] = [];
    for (let i = 0; i < pictures.length; i += columns) pages.push(pictures.slice(i, i + columns));
    return pages;
}

export function adHeight(width: number, columns: number, padding: number, aspect: number) {
    const cellWidth = width / columns;
    const inset = Math.max(0, padding) * 2;
    const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 350 / 750;
    return Math.max(1, Math.round(Math.max(1, cellWidth - inset) * ratio + inset));
}
