interface Slot {
    moduleIndex: number;
    type: string;
}

/** Validate the complete patch before exposing any change. null requests a new full snapshot. */
export function applyModulePatch<T extends Slot>(base: T[], seq: number | null, message: {
    baseSeq: number; seq: number; changes: { index: number; item: T }[];
}): T[] | null {
    if (seq === null || message.baseSeq !== seq || !Number.isSafeInteger(message.seq) || message.seq <= seq ||
        !Array.isArray(message.changes) || !message.changes.length || message.changes.length > base.length) return null;
    const next = base.slice();
    const seen = new Set<number>();
    for (const change of message.changes) {
        if (!change || !Number.isInteger(change.index) || seen.has(change.index)) return null;
        const { index, item } = change;
        const current = base[index];
        if (!current || !item || current.moduleIndex !== item.moduleIndex || current.type !== item.type) return null;
        seen.add(index);
        next[index] = item;
    }
    return next;
}
