import { defineStore } from "pinia";
import { ref } from "vue";
import request from "@/utils/request";
import { defaultPinnedKeys, sanitizePinnedKeys } from "@/utils/menu";

const STORAGE_KEY = "homeShortcutKeys";

export const useWorkbenchStore = defineStore("workbench", () => {
    const cached = uni.getStorageSync(STORAGE_KEY);
    const pinnedKeys = ref<string[]>(Array.isArray(cached) ? sanitizePinnedKeys(cached) : [...defaultPinnedKeys]);

    function persist(keys: string[]) {
        uni.setStorageSync(STORAGE_KEY, keys);
    }

    async function fetchPinned(force = false): Promise<string[]> {
        if (!force && Array.isArray(uni.getStorageSync(STORAGE_KEY))) return pinnedKeys.value;
        try {
            const data = await request({ url: "panel/panel/shortcutMenu", method: "get", noSkipLogin: true });
            const keys = sanitizePinnedKeys(data?.list);
            pinnedKeys.value = keys.length ? keys : [...defaultPinnedKeys];
            persist(pinnedKeys.value);
        } catch {}
        return pinnedKeys.value;
    }

    async function savePinned(keys: string[]) {
        const sanitized = sanitizePinnedKeys(keys);
        pinnedKeys.value = sanitized;
        persist(sanitized);
        try {
            await request({ url: "panel/panel/saveShortcutMenu", method: "post", data: { list: sanitized } });
        } catch {}
    }

    function reset() {
        uni.removeStorageSync(STORAGE_KEY);
        pinnedKeys.value = [...defaultPinnedKeys];
    }

    return { pinnedKeys, fetchPinned, savePinned, reset };
});
