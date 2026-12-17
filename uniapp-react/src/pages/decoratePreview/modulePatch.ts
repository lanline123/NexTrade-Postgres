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

/**
 * Reconcile a full snapshot (insert/delete/move/page-settings/product-data
 * resend) against the modules already on canvas: a module whose
 * moduleIndex+type matches an existing one and whose content is deep-equal
 * reuses the existing object, so its rendered subtree keeps identity and is
 * not re-rendered/remounted. Only genuinely new or changed modules take the
 * incoming object. Without this, postMessage structured-clone gives every
 * module a fresh identity on every structural edit and the whole canvas
 * re-renders (the original editor mutates the same reactive object in
 * process, so untouched modules never update).
 */
export function reconcileModuleList<T extends Slot>(base: T[], incoming: T[]): T[] {
    if (!base.length) return incoming;
    const pool = new Map<string, T[]>();
    for (const item of base) {
        const key = `${item.moduleIndex}:${item.type}`;
        const queue = pool.get(key);
        if (queue) queue.push(item);
        else pool.set(key, [item]);
    }
    let reusedAll = incoming.length === base.length;
    const next = incoming.map((item) => {
        const queue = pool.get(`${item.moduleIndex}:${item.type}`);
        if (queue && queue.length) {
            const candidate = queue[0];
            if (JSON.stringify(candidate) === JSON.stringify(item)) {
                queue.shift();
                return candidate;
            }
        }
        reusedAll = false;
        return item;
    });
    // Identical list (same objects, same order): keep the old array identity
    // so downstream memo/useMemo see no change at all.
    if (reusedAll && next.every((item, i) => item === base[i])) return base;
    return next;
}
