import { describe, expect, it } from "vitest";
import { applyModulePatch } from "./modulePatch";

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
});
