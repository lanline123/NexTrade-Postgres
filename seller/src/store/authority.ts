import { defineStore } from "pinia";
import { ref } from "vue";
import request from "@/utils/request";
import { AUTH_LIST_KEY } from "@/utils/storage";

export const useAuthorityStore = defineStore("authority", () => {
    const authSet = ref<Set<string>>(new Set(uni.getStorageSync(AUTH_LIST_KEY) || []));
    const ready = ref(authSet.value.size > 0);

    function collect(list: any, target: Set<string>) {
        if (!Array.isArray(list)) return;
        list.forEach((item: any) => {
            if (item?.authoritySn) target.add(item.authoritySn);
            if (Array.isArray(item?.childAuth)) {
                item.childAuth.forEach((child: any) => {
                    if (child?.authSn) target.add(child.authSn);
                });
            }
            if (Array.isArray(item?.children)) collect(item.children, target);
        });
    }

    function setAuthList(list: any) {
        const set = new Set<string>();
        collect(list, set);
        authSet.value = set;
        ready.value = true;
        uni.setStorageSync(AUTH_LIST_KEY, Array.from(set));
    }

    async function fetchAuthority() {
        try {
            setAuthList((await request({ url: "authority/authority/getAuthority", method: "get" })) || []);
        } catch {}
    }

    function hasAuth(sn?: string): boolean {
        if (!sn) return true;
        if (!ready.value) return true;
        return authSet.value.has("all") || authSet.value.has(sn);
    }
    function hasAnyAuth(sns?: string[]): boolean {
        if (!sns || !sns.length) return true;
        if (!ready.value) return true;
        return authSet.value.has("all") || sns.some((sn) => authSet.value.has(sn));
    }
    function hasFuncAuth(sn: string | string[]): boolean {
        return Array.isArray(sn) ? hasAnyAuth(sn) : hasAuth(sn);
    }
    function reset() {
        authSet.value = new Set();
        ready.value = false;
        uni.removeStorageSync(AUTH_LIST_KEY);
    }

    return { authSet, ready, setAuthList, fetchAuthority, hasAuth, hasAnyAuth, hasFuncAuth, reset };
});
