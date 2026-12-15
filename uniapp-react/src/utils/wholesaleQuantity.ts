/**
 * 批发数量核心（单一真理源，自 Java hooks/useWholesaleQuantity.ts 等价移植为纯函数集）
 * - 合法值集合：{0} ∪ {multiple 整数倍}；0 为合法特例；步长 = multiple（≥1，=1 退化普通 ±1）
 * - 点 +/-：先把当前值吸附到最近合法倍数，再 ±step（解决「旧倍数遇新倍数」）
 * - 带起批量的步进（*WithMoq）：合法值集合为 {0} ∪ {moq} ∪ {≥moq 的 multiple 倍数}
 *   例：moq=10、multiple=3 → 0 → 10 → 12 → 15 …；减号 15 → 12 → 10 → 0
 */
export const stepOf = (multiple?: number | null): number => Math.max(1, multiple ?? 1);

export const snapToValid = (raw: number, step: number, max?: number | null): number => {
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    const s = Math.max(1, step);
    let v = Math.max(1, Math.round(raw / s)) * s;
    if (max != null && v > max) {
        const downK = Math.floor(max / s);
        v = downK >= 1 ? downK * s : 0;
    }
    return Math.max(0, v);
};

export const plusTarget = (value: number, multiple?: number | null, max?: number | null): number | null => {
    const s = stepOf(multiple);
    if (max != null && max <= 0) return null;
    if (value <= 0) {
        const target = s;
        if (max != null && target > max) return null;
        return target;
    }
    const base = snapToValid(value, s, max);
    let next = base + s;
    if (max != null && next > max) {
        next = snapToValid(max, s, max);
        if (next <= value) return null;
    }
    return next;
};

export const minusTarget = (value: number, multiple?: number | null): number => {
    const s = stepOf(multiple);
    const base = snapToValid(value, s, null);
    return Math.max(0, base - s);
};

export const normalize = (raw: number, multiple?: number | null, max?: number | null): number => snapToValid(raw, stepOf(multiple), max);

export const plusTargetWithMoq = (value: number, multiple?: number | null, moq?: number | null, max?: number | null): number | null => {
    const m = Math.max(0, Number(moq) || 0);
    if (m <= 0) return plusTarget(value, multiple, max);
    const s = stepOf(multiple);
    if (max != null && max <= 0) return null;
    const cur = Math.max(0, value);
    const next = cur < m ? m : (Math.floor(cur / s) + 1) * s;
    if (max == null || next <= max) return next;
    const down = Math.floor(max / s) * s;
    if (down >= m && down > cur) return down;
    return null;
};

export const minusTargetWithMoq = (value: number, multiple?: number | null, moq?: number | null): number => {
    const m = Math.max(0, Number(moq) || 0);
    if (m <= 0) return minusTarget(value, multiple);
    if (value <= m) return 0;
    const s = stepOf(multiple);
    const prev = Math.ceil(value / s) * s - s;
    return prev < m ? m : prev;
};

export const normalizeWithMoq = (raw: number, multiple?: number | null, moq?: number | null, max?: number | null): number => {
    const m = Math.max(0, Number(moq) || 0);
    if (m <= 0) return normalize(raw, multiple, max);
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    const s = stepOf(multiple);
    let v = raw <= m ? m : Math.max(m, snapToValid(raw, s, null));
    if (max != null && v > max) {
        const down = Math.floor(max / s) * s;
        v = down >= m ? down : m <= max ? m : 0;
    }
    return v;
};

export const isMultipleValid = (qty: number, multiple?: number | null, moq?: number | null): boolean => {
    const s = stepOf(multiple);
    if (qty <= 0) return true;
    if (moq != null && moq > 0 && qty === moq) return true;
    return s <= 1 || qty % s === 0;
};

export const isMoqMet = (qty: number, moq?: number | null): boolean => !moq || moq <= 0 || qty >= moq;
