import { describe, expect, it } from "vitest";
import { applyModulePatch, reconcileModuleList } from "./modulePatch";

const base = [1, 2, 3].map(moduleIndex => ({ type: "notice", moduleIndex, text: "before" }));
const item = { ...base[1], text: "after" };
const patch = { baseSeq: 7, seq: 8, changes: [{ index: 1, item }] };

describe("editor incremental preview", () => {
    it("reuses unaffected modules and accepts consecutive changes", () => {
        const next = applyModulePatch(base, 7, patch)!;
        expect(next[0]).toBe(base[0]);
        expect(next[1]).toBe(item);
        expect(base[1].text).toBe("before");
        const last = applyModulePatch(next, 8, { ...patch, baseSeq: 8, seq: 9, changes: [{index: 0, item: {...base[0], text: "new"}}] });
        expect(last?.[1]).toBe(item);
    });
    it("requests full data for missing, stale or reordered snapshots", () => {
        expect(applyModulePatch(base, null, patch)).toBeNull();
        expect(applyModulePatch(base, 8, patch)).toBeNull();
        expect(applyModulePatch([base[1], base[0]], 7, patch)).toBeNull();
    });
    it("rejects invalid or repeated slots atomically", () => {
        for (const index of [1, -1, 10, 0.5]) {
            expect(applyModulePatch(base, 7, { ...patch, changes: [...patch.changes, { index, item }] })).toBeNull();
        }
        expect(base[1].text).toBe("before");
    });
    it("reconciles structural snapshots reusing unchanged modules", () => {
        const inserted = { type: "notice", moduleIndex: 9, text: "new" };
        // Insert in the middle: neighbours keep identity, only the new module is fresh.
        const next = reconcileModuleList(base, [{ ...base[0] }, inserted, { ...base[1] }, { ...base[2] }]);
        expect(next[0]).toBe(base[0]);
        expect(next[1]).toBe(inserted);
        expect(next[2]).toBe(base[1]);
        expect(next[3]).toBe(base[2]);
        // Move: identity follows the module, not the slot.
        const moved = reconcileModuleList(base, [{ ...base[2] }, { ...base[0] }, { ...base[1] }]);
        expect(moved[0]).toBe(base[2]);
        expect(moved[1]).toBe(base[0]);
        // Changed content takes the incoming object; identical snapshot keeps array identity.
        const changed = { ...base[1], text: "after" };
        expect(reconcileModuleList(base, [{ ...base[0] }, changed, { ...base[2] }])[1]).toBe(changed);
        expect(reconcileModuleList(base, base.map((m) => ({ ...m })))).toBe(base);
    });
});
